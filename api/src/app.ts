// The requests in contracts/v2/README.md. Who owns what, and the credits, are checked in the database (db/migrations).
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { LIMITS, PLANS } from "../../contracts/v2/types.ts";
import type { Account, CreditTransaction, Page, Payment, Report, ReportPage, ReportPdf, StartedPayment, StartedReport, Stats, StatsAnswer, Workspace } from "../../contracts/v2/types.ts";
import { signInEmail } from "./email.ts";
import { apiError, isCode, Refused } from "./errors.ts";
import { Razorpay } from "./razorpay.ts";
import { DOWNLOAD_SECONDS, Supabase } from "./supabase.ts";
import type { Env, Person } from "./supabase.ts";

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
function filePassword(value: unknown): string {
  if (typeof value !== "string" || !value || new TextEncoder().encode(value).length > 128) throw new Refused("INVALID_INPUT", "Enter the statement's password.");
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
  const app = new Hono<{ Bindings: Env; Variables: { db: Supabase; user: string; person: Person } }>().basePath("/api");

  app.onError((e, c) => {
    const refused = e instanceof Refused ? e : new Refused("SERVICE_UNAVAILABLE");
    if (refused !== e) console.error("unexpected", e.name); // the name only: a message can hold customer data
    return c.json(apiError(refused.code, refused.shown), refused.status);
  });
  app.notFound((c) => c.json(apiError("NOT_FOUND"), 404));

  app.use(bodyLimit({ maxSize: 20_000, onError: () => { throw new Refused("INVALID_INPUT"); } }));
  app.use(async (c, next) => {
    c.header("cache-control", "no-store");
    // First, so that a flood costs us no question to Supabase. Cloudflare sets this header itself: it cannot be made up
    const from = c.req.header("cf-connecting-ip");
    if (from && c.env.LIMITER && !(await c.env.LIMITER.limit({ key: from })).success)
      throw new Refused("RATE_LIMITED", "Too many requests. Wait a minute and try again.");
    const token = /^Bearer ([\w.~+/=-]+)$/.exec(c.req.header("authorization") ?? "")?.[1];
    if (!token) throw new Refused("NOT_SIGNED_IN");
    const db = new Supabase(c.env, send);
    const person = await db.user(token);
    // Also from one account, however many addresses it uses
    if (c.env.LIMITER && !(await c.env.LIMITER.limit({ key: `user:${person.id}` })).success)
      throw new Refused("RATE_LIMITED", "Too many requests. Wait a minute and try again.");
    c.set("person", person);
    c.set("user", person.id);
    c.set("db", db);
    await next();
  });

  /** Asks Razorpay about payments not yet settled, so that credits arrive even if the browser was closed after paying. */
  async function settle(c: { env: Env; var: { db: Supabase } }, payments: { id: string; linkId: string }[]): Promise<boolean> {
    let changed = false;
    for (const { id, linkId } of payments) {
      const state = await new Razorpay(c.env, send).state(linkId);
      if (state === "pending") continue;
      await c.var.db.run("settle_payment", { p_id: id, p_status: state });
      changed = true;
    }
    return changed;
  }

  app.get("/account", async (c) => {
    const read = () => c.var.db.run<Account & { unsettled: { id: string; linkId: string }[] }>("api_account", { p_user: c.var.user });
    let got = await read();
    const seen = c.var.db.run("seen", { p_user: c.var.user, p_signed_in: c.var.person.last_sign_in_at ?? null }).catch(() => {}); // only a number
    const after = Promise.all([signInEmail(c.env, c.var.person, send), seen]);
    try { c.executionCtx.waitUntil(after); } catch { await after; } // Cloudflare does it after answering; the tests have no such thing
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

  app.get("/workspaces/:id/reports", async (c) => c.json(pageWithErrors<Report>(await c.var.db.run("api_statements",
    { p_user: c.var.user, p_workspace: uuid(c.req.param("id")), p_cursor: cursor(c.req.query("cursor")) }))));
  app.post("/reports", async (c) => {
    const { files, workspaceId, requestKey, replaces } = await body(c.req);
    if (!Array.isArray(files) || files.length < 1 || files.length > LIMITS.filesPerReport)
      throw new Refused("INVALID_INPUT", `Choose 1 to ${LIMITS.filesPerReport} statements.`);
    const asked = files.map((f: { fileName?: unknown; sizeBytes?: unknown } | null) => {
      if (typeof f?.sizeBytes !== "number" || !Number.isSafeInteger(f.sizeBytes) || f.sizeBytes < 1) throw new Refused("INVALID_INPUT");
      return { fileName: text(f.fileName, 255), sizeBytes: f.sizeBytes };
    });
    const made = await c.var.db.run<{ report: Row<Report>; paths: (string | null)[]; again: boolean }>("api_start_report",
      { p_user: c.var.user, p_workspace: workspaceId == null ? null : uuid(workspaceId), p_files: asked, p_request_key: key(requestKey), ...(replaces != null && { p_replaces: key(replaces) }) });
    const waiting = made.report.status === "uploading";
    const uploadUrls = await Promise.all(made.paths.map(async (path) =>
      !waiting || !path || (made.again && (await c.var.db.size(path)) !== null) ? null : c.var.db.uploadUrl(path)));
    return c.json({ report: withError<Report>(made.report), uploadUrls } satisfies StartedReport);
  });
  app.post("/reports/:id/uploaded", async (c) => {
    const who = { p_user: c.var.user, p_id: uuid(c.req.param("id")) };
    const { passwords = [] } = (await c.req.text()) ? await body(c.req) : {}; // for locked files, when the website already asked
    if (!Array.isArray(passwords) || passwords.length > LIMITS.filesPerReport) throw new Refused("INVALID_INPUT");
    const given = passwords.map((p: { fileId?: unknown; password?: unknown } | null) => ({ fileId: uuid(p?.fileId), password: filePassword(p?.password) }));
    const { files, status } = await c.var.db.run<{ files: { path: string | null; fileName: string }[]; status: string }>("api_report_uploads", who);
    if (status === "uploading") {
      await Promise.all(files.map(async ({ path, fileName }) => {
        const size = path ? await c.var.db.size(path) : null;
        if (size === null) throw new Refused("INVALID_INPUT", `${fileName} has not arrived. Upload it again.`);
        if (size < 1) throw new Refused("INVALID_INPUT", `${fileName} is empty.`);
        if (size > LIMITS.maxFileBytes) throw new Refused("FILE_TOO_LARGE");
      }));
    }
    const sealed = await Promise.all(given.map(async ({ fileId, password }) => ({ fileId, sealed: await c.var.db.seal(password) })));
    return c.json(withError<Report>(await c.var.db.run("api_report_uploaded", { ...who, p_passwords: sealed })));
  });
  app.get("/reports/:id", async (c) =>
    c.json(withError<Report>(await c.var.db.run("api_statement", { p_user: c.var.user, p_id: uuid(c.req.param("id")) }))));
  app.post("/reports/:id/password", async (c) => {
    const { fileId, password } = await body(c.req);
    return c.json(withError<Report>(await c.var.db.run("api_give_password",
      { p_user: c.var.user, p_id: uuid(c.req.param("id")), p_file: uuid(fileId), p_sealed: await c.var.db.seal(filePassword(password)) })));
  });
  app.post("/reports/:id/retry", async (c) =>
    c.json(withError<Report>(await c.var.db.run("api_retry_statement", { p_user: c.var.user, p_id: uuid(c.req.param("id")) }))));
  app.delete("/reports/:id", async (c) => {
    await c.var.db.run("api_delete_statement", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    return c.body(null, 204);
  });
  app.get("/reports/:id/page", async (c) => {
    const page = await c.var.db.run<Omit<ReportPage, "report"> & { report: Row<Report> }>("api_report", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    return c.json({ ...page, report: withError<Report>(page.report) } satisfies ReportPage);
  });
  app.get("/reports/:id/pdf", async (c) => {
    const { path, title } = await c.var.db.run<{ path: string; title: string }>("api_report_file", { p_user: c.var.user, p_id: uuid(c.req.param("id")) });
    const pdf: ReportPdf = { url: await c.var.db.downloadUrl(path, `${title.replace(/[^\p{L}\p{M}\p{N} ,.-]/gu, "_")}.pdf`),
      expiresAt: new Date(Date.now() + DOWNLOAD_SECONDS * 1000).toISOString() };
    return c.json(pdf);
  });

  app.get("/credits", async (c) => c.json(await c.var.db.run<Page<CreditTransaction>>("api_credits",
    { p_user: c.var.user, p_cursor: cursor(c.req.query("cursor")) })));

  type Started = { payment: Payment; linkId: string | null; checkoutUrl: string | null };
  app.post("/payments", async (c) => {
    const { plan, count, requestKey } = await body(c.req);
    const chosen = PLANS.find((p) => p.id === plan);
    if (!chosen) throw new Refused("INVALID_INPUT", "Choose one of the plans.");
    const most = chosen.id === "single" ? LIMITS.singlesAtOnce : 1, many = count ?? 1;
    if (typeof many !== "number" || !Number.isInteger(many) || many < 1 || many > most)
      throw new Refused("INVALID_INPUT", most > 1 ? `Choose 1 to ${most.toLocaleString("en-IN")} reports.` : "Buy one plan at a time.");
    const razorpay = new Razorpay(c.env, send); // first: no keys, no payment row
    let started = await c.var.db.run<Started>("api_start_payment", { p_user: c.var.user, p_plan: chosen.id, p_request_key: key(requestKey), p_count: many });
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

  // The owner's page. Anyone else gets the answer of an address that does not exist, before anything about the request is checked
  app.get("/stats/:which", async (c) => {
    if (!c.env.ADMIN_USER_ID || c.var.user !== c.env.ADMIN_USER_ID) return c.notFound();
    const which = { web: "stats_web", bot: "stats_bot" }[c.req.param("which")], days = c.req.query("days") || null;
    if (!which) return c.notFound();
    if (days !== null && !["1", "7", "30"].includes(days)) throw new Refused("INVALID_INPUT");
    return c.json({ stats: await c.var.db.run<Stats | null>(which, { p_days: days && Number(days) }) } satisfies StatsAnswer);
  });

  return app;
}
