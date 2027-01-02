interface Files { fetch(request: Request): Promise<Response> }
export interface Env {
  ASSETS: Files // the finished files in dist
  API: Files // the API, reached inside Cloudflare
}
/** The addresses in App.tsx */
const APP = /^\/(new-analysis|sign-in|billing|settings|support|workspaces(\/[^/]+(\/reports\/[^/]+)?)?)\/?$/

/** Answers everything except /assets and /report, which Cloudflare answers itself (_routes.json). */
export async function serve(request: Request, env: Env, rules: Record<string, string>): Promise<Response> {
  const url = new URL(request.url)
  if (/^\/api(\/|$)/.test(url.pathname)) return env.API.fetch(request)
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  const file = await env.ASSETS.fetch(APP.test(url.pathname) ? new Request(new URL('/app', url), request) : request)
  const answer = new Response(file.body, file)
  for (const [name, value] of Object.entries(rules)) answer.headers.set(name, value)
  return answer
}
