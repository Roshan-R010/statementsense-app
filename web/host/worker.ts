// Runs on Cloudflare in front of the website. The finished files in dist are answered by Cloudflare itself, before this.
interface Env {
  ASSETS: { fetch(url: URL): Promise<Response> }
  API: { fetch(request: Request): Promise<Response> } // the API, reached inside Cloudflare
}
/** The addresses in App.tsx */
const APP = /^\/(new-analysis|sign-in|billing|settings|workspaces(\/[^/]+(\/reports\/[^/]+)?)?)\/?$/

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (/^\/api(\/|$)/.test(url.pathname)) return env.API.fetch(request)
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
    if (/^\/(assets|report)\//.test(url.pathname)) return new Response(null, { status: 404 })
    const app = await env.ASSETS.fetch(new URL('/app', url))
    return new Response(app.body, { status: APP.test(url.pathname) ? 200 : 404, headers: app.headers })
  },
}
