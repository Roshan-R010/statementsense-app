// The email after someone signs in, sent by Resend. Never a statement, a name or an amount in it.
import type { Env, Person } from "./supabase.ts";

const JUST_NOW = 5 * 60_000;
const HELP = "hey.statementsense@gmail.com";

/** Once for each sign-in: the website asks for the account several times, and Resend sends one key only once in 24 hours.
 *  Never throws: an email that cannot be sent keeps nobody out. */
export async function signInEmail(env: Env, person: Person, send: typeof fetch): Promise<void> {
  const at = Date.parse(person.last_sign_in_at ?? ""), since = Date.parse(person.created_at ?? "");
  if (!env.RESEND_API_KEY || !person.email || !(Math.abs(Date.now() - at) < JUST_NOW)) return;
  const first = at - since < 60_000;
  const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(at);
  const title = first ? "Welcome to StatementSense" : "New sign-in to StatementSense";
  const lines = first
    ? ["Your account is ready.", "Add up to 6 statements of one bank, PDF or Excel, and get one clear report."]
    : [`Your account was opened on ${when} (India time).`, `Was this not you? Secure your Google account and write to ${HELP}.`];
  const button = first ? "Make a report" : "Open StatementSense";
  try {
    const r = await send("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": `sign-in/${person.id}/${at}` },
      body: JSON.stringify({
        from: env.EMAIL_FROM || "StatementSense <onboarding@resend.dev>", // Resend's test sender: reaches only the owner of the Resend account
        to: [person.email], reply_to: HELP, subject: title,
        text: [...lines, `${button}: ${env.APP_URL}`].join("\n\n"),
        html: `<div style="background:#edf1e6;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#1d3b2f"><div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #d3ddcf;border-radius:14px;padding:28px">`
          + `<p style="margin:0 0 22px;font-size:17px"><b>Statement</b>Sense</p><h1 style="margin:0 0 14px;font-size:23px">${title}</h1>`
          + lines.map((line) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${line}</p>`).join("")
          + `<p style="margin:24px 0 0"><a href="${env.APP_URL}" style="display:inline-block;background:#e4bf7a;color:#26382d;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:100px">${button}</a></p></div></div>`,
      }),
    });
    if (!r.ok && r.status !== 409) console.error("email refused", r.status); // 409: the same email is on its way. Never the address
  } catch (e) { console.error("email service unreachable", (e as Error).name); }
}
