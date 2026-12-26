// Writes api/.dev.vars (the API's settings, never in git) from ../.env, and makes the key pair for statement passwords
// once. The private half stays outside this folder and later goes only to the server that reads statements.
// Run: node local-settings.mjs. Prints no key.
import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const env = readFileSync(here("../.env"), "utf8");
const get = (name) => (env.match(new RegExp(`^${name}=(.*)$`, "m"))?.[1] ?? "").trim().replace(/^["']|["']$/g, "");
const project = /postgres\.([a-z0-9]{20})|db\.([a-z0-9]{20})\./.exec(get("DATABASE_URL"));
if (!project || !get("SUPABASE_SECRET_KEY")) throw new Error("../.env needs DATABASE_URL and SUPABASE_SECRET_KEY");

const folder = join(homedir(), ".statementsense"), file = join(folder, "worker-private.pem");
if (!existsSync(file)) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(file, generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600, flag: "wx" });
  console.log("made", file);
}
const settings = {
  SUPABASE_URL: `https://${project[1] ?? project[2]}.supabase.co`,
  SUPABASE_SECRET_KEY: get("SUPABASE_SECRET_KEY"),
  WORKER_PUBLIC_KEY: createPublicKey(createPrivateKey(readFileSync(file))).export({ type: "spki", format: "der" }).toString("base64"),
  APP_URL: get("APP_URL") || "http://127.0.0.1:5180",
};
for (const name of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]) if (get(name)) settings[name] = get(name);
writeFileSync(here(".dev.vars"), Object.entries(settings).map(([k, v]) => `${k}="${v}"\n`).join(""), { mode: 0o600 });
console.log("wrote api/.dev.vars:", Object.keys(settings).join(", "));
