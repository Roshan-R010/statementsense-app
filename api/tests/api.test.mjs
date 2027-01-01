// The real API and the real database rules, with a small stand-in for Supabase's web addresses.
import assert from "node:assert/strict";
import { constants, generateKeyPairSync, privateDecrypt, randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { startDatabase } from "../../db/tests/start.mjs";
import { createApp } from "../src/app.ts";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SECRET = "sb_secret_test";
const env = { SUPABASE_URL: "https://project.example", SUPABASE_SECRET_KEY: SECRET,
  APP_URL: "https://app.example", RAZORPAY_KEY_ID: "rzp_live_1", RAZORPAY_KEY_SECRET: "rzp_secret", RESEND_API_KEY: "re_test", EMAIL_FROM: "StatementSense <hello@app.example>",
  WORKER_PUBLIC_KEY: keys.publicKey.export({ type: "spki", format: "der" }).toString("base64") };
const json = (body, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), { status });
let emails, emailDown, signedIn, database, pool, admin, stored, down, links, razorpayDown;

async function supabase(url, { method, headers, body }) {
  if (down) throw new TypeError("fetch failed");
  const { pathname, hostname } = new URL(url);
  if (hostname === "api.razorpay.com") return razorpay(pathname, method, headers, body);
  if (hostname === "api.resend.com") {
    assert.deepEqual([pathname, headers.authorization, headers.apikey], ["/emails", "Bearer re_test", undefined]);
    if (emailDown) return emailDown();
    emails.set(headers["idempotency-key"], JSON.parse(body));  // as Resend: one key, one email
    return json({ id: "1" });
  }
  assert.equal(headers.apikey, SECRET);
  assert.ok(!(headers.authorization ?? "").includes(SECRET), "the secret key never goes in Authorization");
  if (pathname === "/auth/v1/user") {
    const id = headers.authorization.replace("Bearer token-", "");
    return (await admin.query("select 1 from auth.users where id::text = $1", [id])).rowCount ? json({ id, email: `${id}@example.com`, ...signedIn }) : json({ msg: "bad jwt" }, 403);
  }
  if (pathname.startsWith("/rest/v1/rpc/")) {
    const args = Object.entries(JSON.parse(body));
    const sql = `select ${pathname.split("/").pop()}(${args.map(([k], i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    try {
      const { r } = (await pool.query(sql, args.map(([k, v]) => (["p_files", "p_passwords"].includes(k) ? JSON.stringify(v) : v)))).rows[0];
      return r === null || r === "" ? new Response(null, { status: 204 }) : json(r);
    } catch (e) { return json({ message: e.message, details: e.detail ?? null, code: e.code }, 400); }
  }
  if (method === "DELETE" && pathname.startsWith("/auth/v1/admin/users/")) {
    await admin.query("delete from auth.users where id = $1", [pathname.split("/").pop()]);
    return json({});
  }
  const path = decodeURIComponent(pathname.split("/files/")[1] ?? "");
  if (method === "POST" && pathname.startsWith("/storage/v1/object/upload/sign/files/")) return json({ url: `/object/upload/sign/files/${path}?token=t` });
  if (method === "POST" && pathname.startsWith("/storage/v1/object/sign/files/")) return json({ signedURL: `/object/sign/files/${path}?token=t` });
  if (method === "GET" && pathname.startsWith("/storage/v1/object/info/files/")) return stored.has(path) ? json({ size: stored.get(path) }) : json({ error: "not_found" }, 400);
  throw new Error(`unexpected ${method} ${pathname}`);
}
let made = 0;  // Razorpay never uses a link number twice
const nth = (n) => [...links.values()][n - 1];
function razorpay(pathname, method, headers, body) {
  if (razorpayDown) return json({ error: {} }, 502);
  assert.ok(["rzp_live_1", "rzp_test_1"].some((id) => headers.authorization === `Basic ${btoa(`${id}:rzp_secret`)}`));
  assert.ok(!("apikey" in headers), "Supabase's key never goes to Razorpay");
  if (method === "POST") {
    const asked = JSON.parse(body);
    if ([...links.values()].some((l) => l.asked.reference_id === asked.reference_id)) return json({ error: {} }, 400);  // as Razorpay does
    const n = ++made;
    const link = { id: `plink_${n}`, short_url: `https://rzp.example/${n}`, status: "created", amount: asked.amount, amount_paid: 0, asked };
    links.set(link.id, link);
    return json(link);
  }
  return json(links.get(pathname.split("/").pop()));
}
const app = createApp(supabase);

before(async () => { database = await startDatabase(); ({ pool, admin } = database); });
after(() => database?.stop());
beforeEach(() => { emails = new Map(); emailDown = null; signedIn = {}; stored = new Map(); links = new Map(); down = razorpayDown = false; });

async function person() {
  const id = randomUUID();
  await admin.query("insert into auth.users values ($1, $2, $3)", [id, `${id}@example.com`, { full_name: "Asha Example" }]);
  await pool.query("insert into credit_transactions (user_id, type, amount, op_key) values ($1, 'grant', 1, $2)", [id, `given:${id}`]);
  const me = { id, call: (method, path, body, more) => call(method, path, body, `Bearer token-${id}`, more) };
  me.workspace = (await me.call("POST", "/workspaces", { name: "Loans" })).body.id;
  return me;
}
async function call(method, path, body, authorization, more) {
  const r = await app.request(`/api${path}`, { method, headers: { ...(authorization && { authorization }), "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }, { ...env, ...more });
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
}
async function upload(p, size = 5000) {
  const started = await p.call("POST", "/reports", { files: [{ fileName: "october.pdf", sizeBytes: size }], workspaceId: p.workspace, requestKey: randomUUID() });
  assert.equal(started.status, 200);
  stored.set(new URL(started.body.uploadUrls[0]).pathname.split("/files/")[1], size);
  return started.body.report.id;
}
const set = (id, status, more = "") => pool.query(`update statements set status = $2${more} where id = $1`, [id, status]);

test("nothing works without signing in", async () => {
  for (const auth of [undefined, "Bearer nonsense", "Basic abc", `Bearer token-${randomUUID()}`]) {
    const r = await call("GET", "/account", undefined, auth);
    assert.deepEqual([r.status, r.body.code], [401, "NOT_SIGNED_IN"]);
  }
  assert.equal((await call("GET", "/payments")).status, 401);
});

test("a new account", async () => {
  const p = await person();
  const r = await p.call("GET", "/account");
  assert.deepEqual(r.body, { id: p.id, name: "Asha Example", email: `${p.id}@example.com`, credits: { available: 1, held: 0 }, plan: null, singles: null });
  assert.equal(r.headers.get("cache-control"), "no-store");
});

test("workspaces: add, rename, delete, and bad names", async () => {
  const p = await person();
  const made = (await p.call("POST", "/workspaces", { name: "  Business " })).body;
  assert.equal(made.name, "Business");
  assert.equal((await p.call("PATCH", `/workspaces/${made.id}`, { name: "Shop" })).body.name, "Shop");
  assert.deepEqual((await p.call("GET", "/workspaces")).body.map((w) => w.name).sort(), ["Loans", "Shop"]);
  for (const bad of [{ name: "   " }, { name: "x".repeat(61) }, {}, { name: 5 }, "not json", []])
    assert.equal((await p.call("POST", "/workspaces", bad)).body.code, "INVALID_INPUT");
  assert.equal((await p.call("DELETE", `/workspaces/${made.id}`)).status, 204);
  assert.equal((await p.call("GET", `/workspaces/${p.workspace}`)).body.name, "Loans");
});

test("upload: the file must really be there, and is queued once", async () => {
  const p = await person();
  const started = (await p.call("POST", "/reports", { files: [{ fileName: "a.pdf", sizeBytes: 9 }], workspaceId: null, requestKey: randomUUID() })).body;
  assert.deepEqual([started.report.status, started.report.workspaceName], ["uploading", "Workspace 1"]);
  assert.match(started.uploadUrls[0], /^https:\/\/project\.example\/storage\/v1\/object\/upload\/sign\/files\/.+\.pdf\?token=t$/);
  const done = () => p.call("POST", `/reports/${started.report.id}/uploaded`);
  assert.equal((await done()).body.code, "INVALID_INPUT");
  const path = new URL(started.uploadUrls[0]).pathname.split("/files/")[1];
  assert.equal((await done()).body.message, "a.pdf has not arrived. Upload it again.");
  stored.set(path, 21 * 1024 * 1024);
  assert.equal((await done()).body.code, "FILE_TOO_LARGE");
  stored.set(path, 9);
  assert.equal((await done()).body.status, "queued");
  assert.equal((await done()).body.status, "queued");
  assert.equal((await pool.query("select 1 from jobs where statement_id = $1", [started.report.id])).rowCount, 1);
  const refused = async (b) => (await p.call("POST", "/reports", { requestKey: randomUUID(), files: [b] })).body.code;
  await pool.query("insert into credit_transactions (user_id, type, amount, op_key) values ($1, 'grant', 9, $2)", [p.id, `test:${p.id}`]);
  assert.equal(await refused({ fileName: "a.csv", sizeBytes: 9 }), "FILE_TYPE_NOT_SUPPORTED");
  assert.equal(await refused({ fileName: "a.pdf", sizeBytes: 21 * 1024 * 1024 }), "FILE_TOO_LARGE");
  assert.equal(await refused({ fileName: "a.pdf", sizeBytes: 1.5 }), "INVALID_INPUT");
  // A second tab goes on beside the first, and replaces only its own unfinished upload
  const begin = async (more) => (await p.call("POST", "/reports", { files: [{ fileName: "b.pdf", sizeBytes: 9 }], workspaceId: null, ...more })).body;
  const left = randomUUID(), second = await begin({ requestKey: left }), other = await begin({ requestKey: randomUUID() });
  assert.equal((await begin({ requestKey: randomUUID(), replaces: 5 })).code, "INVALID_INPUT");
  assert.equal((await begin({ requestKey: randomUUID(), replaces: left })).report.status, "uploading");
  assert.equal((await p.call("GET", `/reports/${second.report.id}`)).body.code, "NOT_FOUND");
  assert.equal((await p.call("GET", `/reports/${other.report.id}`)).body.status, "uploading");
  await pool.query("update statements set status = 'reading' from workspaces w where w.id = workspace_id and w.owner_id = $1", [p.id]);
  while ((await begin({ requestKey: randomUUID() })).report) await pool.query("update statements set status = 'reading' from workspaces w where w.id = workspace_id and w.owner_id = $1", [p.id]);
  assert.equal(await refused({ fileName: "a.pdf", sizeBytes: 9 }), "REPORT_IN_PROGRESS");
});

test("a password is sealed: only the worker's key opens it", async () => {
  const p = await person();
  const id = await upload(p);
  assert.equal((await p.call("POST", `/reports/${id}/password`, { fileId: randomUUID(), password: "x" })).body.code, "INVALID_INPUT");
  const fileId = (await p.call("GET", `/reports/${id}`)).body.files[0].id;
  await pool.query("update statement_files set state = 'wrong_password' where id = $1", [fileId]);
  await set(id, "needs_password", ", error_code = 'WRONG_PASSWORD'");
  const before = (await p.call("GET", `/reports/${id}`)).body;
  assert.deepEqual([before.error.code, before.error.retryable], ["WRONG_PASSWORD", true]);
  const r = await p.call("POST", `/reports/${id}/password`, { fileId, password: "pässword 1" });
  assert.deepEqual([r.body.status, r.body.error], ["queued", null]);
  const { sealed } = (await pool.query("select sealed from sealed_passwords where file_id = $1", [fileId])).rows[0];
  assert.equal(privateDecrypt({ key: keys.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(sealed, "base64")).toString(), "pässword 1");
});

test("passwords sent with the files are sealed too, and bad ones refused", async () => {
  const p = await person();
  const { report, uploadUrls } = (await p.call("POST", "/reports", { files: [{ fileName: "a.pdf", sizeBytes: 9 }, { fileName: "b.pdf", sizeBytes: 9 }], workspaceId: null, requestKey: randomUUID() })).body;
  for (const url of uploadUrls) stored.set(new URL(url).pathname.split("/files/")[1], 9);
  const arrived = (body) => p.call("POST", `/reports/${report.id}/uploaded`, body);
  const fileId = report.files[1].id;
  for (const passwords of ["x", [null], [{ fileId }], [{ fileId, password: "" }], [{ fileId, password: "x".repeat(129) }], [{ fileId: randomUUID(), password: "x" }], Array(7).fill({ fileId, password: "x" })])
    assert.match((await arrived({ passwords })).body.code, /^(INVALID_INPUT|NOT_FOUND)$/);
  assert.equal((await p.call("GET", `/reports/${report.id}`)).body.status, "uploading");
  assert.equal((await arrived({ passwords: [{ fileId, password: "pässword 1" }] })).body.status, "queued");
  const { rows } = await pool.query("select file_id, sealed from sealed_passwords where file_id = any($1)", [report.files.map((f) => f.id)]);
  assert.deepEqual(rows.map((x) => x.file_id), [fileId]);
  assert.equal(privateDecrypt({ key: keys.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(rows[0].sealed, "base64")).toString(), "pässword 1");
});

const finished = { status: "ready_check", bank: "HDFC Bank", holder: "Asha / Traders", accountEnds: ["4821"], entryCount: 3, moneyIn: 500, moneyOut: 200,
  months: [], problem: null, message: "ok", report: { title: "Asha / Traders", overview: {}, cashflow: [], loansAndReturns: {}, parties: {}, checks: [] } };
async function finish(id) {
  const job = (await pool.query("update jobs set status = 'running', attempts = 1 where statement_id = $1 returning id", [id])).rows[0].id;
  await pool.query("select finish_job($1, 1, $2)", [job, { ...finished, reportPath: `${id}.pdf` }]);
}
test("a report: made with the statement, charged, shown, downloaded, removed", async () => {
  const p = await person();
  const id = await upload(p);
  assert.equal((await p.call("GET", `/reports/${id}/page`)).body.code, "NOT_FOUND");
  await p.call("POST", `/reports/${id}/uploaded`);
  assert.deepEqual((await p.call("GET", "/account")).body.credits, { available: 0, held: 1 });
  const second = await p.call("POST", "/reports", { files: [{ fileName: "b.pdf", sizeBytes: 9 }], workspaceId: null, requestKey: randomUUID() });
  assert.deepEqual([second.status, second.body.code], [402, "INSUFFICIENT_CREDITS"]);
  await finish(id);
  const third = await p.call("POST", "/reports", { files: [{ fileName: "b.pdf", sizeBytes: 9 }], requestKey: randomUUID() });
  assert.deepEqual([third.status, third.body.code], [402, "INSUFFICIENT_CREDITS"]);
  const report = (await p.call("GET", `/reports/${id}/page`)).body;
  assert.deepEqual([report.title, report.report.status, report.report.error, report.report.workspaceName], ["Asha / Traders", "ready_check", null, "Loans"]);
  assert.match((await p.call("GET", `/reports/${id}/pdf`)).body.url, /\?token=t&download=Asha%20_%20Traders%20report\.pdf$/);
  assert.deepEqual((await p.call("GET", "/account")).body.credits, { available: 0, held: 0 });
  assert.deepEqual((await p.call("GET", "/credits")).body.items.map((t) => t.type).sort(), ["charge", "grant", "hold"]);
  await pool.query("update statements set report_removed_at = now() where id = $1", [id]);
  assert.equal((await p.call("GET", `/reports/${id}`)).body.status, "removed");
  assert.equal((await p.call("GET", `/reports/${id}/pdf`)).body.code, "NOT_FOUND");
  assert.equal((await p.call("DELETE", `/reports/${id}`)).status, 204);
});

test("buying a plan: added once, only when Razorpay says paid", async () => {
  const p = await person();
  const buy = (plan, requestKey = randomUUID()) => p.call("POST", "/payments", { plan, requestKey });
  for (const bad of [undefined, 1, "essential", ["pro"], "constructor"]) assert.equal((await buy(bad)).body.code, "INVALID_INPUT");
  const key = randomUUID();
  razorpayDown = true;
  assert.equal((await buy("starter", key)).body.code, "SERVICE_UNAVAILABLE");
  assert.deepEqual((await p.call("GET", "/payments")).body.items, [], "never started, so not shown");
  razorpayDown = false;
  const { payment, checkoutUrl } = (await buy("starter", key)).body;
  assert.deepEqual([payment.amountPaise, payment.status, (await buy("starter", key)).body.checkoutUrl, links.size], [69900, "pending", checkoutUrl, 1]);
  const link = nth(1);
  assert.deepEqual([link.asked.amount, link.asked.description, link.asked.callback_url], [69900, "StatementSense: 20 reports for 30 days", `https://app.example/billing?payment=${payment.id}`]);
  assert.equal((await p.call("GET", `/payments/${payment.id}`)).body.status, "pending");
  razorpayDown = true;
  assert.equal((await p.call("GET", "/account")).body.credits.available, 1, "Razorpay down keeps nobody out");
  razorpayDown = false;
  Object.assign(link, { status: "paid", amount_paid: 69900 });
  assert.equal((await p.call("GET", "/account")).body.credits.available, 21, "found without coming back to the billing page");
  assert.equal((await p.call("GET", `/payments/${payment.id}`)).body.status, "paid");
  const { credits, plan } = (await p.call("GET", "/account")).body;
  assert.deepEqual([credits.available, plan.id, plan.left], [21, "starter", 20]);
  const b = await person();
  assert.equal((await b.call("GET", `/payments/${payment.id}`)).body.code, "NOT_FOUND");
  const old = (await buy("single")).body.payment.id;
  nth(2).status = "expired";
  assert.equal((await p.call("GET", `/payments/${old}`)).body.status, "cancelled");
});

test("several single reports in one payment", async () => {
  const p = await person();
  const buy = (plan, count, requestKey = randomUUID()) => p.call("POST", "/payments", { plan, count, requestKey });
  const before = links.size, key = randomUUID();
  for (const bad of [0, -1, 1.5, 1001, "5", [5], true, 1e99]) assert.equal((await buy("single", bad)).body.code, "INVALID_INPUT", String(bad));
  assert.equal((await buy("starter", 2)).body.code, "INVALID_INPUT");
  assert.equal(links.size, before, "nothing was started");
  const { payment } = (await buy("single", 5, key)).body;
  assert.equal((await buy("single", 5, key)).body.payment.id, payment.id);
  const link = nth(before + 1);
  assert.deepEqual([payment.credits, payment.amountPaise, link.asked.amount, link.asked.description, links.size], [5, 19500, 19500, "StatementSense: 5 reports for 30 days", before + 1]);
  Object.assign(link, { status: "paid", amount_paid: 3900 });
  assert.equal((await p.call("GET", "/account")).body.credits.available, 1, "less was paid than asked");
  link.amount_paid = 19500;
  const { credits, singles } = (await p.call("GET", "/account")).body;
  assert.deepEqual([credits.available, singles.left], [6, 5]);
});

test("deleting an account", async () => {
  const p = await person();
  assert.equal((await p.call("DELETE", "/account")).status, 204);
  assert.equal((await p.call("GET", "/account")).status, 401);
});

test("retry only what can work", async () => {
  const p = await person();
  const id = await upload(p);
  await set(id, "failed", ", error_code = 'FORMAT_NOT_SUPPORTED'");
  assert.equal((await p.call("POST", `/reports/${id}/retry`)).body.code, "INVALID_INPUT");
  await set(id, "failed", ", error_code = 'SERVICE_UNAVAILABLE'");
  assert.equal((await p.call("POST", `/reports/${id}/retry`)).body.status, "queued");
});

test("long lists come in pages, each item once", async () => {
  const p = await person();
  await pool.query("insert into statements (workspace_id) select $1 from generate_series(1, 120)", [p.workspace]);
  const seen = [];
  let next = "";
  do {
    const { body } = await p.call("GET", `/workspaces/${p.workspace}/reports?cursor=${next}`);
    seen.push(...body.items.map((s) => s.id)); next = body.nextCursor;
  } while (next);
  assert.deepEqual([seen.length, new Set(seen).size], [120, 120]);
  assert.equal((await p.call("GET", `/workspaces/${p.workspace}/reports?cursor=abc`)).body.code, "INVALID_INPUT");
});

test("user B gets NOT_FOUND for everything user A owns", async () => {
  const [a, b] = [await person(), await person()];
  const s = await upload(a);
  await a.call("POST", `/reports/${s}/uploaded`);
  await finish(s);
  const w = a.workspace;
  for (const [method, path, body] of [
    ["GET", `/workspaces/${w}`], ["PATCH", `/workspaces/${w}`, { name: "mine" }], ["DELETE", `/workspaces/${w}`], ["GET", `/workspaces/${w}/reports`],
    ["POST", "/reports", { files: [{ fileName: "a.pdf", sizeBytes: 9 }], workspaceId: w, requestKey: randomUUID() }], ["GET", `/reports/${s}`],
    ["POST", `/reports/${s}/uploaded`], ["POST", `/reports/${s}/password`, { fileId: randomUUID(), password: "x" }], ["POST", `/reports/${s}/retry`],
    ["DELETE", `/reports/${s}`], ["GET", `/reports/${s}/page`], ["GET", `/reports/${s}/pdf`], ["GET", "/reports/not-an-id"]]) {
    const got = await b.call(method, path, body);
    assert.deepEqual([got.status, got.body?.code], [404, "NOT_FOUND"], `${method} ${path}`);
  }
  assert.equal((await a.call("GET", `/reports/${s}`)).body.status, "ready_check", "and nothing of A's changed");
});

test("when Supabase is down the message is safe", async () => {
  const p = await person();
  down = true;
  const r = await p.call("GET", "/account");
  assert.deepEqual([r.status, r.body.code, r.body.retryable], [503, "SERVICE_UNAVAILABLE", true]);
  assert.ok(!JSON.stringify(r.body).includes("project.example"));
});

test("ten clicks on Pay: one payment, one link, and the credits once", async () => {
  const p = await person();
  const requestKey = randomUUID();
  const got = await Promise.all(Array.from({ length: 10 }, () => p.call("POST", "/payments", { plan: "single", requestKey })));
  const good = got.filter((g) => g.status === 200);
  assert.ok(good.length >= 1 && got.every((g) => g.status === 200 || g.body.code === "SERVICE_UNAVAILABLE"));
  assert.deepEqual([new Set(good.map((g) => g.body.checkoutUrl)).size, links.size], [1, 1]);
  const again = await p.call("POST", "/payments", { plan: "business", requestKey });
  assert.equal(again.body.payment.credits, 1, "the same click cannot become a bigger order");
  Object.assign(nth(1), { status: "paid", amount_paid: 3900 });
  await Promise.all(Array.from({ length: 10 }, (_, i) => p.call("GET", i % 2 ? "/account" : `/payments/${again.body.payment.id}`)));
  assert.equal((await p.call("GET", "/account")).body.credits.available, 2);
});

test("test keys sell nothing on the internet: everyone knows Razorpay's test card", async () => {
  const p = await person();
  const buy = (more) => p.call("POST", "/payments", { plan: "single", requestKey: randomUUID() }, { RAZORPAY_KEY_ID: "rzp_test_1", ...more });
  const refused = await buy();
  assert.deepEqual([refused.status, refused.body.message], [503, "Buying credits is not available yet."]);
  assert.equal(links.size, 0);
  assert.deepEqual((await p.call("GET", "/payments")).body.items, []);
  for (const no of ["https://localhost.example", "http://127.0.0.1.example", "", "not an address"]) assert.equal((await buy({ APP_URL: no })).status, 503, no);
  for (const own of ["http://localhost:5180", "http://127.0.0.1:5180"]) assert.equal((await buy({ APP_URL: own })).status, 200, own);
});
test("cheating on payments", async () => {
  const p = await person();
  const buy = async () => (await p.call("POST", "/payments", { plan: "business", requestKey: randomUUID(), amountPaise: 1, credits: 5000, status: "paid" })).body.payment;
  const a = await buy();
  assert.deepEqual([a.amountPaise, a.credits, a.status], [249900, 100, "pending"], "a price or status sent by the browser is ignored");
  await p.call("GET", `/payments/${a.id}?razorpay_payment_link_status=paid&razorpay_payment_id=pay_fake`);
  assert.equal((await p.call("GET", "/account")).body.credits.available, 1, "coming back with a made-up address adds nothing");
  Object.assign(nth(1), { status: "paid", amount_paid: 100 });
  assert.equal((await p.call("GET", `/payments/${a.id}`)).body.status, "pending", "paid too little");
  for (let i = 0; i < 19; i++) await buy();
  assert.equal((await p.call("POST", "/payments", { plan: "single", requestKey: randomUUID() })).body.code, "RATE_LIMITED");
});

test("the same upload click ten times, through the API", async () => {
  const p = await person();
  const send = { files: [{ fileName: "a.pdf", sizeBytes: 9 }], workspaceId: null, requestKey: randomUUID() };
  const got = await Promise.all(Array.from({ length: 10 }, () => p.call("POST", "/reports", send)));
  assert.deepEqual([...new Set(got.map((g) => g.body.report.id))].length, 1);
  const { report: statement, uploadUrls: [uploadUrl] } = got[0].body;
  stored.set(new URL(uploadUrl).pathname.split("/files/")[1], 9);
  assert.equal((await p.call("POST", "/reports", send)).body.uploadUrls[0], null, "already there");
  const told = await Promise.all(Array.from({ length: 10 }, () => p.call("POST", `/reports/${statement.id}/uploaded`)));
  assert.ok(told.every((t) => t.body.status === "queued"));
  assert.deepEqual((await p.call("GET", "/account")).body.credits, { available: 0, held: 1 });
});

test("strange input is refused, and never reaches the database as commands", async () => {
  const p = await person();
  const name = (n) => p.call("POST", "/workspaces", { name: n });
  for (const bad of ["a\u0000b", "a\nb", "\ud800", null, {}, ["x"], 5, true]) assert.equal((await name(bad)).body.code, "INVALID_INPUT", JSON.stringify(bad));
  const evil = "'); drop table workspaces; --";
  for (const fine of [evil, "<script>alert(1)</script>", "கடன் ऋण 💰"]) assert.equal((await name(fine)).body.name, fine);
  const start = (more) => p.call("POST", "/reports", { workspaceId: null, requestKey: randomUUID(), files: [{ fileName: "a.pdf", sizeBytes: 9, ...more }], ...more });
  for (const bad of [{ fileName: "a\u0000.pdf" }, { fileName: `${"a".repeat(260)}.pdf` }, { sizeBytes: -1 }, { sizeBytes: 0 }, { sizeBytes: "9" }, { sizeBytes: 1e999 },
    { files: [] }, { files: "a.pdf" }, { files: [null] }, { files: Array(7).fill({ fileName: "a.pdf", sizeBytes: 9 }) }, { requestKey: undefined }, { requestKey: "short" }, { requestKey: "a' or 1=1 --" }]) assert.equal((await start(bad)).body.code, "INVALID_INPUT", JSON.stringify(bad));
  for (const bad of ["x", 5, {}, "' or 1=1"]) assert.equal((await start({ workspaceId: bad })).body.code, "NOT_FOUND");
  const { uploadUrls: [uploadUrl], report: statement } = (await start({ fileName: "../../../other/person.pdf" })).body;
  assert.match(new URL(uploadUrl).pathname, new RegExp(`/files/${p.id}/statements/${statement.id}-1\\.pdf$`), "the file's name never decides where it is stored");
  assert.equal((await start({ fileName: "bill.pdf.exe" })).body.code, "FILE_TYPE_NOT_SUPPORTED");
  assert.equal((await p.call("POST", "/workspaces", JSON.stringify({ name: "x", more: "y".repeat(30_000) }))).status, 400);
  assert.equal((await p.call("GET", "/nothing")).status, 404);
  assert.ok((await p.call("GET", "/workspaces")).body.length >= 4);
});
test("too many requests a minute from one address: refused before anything is asked of Supabase", async () => {
  const asked = [], quiet = createApp(async () => assert.fail("Supabase was asked"));
  const LIMITER = { limit: async ({ key }) => { asked.push(key); return { success: false }; } };
  const r = await quiet.request("/api/account", { headers: { "cf-connecting-ip": "203.0.113.7", authorization: "Bearer x" } }, { LIMITER });
  const { code, message } = await r.json();
  assert.deepEqual([r.status, code, message, asked], [429, "RATE_LIMITED", "Too many requests. Wait a minute and try again.", ["203.0.113.7"]]);
});
test("too many requests from one account, whatever addresses they come from", async () => {
  const p = await person();
  const LIMITER = { limit: async ({ key }) => ({ success: key !== `user:${p.id}` }) };
  const r = await createApp(supabase).request("/api/account", { headers: { "cf-connecting-ip": "203.0.113.7", authorization: `Bearer token-${p.id}` } }, { ...env, LIMITER });
  assert.deepEqual([r.status, (await r.json()).code], [429, "RATE_LIMITED"]);
});

const ago = (ms) => new Date(Date.now() - ms).toISOString();
test("one email for each sign-in: a welcome first, then a notice", async () => {
  const p = await person();
  signedIn = { created_at: ago(2000), last_sign_in_at: ago(1000) };
  for (let i = 0; i < 3; i++) assert.equal((await p.call("GET", "/account")).status, 200);
  signedIn = { created_at: ago(9e8), last_sign_in_at: ago(36e5) };
  await p.call("GET", "/account");
  assert.equal(emails.size, 1, "a sign-in of an hour ago gets none");
  signedIn.last_sign_in_at = ago(500);
  await p.call("GET", "/account"); await p.call("GET", "/workspaces");
  const [welcome, notice, ...more] = [...emails.values()];
  assert.deepEqual([welcome.subject, notice.subject, more.length], ["Welcome to StatementSense", "New sign-in to StatementSense", 0]);
  assert.deepEqual([notice.to, notice.from], [[`${p.id}@example.com`], "StatementSense <hello@app.example>"]);
  assert.match(notice.text, /India time[\s\S]*https:\/\/app\.example/);
});
test("no email possible: signing in still works", async () => {
  const p = await person();
  signedIn = { created_at: ago(2000), last_sign_in_at: ago(1000) };
  for (emailDown of [() => json({ message: "no" }, 403), () => { throw new TypeError("fetch failed"); }])
    assert.equal((await p.call("GET", "/account")).status, 200);
});

// The owner's page. What must never happen: anyone else learning that it exists
test("only the owner sees the numbers; everyone else gets the same answer as for an address that does not exist", async () => {
  const owner = await person(), other = await person();
  const on = { ADMIN_USER_ID: owner.id };
  const nowhere = await other.call("GET", "/nothing-here", undefined, on);
  assert.equal(nowhere.status, 404);
  for (const path of ["/stats/web", "/stats/bot", "/stats/web?days=7", "/stats/web?days=x", "/stats/other"]) {
    const r = await other.call("GET", path, undefined, on);
    assert.deepEqual([r.status, r.body], [nowhere.status, nowhere.body], path);
    for (const auth of [undefined, "Bearer nonsense", `Bearer ${owner.id}`, `Bearer token-${randomUUID()}`])
      assert.equal((await call("GET", path, undefined, auth, on)).status, 401, path);
  }
  // Saying that one is the owner does not help
  signedIn = { email: `${owner.id}@example.com`, user_metadata: { role: "admin", sub: owner.id }, role: "service_role" };
  for (const path of ["/stats/web", `/stats/web?user=${owner.id}&ADMIN_USER_ID=${other.id}`])
    assert.equal((await other.call("GET", path, undefined, on)).status, 404);
  signedIn = {};
  for (const off of [{}, { ADMIN_USER_ID: "" }, { ADMIN_USER_ID: " " }]) assert.equal((await owner.call("GET", "/stats/web", undefined, off)).status, 404, "no owner set: nobody");
  for (const method of ["POST", "DELETE", "PATCH"]) assert.equal((await owner.call(method, "/stats/web", method === "DELETE" ? undefined : {}, on)).status, 404);

  const mine = await owner.call("GET", "/stats/web?days=7", undefined, on);
  assert.equal(mine.status, 200);
  assert.equal(mine.headers.get("cache-control"), "no-store");
  assert.ok(mine.body.stats.customers.some((c) => c.who === `${other.id}@example.com`));
  for (const days of ["", "1", "7", "30"]) assert.equal((await owner.call("GET", `/stats/web?days=${days}`, undefined, on)).status, 200);
  for (const days of ["0", "-1", "2", "7.5", "x", "99999999999"]) assert.equal((await owner.call("GET", `/stats/web?days=${days}`, undefined, on)).body.code, "INVALID_INPUT");
  assert.deepEqual((await owner.call("GET", "/stats/bot", undefined, on)).body, { stats: null });
});

test("opening the website counts as a visit, and nothing goes wrong when it cannot be counted", async () => {
  const owner = await person(), on = { ADMIN_USER_ID: owner.id };
  const people = async () => (await owner.call("GET", "/stats/web?days=1", undefined, on)).body.stats.people;
  const before = await people(), p = await person();
  signedIn = { last_sign_in_at: new Date().toISOString(), created_at: new Date().toISOString() };
  for (let i = 0; i < 3; i++) await p.call("GET", "/account");
  const after = await people();
  assert.deepEqual([after.active - before.active, after.signIns - before.signIns], [1, 1]);
  await admin.query("alter function seen(uuid, timestamptz) rename to seen_away");
  try { assert.equal((await p.call("GET", "/account")).status, 200); } finally { await admin.query("alter function seen_away(uuid, timestamptz) rename to seen"); }
});
