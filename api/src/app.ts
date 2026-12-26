// The requests in contracts/v2/README.md. Who owns what, and the credits, are checked in the database (db/migrations).
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { LIMITS } from "../../contracts/v2/types.ts";
import type { Account, CreditTransaction, Page, Payment, Report, ReportFile, StartedPayment, StartedUpload, Statement, Workspace } from "../../contracts/v2/types.ts";
import { apiError, isCode, Refused } from "./errors.ts";
import { Razorpay } from "./razorpay.ts";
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
  // Control characters and broken letters: the database cannot store them
  if (typeof value !== "string" || value.length < 1 || value.length > longest || /[\p{Cc}\p{Cs}]/u.test(value)) throw new Refused("INVALID_INPUT", shown);
  return value;
}
function key(value: unknown): string {
  if (typeof value !== "string" || !/^[\w-]{8,100}$/.test(value)) throw new Refused("INVALID_INPUT");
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

  /** Asks Razorpay about payments not yet settled, so that credits arrive even if the browser was closed after paying. */
  async function settle(c: { env: Env; var: { db: Supabase } }, payments: { id: string; linkId: string }[]): Promise<boolean> {
    let changed = false;
    for (const { id, linkId } of payments) {
      const state = await new Razorpay(c.env.RAZORPAY_KEY_ID, c.env.RAZORPAY_KEY_SECRET, send).state(linkId);
      if (state === "pending") continue;
      await c.var.db.run("settle_payment", { p_id: id, p_status: state });
      changed = true;
    }
    return changed;
  }

  app.get("/account", async (c) => {
    const read = () => c.var.db.run<Account & { unsettled: { id: string; linkId: string }[] }>("api_account", { p_user: c.var.user });
    let got = await read();
    // Razorpay being slow or down must not keep anyone out of their account
    if (got.unsettled.length && (await settle(c, got.unsettled).catch(() => false))) got = await read();
    const { unsettled: _, ...account } = got;
    return c.json(account satisfies Account);
  });
  app.delete("/account", async (c) => {
    await c.var.db.deleteUser(c.var.user);
    return c.body(null, 204);
  });

  app.get("/workspaces", async (c) => c.json(await c.var.db.run<Workspace[]>("api_workspaces", { p_user: c.var.user })));
  app.post("/workspaces", async (c) => {
    const { name } = await body(c.req);
    return c.json(await c.var.db.run<Workspace>("api_create_workspace", { p_user: c.var.user, p_name: text(name, 200, "Enter a name of 1 to 60 letters.") }));
  });
  app.get("/workspaces/:id", async (c) => c.json(await c.var.db.run<Workspace>("api_open_workspace",
    { p_user: c.var.user, p_id: uuid(c.req.param("id")) })));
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
  app.post("/statements", async (c) => {
    const { fileName, sizeBytes, workspaceId, requestKey } = await body(c.req);
    if (typeof sizeBytes !== "number" || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1) throw new Refused("INVALID_INPUT");
    const made = await c.var.db.run<{ statement: Row<Statement>; path: string | null; again: boolean }>("api_start_statement",
      { p_user: c.var.user, p_workspace: workspaceId == null ? null : uuid(workspaceId), p_file_name: text(fileName, 255), p_size: sizeBytes, p_request_key: key(requestKey) });
    const arrived = !made.path || made.statement.status !== "uploading" || (made.again && (await c.var.db.size(made.path)) !== null);
    const started: StartedUpload = { statement: withError<Statement>(made.statement), uploadUrl: arrived ? null : await c.var.db.uploadUrl(made.path!) };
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

  app.get("/statements/:id/report", async (c) => {
    const report = await c.var.db.run<Omit<Report, "statement"> & { statement: Row<Statement> }>("api_report",
      { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    return c.json({ ...report, statement: withError<Statement>(report.statement) } satisfies Report);
  });
  app.get("/statements/:id/report/file", async (c) => {
    const { path, title } = await c.var.db.run<{ path: string; title: string }>("api_report_file", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    const file: ReportFile = { url: await c.var.db.downloadUrl(path, `${title.replace(/[^\p{L}\p{M}\p{N} ,.-]/gu, "_")}.pdf`),
      expiresAt: new Date(Date.now() + DOWNLOAD_SECONDS * 1000).toISOString() };
    return c.json(file);
  });

  app.get("/credits", async (c) => c.json(await c.var.db.run<Page<CreditTransaction>>("api_credits",
    { p_user: c.var.user, p_cursor: cursor(c.req.query("cursor")) })));

  type Started = { payment: Payment; linkId: string | null; checkoutUrl: string | null };
  app.post("/payments", async (c) => {
    const { credits, requestKey } = await body(c.req);
    if (typeof credits !== "number" || !Number.isInteger(credits) || credits < 1 || credits > LIMITS.creditsPerPayment)
      throw new Refused("INVALID_INPUT", `Choose 1 to ${LIMITS.creditsPerPayment} credits.`);
    const razorpay = new Razorpay(c.env.RAZORPAY_KEY_ID, c.env.RAZORPAY_KEY_SECRET, send); // first: no keys, no payment row
    let started = await c.var.db.run<Started>("api_start_payment", { p_user: c.var.user, p_credits: credits, p_request_key: key(requestKey) });
    if (started.payment.status === "pending" && !started.checkoutUrl) {
      // If this fails nothing is charged, and the same requestKey tries again
      const { id } = started.payment;
      try {
        const link = await razorpay.createLink(started.payment, `${c.env.APP_URL}/billing?payment=${id}`);
        started = await c.var.db.run<Started>("payment_linked", { p_id: id, p_link: link.id, p_url: link.url });
      } catch (e) {  // Razorpay takes each payment once: a second click at the same moment uses the first one's link
        started = await c.var.db.run<Started>("api_payment", { p_user: c.var.user, p_id: id });
        if (!started.checkoutUrl) throw e;
      }
    }
    if (!started.checkoutUrl) throw new Refused("SERVICE_UNAVAILABLE", "The payment could not be started. You have not been charged.");
    return c.json({ payment: started.payment, checkoutUrl: started.checkoutUrl } satisfies StartedPayment);
  });
  app.get("/payments", async (c) => c.json(await c.var.db.run<Page<Payment>>("api_payments",
    { p_user: c.var.user, p_cursor: cursor(c.req.query("cursor")) })));
  app.get("/payments/:id", async (c) => {
    const read = () => c.var.db.run<Started>("api_payment", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    let got = await read();
    if (["pending", "cancelled"].includes(got.payment.status) && got.linkId && (await settle(c, [{ id: got.payment.id, linkId: got.linkId }]))) got = await read();
    return c.json(got.payment);
  });

  return app;
}
