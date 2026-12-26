// A throwaway Postgres that looks like Supabase, with our migrations in it.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";

// Supabase's roles, its sign-in and storage tables, and its habit of opening everything in "public" to visitors.
const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, created_at timestamptz not null default now());
  grant usage on schema storage to service_role; grant select on storage.objects to service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`;

export async function startDatabase() {
  const dir = mkdtempSync(join(tmpdir(), "ssdb-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = new EmbeddedPostgres({ databaseDir: join(dir, "data"), user: "postgres", password: "test", port,
    persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], onLog() {}, onError() {} });
  await server.initialise();
  await server.start();
  const to = { host: "127.0.0.1", port, user: "postgres", password: "test", database: "postgres" };
  const admin = new pg.Pool(to);
  await admin.query(SUPABASE);
  const files = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(files).sort()) await admin.query(readFileSync(new URL(f, files), "utf8"));
  const pool = new pg.Pool({ ...to, options: "-c role=service_role" });
  return { admin, pool, async stop() {
    await pool.end(); await admin.end(); await server.stop();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } };
}
