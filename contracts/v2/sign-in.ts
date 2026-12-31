// Sign-in for the website, with Google through Supabase. OFF until `on` is true: then every page opens without it.
// This only decides what the website shows. The API always checks the sign-in itself.
// How to connect it: README.md, "Sign-in".

type Session = { access_token: string; user: { id: string; email?: string } };
/** The part of `createClient` from @supabase/supabase-js used here. Passed in, so this folder needs no packages. */
type CreateClient = (url: string, key: string, options: { auth: { flowType: "pkce" } }) => {
  auth: {
    getSession(): Promise<{ data: { session: Session | null }; error: unknown }>;
    refreshSession(): Promise<{ data: { session: Session | null }; error: unknown }>;
    signInWithOAuth(ask: { provider: "google"; options: { redirectTo: string } }): Promise<{ error: unknown }>;
    signOut(options: { scope: "local" }): Promise<{ error: unknown }>;
    onAuthStateChange(tell: (event: string, session: Session | null) => void): { data: { subscription: { unsubscribe(): void } } };
  };
};

/** The sign-in service gave no answer. The person is still signed in: say "try again", not "sign in". */
export class NotReachable extends Error {}

export interface SignIn {
  on: boolean;
  /** Who is signed in. null: show the sign-in page. "sample" while sign-in is off. Throws NotReachable. */
  person(): Promise<string | null>;
  /** Goes to Google, and comes back to `backTo`. False: it could not start, so show "Try again". */
  withGoogle(backTo: string): Promise<boolean>;
  /** In this browser, all its tabs. Other devices stay signed in. */
  signOut(): Promise<void>;
  /** For `Authorization: Bearer <token>`. Ask for it before every request: it changes about every hour. Throws NotReachable. */
  token(): Promise<string | null>;
  /** After our API refused this token: a newer one. null: the sign-in has really ended. Throws NotReachable. */
  renew(refused: string): Promise<string | null>;
  /** Tells who signed in, or null when they signed out, also in another tab. Returns how to stop. */
  onChange(tell: (person: string | null) => void): () => void;
}

export function createSignIn(settings: { on: boolean; url?: string; key?: string; createClient: CreateClient }): SignIn {
  const { on, url, key, createClient } = settings;
  if (!on) {
    return { on, person: async () => "sample", withGoogle: async () => true, signOut: async () => {}, token: async () => null, renew: async () => null, onChange: () => () => {} };
  }
  if (!url || !key) throw new Error("Sign-in is on, but the Supabase address or publishable key is missing.");
  if (!key.startsWith("sb_publishable_")) throw new Error("Only the publishable key may be in the website.");
  const { auth } = createClient(url, key, { auth: { flowType: "pkce" } }); // no token in the address bar
  const sessionOf = ({ data, error }: { data: { session: Session | null }; error: unknown }) => {
    // Supabase keeps the sign-in in the browser then, and says so only in this error
    if (!data.session && (error as { name?: string } | null)?.name === "AuthRetryableFetchError") throw new NotReachable();
    return data.session;
  };
  const session = async () => sessionOf(await auth.getSession());
  const token = async () => (await session())?.access_token ?? null;
  return {
    on, token,
    person: async () => (await session())?.user.id ?? null,
    renew: async (refused) => {
      const changed = async () => { const now = await token(); return now === refused ? null : now; };
      // Another request or tab may have renewed it already. A failed renewal can also mean that another tab was faster
      return (await changed()) ?? sessionOf(await auth.refreshSession())?.access_token ?? (await changed());
    },
    withGoogle: async (backTo) => !(await auth.signInWithOAuth({ provider: "google", options: { redirectTo: backTo } })).error,
    signOut: async () => { await auth.signOut({ scope: "local" }); },
    onChange: (tell) => {
      const { subscription } = auth.onAuthStateChange((event, session) => {
        if (event !== "INITIAL_SESSION") tell(session?.user.id ?? null); // person() answers that, and knows "not reachable" from "signed out"
      }).data;
      return () => subscription.unsubscribe();
    },
  };
}
