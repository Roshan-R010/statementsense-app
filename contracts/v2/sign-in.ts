// Sign-in for the website, with Google through Supabase. OFF until `on` is true: then every page opens without it.
// This only decides what the website shows. The API always checks the sign-in itself.
// How to connect it: README.md, "Sign-in".

type Session = { access_token: string; user: { id: string; email?: string } };
/** The part of `createClient` from @supabase/supabase-js used here. Passed in, so this folder needs no packages. */
type CreateClient = (url: string, key: string, options: { auth: { flowType: "pkce" } }) => {
  auth: {
    getSession(): Promise<{ data: { session: Session | null } }>;
    signInWithOAuth(ask: { provider: "google"; options: { redirectTo: string } }): Promise<{ error: unknown }>;
    signOut(): Promise<{ error: unknown }>;
    onAuthStateChange(tell: (event: string, session: Session | null) => void): { data: { subscription: { unsubscribe(): void } } };
  };
};

export interface SignIn {
  on: boolean;
  /** True: show the sign-in page. Always false while sign-in is off. */
  needed(): Promise<boolean>;
  /** Goes to Google, and comes back to `backTo`. False: it could not start, so show "Try again". */
  withGoogle(backTo: string): Promise<boolean>;
  signOut(): Promise<void>;
  /** For `Authorization: Bearer <token>`. Ask for it before every request: it changes about every hour. */
  token(): Promise<string | null>;
  /** Tells when someone signs in or out, also in another tab. Returns how to stop. */
  onChange(tell: (signedIn: boolean) => void): () => void;
}

export function createSignIn(settings: { on: boolean; url?: string; key?: string; createClient: CreateClient }): SignIn {
  const { on, url, key, createClient } = settings;
  if (!on) {
    return { on, needed: async () => false, withGoogle: async () => true, signOut: async () => {}, token: async () => null, onChange: () => () => {} };
  }
  if (!url || !key) throw new Error("Sign-in is on, but the Supabase address or publishable key is missing.");
  if (!key.startsWith("sb_publishable_")) throw new Error("Only the publishable key may be in the website.");
  const { auth } = createClient(url, key, { auth: { flowType: "pkce" } }); // no token in the address bar
  const token = async () => (await auth.getSession()).data.session?.access_token ?? null;
  return {
    on, token,
    needed: async () => (await token()) === null,
    withGoogle: async (backTo) => !(await auth.signInWithOAuth({ provider: "google", options: { redirectTo: backTo } })).error,
    signOut: async () => { await auth.signOut(); },
    onChange: (tell) => {
      const { subscription } = auth.onAuthStateChange((_, session) => tell(session !== null)).data;
      return () => subscription.unsubscribe();
    },
  };
}
