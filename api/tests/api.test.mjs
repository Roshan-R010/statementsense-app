// The real API and the real database rules, with a small stand-in for Supabase's web addresses.
import assert from "node:assert/strict";
import { constants, generateKeyPairSync, privateDecrypt, randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { startDatabase } from "../../db/tests/start.mjs";
import { createApp } from "../src/app.ts";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const SECRET = "sb_secret_test";
const env = { SUPABASE_URL: "https://project.example", SUPABASE_SECRET_KEY: SECRET,
  APP_URL: "https://app.example", RAZORPAY_KEY_ID: "rzp_test_1", RAZORPAY_KEY_SECRET: "rzp_secret",
  WORKER_PUBLIC_KEY: keys.publicKey.export({ type: "spki", format: "der" }).toString("base64") };
const json = (body, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), { status });
let database, pool, admin, stored, down, links, razorpayDown;

async function supabase(url, { method, headers, body }) {
  if (down) throw new TypeError("fetch failed");
  const { pathname, hostname } = new URL(url);
  if (hostname === "api.razorpay.com") return razorpay(pathname, method, headers, body);
  assert.equal(headers.apikey, SECRET);
  assert.ok(!(headers.authorization ?? "").includes(SECRET), "the secret key never goes in Authorization");
  if (pathname === "/auth/v1/user") {
    const id = headers.authorization.replace("Bearer token-", "");
    return (await admin.query("select 1 from auth.users where id::text = $1", [id])).rowCount ? json({ id }) : json({ msg: "bad jwt" }, 403);
  }
  if (pathname.startsWith("/rest/v1/rpc/")) {
    const args = Object.entries(JSON.parse(body));
    const sql = `select ${pathname.split("/").pop()}(${args.map(([k], i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    try {
      const { r } = (await pool.query(sql, args.map(([, v]) => v))).rows[0];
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
function razorpay(pathname, method, headers, body) {
  if (razorpayDown) return json({ error: {} }, 502);
  assert.equal(headers.authorization, `Basic ${btoa("rzp_test_1:rzp_secret")}`);
  assert.ok(!("apikey" in headers), "Supabase's key never goes to Razorpay");
  if (method === "POST") {
    const asked = JSON.parse(body);
    const link = { id: `plink_${links.size + 1}`, short_url: `https://rzp.example/${links.size + 1}`, status: "created", amount: asked.amount, amount_paid: 0, asked };
    links.set(link.id, link);
    return json(link);
  }
  return json(links.get(pathname.split("/").pop()));
}
const app = createApp(supabase);

before(async () => { database = await startDatabase(); ({ pool, admin } = database); });
after(() => database?.stop());
beforeEach(() => { stored = new Map(); links = new Map(); down = razorpayDown = false; });

async function person() {
  const id = randomUUID();
  await admin.query("insert into auth.users values ($1, $2, $3)", [id, `${id}@example.com`, { full_name: "Asha Example" }]);
  const me = { id, call: (method, path, body) => call(method, path, body, `Bearer token-${id}`) };
  me.workspace = (await me.call("POST", "/workspaces", { name: "Loans" })).body.id;
  return me;
}
async function call(method, path, body, authorization) {
  const r = await app.request(`/api${path}`, { method, headers: { ...(authorization && { authorization }), "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }, env);
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : null };
}
async function upload(p, size = 5000) {
  const started = await p.call("POST", "/statements", { fileName: "october.pdf", sizeBytes: size, workspaceId: p.workspace });
  assert.equal(started.status, 200);
  stored.set(new URL(started.body.uploadUrl).pathname.split("/files/")[1], size);
  return started.body.statement.id;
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
  assert.deepEqual(r.body, { id: p.id, name: "Asha Example", email: `${p.id}@example.com`, credits: { available: 1, held: 0 }, creditPricePaise: 5000 });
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
  const started = (await p.call("POST", "/statements", { fileName: "a.pdf", sizeBytes: 9, workspaceId: null })).body;
  assert.deepEqual([started.statement.status, started.statement.workspaceName], ["uploading", "Workspace 1"]);
  assert.match(started.uploadUrl, /^https:\/\/project\.example\/storage\/v1\/object\/upload\/sign\/files\/.+\.pdf\?token=t$/);
  const done = () => p.call("POST", `/statements/${started.statement.id}/uploaded`);
  assert.equal((await done()).body.code, "INVALID_INPUT");
  const path = new URL(started.uploadUrl).pathname.split("/files/")[1];
  stored.set(path, 21 * 1024 * 1024);
  assert.equal((await done()).body.code, "FILE_TOO_LARGE");
  stored.set(path, 9);
  assert.equal((await done()).body.status, "queued");
  assert.equal((await done()).body.status, "queued");
  assert.equal((await pool.query("select 1 from jobs where statement_id = $1", [started.statement.id])).rowCount, 1);
  const refused = async (b) => (await p.call("POST", "/statements", b)).body.code;
  await pool.query("insert into credit_transactions (user_id, type, amount, op_key) values ($1, 'grant', 1, $2)", [p.id, `test:${p.id}`]);
  assert.equal(await refused({ fileName: "a.csv", sizeBytes: 9 }), "FILE_TYPE_NOT_SUPPORTED");
  assert.equal(await refused({ fileName: "a.pdf", sizeBytes: 21 * 1024 * 1024 }), "FILE_TOO_LARGE");
  assert.equal(await refused({ fileName: "a.pdf", sizeBytes: 1.5 }), "INVALID_INPUT");
});

test("a password is sealed: only the worker's key opens it", async () => {
  const p = await person();
  const id = await upload(p);
  assert.equal((await p.call("POST", `/statements/${id}/password`, { password: "x" })).body.code, "INVALID_INPUT");
  await set(id, "needs_password", ", error_code = 'WRONG_PASSWORD'");
  const before = (await p.call("GET", `/statements/${id}`)).body;
  assert.deepEqual([before.error.code, before.error.retryable], ["WRONG_PASSWORD", true]);
  const r = await p.call("POST", `/statements/${id}/password`, { password: "pässword 1" });
  assert.deepEqual([r.body.status, r.body.error], ["queued", null]);
  const { sealed } = (await pool.query("select sealed from sealed_passwords where statement_id = $1", [id])).rows[0];
  assert.equal(privateDecrypt({ key: keys.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(sealed, "base64")).toString(), "pässword 1");
});

const finished = { status: "ready_check", bank: "HDFC Bank", holder: "Asha / Traders", accountEnd: "4821", entryCount: 3, moneyIn: 500, moneyOut: 200,
  months: [], problem: null, message: "ok", report: { title: "Asha / Traders", overview: {}, cashflow: [], loansAndReturns: {}, parties: {}, checks: [] } };
async function finish(id) {
  const job = (await pool.query("update jobs set status = 'running', attempts = 1 where statement_id = $1 returning id", [id])).rows[0].id;
  await pool.query("select finish_job($1, 1, $2)", [job, { ...finished, reportPath: `${id}.pdf` }]);
}
test("a report: made with the statement, charged, shown, downloaded, removed", async () => {
  const p = await person();
  const id = await upload(p);
  assert.equal((await p.call("GET", `/statements/${id}/report`)).body.code, "NOT_FOUND");
  await p.call("POST", `/statements/${id}/uploaded`);
  assert.deepEqual((await p.call("GET", "/account")).body.credits, { available: 0, held: 1 });
  const second = await p.call("POST", "/statements", { fileName: "b.pdf", sizeBytes: 9, workspaceId: null });
  assert.deepEqual([second.status, second.body.code], [402, "INSUFFICIENT_CREDITS"]);
  await finish(id);
  const report = (await p.call("GET", `/statements/${id}/report`)).body;
  assert.deepEqual([report.title, report.statement.status, report.statement.error, report.statement.workspaceName], ["Asha / Traders", "ready_check", null, "Loans"]);
  assert.match((await p.call("GET", `/statements/${id}/report/file`)).body.url, /\?token=t&download=Asha%20_%20Traders%20report\.pdf$/);
  assert.deepEqual((await p.call("GET", "/account")).body.credits, { available: 0, held: 0 });
  assert.deepEqual((await p.call("GET", "/credits")).body.items.map((t) => t.type).sort(), ["charge", "grant", "hold"]);
  await pool.query("update statements set report_removed_at = now() where id = $1", [id]);
  assert.equal((await p.call("GET", `/statements/${id}`)).body.status, "removed");
  assert.equal((await p.call("GET", `/statements/${id}/report/file`)).body.code, "NOT_FOUND");
  assert.equal((await p.call("DELETE", `/statements/${id}`)).status, 204);
});

test("buying credits: Rs 50 each, added once, only when Razorpay says paid", async () => {
  const p = await person();
  const buy = (credits, requestKey = randomUUID()) => p.call("POST", "/payments", { credits, requestKey });
  for (const bad of [0, 101, 1.5, "2"]) assert.equal((await buy(bad)).body.code, "INVALID_INPUT");
  const key = randomUUID();
  razorpayDown = true;
  assert.equal((await buy(2, key)).body.code, "SERVICE_UNAVAILABLE");
  assert.deepEqual((await p.call("GET", "/payments")).body.items, [], "never started, so not shown");
  razorpayDown = false;
  const { payment, checkoutUrl } = (await buy(2, key)).body;
  assert.deepEqual([payment.amountPaise, payment.status, (await buy(2, key)).body.checkoutUrl, links.size], [10000, "pending", checkoutUrl, 1]);
  const link = links.get("plink_1");
  assert.deepEqual([link.asked.amount, link.asked.callback_url], [10000, `https://app.example/billing?payment=${payment.id}`]);
  assert.equal((await p.call("GET", `/payments/${payment.id}`)).body.status, "pending");
  razorpayDown = true;
  assert.equal((await p.call("GET", "/account")).body.credits.available, 1, "Razorpay down keeps nobody out");
  razorpayDown = false;
  Object.assign(link, { status: "paid", amount_paid: 10000 });
  assert.equal((await p.call("GET", "/account")).body.credits.available, 3, "found without coming back to the billing page");
  assert.equal((await p.call("GET", `/payments/${payment.id}`)).body.status, "paid");
  assert.equal((await p.call("GET", "/account")).body.credits.available, 3);
  const b = await person();
  assert.equal((await b.call("GET", `/payments/${payment.id}`)).body.code, "NOT_FOUND");
  const old = (await buy(1)).body.payment.id;
  links.get("plink_2").status = "expired";
  assert.equal((await p.call("GET", `/payments/${old}`)).body.status, "cancelled");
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
  assert.equal((await p.call("POST", `/statements/${id}/retry`)).body.code, "INVALID_INPUT");
  await set(id, "failed", ", error_code = 'SERVICE_UNAVAILABLE'");
  assert.equal((await p.call("POST", `/statements/${id}/retry`)).body.status, "queued");
});

test("long lists come in pages, each item once", async () => {
  const p = await person();
  await pool.query("insert into statements (workspace_id, file_name, size_bytes) select $1, 'f.pdf', 1 from generate_series(1, 120)", [p.workspace]);
  const seen = [];
  let next = "";
  do {
    const { body } = await p.call("GET", `/workspaces/${p.workspace}/statements?cursor=${next}`);
    seen.push(...body.items.map((s) => s.id)); next = body.nextCursor;
  } while (next);
  assert.deepEqual([seen.length, new Set(seen).size], [120, 120]);
  assert.equal((await p.call("GET", `/workspaces/${p.workspace}/statements?cursor=abc`)).body.code, "INVALID_INPUT");
});

test("user B gets NOT_FOUND for everything user A owns", async () => {
  const [a, b] = [await person(), await person()];
  const s = await upload(a);
  await a.call("POST", `/statements/${s}/uploaded`);
  await finish(s);
  const w = a.workspace;
  for (const [method, path, body] of [
    ["GET", `/workspaces/${w}`], ["PATCH", `/workspaces/${w}`, { name: "mine" }], ["DELETE", `/workspaces/${w}`], ["GET", `/workspaces/${w}/statements`],
    ["POST", "/statements", { fileName: "a.pdf", sizeBytes: 9, workspaceId: w }], ["GET", `/statements/${s}`],
    ["POST", `/statements/${s}/uploaded`], ["POST", `/statements/${s}/password`, { password: "x" }], ["POST", `/statements/${s}/retry`],
    ["DELETE", `/statements/${s}`], ["GET", `/statements/${s}/report`], ["GET", `/statements/${s}/report/file`], ["GET", "/statements/not-an-id"]]) {
    const got = await b.call(method, path, body);
    assert.deepEqual([got.status, got.body?.code], [404, "NOT_FOUND"], `${method} ${path}`);
  }
  assert.equal((await a.call("GET", `/statements/${s}`)).body.status, "ready_check", "and nothing of A's changed");
});

test("when Supabase is down the message is safe", async () => {
  const p = await person();
  down = true;
  const r = await p.call("GET", "/account");
  assert.deepEqual([r.status, r.body.code, r.body.retryable], [503, "SERVICE_UNAVAILABLE", true]);
  assert.ok(!JSON.stringify(r.body).includes("project.example"));
});
