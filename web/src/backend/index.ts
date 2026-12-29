// The website's only door to data. VITE_SIGN_IN=on: real people and our API. Anything else: sample data, no sign-in.
import { createClient } from '@supabase/supabase-js'
import { createSignIn } from '../../../contracts/v2/sign-in'
import { realBackend } from './real'
import { sampleBackend } from './sample'

export const signIn = createSignIn({ on: import.meta.env.VITE_SIGN_IN === 'on', url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_KEY, createClient })
export const backend = signIn.on ? realBackend(signIn) : sampleBackend()
/** Call it after buying credits: the number at the top of the page is loaded again. */
export const creditsChanged = () => window.dispatchEvent(new Event('credits-changed'))
export { Problem, problemOf } from './backend'
export { forget, forgetAll, preload, remember, useLoaded } from './use-loaded'
