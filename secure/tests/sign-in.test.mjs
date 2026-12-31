// The website's sign-in switch (contracts/v2/sign-in.ts), with a stand-in for Supabase.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createSignIn, NotReachable } from "../../contracts/v2/sign-in.ts";

const url = "https://x.supabase.co", key = "sb_publishable_test";
function standIn(session) {
  const seen = { asked: null, listeners: new Set() };
  const change = (now) => { session = now; for (const tell of seen.listeners) tell("CHANGED", now); };
  const createClient = () => ({ auth: {
    getSession: async () => (seen.away ? { data: { session: null }, error: { name: "AuthRetryableFetchError" } } : { data: { session }, error: null }),
    refreshSession: async () => { seen.renewed = (seen.renewed ?? 0) + 1; if (seen.next) change(seen.next); return seen.next ? { data: { session }, error: null } : { data: { session: null }, error: { name: "AuthApiError" } }; },
    signInWithOAuth: async (ask) => { seen.asked = ask; return { error: null }; },
    signOut: async (options) => { seen.scope = options?.scope; change(null); return { error: null }; },
    onAuthStateChange: (tell) => { seen.listeners.add(tell); return { data: { subscription: { unsubscribe: () => seen.listeners.delete(tell) } } }; },
  } });
  return { seen, change, createClient };
}

test("off: every page opens, and Supabase is never contacted", async () => {
  const s = createSignIn({ on: false, createClient: () => assert.fail("contacted") });
  assert.deepEqual([await s.person(), await s.token(), await s.withGoogle("/")], ["sample", null, true]);
  await s.signOut();
  s.onChange(() => assert.fail("told"))();
});
test("on: asks for sign-in, goes to Google, and forgets the person after signing out", async () => {
  const { seen, change, createClient } = standIn(null);
  const s = createSignIn({ on: true, url, key, createClient });
  assert.equal(await s.person(), null);
  assert.equal(await s.withGoogle("https://site/"), true);
  assert.deepEqual(seen.asked, { provider: "google", options: { redirectTo: "https://site/" } });
  const told = [];
  const stop = s.onChange((x) => told.push(x));
  change({ access_token: "t", user: { id: "1" } });
  assert.deepEqual([await s.person(), await s.token()], ["1", "t"]);
  await s.signOut();
  assert.deepEqual([await s.person(), await s.token(), told], [null, null, ["1", null]]);
  assert.equal(seen.scope, "local", "other devices stay signed in");
  stop();
  assert.equal(seen.listeners.size, 0);
});
test("no answer from the sign-in service is not the same as signed out", async () => {
  const { seen, createClient } = standIn({ access_token: "t", user: { id: "1" } });
  const s = createSignIn({ on: true, url, key, createClient });
  seen.away = true;
  for (const ask of [s.person, s.token, () => s.renew("t")]) await assert.rejects(ask, NotReachable);
  seen.away = false;
  assert.equal(await s.person(), "1");
  const told = [];
  s.onChange((x) => told.push(x));
  for (const tell of seen.listeners) tell("INITIAL_SESSION", null);
  assert.deepEqual(told, []);
});
test("a refused token is renewed once, or taken from another tab; a dead sign-in gives null", async () => {
  const { seen, change, createClient } = standIn({ access_token: "old", user: { id: "1" } });
  const s = createSignIn({ on: true, url, key, createClient });
  seen.next = { access_token: "new", user: { id: "1" } };
  assert.deepEqual([await s.renew("old"), seen.renewed], ["new", 1]);
  assert.deepEqual([await s.renew("old"), seen.renewed], ["new", 1], "already newer: nothing is asked");
  seen.next = null;
  assert.equal(await s.renew("new"), null);
  change(null);
  assert.equal(await s.renew("new"), null);
});
test("on without its settings, or with the secret key, refuses to start", () => {
  const { createClient } = standIn(null);
  assert.throws(() => createSignIn({ on: true, createClient }), /missing/);
  assert.throws(() => createSignIn({ on: true, url, key: "sb_secret_x", createClient }), (e) => /publishable/.test(e.message) && !e.message.includes("sb_secret"));
});
