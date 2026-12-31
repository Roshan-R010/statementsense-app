// Razorpay payment links: make one, and ask whether it was paid. Only Razorpay's own answer adds credits.
import type { Payment } from "../../contracts/v2/types.ts";
import { Refused } from "./errors.ts";
import type { Env } from "./supabase.ts";

const API = "https://api.razorpay.com/v1/payment_links";
const LINK = /^plink_[A-Za-z0-9]{1,40}$/;

export class Razorpay {
  private auth: string;
  private send: typeof fetch;
  constructor({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret, APP_URL }: Env, send: typeof fetch) {
    // Test keys take a card number that everyone knows: only for a website on our own computer
    const pretend = keyId?.startsWith("rzp_test_") && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(APP_URL);
    if (!keyId || !keySecret || pretend) throw new Refused("SERVICE_UNAVAILABLE", "Buying credits is not available yet.");
    this.auth = `Basic ${btoa(`${keyId}:${keySecret}`)}`;
    this.send = send;
  }

  private async call(method: string, url: string, body?: unknown): Promise<Record<string, unknown>> {
    let r: Response;
    try {
      r = await this.send(url, { method, signal: AbortSignal.timeout(15_000),
        headers: { authorization: this.auth, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) {
      console.error("razorpay unreachable", method, (e as Error).name);
      throw new Refused("SERVICE_UNAVAILABLE");
    }
    if (!r.ok) {
      console.error("razorpay refused", method, r.status);
      throw new Refused("SERVICE_UNAVAILABLE");
    }
    return (await r.json()) as Record<string, unknown>;
  }

  async createLink(payment: Payment, backTo: string): Promise<{ id: string; url: string }> {
    const made = await this.call("POST", API, {
      amount: payment.amountPaise, currency: "INR", accept_partial: false, reference_id: payment.id,
      description: `StatementSense: ${payment.credits} report${payment.credits === 1 ? "" : "s"} for 30 days`,
      expire_by: Math.floor(Date.now() / 1000) + 3600, reminder_enable: false, notify: { sms: false, email: false },
      callback_url: backTo, callback_method: "get",
    });
    if (typeof made.id !== "string" || typeof made.short_url !== "string") throw new Refused("SERVICE_UNAVAILABLE");
    return { id: made.id, url: made.short_url };
  }

  async state(linkId: string): Promise<"pending" | "paid" | "cancelled"> {
    if (!LINK.test(linkId)) throw new Refused("SERVICE_UNAVAILABLE");
    const link = await this.call("GET", `${API}/${linkId}`);
    if (link.status === "paid" && Number(link.amount_paid) >= Number(link.amount)) return "paid";
    return link.status === "expired" || link.status === "cancelled" ? "cancelled" : "pending";
  }
}
