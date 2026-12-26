import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

const dir = mkdtempSync(join(tmpdir(), "ssdb-"));
const port = 20000 + Math.floor(Math.random() * 20000);
const server = new EmbeddedPostgres({ databaseDir: join(dir, "data"), user: "postgres", password: "test", port,
  persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog() {}, onError() {} });
let admin, pool;

// Like Supabase: its roles, its sign-in table, and its habit of opening everything in "public" to visitors.
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`;

before(async () => {
  await server.initialise();
  await server.start();
  const to = { host: "127.0.0.1", port, user: "postgres", password: "test", database: "postgres" };
  admin = new pg.Pool(to);
  await admin.query(SUPABASE);
  const files = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(files).sort()) await admin.query(readFileSync(new URL(f, files), "utf8"));
  pool = new pg.Pool({ ...to, options: "-c role=service_role" });
});
after(async () => {
  await pool?.end(); await admin?.end(); await server.stop();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const one = async (sql, args) => (await pool.query(sql, args)).rows[0];
const refuses = (work, code) => assert.rejects(work, (e) => (assert.equal(e.message, code), true));
async function person() {
  const id = randomUUID();
  await admin.query("insert into auth.users values ($1, $2, $3)", [id, `${id}@example.com`, { full_name: "Asha Example" }]);
  return { id, workspace: (await one("select id from workspaces where owner_id = $1", [id])).id };
}
const balance = (p) => one("select * from credit_balance($1)", [p.id]);
const start = (p, w = p.workspace, name = "october.pdf", size = 1000) =>
  one("select * from start_statement($1, $2, $3, $4)", [p.id, w, name, size]);
async function ready(p) {
  const s = await start(p);
  await pool.query("update statements set status = 'ready' where id = $1", [s.id]);
  return s.id;
}
const make = (p, ids, key = randomUUID(), w = p.workspace) =>
  one("select * from make_report($1, $2, $3, $4)", [p.id, w, ids, key]);
const finish = (id, status) => pool.query("update reports set status = $2 where id = $1", [id, status]);

test("a new user gets a workspace and 1 free credit", async () => {
  const p = await person();
  assert.deepEqual(await one("select name, is_default from workspaces where owner_id = $1", [p.id]), { name: "My statements", is_default: true });
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  assert.equal((await one("select name from profiles where id = $1", [p.id])).name, "Asha Example");
});

test("nobody can use another person's workspace or statements", async () => {
  const [a, b] = [await person(), await person()];
  const s = await ready(a);
  await refuses(start(b, a.workspace), "NOT_FOUND");
  await refuses(one("select statement_uploaded($1, $2)", [b.id, s]), "NOT_FOUND");
  await refuses(make(b, [s]), "NOT_FOUND");
  await refuses(make(b, [s], randomUUID(), a.workspace), "NOT_FOUND");
  assert.deepEqual(await balance(b), { available: 1, held: 0 });
});

test("uploads: wrong type, too large, no credit, and the daily limit", async () => {
  const p = await person();
  await refuses(start(p, p.workspace, "list.csv"), "FILE_TYPE_NOT_SUPPORTED");
  await refuses(start(p, p.workspace, "noending"), "FILE_TYPE_NOT_SUPPORTED");
  await refuses(start(p, p.workspace, "big.pdf", 20971521), "FILE_TOO_LARGE");
  await refuses(start(p, p.workspace, "empty.pdf", 0), "INVALID_INPUT");
  for (let i = 0; i < 30; i++) await start(p, p.workspace, "A.XLSX");
  await refuses(start(p), "RATE_LIMITED");
  assert.deepEqual(await balance(p), { available: 1, held: 0 }, "uploading is free");
  const q = await person();
  await make(q, [await ready(q)]);
  await refuses(start(q), "INSUFFICIENT_CREDITS");
});

test("told twice that a file is uploaded: read once", async () => {
  const p = await person();
  const s = await start(p);
  await Promise.all([1, 2].map(() => one("select statement_uploaded($1, $2)", [p.id, s.id])));
  assert.equal((await one("select count(*)::int n from jobs where statement_id = $1", [s.id])).n, 1);
});

test("a finished report is charged once, a failed one is returned once", async () => {
  const p = await person();
  const s = await ready(p);
  const failed = await make(p, [s]);
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
  await finish(failed.id, "failed"); await finish(failed.id, "failed"); await finish(failed.id, "ready");
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  const good = await make(p, [s]);
  await finish(good.id, "ready"); await finish(good.id, "ready"); await finish(good.id, "failed");
  assert.deepEqual(await balance(p), { available: 0, held: 0 });
});

test("two reports at once with 1 credit: only one is made", async () => {
  const p = await person();
  const s = await ready(p);
  const got = await Promise.allSettled(Array.from({ length: 8 }, () => make(p, [s])));
  assert.equal(got.filter((g) => g.status === "fulfilled").length, 1);
  assert.ok(got.filter((g) => g.status === "rejected").every((g) => g.reason.message === "INSUFFICIENT_CREDITS"));
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
});

// The first request is still unfinished when the second arrives, every time: no luck involved.
async function overlapping(first, second) {
  const a = await pool.connect();
  const b = await pool.connect();
  try {
    const sql = "select * from make_report($1, $2, $3, $4)";
    await a.query("begin");
    const one = (await a.query(sql, first)).rows[0];
    const waiting = b.query(sql, second).then((r) => r.rows[0], (e) => e);
    await new Promise((done) => setTimeout(done, 300));
    await a.query("commit");
    return [one, await waiting];
  } finally { a.release(); b.release(); }
}

test("overlapping requests for different statements cannot spend the same credit", async () => {
  const p = await person();
  const [s1, s2] = [await ready(p), await ready(p)];
  const [, second] = await overlapping([p.id, p.workspace, [s1], randomUUID()], [p.id, p.workspace, [s2], randomUUID()]);
  assert.equal(second.message, "INSUFFICIENT_CREDITS");
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
});

test("an overlapping repeat of the same click gives the same report", async () => {
  const p = await person();
  const args = [p.id, p.workspace, [await ready(p)], randomUUID()];
  const [first, second] = await overlapping(args, args);
  assert.equal(second.id, first.id);
});

test("the same click sent again gives the same report", async () => {
  const p = await person();
  const s = await ready(p);
  const key = randomUUID();
  const got = await Promise.all(Array.from({ length: 5 }, () => make(p, [s], key)));
  assert.equal(new Set(got.map((r) => r.id)).size, 1);
  assert.deepEqual(await balance(p), { available: 0, held: 1 });
});

test("a report needs 1 to 6 readable statements whose files still exist", async () => {
  const p = await person();
  const good = await ready(p);
  const unread = (await start(p)).id;
  await refuses(make(p, []), "INVALID_INPUT");
  await refuses(make(p, Array.from({ length: 7 }, () => randomUUID())), "INVALID_INPUT");
  await refuses(make(p, [good, unread]), "STATEMENT_NOT_READY");
  await pool.query("update statements set file_removed_at = now() where id = $1", [good]);
  await refuses(make(p, [good]), "STATEMENT_NOT_READY");
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
});

test("deleting returns a held credit, keeps the history, and lists the files to delete", async () => {
  const p = await person();
  const s = await ready(p);
  await make(p, [s]);
  const file = (await one("select storage_path f from statements where id = $1", [s])).f;
  await pool.query("delete from workspaces where id = $1", [p.workspace]);
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
  assert.ok(await one("select 1 from files_to_delete where storage_path = $1", [file]));
});

test("deleting an account removes everything, even with a report under way", async () => {
  const p = await person();
  await make(p, [await ready(p)]);
  await admin.query("delete from auth.users where id = $1", [p.id]);
  for (const t of ["profiles where id", "workspaces where owner_id", "reports where user_id", "credit_transactions where user_id"])
    assert.equal((await one(`select count(*)::int n from ${t} = $1`, [p.id])).n, 0, t);
});

test("jobs: taken once each; a stopped one is tried again once, then the credit is returned", async () => {
  await pool.query("delete from jobs");
  const p = await person();
  const r = await make(p, [await ready(p)]);
  const took = (await Promise.all([1, 2, 3].map(() => one("select * from take_job()")))).filter((j) => j.id);
  assert.equal(took.length, 1);
  const stop = () => pool.query("update jobs set started_at = now() - interval '16 minutes' where report_id = $1", [r.id]);
  await stop();
  assert.equal((await one("select * from take_job()")).attempts, 2);
  await stop();
  assert.equal((await one("select * from take_job()")).id, null);
  assert.equal((await one("select status from reports where id = $1", [r.id])).status, "failed");
  assert.deepEqual(await balance(p), { available: 1, held: 0 });
});

test("visitors and signed-in browsers cannot read tables or call functions", async () => {
  const tables = (await admin.query("select tablename t from pg_tables where schemaname = 'public'")).rows;
  const fns = (await admin.query("select oid::regprocedure::text f from pg_proc where pronamespace = 'public'::regnamespace")).rows;
  assert.ok(tables.length >= 8 && fns.length >= 9);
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
