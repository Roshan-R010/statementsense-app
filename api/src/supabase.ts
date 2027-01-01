// The only file that talks to Supabase. The secret key goes in "apikey" and never leaves the server.
import { isCode, Refused } from "./errors.ts";

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  WORKER_PUBLIC_KEY: string; // seals statement passwords: base64 of the worker's RSA public key (SPKI)
  APP_URL: string; // where the website is, without a slash at the end: people come back here after paying
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RESEND_API_KEY?: string; // without it no emails are sent
  EMAIL_FROM?: string; // "StatementSense <hello@our-domain>", once the domain is verified at Resend
  ADMIN_USER_ID?: string; // the one account that may open /stats. Its id, not its email: an id cannot be taken over. Without it: nobody
  LIMITER?: { limit(ask: { key: string }): Promise<{ success: boolean }> }; // Cloudflare's: requests a minute
}

/** From Supabase's own sign-in. */
export interface Person { id: string; email?: string; created_at?: string; last_sign_in_at?: string }

const BUCKET = "files";
export const DOWNLOAD_SECONDS = 300;

export class Supabase {
  private env: Env;
  private send: typeof fetch;
  constructor(env: Env, send: typeof fetch) {
    this.env = env;
    this.send = send;
  }

  private async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    try {
      return await this.send(this.env.SUPABASE_URL + path, {
        method, signal: AbortSignal.timeout(15_000),
        headers: { apikey: this.env.SUPABASE_SECRET_KEY, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      console.error("supabase unreachable", method, (e as Error).name);
      throw new Refused("SERVICE_UNAVAILABLE");
    }
  }

  /** The signed-in person. Supabase checks the token itself, so signing out or deleting the account counts at once. */
  async user(token: string): Promise<Person> {
    const r = await this.call("GET", "/auth/v1/user", undefined, { authorization: `Bearer ${token}` });
    if (r.status >= 500 || r.status === 429) throw new Refused("SERVICE_UNAVAILABLE");
    const person = r.ok ? ((await r.json()) as Person) : null;
    if (typeof person?.id !== "string") throw new Refused("NOT_SIGNED_IN");
    return person;
  }

  /** Runs one of our database functions. */
  async run<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const r = await this.call("POST", `/rest/v1/rpc/${name}`, args);
    const text = await r.text();
    if (r.ok) return (text ? JSON.parse(text) : null) as T;
    let e: { message?: unknown; details?: unknown; code?: unknown } = {};
    try { e = JSON.parse(text); } catch { /* not JSON: reported below */ }
    if (isCode(e.message)) throw new Refused(e.message, typeof e.details === "string" ? e.details : undefined);
    console.error("database function failed", name, r.status, e.code); // never the message: it can hold customer data
    throw new Refused("SERVICE_UNAVAILABLE");
  }

  private async storage(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
    const r = await this.call(method, `/storage/v1${path}`, body);
    if (!r.ok) {
      console.error("storage failed", method, r.status);
      throw new Refused("SERVICE_UNAVAILABLE");
    }
    return (await r.json()) as Record<string, unknown>;
  }

  /** An address the browser can PUT one file to. */
  async uploadUrl(path: string): Promise<string> {
    const { url } = await this.storage("POST", `/object/upload/sign/${BUCKET}/${path}`, {});
    if (typeof url !== "string") throw new Refused("SERVICE_UNAVAILABLE");
    return `${this.env.SUPABASE_URL}/storage/v1${url}`;
  }

  /** The stored file's size, or null when it is not there. */
  async size(path: string): Promise<number | null> {
    const r = await this.call("GET", `/storage/v1/object/info/${BUCKET}/${path}`);
    if (r.status === 400 || r.status === 404) return null;
    if (!r.ok) throw new Refused("SERVICE_UNAVAILABLE");
    const { size } = (await r.json()) as { size?: unknown };
    return typeof size === "number" ? size : null;
  }

  async downloadUrl(path: string, fileName: string): Promise<string> {
    const { signedURL } = await this.storage("POST", `/object/sign/${BUCKET}/${path}`, { expiresIn: DOWNLOAD_SECONDS });
    if (typeof signedURL !== "string") throw new Refused("SERVICE_UNAVAILABLE");
    return `${this.env.SUPABASE_URL}/storage/v1${signedURL}&download=${encodeURIComponent(fileName)}`;
  }

  /** Deletes the sign-in, and with it everything the person has. Files follow within minutes (clean_up). */
  async deleteUser(id: string): Promise<void> {
    const r = await this.call("DELETE", `/auth/v1/admin/users/${id}`, {});
    if (!r.ok) {
      console.error("account not deleted", r.status);
      throw new Refused("SERVICE_UNAVAILABLE");
    }
  }

  /** Locks a password so that only the worker can read it. */
  async seal(password: string): Promise<string> {
    const der = Uint8Array.from(atob(this.env.WORKER_PUBLIC_KEY), (c) => c.charCodeAt(0));
    const rsa = { name: "RSA-OAEP", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("spki", der, rsa, false, ["encrypt"]);
    const sealed = await crypto.subtle.encrypt(rsa, key, new TextEncoder().encode(password));
    return btoa(String.fromCharCode(...new Uint8Array(sealed)));
  }
}
