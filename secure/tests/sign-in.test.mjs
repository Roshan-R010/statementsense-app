// The website's sign-in switch (contracts/v2/sign-in.ts), with a stand-in for Supabase.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createSignIn } from "../../contracts/v2/sign-in.ts";

const url = "https://x.supabase.co", key = "sb_publishable_test";
function standIn(session) {
  const seen = { asked: null, listeners: new Set() };
  const change = (now) => { session = now; for (const tell of seen.listeners) tell("CHANGED", now); };
  const createClient = () => ({ auth: {
    getSession: async () => ({ data: { session } }),
    signInWithOAuth: async (ask) => { seen.asked = ask; return { error: null }; },
    signOut: async () => { change(null); return { error: null }; },
    onAuthStateChange: (tell) => { seen.listeners.add(tell); return { data: { subscription: { unsubscribe: () => seen.listeners.delete(tell) } } }; },
  } });
  return { seen, change, createClient };
}

test("off: every page opens, and Supabase is never contacted", async () => {
  const s = createSignIn({ on: false, createClient: () => assert.fail("contacted") });
  assert.deepEqual([await s.needed(), await s.token(), await s.withGoogle("/")], [false, null, true]);
  await s.signOut();
  s.onChange(() => assert.fail("told"))();
});
test("on: asks for sign-in, goes to Google, and forgets the person after signing out", async () => {
  const { seen, change, createClient } = standIn(null);
  const s = createSignIn({ on: true, url, key, createClient });
  assert.equal(await s.needed(), true);
  assert.equal(await s.withGoogle("https://site/"), true);
  assert.deepEqual(seen.asked, { provider: "google", options: { redirectTo: "https://site/" } });
  const told = [];
  const stop = s.onChange((x) => told.push(x));
  change({ access_token: "t", user: { id: "1" } });
  assert.deepEqual([await s.needed(), await s.token()], [false, "t"]);
  await s.signOut();
  assert.deepEqual([await s.needed(), await s.token(), told], [true, null, [true, false]]);
  stop();
  assert.equal(seen.listeners.size, 0);
});
test("on without its settings, or with the secret key, refuses to start", () => {
  const { createClient } = standIn(null);
  assert.throws(() => createSignIn({ on: true, createClient }), /missing/);
  assert.throws(() => createSignIn({ on: true, url, key: "sb_secret_x", createClient }), (e) => /publishable/.test(e.message) && !e.message.includes("sb_secret"));
});
