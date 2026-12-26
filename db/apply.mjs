// Puts new files from migrations/ into the real database, each one once and completely or not at all.
// Reads DATABASE_URL from ../.env (private, never in git). Run: npm run apply
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

const link = readFileSync(new URL("../.env", import.meta.url), "utf8").match(/^DATABASE_URL=(.+)$/m)?.[1].trim();
if (!link) throw new Error("DATABASE_URL is missing in .env");
const db = new pg.Client({ connectionString: link, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  await db.query("create schema if not exists private");
  await db.query("create table if not exists private.migrations (name text primary key, applied_at timestamptz not null default now())");
  const folder = new URL("./migrations/", import.meta.url);
  const done = new Set((await db.query("select name from private.migrations")).rows.map((r) => r.name));
  for (const name of readdirSync(folder).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) { console.log("already in:", name); continue; }
    await db.query("begin");
    try {
      await db.query(readFileSync(new URL(name, folder), "utf8"));
      await db.query("insert into private.migrations (name) values ($1)", [name]);
      await db.query("commit");
      console.log("added:", name);
    } catch (e) { await db.query("rollback"); console.error("failed, nothing changed:", name, e.message); process.exitCode = 1; break; }
  }
} finally { await db.end(); }
