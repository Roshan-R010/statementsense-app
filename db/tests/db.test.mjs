import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, test } from "node:test";
import { LIMITS, PLANS } from "../../contracts/v2/types.ts";
import { startDatabase } from "./start.mjs";

let database, admin, pool;
before(async () => { database = await startDatabase(); ({ admin, pool } = database); });
after(() => database?.stop());
beforeEach(() => pool.query("delete from jobs"));

const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
const fn = async (name, ...args) => (await one(`select ${name}(${args.map((_, i) => `$${i + 1}`).join(", ")}) r`, args)).r;
const refuses = (work, code) => assert.rejects(work, (e) => (assert.equal(e.message, code), true));
async function person(credits = 1) {
  const id = randomUUID();
  await admin.query("insert into auth.users values ($1, $2, $3)", [id, `${id}@example.com`, { full_name: "Asha Example" }]);
  if (credits > 0) await pool.query("insert into credit_transactions (user_id, type, amount, op_key) values ($1, 'grant', $2, $3)", [id, credits, `test:${id}`]);
  return id;
}
const balance = (p) => one("select * from credit_balance($1)", [p]);
const start = async (p, w = null, name = "october.pdf", size = 1000, key = randomUUID()) => (await fn("api_start_report", p, w, JSON.stringify([{ fileName: name, sizeBytes: size }]), key)).report;
const startMany = async (p, names, key = randomUUID()) => (await fn("api_start_report", p, null, JSON.stringify(names.map((fileName) => ({ fileName, sizeBytes: 9 }))), key));
const fileOf = async (p, id) => (await fn("api_report_uploads", p, id)).files[0].path;
const uploaded = (p, id) => fn("api_report_uploaded", p, id);
async function queued(p, w) { const s = await start(p, w); await uploaded(p, s.id); return s; }
const get = (p, id) => fn("api_statement", p, id);
const report = { title: "Asha", overview: {}, cashflow: [], loansAndReturns: { loans: [], returns: [] }, parties: { paidIn: [], paidOut: [] }, checks: [] };
const good = (id) => ({ status: "ready", message: "Every balance adds up.", bank: "HDFC", holder: "Asha", accountEnds: ["4821"], periodFrom: "2026-10-01",
  periodTo: "2026-10-31", entryCount: 3, moneyIn: 500, moneyOut: 200, months: [{ month: "2026-10", moneyIn: 500, moneyOut: 200 }], problem: null, report, reportPath: `r/${id}.pdf`, aiPaise: 0 });
async function work(result) {
  const job = await fn("take_job");
  const r = typeof result === "function" ? result(job.report) : result;
  const state = { needs_password: r.error === "WRONG_PASSWORD" ? "wrong_password" : "needs_password", failed: "failed" }[r.status] ?? "ok";
  const done = await fn("finish_job", job.job, job.attempt, { files: job.files.map((f) => ({ id: f.id, state })), ...r });
  return { job, done };
}
const later = (id, more) => pool.query(`update statements set ${more} where id = $1`, [id]);

const giveFree = (n) => admin.query(`create or replace function public.free_credits() returns integer language sql immutable set search_path = '' as $$ select ${n} $$`);
test("a new user has no credit and no workspace", async () => {
  const p = await person(0);
  assert.deepEqual([await balance(p), await fn("api_workspaces", p)], [{ available: 0, held: 0 }, []]);
  await refuses(start(p), "INSUFFICIENT_CREDITS");
});
test("free credits switched on again: the same email gets it only once", async (t) => {
  await giveFree(1); t.after(() => giveFree(0));
  const p = await person(0);
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  const { email } = await one("select email from profiles where id = $1", [p]);
  await admin.query("delete from auth.users where id = $1", [p]);
  const again = randomUUID();
  await admin.query("insert into auth.users values ($1, $2)", [again, email.toUpperCase()]);
  assert.deepEqual(await balance(again), { available: 0, held: 0 });
});

async function made(p, w) { const s = await queued(p, w); await work(good); return s; }

test("no workspace chosen: Workspace 1, 2, 3, filling gaps and skipping names in use", async () => {
  const p = await person(9);
  const names = [];
  for (let i = 0; i < 3; i++) names.push((await made(p)).workspaceName);
  assert.deepEqual(names, ["Workspace 1", "Workspace 2", "Workspace 3"]);
  const second = (await fn("api_workspaces", p)).find((w) => w.name === "Workspace 2");
  await fn("api_rename_workspace", p, second.id, "Shop");
  await fn("api_create_workspace", p, "WORKSPACE 2");
  assert.equal((await made(p)).workspaceName, "Workspace 4");
  assert.equal((await start(p, second.id)).workspaceName, "Shop");
});

test("ten clicks make one report; uploads in several tabs go on side by side; an unfinished one is replaced by its own tab only", async () => {
  const p = await person(9);
  const key = randomUUID();
  const same = await Promise.all(Array.from({ length: 10 }, () => start(p, null, "a.pdf", 9, key)));
  assert.equal(new Set(same.map((s) => s.id)).size, 1);
  assert.notEqual((await start(await person(), null, "a.pdf", 9, key)).id, same[0].id, "another person's key means nothing");
  const tabs = await Promise.all([start(p), start(p)]);
  assert.deepEqual((await fn("api_workspaces", p)).map((w) => w.name).sort(), ["Workspace 1", "Workspace 2", "Workspace 3"]);
  for (const s of [same[0], ...tabs]) assert.equal((await uploaded(p, s.id)).status, "queued");
  // The first tab began another upload, did not finish it, and chose other files
  const [left, other] = [randomUUID(), await start(p)];
  const gone = await start(p, null, "a.pdf", 9, left);
  const files = JSON.stringify([{ fileName: "b.pdf", sizeBytes: 9 }]);
  const stranger = await person();
  await fn("api_start_report", stranger, null, files, randomUUID(), left);
  assert.equal((await get(p, gone.id)).status, "uploading", "another person's upload is never touched");
  const { report } = await fn("api_start_report", p, null, files, randomUUID(), left);
  assert.equal(report.workspaceName, gone.workspaceName);
  await refuses(uploaded(p, gone.id), "NOT_FOUND");
  assert.equal((await get(p, other.id)).status, "uploading");
  await fn("api_start_report", p, null, files, randomUUID(), key);
  assert.equal((await get(p, same[0].id)).status, "queued", "a sent one is never replaced");
  await later(other.id, "uploaded_at = now() - interval '61 minutes'");
  await start(p);
  await refuses(get(p, other.id), "NOT_FOUND");
  const mine = await start(p);
  await refuses(uploaded(stranger, mine.id), "NOT_FOUND");
});

test("5 reports at once for one person, also by password or by retry, and never one more", async () => {
  assert.equal((await one("select reports_at_once() n")).n, LIMITS.reportsAtOnce);
  const p = await person(20);
  const locked = await queued(p);
  await work({ status: "needs_password" });
  const broken = await queued(p);
  await work({ status: "failed", error: "SERVICE_UNAVAILABLE" });
  const waiting = await Promise.all(Array.from({ length: 6 }, () => start(p)));
  const sent = await Promise.allSettled(waiting.map((s) => uploaded(p, s.id)));  // all at the same moment
  assert.deepEqual(sent.map((r) => r.reason?.message ?? "sent").sort(), ["REPORT_IN_PROGRESS", ...Array(5).fill("sent")]);
  const busy = waiting[sent.findIndex((r) => r.status === "fulfilled")];
  for (const status of ["queued", "reading", "learning_format", "building_report"]) {
    await later(busy.id, `status = '${status}'`);
    await refuses(start(p), "REPORT_IN_PROGRESS");
    await refuses(fn("api_give_password", p, locked.id, locked.files[0].id, "x"), "REPORT_IN_PROGRESS");
    await refuses(fn("api_retry_statement", p, broken.id), "REPORT_IN_PROGRESS");
  }
  assert.deepEqual(await balance(p), { available: 14, held: 6 });
  await start(await person());  // nobody else has to wait
  await fn("api_delete_statement", p, busy.id);
  await fn("api_retry_statement", p, broken.id);
});

test("two started at the same moment with room for one: only one runs", async () => {
  const p = await person(9);
  const ids = [];
  for (let i = 0; i < 2; i++) { ids.push((await queued(p)).id); await work({ status: "failed", error: "SERVICE_UNAVAILABLE" }); }
  for (let i = 0; i < 4; i++) await queued(p);
  const second = await overlapping("select api_retry_statement($1, $2)", [p, ids[0]], [p, ids[1]]);
  assert.equal(second.message, "REPORT_IN_PROGRESS");
  assert.deepEqual(await balance(p), { available: 4, held: 5 });
});

test("one credit, two tabs: one report, the other is told", async () => {
  const p = await person(1);
  const [a, b] = await Promise.all([start(p), start(p)]);
  const sent = await Promise.allSettled([uploaded(p, a.id), uploaded(p, b.id)]);
  assert.deepEqual(sent.map((r) => r.reason?.message ?? "sent").sort(), ["INSUFFICIENT_CREDITS", "sent"]);
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
});

test("people take turns: five from one do not keep the next person waiting", async () => {
  const [a, b, c] = [await person(9), await person(9), await person(9)];
  const line = [];
  for (const who of [a, a, a, b, b, c]) line.push([await queued(who), who]);
  const order = [];
  for (let i = 0; i < 6; i++) { const { job } = await work(good); order.push([a, b, c].indexOf(line.find(([s]) => s.id === job.report)[1])); await pool.query("select pg_sleep(0.002)"); }
  assert.deepEqual(order, [0, 1, 2, 0, 1, 0]);
});

test("60 files an hour, even when nothing is ever read", async () => {
  const p = await person();
  for (let i = 0; i < 10; i++) await startMany(p, Array(6).fill("big.pdf"));
  await refuses(start(p), "RATE_LIMITED");
  await admin.query("update workspaces set created_at = now() - interval '4 hours' where owner_id = $1", [p]);
  await pool.query("update statements s set uploaded_at = now() - interval '4 hours' from workspaces w where w.id = s.workspace_id and w.owner_id = $1", [p]);
  await fn("clean_up");
  assert.equal((await fn("api_workspaces", p)).length, 0, "uploads nobody finished leave nothing behind");
});

test("stray files are swept up, wanted ones stay", async () => {
  const p = await person();
  const s = await start(p);
  const path = await fileOf(p, s.id);
  await admin.query("insert into storage.objects (bucket_id, name, created_at) values ('files', 'stray.pdf', now() - interval '1 hour'), ('files', 'new.pdf', now()), ('files', $1, now() - interval '1 hour')", [path]);
  const files = await fn("clean_up");
  assert.deepEqual([files.includes("stray.pdf"), files.includes("new.pdf"), files.includes(path)], [true, false, false]);
  await admin.query("delete from storage.objects");
  await fn("files_deleted", files);
});

test("free credits switched on again: one for all spellings of an email address", async (t) => {
  await giveFree(1); t.after(() => giveFree(0));
  const n = randomUUID().slice(0, 8);
  const got = [];
  for (const email of [`asha.${n}@gmail.com`, `asha${n}@gmail.com`, `As.ha${n}+2@googlemail.com`, `asha${n}@example.com`, `asha.${n}@example.com`]) {
    const id = randomUUID();
    await admin.query("insert into auth.users values ($1, $2)", [id, email]);
    got.push((await balance(id)).available);
  }
  assert.deepEqual(got, [1, 0, 0, 1, 1]);
});

test("uploads: wrong type, too large, someone else's workspace, no credit", async () => {
  const p = await person();
  await refuses(start(p, null, "list.csv"), "FILE_TYPE_NOT_SUPPORTED");
  await refuses(start(p, null, "noending"), "FILE_TYPE_NOT_SUPPORTED");
  await refuses(start(p, null, "big.pdf", 20971521), "FILE_TOO_LARGE");
  await refuses(start(p, null, "empty.pdf", 0), "INVALID_INPUT");
  assert.deepEqual(await fn("api_workspaces", p), [], "a refused file leaves no empty workspace");
  const s = await start(p);
  await refuses(start(await person(), s.workspaceId), "NOT_FOUND");
  await uploaded(p, s.id);
  await work(good);
  await refuses(start(p), "INSUFFICIENT_CREDITS");
});

test("one statement: held, read, charged once, and the uploaded file goes", async () => {
  const p = await person();
  const s = await start(p);
  const file = await fileOf(p, s.id);
  await Promise.all([1, 2, 3].map(() => uploaded(p, s.id)));
  assert.equal((await one("select count(*)::int n from jobs where statement_id = $1", [s.id])).n, 1);
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
  const { job, done } = await work(good);
  assert.deepEqual([job.files[0].path, job.user, done], [file, p, true]);
  const got = await get(p, s.id);
  assert.deepEqual([got.status, got.accountEnds[0], got.moneyIn, got.months.length], ["ready", "4821", 500, 1]);
  assert.deepEqual(await balance(p), { available: 0, held: 0 });
  assert.equal(await fn("finish_job", job.job, job.attempt, { status: "failed" }), false, "told twice");
  assert.ok((await fn("clean_up")).includes(file));
  assert.equal((await fn("api_report", p, s.id)).title, "Asha");
  assert.deepEqual((await fn("api_credits", p)).items.map((t) => t.type).sort(), ["charge", "grant", "hold"]);
});

// On Supabase this failed for every real report (0006): it was large enough to be stored compressed. This Postgres does not show that fault.
test("a large report opens whole, only for its owner", async () => {
  const p = await person(), s = await queued(p);
  const paidIn = Array.from({ length: 200 }, (_, i) => ({ name: `Party ${i}`, amount: i, entries: 1 }));
  await work((id) => ({ ...good(id), report: { ...report, parties: { paidIn, paidOut: [] } } }));
  const got = await fn("api_report", p, s.id);
  assert.deepEqual([got.parties.paidIn, got.report.id, got.report.status], [paidIn, s.id, "ready"]);
  await refuses(fn("api_report", await person(), s.id), "NOT_FOUND");
});

test("up to 6 files, one report, one credit; one bad file refuses them all", async () => {
  const p = await person();
  await refuses(startMany(p, []), "INVALID_INPUT");
  await refuses(startMany(p, Array(7).fill("a.pdf")), "INVALID_INPUT");
  await refuses(startMany(p, ["a.pdf", "b.csv"]), "FILE_TYPE_NOT_SUPPORTED");
  await refuses(fn("api_start_report", p, null, JSON.stringify({ fileName: "a.pdf", sizeBytes: 9 }), randomUUID()), "INVALID_INPUT");
  assert.deepEqual(await fn("api_workspaces", p), []);
  const { report, paths } = await startMany(p, ["a.pdf", "b.xlsx", "c.pdf", "d.pdf", "e.pdf", "f.xls"]);
  assert.deepEqual([report.files.map((f) => f.fileName).join(), new Set(paths).size], ["a.pdf,b.xlsx,c.pdf,d.pdf,e.pdf,f.xls", 6]);
  await uploaded(p, report.id);
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
  await work({ status: "failed", error: "DIFFERENT_BANKS" });
  assert.deepEqual([(await get(p, report.id)).error, await balance(p)], ["DIFFERENT_BANKS", { available: 1, held: 0 }]);
  const files = await fn("clean_up");
  assert.ok(paths.every((f) => files.includes(f)), "all six files go");
  await fn("files_deleted", files);
});

test("two locked files: a password that worked is kept while the other is asked for", async () => {
  const p = await person();
  const { report: r } = await startMany(p, ["a.pdf", "b.pdf"]);
  await uploaded(p, r.id);
  await work({ status: "needs_password" });
  await fn("api_give_password", p, r.id, r.files[0].id, "one");
  const states = (a, b) => ({ status: "needs_password", files: [{ id: r.files[0].id, state: a }, { id: r.files[1].id, state: b }] });
  await work(states("ok", "needs_password"));
  assert.deepEqual((await get(p, r.id)).files.map((f) => f.state), ["ok", "needs_password"]);
  await refuses(fn("api_give_password", p, r.id, r.files[0].id, "again"), "INVALID_INPUT");
  const other = await person();
  const { report: theirs } = await startMany(other, ["x.pdf"]);
  await refuses(fn("api_give_password", p, r.id, theirs.files[0].id, "x"), "INVALID_INPUT");
  await fn("api_give_password", p, r.id, r.files[1].id, "two");
  const { job } = await work(good);
  assert.deepEqual(job.files.map((f) => f.sealed), ["one", "two"]);
  assert.equal((await one("select count(*)::int n from sealed_passwords x join statement_files f on f.id = x.file_id where f.statement_id = $1", [r.id])).n, 0);
});

test("a failed reading returns the credit once; a retry holds it again and can be charged", async () => {
  const p = await person();
  const s = await queued(p);
  await work({ status: "failed", error: "SERVICE_UNAVAILABLE" });
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  await later(s.id, "status = 'failed'");
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  await fn("api_retry_statement", p, s.id);
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
  await work(good);
  assert.deepEqual(await balance(p), { available: 0, held: 0 });
  await refuses(fn("api_retry_statement", p, s.id), "INVALID_INPUT");
});

test("passwords sent with the files: the reader gets them the first time, and only for this report's files", async () => {
  const [p, other] = [await person(), await person()];
  const { report: r } = await startMany(p, ["a.pdf", "b.pdf", "open.pdf"]);
  const { report: theirs } = await startMany(other, ["x.pdf"]);
  const send = (...list) => fn("api_report_uploaded", p, r.id, JSON.stringify(list.map(([f, sealed]) => ({ fileId: f.id, sealed }))));
  await refuses(send([r.files[0], "one"], [theirs.files[0], "x"]), "INVALID_INPUT");
  assert.deepEqual([(await get(p, r.id)).status, await balance(p)], ["uploading", { available: 1, held: 0 }]);
  assert.equal((await one("select count(*)::int n from sealed_passwords x join statement_files f on f.id = x.file_id where f.statement_id = any($1)", [[r.id, theirs.id]])).n, 0);
  assert.equal((await send([r.files[0], "one"], [r.files[1], "two"])).status, "queued");
  await send([r.files[0], "later"]);  // told twice: the first counts
  const { job } = await work(good);
  assert.deepEqual(job.files.map((f) => f.sealed), ["one", "two", null]);
  assert.deepEqual([(await get(p, r.id)).status, await balance(p)], ["ready", { available: 0, held: 0 }]);
  assert.equal((await one("select count(*)::int n from sealed_passwords x join statement_files f on f.id = x.file_id where f.statement_id = $1", [r.id])).n, 0);
});

test("a locked file keeps the same credit held; three wrong passwords return it", async () => {
  const p = await person();
  const s = await queued(p);
  await work({ status: "needs_password" });
  for (let i = 0; i < 3; i++) {
    assert.deepEqual([(await get(p, s.id)).status, await balance(p)], ["needs_password", { available: 0, held: 1 }]);
    await fn("api_give_password", p, s.id, s.files[0].id, "sealed");
    const { job } = await work({ status: "needs_password", error: "WRONG_PASSWORD" });
    assert.equal(job.files[0].sealed, "sealed");
  }
  const got = await get(p, s.id);
  assert.deepEqual([got.status, got.error, await balance(p)], ["failed", "TOO_MANY_PASSWORD_TRIES", { available: 1, held: 0 }]);
  assert.equal((await one("select count(*)::int n from sealed_passwords where file_id = $1", [s.files[0].id])).n, 0);
});

// The first request is still unfinished when the second arrives, every time: no luck involved.
async function overlapping(sql, first, second) {
  const [a, b] = [await pool.connect(), await pool.connect()];
  try {
    await a.query("begin");
    await a.query(sql, first);
    const waiting = b.query(sql, second).then((r) => r.rows[0], (e) => e);
    await new Promise((done) => setTimeout(done, 300));
    await a.query("commit");
    return await waiting;
  } finally { a.release(); b.release(); }
}
test("30 readings a day, also when the statements are deleted", async () => {
  const p = await person(50);
  for (let i = 0; i < 30; i++) await pool.query("delete from uploads_started"), await fn("api_delete_statement", p, (await queued(p)).id);
  assert.deepEqual(await balance(p), { available: 50, held: 0 });
  await pool.query("delete from uploads_started");
  await refuses(start(p), "RATE_LIMITED");
});

const wrong = (error = "NOT_A_STATEMENT") => ({ status: "failed", error });
async function sendWrong(p, error) { const s = await queued(p); await work(wrong(error)); return s; }
const hoursLater = (p, h) => pool.query("update wrong_files set last_at = last_at - $2 * interval '1 hour', paused_until = paused_until - $2 * interval '1 hour' where user_id = $1", [p, h]);
test("three files that are no statement: uploads stop for an hour, six in a day: for a day", async () => {
  const p = await person(20), other = await person();
  const waiting = await start(p);
  for (const error of ["NOT_A_STATEMENT", "SCAN_NOT_SUPPORTED", "FILE_NOT_SAFE"]) await fn("api_delete_statement", p, (await sendWrong(p, error)).id);  // deleting them does not help
  await assert.rejects(start(p), (e) => { assert.deepEqual([e.message, /Try again in (59|60) minutes/.test(e.detail)], ["UPLOADS_PAUSED", true]); return true; });
  await refuses(uploaded(p, waiting.id), "UPLOADS_PAUSED");  // chosen before the pause
  assert.deepEqual(await balance(p), { available: 20, held: 0 });
  await start(other);
  await hoursLater(p, 1);
  for (let i = 0; i < 3; i++) await sendWrong(p);
  await assert.rejects(start(p), (e) => /Try again in 24 hours/.test(e.detail));
  await hoursLater(p, 23);
  await refuses(start(p), "UPLOADS_PAUSED");
  await hoursLater(p, 1.1);
  await sendWrong(p);
  await start(p);
});
test("a right statement starts the count of wrong files again; a format we do not know is no wrong file", async () => {
  const p = await person(20);
  await sendWrong(p); await sendWrong(p); await made(p); await sendWrong(p); await sendWrong(p);
  for (const error of ["FORMAT_NOT_SUPPORTED", "STATEMENT_UNREADABLE", "SERVICE_UNAVAILABLE", "DIFFERENT_BANKS"]) await sendWrong(p, error);
  await sendWrong(await person());
  await start(p);
  await sendWrong(p);
  await refuses(start(p), "UPLOADS_PAUSED");
});

test("deleting a workspace returns a held credit and lists every file", async () => {
  const p = await person(2);
  const s = await queued(p);
  await work(good);
  const t = await queued(p, s.workspaceId);
  const path = await fileOf(p, t.id);
  await fn("api_delete_workspace", p, s.workspaceId);
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  const files = await fn("clean_up");
  assert.ok(files.includes(path) && files.includes(`r/${s.id}.pdf`));
  await fn("files_deleted", files);
  assert.deepEqual(await fn("clean_up"), []);
});

test("deleting an account mid-reading removes everything but the money records", async () => {
  const p = await person();
  await queued(p);
  const { payment } = await fn("api_start_payment", p, "starter", "click-0001");
  await admin.query("delete from auth.users where id = $1", [p]);
  for (const t of ["profiles where id", "workspaces where owner_id", "credit_transactions where user_id"])
    assert.equal((await one(`select count(*)::int n from ${t} = $1`, [p])).n, 0, t);
  assert.deepEqual(await one("select user_id, credits from payments where id = $1", [payment.id]), { user_id: null, credits: 20 });
});

test("delete the account and sign in again with the same Google address, as often as they like", async () => {
  const email = `again-${randomUUID()}@gmail.com`;
  for (let round = 0; round < 4; round++) {
    const p = randomUUID(); // Supabase gives a deleted person a new number
    await admin.query("insert into auth.users values ($1, $2)", [p, email]);
    assert.deepEqual([(await fn("api_account", p)).email, await balance(p), await fn("api_workspaces", p)], [email, { available: 0, held: 0 }, []], `round ${round}`);
    await fn("seen", p, new Date().toISOString());
    await admin.query("insert into credit_transactions (user_id, type, amount, op_key) values ($1, 'grant', 2, $2)", [p, `test:${p}`]);
    await queued(p);
    const { payment } = await fn("api_start_payment", p, "single", `click-again-${round}`);
    await admin.query("delete from auth.users where id = $1", [p]);
    assert.equal((await one("select user_id from payments where id = $1", [payment.id])).user_id, null);
  }
});

test("jobs: taken once each; a silent one is tried again once, then the credit is returned", async () => {
  const p = await person();
  const s = await queued(p);
  const took = (await Promise.all([1, 2, 3].map(() => fn("take_job")))).filter(Boolean);
  assert.equal(took.length, 1);
  const silent = () => pool.query("update jobs set alive_at = now() - interval '6 minutes' where statement_id = $1", [s.id]);
  assert.equal(await fn("job_alive", took[0].job, 1, "building_report"), true);
  assert.equal((await get(p, s.id)).status, "building_report");
  await silent();
  assert.equal((await fn("take_job")).attempt, 2);
  assert.equal(await fn("job_alive", took[0].job, 1, null), false, "the first worker must stop");
  assert.equal(await fn("finish_job", took[0].job, 1, good(s.id)), false);
  await silent();
  assert.equal(await fn("take_job"), null);
  assert.deepEqual([(await get(p, s.id)).status, await balance(p)], ["failed", { available: 1, held: 0 }]);
});

test("a report is kept for 180 days, also one made when it was 30", async () => {
  const p = await person(3);
  const s = await made(p);
  const gone = await made(p);
  const days = async (db, id) => (await db.query("select round(extract(epoch from report_removed_at - now()) / 86400)::integer d from statements where id = $1", [id])).rows[0].d;
  assert.equal(await days(pool, s.id), 180);
  const db = await admin.connect();
  try {
    await db.query("begin");
    await db.query("update statements set report_removed_at = now() + interval '20 days' where id = $1", [s.id]);
    await db.query("update statements set report_removed_at = now() - interval '1 day' where id = $1", [gone.id]);
    await db.query(readFileSync(new URL("../migrations/0007_reports_for_180_days.sql", import.meta.url), "utf8"));
    assert.equal(await days(db, s.id), 170, "made 10 days ago");
    assert.equal(await days(db, gone.id), -1, "one that is over does not come back");
  } finally { await db.query("rollback"); db.release(); }
});

test("cleaning: old files, passwords that never came, reports past their time, abandoned uploads", async () => {
  const p = await person(5);
  const locked = await queued(p);
  await work({ status: "needs_password" });
  const done = await made(p);
  const left = await start(p);
  const lockedFile = await fileOf(p, locked.id);
  await later(locked.id, "file_removed_at = now()");
  await later(done.id, "report_removed_at = now()");
  await later(left.id, "uploaded_at = now() - interval '4 hours'");
  await pool.query("update workspaces set created_at = now() - interval '4 hours'");
  assert.equal((await get(p, done.id)).status, "removed", "at once, not only after cleaning");
  await refuses(fn("api_report", p, done.id), "NOT_FOUND");
  const files = await fn("clean_up");
  assert.ok(files.includes(lockedFile) && files.includes(`r/${done.id}.pdf`));
  assert.equal((await get(p, locked.id)).error, "UPLOAD_EXPIRED");
  assert.deepEqual(await balance(p), { available: 4, held: 0 });
  assert.deepEqual(await one("select status, report, months, money_in, holder from statements where id = $1", [done.id]),
    { status: "removed", report: null, months: null, money_in: null, holder: null });
  await refuses(get(p, left.id), "NOT_FOUND");
  assert.deepEqual((await fn("api_workspaces", p)).map((w) => w.name).sort(), ["Workspace 1", "Workspace 2"]);
});

test("the workspace list says what is going on inside", async () => {
  const p = await person(3);
  const s = await queued(p);
  const seen = async () => { const [w] = await fn("api_workspaces", p); return [w.processing, w.needsPassword, w.reportCount]; };
  assert.deepEqual(await seen(), [true, false, 1]);
  await work({ status: "needs_password" });
  assert.deepEqual(await seen(), [false, true, 1]);
  const other = await fn("api_create_workspace", p, "Loans");
  assert.equal((await fn("api_workspaces", p))[0].name, "Loans");
  await fn("api_open_workspace", p, s.workspaceId);
  assert.equal((await fn("api_workspaces", p))[1].id, other.id, "last opened comes first");
});

test("a payment adds its credits once, at the plan's price", async () => {
  for (const o of PLANS) assert.deepEqual(await one("select * from offer($1)", [o.id]), { reports: o.reports, amount_paise: o.pricePaise, days: o.days }, "the website shows the database's prices");
  const p = await person();
  const a = await fn("api_start_payment", p, "single", "click-0001");
  assert.equal((await fn("api_start_payment", p, "business", "click-0001")).payment.id, a.payment.id, "the same click");
  assert.deepEqual([a.payment.plan, a.payment.credits, a.payment.amountPaise], ["single", 1, 3900]);
  // Started before the price changed: the same click still asks for the old amount
  await pool.query("update payments set amount_paise = 15000 where id = $1", [a.payment.id]);
  assert.equal((await fn("api_start_payment", p, "single", "click-0001")).payment.amountPaise, 15000);
  await fn("payment_linked", a.payment.id, "plink_1", "https://rzp.example/1");
  await Promise.all([1, 2, 3].map(() => fn("settle_payment", a.payment.id, "paid")));
  await fn("settle_payment", a.payment.id, "cancelled");
  const late = (await fn("api_start_payment", p, "starter", "click-0002")).payment.id;
  for (const status of ["cancelled", "paid", "paid"]) await fn("settle_payment", late, status);
  assert.deepEqual(await balance(p), { available: 22, held: 0 });
  assert.equal((await fn("api_payments", p)).items[0].status, "paid");
  for (const bad of ["", "essential", "Pro", null]) await refuses(fn("api_start_payment", p, bad, randomUUID()), "INVALID_INPUT");
  await refuses(fn("api_payment", await person(), a.payment.id), "NOT_FOUND");
});

async function buy(p, plan, count = 1) {
  const { id } = (await fn("api_start_payment", p, plan, randomUUID(), count)).payment;
  await fn("settle_payment", id, "paid");
  return id;
}
const account = (p) => fn("api_account", p);
const days = (x) => Math.round((new Date(x.endsAt) - Date.now()) / 86_400_000);
const ends = (p, which, when) => pool.query(`update credit_lots set ends_at = now() + $2::interval where user_id = $1 and (plan = 'single') = $3`, [p, when, which === "singles"]);

test("everything bought ends after 30 days, also a single report; a given credit never", async () => {
  const p = await person();
  assert.deepEqual([(await account(p)).plan, (await account(p)).singles], [null, null]);
  await buy(p, "single"); await buy(p, "single");
  const { singles } = await account(p);
  assert.deepEqual([singles.left, days(singles), await balance(p)], [2, 30, { available: 3, held: 0 }]);
  await queued(p); await work(good);
  assert.deepEqual([(await account(p)).singles.left, await balance(p)], [1, { available: 2, held: 0 }], "the free one is used last");
  await ends(p, "singles", "-1 minute");
  assert.deepEqual([(await account(p)).singles, await balance(p)], [null, { available: 1, held: 0 }]);
  await queued(p); await work(good);
  await refuses(start(p), "INSUFFICIENT_CREDITS");
  await buy(p, "single");
  assert.deepEqual(await balance(p), { available: 1, held: 0 }, "the ended one does not come back");
});

test("several single reports in one payment: that many times the price, and they end together", async () => {
  const p = await person(), most = LIMITS.singlesAtOnce;
  const { payment } = await fn("api_start_payment", p, "single", "click-0001", 7);
  assert.deepEqual([payment.plan, payment.credits, payment.amountPaise], ["single", 7, 7 * 3900]);
  assert.equal((await fn("api_start_payment", p, "single", "click-0001", 900)).payment.credits, 7, "the same click");
  await Promise.all([1, 2, 3].map(() => fn("settle_payment", payment.id, "paid")));
  let { singles } = await account(p);
  assert.deepEqual([singles.left, days(singles), await balance(p)], [7, 30, { available: 8, held: 0 }]);
  await queued(p); await work(good);
  assert.equal((await account(p)).singles.left, 6);
  await ends(p, "singles", "3 days");
  await buy(p, "single", 2);
  ({ singles } = await account(p));
  assert.deepEqual([singles.left, days(singles)], [8, 3], "the day the first ones end");
  await ends(p, "singles", "-1 minute");
  assert.deepEqual([(await account(p)).singles, (await balance(p)).available], [null, 1]);
  assert.equal((await fn("api_start_payment", p, "single", randomUUID(), most)).payment.amountPaise, most * 3900);
  for (const [plan, count] of [["single", 0], ["single", -5], ["single", most + 1], ["single", null], ["starter", 2], ["pro", 0]])
    await refuses(fn("api_start_payment", p, plan, randomUUID(), count), "INVALID_INPUT");
});

test("a plan and single reports each have their own 30 days; what ends first is used first", async () => {
  const p = await person();
  await buy(p, "pro"); await ends(p, "plan", "3 days");
  await buy(p, "single");
  let a = await account(p);
  assert.deepEqual([a.plan.id, a.plan.left, days(a.plan), days(a.singles), a.credits.available], ["pro", 50, 3, 30, 52], "Rs 39 does not make a plan longer");
  await queued(p); await work(good);
  a = await account(p);
  assert.deepEqual([a.plan.left, a.singles.left], [49, 1]);
  await ends(p, "singles", "1 day");
  await queued(p); await work(good);
  a = await account(p);
  assert.deepEqual([a.plan.left, a.singles], [49, null]);
  await ends(p, "plan", "-1 minute");
  assert.deepEqual([(await account(p)).plan, await balance(p)], [null, { available: 1, held: 0 }]);
  await buy(p, "starter");
  assert.deepEqual([(await account(p)).plan.left, await balance(p)], [20, { available: 21, held: 0 }], "the old plan's 49 do not come back");
  assert.deepEqual((await fn("api_credits", p)).items.filter((t) => t.type === "expire").map((t) => t.amount), [-49]);
});

test("bought while a plan runs: a new 30 days, and the unused ones move into it", async () => {
  const p = await person();
  await buy(p, "starter"); await ends(p, "plan", "3 days");
  await buy(p, "pro");
  const { plan } = await account(p);
  assert.deepEqual([plan.id, plan.left, days(plan)], ["pro", 70, 30]);
  // Paid just before the end, and we heard of it just after
  const { id } = (await fn("api_start_payment", p, "starter", randomUUID())).payment;
  await pool.query("update payments set created_at = now() - interval '10 minutes' where id = $1", [id]);
  await ends(p, "plan", "-1 minute");
  await Promise.all([1, 2, 3].map(() => fn("settle_payment", id, "paid")));
  assert.deepEqual([(await account(p)).plan.left, days((await account(p)).plan)], [90, 30]);
});

test("a failed report gives its credit back, also when its 30 days ended meanwhile", async () => {
  for (const [what, which, n] of [["starter", "plan", 20], ["single", "singles", 1]]) {
    const p = await person();
    await buy(p, what);
    await queued(p); await work({ status: "failed", error: "STATEMENT_UNREADABLE" });
    assert.deepEqual([(await account(p))[which].left, await balance(p)], [n, { available: n + 1, held: 0 }], "back where it was");
    await queued(p); await ends(p, which, "-1 minute");
    assert.deepEqual(await balance(p), { available: 1, held: 1 });
    await work({ status: "failed", error: "STATEMENT_UNREADABLE" });
    assert.deepEqual(await balance(p), { available: 2, held: 0 }, "not lost");
    await buy(p, what);
    await queued(p); await ends(p, which, "-1 minute"); await work(good);
    assert.deepEqual(await balance(p), { available: 2, held: 0 }, "a finished one is not given back");
  }
});

// The owner's page
const stats = (days = null) => fn("stats_web", days);
const wipe = () => admin.query("truncate numbers, told");

test("the owner's numbers stay when the report, and when the whole account is deleted", async () => {
  await wipe();
  const p = await person(9);
  for (const r of [(id) => ({ ...good(id), aiPaise: 150, selfFix: "claude" }), (id) => ({ ...good(id), status: "ready_suspicious", bank: "SBI" }),
    (id) => ({ ...good(id), status: "ready_check" }), { status: "failed", error: "STATEMENT_UNREADABLE", failedBank: "SBI", aiPaise: 50, selfFix: "failed" },
    { status: "needs_password", aiPaise: 7 }]) { await queued(p); await work(r); }
  const before = await stats(1);
  assert.deepEqual(before.reports, { made: 3, check: 1, suspicious: 1, failed: 1 }, "one waiting for its password is not counted yet");
  assert.deepEqual(before.reasons, [{ name: "STATEMENT_UNREADABLE", count: 1 }]);
  assert.deepEqual(before.banks, [{ name: "HDFC", made: 2, failed: 0 }, { name: "SBI", made: 1, failed: 1 }]);
  assert.deepEqual([before.claude.paise, before.claude.todayPaise, before.fixes], [207, 207, { claude: 1, saved: 0, failed: 1 }]);
  assert.deepEqual([before.people.signUps, before.days.length, before.days.at(-1).made, before.days.at(-1).failed], [1, 7, 3, 1]);
  await admin.query("delete from auth.users where id = $1", [p]);
  const after = await stats(1);
  for (const part of ["reports", "reasons", "banks", "claude", "fixes", "days"]) assert.deepEqual(after[part], before[part], part);
  assert.equal(after.people.signUps, 1);
  assert.ok(!JSON.stringify((await admin.query("select * from numbers")).rows).includes("Asha"), "no names in the numbers");
});

test("deleting a report does not give Claude's money of the day back", async () => {
  await wipe();
  const p = await person(9);
  const s = await queued(p); await work((id) => ({ ...good(id), aiPaise: 9000 }));
  await fn("api_delete_statement", p, s.id);
  const gone = await queued(p);
  const job = await fn("take_job");
  assert.equal(job.aiPaiseToday, 9000);
  await fn("api_delete_statement", p, gone.id);  // while it is being read
  assert.equal(await fn("finish_job", job.job, job.attempt, { ...good(gone.id), aiPaise: 500 }), false);
  await fn("claude_spent", 300);  // the worker stopped reading it
  await queued(p);
  const next = await fn("take_job");
  assert.equal(next.aiPaiseToday, 9800);
  await admin.query("update numbers set day = day - 1");
  await fn("finish_job", next.job, next.attempt, { status: "failed", error: "SERVICE_UNAVAILABLE", files: [] });
  await queued(p);
  assert.equal((await fn("take_job")).aiPaiseToday, 0, "a new day in India");
  assert.equal(await fn("finish_job", next.job, next.attempt, { ...good(next.report), aiPaise: 1 }), false);
  assert.equal((await stats()).claude.paise, 9800, "told twice: counted once");
});

test("strange answers of the report maker never stop a report, and are not counted as they are", async () => {
  await wipe();
  const p = await person(9);
  await queued(p);
  assert.equal((await work((id) => ({ ...good(id), selfFix: "<b>", bank: "B".repeat(500) }))).done, true);
  const s = await stats(1);
  assert.deepEqual(s.fixes, { claude: 0, saved: 0, failed: 0 });
  assert.equal(s.banks[0].name.length, 60);
});

test("sign-ins, visits, money and customers", async () => {
  await wipe();
  await admin.query("update profiles set last_seen_at = null");
  await admin.query("delete from payments");
  const [p, q] = [await person(0), await person(0)];
  const at = new Date(Date.now() - 60_000).toISOString();
  for (let i = 0; i < 3; i++) await fn("seen", p, at);
  await fn("seen", q, new Date(Date.now() - 9 * 86400_000).toISOString());  // stayed signed in
  let s = await stats(1);
  assert.deepEqual(s.people, { signUps: 2, signIns: 1, active: 2 });
  await fn("seen", p, new Date().toISOString());
  assert.equal((await stats(1)).people.signIns, 2);
  await buy(p, "starter"); await buy(p, "single"); await buy(q, "single");
  const old = await one("select id from payments where user_id = $1", [q]);
  await pool.query("update payments set settled_at = now() - interval '20 days' where id = $1", [old.id]);
  await fn("api_start_payment", q, "pro", randomUUID());  // never paid
  s = await stats(7);
  assert.deepEqual(s.money, { paise: 73800, plans: [{ plan: "starter", payments: 1, paise: 69900 }, { plan: "single", payments: 1, paise: 3900 }] });
  assert.equal((await stats(30)).money.paise, 77700);
  assert.equal((await stats()).money.paise, 77700);
  const mine = s.customers.find((c) => c.who === `${p}@example.com`);
  assert.deepEqual([mine.plan, mine.left, mine.reports, mine.paidPaise], ["starter", 21, 0, 73800]);
  assert.match(mine.lastAt, /Z$/);
  await later((await start(p)).id, "status = 'uploading'");
  for (const bad of [0, -1, 5000]) await refuses(stats(bad), "INVALID_INPUT");
});

test("the bot's numbers and the report maker's limit are kept as they were last told", async () => {
  await wipe();
  assert.equal(await fn("stats_bot", 7), null);
  assert.deepEqual([(await stats(1)).claude.limitPaise, (await stats(1)).workerAt], [null, null]);
  await fn("tell", "worker", JSON.stringify({ limitPaise: 10000 }));
  const made = (n) => ({ reports: { made: n } });
  await fn("tell", "bot", JSON.stringify({ customers: [{ who: "…4821" }], periods: { 1: made(1), 7: made(7), all: made(9) } }));
  await fn("tell", "bot", JSON.stringify({ customers: [{ who: "…4821" }], periods: { 1: made(2), 7: made(8), all: made(10) } }));
  const bot = await fn("stats_bot", 7);
  assert.deepEqual([bot.reports.made, bot.customers, (await fn("stats_bot", null)).reports.made], [8, [{ who: "…4821" }], 10]);
  assert.match(bot.at, /Z$/);
  assert.equal(await fn("stats_bot", 30), null);
  const s = await stats(1);
  assert.equal(s.claude.limitPaise, 10000);
  assert.match(s.workerAt, /Z$/);
  await refuses(fn("tell", "other", "{}"), "INVALID_INPUT");
  await refuses(fn("tell", "bot", JSON.stringify({ x: "y".repeat(600_000) })), "INVALID_INPUT");
});

test("visitors and signed-in browsers cannot read tables or call functions", async () => {
  const tables = (await admin.query("select tablename t, rowsecurity from pg_tables where schemaname = 'public'")).rows;
  const fns = (await admin.query("select oid::regprocedure::text f from pg_proc where pronamespace = 'public'::regnamespace")).rows;
  assert.ok(tables.length >= 8 && fns.length >= 20);
  assert.ok(tables.every((t) => t.rowsecurity));
  for (const role of ["anon", "authenticated"]) {
    for (const { t } of tables)
      assert.equal((await one("select has_table_privilege($1, $2, 'select, insert, update, delete') ok", [role, `public.${t}`])).ok, false, `${role} ${t}`);
    for (const { f } of fns)
      assert.equal((await one("select has_function_privilege($1, $2, 'execute') ok", [role, f])).ok, false, `${role} ${f}`);
  }
});

test("credit history cannot be changed", async () => {
  await assert.rejects(pool.query("update credit_transactions set amount = 99"), /permission denied/);
  await assert.rejects(pool.query("delete from credit_transactions"), /permission denied/);
});
