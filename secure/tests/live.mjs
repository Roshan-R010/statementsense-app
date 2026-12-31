// The real Supabase, with invented people and statements, all removed at the end. The API and the worker run on this
// computer. Reads DATABASE_URL (only for the project's name) and SUPABASE_SECRET_KEY from .env and prints neither.
// With API_URL=http://127.0.0.1:8787 it uses an API that is running there, or the one on Cloudflare.
// Run by hand: node secure/tests/live.mjs [folder to keep the report PDF in]. 
// With WORKER=server it waits for the worker on the server. Without it, do not run this while that one is running.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createApp } from "../../api/src/app.ts";

const run = promisify(execFile);
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ANALYSER_DIR = process.env.ANALYSER_DIR ?? here("../../../Analyser");
const python = process.env.PYTHON ?? [join(ANALYSER_DIR, ".venv/Scripts/python.exe"), join(ANALYSER_DIR, ".venv/bin/python")].find(existsSync);
const setting = (name) => (readFileSync(here("../../.env"), "utf8").match(new RegExp(`^${name}=(.*)$`, "m"))?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
const secret = setting("SUPABASE_SECRET_KEY");
const project = /postgres\.([a-z0-9]{20})|db\.([a-z0-9]{20})\./.exec(setting("DATABASE_URL"));
assert.ok(secret && project, ".env needs DATABASE_URL and SUPABASE_SECRET_KEY");
const url = `https://${project[1] ?? project[2]}.supabase.co`;
const API = process.env.API_URL;
const pem = () => createPrivateKey(readFileSync(process.env.WORKER_PRIVATE_KEY_FILE ?? join(homedir(), ".statementsense/worker-private.pem")));
const privateKey = API ? pem() : generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const publicKey = createPublicKey(privateKey).export({ type: "spki", format: "der" }).toString("base64");
const app = createApp();
const people = [];
let dir;

const supabase = (method, path, body, token) => fetch(url + path, { method, body: body && JSON.stringify(body),
  headers: { apikey: secret, "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) } });
const stored = async (id) => {  // everything in storage that belongs to this person
  const found = [];
  const look = async (prefix) => {
    for (const f of await (await supabase("POST", "/storage/v1/object/list/files", { prefix, limit: 100 })).json())
      f.id ? found.push(`${prefix}/${f.name}`) : await look(`${prefix}/${f.name}`);
  };
  await look(id);
  return found;
};
async function person() {
  const email = `test-${randomUUID()}@example.com`, password = randomUUID();
  const made = await (await supabase("POST", "/auth/v1/admin/users", { email, password, email_confirm: true })).json(); // sends no email
  assert.ok(made.id, "test person made");
  people.push({ id: made.id, email });
  // New accounts get no free credit: give one
  assert.ok((await supabase("POST", "/rest/v1/credit_transactions", { user_id: made.id, type: "grant", amount: 1, op_key: `test:${made.id}` })).ok);
  const { access_token: token } = await (await supabase("POST", "/auth/v1/token?grant_type=password", { email, password })).json();
  assert.ok(token, "test person signed in");
  const me = async (method, path, body) => {
    const ask = { method, headers: { authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) };
    const r = API ? await fetch(`${API}/api${path}`, ask) : await app.request(`/api${path}`, ask,
      { SUPABASE_URL: url, SUPABASE_SECRET_KEY: secret, APP_URL: "x", WORKER_PUBLIC_KEY: publicKey });
    return r.status === 204 ? null : r.json();
  };
  return Object.assign(me, { id: made.id, token });
}
const start = (me, files) => me("POST", "/reports", { files, workspaceId: null, requestKey: randomUUID() });
const put = (to, data) => fetch(to, { method: "PUT", body: data, headers: { "content-type": "application/pdf" } });
async function send(me, ...names) {
  const data = names.map((n) => readFileSync(join(dir, n)));
  const { report, uploadUrls } = await start(me, names.map((fileName, i) => ({ fileName, sizeBytes: data[i].length })));
  const sent = await Promise.all(uploadUrls.map((to, i) => put(to, data[i])));
  assert.ok(sent.every((r) => r.ok), "files uploaded the way a browser does it");
  assert.equal((await me("POST", `/reports/${report.id}/uploaded`)).status, "queued");
  return report.id;
}
const work = () => (process.env.WORKER === "server" ? serverDone() : workHere());
async function serverDone() {
  for (const end = Date.now() + 170_000; Date.now() < end; await new Promise((r) => setTimeout(r, 2000))) {
    const busy = await (await supabase("GET", "/rest/v1/statements?select=id&status=in.(queued,reading,learning_format,building_report)")).json();
    if (busy.length === 0) return;
  }
  assert.fail("the server's worker did not finish");
}
const workHere = () => run(python, [here("one_job.py")], { timeout: 120_000, env: { ...process.env, ANALYSER_DIR, ANTHROPIC_API_KEY: "", SUPABASE_URL: url,
  SUPABASE_SECRET_KEY: secret, WORKER_TEST_KEY: privateKey.export({ type: "pkcs8", format: "pem" }) } });

before(async () => {
  const waiting = await (await supabase("GET", "/rest/v1/statements?select=id&limit=1")).json();
  assert.deepEqual(waiting, [], "only on a project without reports: the worker here would take a real person's job");
  dir = mkdtempSync(join(tmpdir(), "sslive-"));
  await run(python, [here("make_files.py"), dir, "http://127.0.0.1:9/spy"], { timeout: 60_000, env: { ...process.env, ANALYSER_DIR } });
});
after(async () => {
  for (const { id, email } of people) {
    await supabase("DELETE", `/auth/v1/admin/users/${id}`, {});
    const left = await stored(id);
    if (left.length) await supabase("DELETE", "/storage/v1/object/files", { prefixes: left });
    await supabase("DELETE", `/rest/v1/welcomed?email_hash=eq.${createHash("sha256").update(email).digest("hex")}`);
  }
  if (dir) rmSync(dir, { recursive: true, force: true });
  const count = async (path) => (await (await supabase("GET", path)).json());
  console.log("left behind:", { people: (await count("/auth/v1/admin/users?per_page=100")).users?.filter((u) => people.some((p) => p.id === u.id)).length,
    reports: (await count("/rest/v1/statements?select=id")).length, emails: (await count("/rest/v1/welcomed?select=email_hash")).length,
    files: (await Promise.all(people.map((p) => stored(p.id)))).flat().length });
});

test("a report through the real Supabase, and nobody else can reach it", async (t) => {
  const [a, b] = await Promise.all([person(), person()]);
  assert.deepEqual((await a("GET", "/account")).credits, { available: 1, held: 0 });
  const [good, locked] = await Promise.all([send(a, "good.pdf", "april.pdf"), send(b, "locked.xlsx")]);
  assert.equal((await start(a, [{ fileName: "again.pdf", sizeBytes: 10 }])).code, "INSUFFICIENT_CREDITS");
  await work();
  const page = await a("GET", `/reports/${good}/page`);
  assert.deepEqual([page.report.status, page.title, page.overview.moneyIn, page.overview.moneyOut, page.report.workspaceName],
    ["ready_check", "RAMESH TRADERS", 950000, 1000000, "Workspace 1"]);
  assert.deepEqual((await a("GET", "/account")).credits, { available: 0, held: 0 });
  const pdf = Buffer.from(await (await fetch((await a("GET", `/reports/${good}/pdf`)).url)).arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  if (process.argv[2]) writeFileSync(join(process.argv[2], "live-report.pdf"), pdf);
  const left = await stored(a.id);
  assert.ok(left.length === 1 && left[0].includes("/reports/"), "the uploaded statements are deleted, only the report is kept");

  await t.test("another signed-in person is refused everywhere", async () => {
    const space = page.report.workspaceId;
    for (const [method, path, body] of [["GET", `/reports/${good}`], ["GET", `/reports/${good}/page`], ["GET", `/reports/${good}/pdf`],
      ["POST", `/reports/${good}/uploaded`], ["POST", `/reports/${good}/retry`], ["POST", `/reports/${good}/password`, { fileId: page.report.files[0].id, password: "x" }],
      ["DELETE", `/reports/${good}`], ["GET", `/workspaces/${space}`], ["GET", `/workspaces/${space}/reports`],
      ["PATCH", `/workspaces/${space}`, { name: "Mine" }], ["DELETE", `/workspaces/${space}`]])
      assert.equal((await b(method, path, body))?.code, "NOT_FOUND", `${method} ${path}`);
    assert.equal((await a("GET", `/reports/${good}`)).status, "ready_check");
  });
  await t.test("going around our API with a real sign-in gives nothing", async () => {
    for (const table of ["statements", "statement_files", "workspaces", "credit_transactions", "payments", "welcomed"]) {
      const r = await supabase("GET", `/rest/v1/${table}?select=*`, undefined, a.token);
      assert.ok([401, 403].includes(r.status), `${table}: ${r.status}`);
    }
    for (const [name, args] of [["api_account", { p_user: b.id }], ["api_statement", { p_user: b.id, p_id: locked }], ["take_job", {}]])
      assert.ok([401, 403, 404].includes((await supabase("POST", `/rest/v1/rpc/${name}`, args, a.token)).status), name);
    const get = await supabase("GET", `/storage/v1/object/authenticated/files/${left[0]}`, undefined, b.token);
    assert.ok(!get.ok, "the file itself");
    assert.ok(!(await fetch(`${url}/storage/v1/object/public/files/${left[0]}`)).ok, "no public address");
    const list = await (await supabase("POST", "/storage/v1/object/list/files", { prefix: a.id }, b.token)).json();
    assert.ok(!Array.isArray(list) || list.length === 0, "file names");
  });
  await t.test("a locked file opens with its password", async () => {
    const waiting = await b("GET", `/reports/${locked}`);
    assert.equal(waiting.status, "needs_password");
    await b("POST", `/reports/${locked}/password`, { fileId: waiting.files[0].id, password: "pässword 1" });
    await work();
    assert.equal((await b("GET", `/reports/${locked}`)).status, "ready");
  });
  await t.test("after deleting the account the sign-in and the report are gone", async () => {
    assert.equal(await a("DELETE", "/account"), null);
    assert.equal((await a("GET", "/account")).code, "NOT_SIGNED_IN");
    const rows = await (await supabase("GET", `/rest/v1/statements?select=id&id=eq.${good}`)).json();
    assert.deepEqual(rows, []);
  });
});

test("a file bigger than 20 MB is refused by the storage itself, whatever size was promised", async () => {
  const c = await person();
  const { report, uploadUrls } = await start(c, [{ fileName: "big.pdf", sizeBytes: 1000 }]);
  assert.ok(!(await put(uploadUrls[0], Buffer.alloc(21 * 1024 * 1024))).ok);
  assert.equal((await c("POST", `/reports/${report.id}/uploaded`)).code, "INVALID_INPUT");
  assert.deepEqual((await c("GET", "/account")).credits, { available: 1, held: 0 });
});
