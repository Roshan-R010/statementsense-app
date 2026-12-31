// Runs on Cloudflare in front of the website. The build puts it in dist/_worker.js, with the rules of that build.
import { serve, type Env } from './serve.ts'
declare const RULES: Record<string, string>

export default { fetch: (request: Request, env: Env) => serve(request, env, RULES) }
