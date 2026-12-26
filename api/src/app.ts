// The requests in contracts/README.md. Who owns what, and the credits, are checked in the database (db/migrations).
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { LIMITS } from "../../contracts/types.ts";
import type { Account, CreditTransaction, Page, Report, ReportFile, StartedUpload, Statement, Workspace } from "../../contracts/types.ts";
import { apiError, isCode, Refused } from "./errors.ts";
import { DOWNLOAD_SECONDS, Supabase } from "./supabase.ts";
import type { Env } from "./supabase.ts";

type Row<T> = Omit<T, "error"> & { error: string | null }; // from the database: the error is only a code
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CURSOR = /^\d{20}_[0-9a-f-]{36}$/;

const withError = <T extends { error: unknown }>(row: Row<T>): T =>
  ({ ...row, error: isCode(row.error) ? apiError(row.error) : null }) as unknown as T;
const pageWithErrors = <T extends { error: unknown }>(page: Page<Row<T>>): Page<T> => ({ ...page, items: page.items.map((r) => withError<T>(r)) });

function uuid(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new Refused("NOT_FOUND");
  return value;
}
function cursor(value: string | undefined): string | null {
  if (value === undefined || value === "") return null;
  if (!CURSOR.test(value)) throw new Refused("INVALID_INPUT");
  return value;
}
function text(value: unknown, longest: number, shown?: string): string {
  if (typeof value !== "string" || value.length < 1 || value.length > longest) throw new Refused("INVALID_INPUT", shown);
  return value;
}
async function body(request: { json(): Promise<unknown> }): Promise<Record<string, unknown>> {
  const got = await request.json().catch(() => null);
  if (typeof got !== "object" || got === null || Array.isArray(got)) throw new Refused("INVALID_INPUT");
  return got as Record<string, unknown>;
}

export function createApp(send: typeof fetch = (...a) => fetch(...a)) {
  const app = new Hono<{ Bindings: Env; Variables: { db: Supabase; user: string } }>().basePath("/api");

  app.onError((e, c) => {
    const refused = e instanceof Refused ? e : new Refused("SERVICE_UNAVAILABLE");
    if (refused !== e) console.error("unexpected", e.name); // the name only: a message can hold customer data
    return c.json(apiError(refused.code, refused.shown), refused.status);
  });
  app.notFound((c) => c.json(apiError("NOT_FOUND"), 404));

  app.use(bodyLimit({ maxSize: 20_000, onError: () => { throw new Refused("INVALID_INPUT"); } }));
  app.use(async (c, next) => {
    c.header("cache-control", "no-store");
    const token = /^Bearer ([\w.~+/=-]+)$/.exec(c.req.header("authorization") ?? "")?.[1];
    if (!token) throw new Refused("NOT_SIGNED_IN");
    const db = new Supabase(c.env, send);
    c.set("user", await db.user(token));
    c.set("db", db);
    await next();
  });

  app.get("/account", async (c) => c.json(await c.var.db.run<Account>("api_account", { p_user: c.var.user })));

  app.get("/workspaces", async (c) => c.json(await c.var.db.run<Workspace[]>("api_workspaces", { p_user: c.var.user })));
  app.post("/workspaces", async (c) => {
    const { name } = await body(c.req);
    return c.json(await c.var.db.run<Workspace>("api_create_workspace", { p_user: c.var.user, p_name: text(name, 200, "Enter a name of 1 to 60 letters.") }));
  });
  app.patch("/workspaces/:id", async (c) => {
    const { name } = await body(c.req);
    return c.json(await c.var.db.run<Workspace>("api_rename_workspace",
      { p_user: c.var.user, p_id: uuid(c.req.param("id")), p_name: text(name, 200, "Enter a name of 1 to 60 letters.") }));
  });
  app.delete("/workspaces/:id", async (c) => {
    await c.var.db.run("api_delete_workspace", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    return c.body(null, 204);
  });

  app.get("/workspaces/:id/statements", async (c) => c.json(pageWithErrors<Statement>(await c.var.db.run("api_statements",
    { p_user: c.var.user, p_workspace: uuid(c.req.param("id")), p_cursor: cursor(c.req.query("cursor")) }))));
  app.post("/workspaces/:id/statements", async (c) => {
    const { fileName, sizeBytes } = await body(c.req);
    if (typeof sizeBytes !== "number" || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1) throw new Refused("INVALID_INPUT");
    const made = await c.var.db.run<{ statement: Row<Statement>; path: string }>("api_start_statement",
      { p_user: c.var.user, p_workspace: uuid(c.req.param("id")), p_file_name: text(fileName, 255), p_size: sizeBytes });
    const started: StartedUpload = { statement: withError<Statement>(made.statement), uploadUrl: await c.var.db.uploadUrl(made.path) };
    return c.json(started);
  });
  app.post("/statements/:id/uploaded", async (c) => {
    const who = { p_user: c.var.user, p_id: uuid(c.req.param("id")) };
    const { path, status } = await c.var.db.run<{ path: string | null; status: string }>("api_statement_file", who);
    let size = 1;
    if (status === "uploading") {
      const stored = path ? await c.var.db.size(path) : null;
      if (stored === null) throw new Refused("INVALID_INPUT", "The file has not arrived. Upload it again.");
      if (stored < 1) throw new Refused("INVALID_INPUT", "This file is empty.");
      if (stored > LIMITS.maxFileBytes) throw new Refused("FILE_TOO_LARGE");
      size = stored;
    }
    return c.json(withError<Statement>(await c.var.db.run("api_statement_uploaded", { ...who, p_size: size })));
  });
  app.get("/statements/:id", async (c) =>
    c.json(withError<Statement>(await c.var.db.run("api_statement", { p_user: c.var.user, p_id: uuid(c.req.param("id")) }))));
  app.post("/statements/:id/password", async (c) => {
    const { password } = await body(c.req);
    if (typeof password !== "string" || !password || new TextEncoder().encode(password).length > 128)
      throw new Refused("INVALID_INPUT", "Enter the statement's password.");
    return c.json(withError<Statement>(await c.var.db.run("api_give_password",
      { p_user: c.var.user, p_id: uuid(c.req.param("id")), p_sealed: await c.var.db.seal(password) })));
  });
  app.post("/statements/:id/retry", async (c) =>
    c.json(withError<Statement>(await c.var.db.run("api_retry_statement", { p_user: c.var.user, p_id: uuid(c.req.param("id")) }))));
  app.delete("/statements/:id", async (c) => {
    await c.var.db.run("api_delete_statement", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    return c.body(null, 204);
  });

  app.post("/workspaces/:id/reports", async (c) => {
    const { statementIds, requestKey } = await body(c.req);
    if (!Array.isArray(statementIds) || statementIds.length < 1 || statementIds.length > LIMITS.statementsPerReport)
      throw new Refused("INVALID_INPUT", `Choose 1 to ${LIMITS.statementsPerReport} statements.`);
    return c.json(withError<Report>(await c.var.db.run("api_make_report", { p_user: c.var.user, p_workspace: uuid(c.req.param("id")),
      p_statements: statementIds.map(uuid), p_request_key: text(requestKey, 100) })));
  });
  app.get("/reports", async (c) => {
    const workspace = c.req.query("workspaceId");
    return c.json(pageWithErrors<Report>(await c.var.db.run("api_reports",
      { p_user: c.var.user, p_workspace: workspace ? uuid(workspace) : null, p_cursor: cursor(c.req.query("cursor")) })));
  });
  app.get("/reports/:id", async (c) =>
    c.json(withError<Report>(await c.var.db.run("api_report", { p_user: c.var.user, p_id: uuid(c.req.param("id")) }))));
  app.get("/reports/:id/file", async (c) => {
    const { path, title } = await c.var.db.run<{ path: string; title: string }>("api_report_file", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    const file: ReportFile = { url: await c.var.db.downloadUrl(path, `${title.replace(/[^\p{L}\p{N} ,.-]/gu, "_")}.pdf`),
      expiresAt: new Date(Date.now() + DOWNLOAD_SECONDS * 1000).toISOString() };
    return c.json(file);
  });
  app.delete("/reports/:id", async (c) => {
    await c.var.db.run("api_delete_report", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    return c.body(null, 204);
  });

  app.get("/credits", async (c) => c.json(await c.var.db.run<Page<CreditTransaction>>("api_credits",
    { p_user: c.var.user, p_cursor: cursor(c.req.query("cursor")) })));

  // In the contract but not built yet (step 1G): DELETE /account, /packs, /payments, /statements/:id/support
  const later = () => { throw new Refused("SERVICE_UNAVAILABLE", "This is not available yet."); };
  app.delete("/account", later);
  app.post("/statements/:id/support", later);
  app.get("/packs", later);
  app.on(["GET", "POST"], ["/payments", "/payments/:id"], later);

  return app;
}
