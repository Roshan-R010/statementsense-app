// Everything together: the real API, the real database rules, the real worker and the real Analyser. Only Supabase's
// web addresses are a stand-in, on this computer. Needs Analyser next to this repo, or ANALYSER_DIR.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createApp } from "../../api/src/app.ts";
import { startDatabase } from "../../db/tests/start.mjs";

const run = promisify(execFile);
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ANALYSER_DIR = process.env.ANALYSER_DIR ?? here("../../../Analyser");
const python = process.env.PYTHON ?? [join(ANALYSER_DIR, ".venv/Scripts/python.exe"), join(ANALYSER_DIR, ".venv/bin/python")].find(existsSync);
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const files = new Map();
let database, server, address, dir, spied = 0;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ssfull-"));
  server = createServer(async (q, r) => {
    const parts = [];
    for await (const part of q) parts.push(part);
    const body = Buffer.concat(parts);
    const send = (status, value) => r.writeHead(status).end(value === undefined ? "" : Buffer.isBuffer(value) ? value : JSON.stringify(value));
    const path = decodeURIComponent(new URL(q.url, "http://x").pathname);
    if (path === "/spy") { spied++; return send(200, {}); }
    if (q.headers.apikey !== "sb_secret_test") return send(401, {});
    if (path === "/auth/v1/user") return send(200, { id: q.headers.authorization.replace("Bearer ", "") });
    if (path.startsWith("/rest/v1/rpc/")) {
      const args = Object.entries(JSON.parse(body));
      try {
        const sql = `select ${path.split("/").pop()}(${args.map(([k], i) => `${k} => $${i + 1}`)}) r`;
        return send(200, (await database.pool.query(sql, args.map(([, v]) => v))).rows[0].r ?? null);
      } catch (e) { return send(400, { message: e.message, details: e.detail, code: e.code }); }
    }
    const file = path.split("/files/")[1];
    if (path.includes("/upload/sign/")) return send(200, { url: path.replace("/storage/v1", "") });
    if (path.includes("/object/info/")) return files.has(file) ? send(200, { size: files.get(file).length }) : send(400, {});
    if (path.includes("/object/sign/")) return send(200, { signedURL: `/object/sign/files/${file}?token=t` });
    if (q.method === "GET") return files.has(file) ? send(200, files.get(file)) : send(400, {});
    if (q.method === "POST") { files.set(file, body); return send(200, {}); }
    if (q.method === "DELETE") { for (const f of JSON.parse(body).prefixes) files.delete(f); return send(200, []); }
    send(500, {});
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  address = `http://127.0.0.1:${server.address().port}`;
  await run(python, [here("make_files.py"), dir, `${address}/spy`], { timeout: 60_000, env: { ...process.env, ANALYSER_DIR } });
  assert.ok(spied > 0, "the trap works");
  spied = 0;
  database = await startDatabase();
});
after(async () => { server?.close(); await database?.stop(); rmSync(dir, { recursive: true, force: true }); });

const app = createApp();
async function person(credits = 1) {
  const id = randomUUID();
  await database.admin.query("insert into auth.users values ($1, $2)", [id, `${id}@example.com`]);
  if (credits > 1) await database.pool.query("insert into credit_transactions (user_id, type, amount, op_key) values ($1, 'grant', $2, $3)", [id, credits - 1, `t:${id}`]);
  return async (method, path, body) => {
    const r = await app.request(`/api${path}`, { method, headers: { authorization: `Bearer ${id}` }, body: body && JSON.stringify(body) },
      { SUPABASE_URL: address, SUPABASE_SECRET_KEY: "sb_secret_test", APP_URL: "x", WORKER_PUBLIC_KEY: keys.publicKey.export({ type: "spki", format: "der" }).toString("base64") });
    return r.status === 204 ? null : r.json();
  };
}
async function send(me, name) {
  const data = readFileSync(join(dir, name));
  const { statement, uploadUrl } = await me("POST", "/statements", { fileName: name, sizeBytes: data.length, workspaceId: null, requestKey: randomUUID() });
  files.set(decodeURIComponent(new URL(uploadUrl).pathname).split("/files/")[1], data);
  assert.equal((await me("POST", `/statements/${statement.id}/uploaded`)).status, "queued");
  return statement.id;
}
const work = () => run(python, [here("one_job.py")], { timeout: 90_000, env: { ...process.env, ANALYSER_DIR, ANTHROPIC_API_KEY: "", SUPABASE_URL: address,
  SUPABASE_SECRET_KEY: "sb_secret_test", WORKER_TEST_KEY: keys.privateKey.export({ type: "pkcs8", format: "pem" }) } });
const credits = async (me) => (await me("GET", "/account")).credits;

test("from file to report page and PDF; web code inside a statement does nothing", async () => {
  const [a, b, c] = [await person(), await person(), await person()];
  const [good, web, locked] = [await send(a, "good.pdf"), await send(b, "webcode.pdf"), await send(c, "locked.xlsx")];
  await work();
  const report = await a("GET", `/statements/${good}/report`);
  assert.deepEqual([report.statement.status, report.title, report.overview.moneyIn, report.overview.moneyOut, report.statement.workspaceName],
    ["ready", "RAMESH TRADERS", 475000, 500000, "Workspace 1"]);
  assert.ok((await a("GET", `/statements/${good}/report/file`)).url);
  assert.deepEqual([await credits(a), (await a("GET", "/workspaces"))[0].processing], [{ available: 0, held: 0 }, false]);
  assert.equal((await b("GET", `/statements/${good}/report`)).code, "NOT_FOUND");
  assert.match(JSON.stringify(await b("GET", `/statements/${web}/report`)), /<img|IMG/i, "the text is there, as text");
  assert.equal(spied, 0, "and nothing was fetched while making the PDF");
  assert.ok([...files.keys()].every((f) => f.includes("/reports/") || f.endsWith(".xlsx")), "read files are gone from storage");

  assert.equal((await c("GET", `/statements/${locked}`)).status, "needs_password");
  await c("POST", `/statements/${locked}/password`, { password: "wrong" });
  await work();
  assert.equal((await c("GET", `/statements/${locked}`)).error.code, "WRONG_PASSWORD");
  await c("POST", `/statements/${locked}/password`, { password: "pässword 1" });
  await work();
  assert.equal((await c("GET", `/statements/${locked}`)).status, "ready");
  assert.deepEqual(await credits(c), { available: 0, held: 0 });
});

test("broken and hostile files: a clear answer, the credit back, and the next person is served", async () => {
  const bad = ["garbage.pdf", "empty.pdf", "page.pdf", "cut.pdf", "bomb.xlsx"];
  const people = await Promise.all(bad.map(() => person()));
  const ids = [];
  for (const [i, name] of bad.entries()) ids.push(await send(people[i], name));
  const last = await person();
  const good = await send(last, "good.pdf");
  await work();
  for (const [i, name] of bad.entries()) {
    const s = await people[i]("GET", `/statements/${ids[i]}`);
    assert.deepEqual([s.status, ["STATEMENT_UNREADABLE", "FORMAT_NOT_SUPPORTED"].includes(s.error?.code)], ["failed", true], `${name}: ${s.error?.code}`);
    assert.deepEqual(await credits(people[i]), { available: 1, held: 0 }, name);
  }
  assert.equal((await last("GET", `/statements/${good}`)).status, "ready");
  assert.equal(spied, 0);
});
