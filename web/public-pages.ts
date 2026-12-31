import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build as bundle } from 'esbuild'
import { createServer, loadEnv, type Plugin, type ResolvedConfig } from 'vite'

type Ready = typeof import('./src/ready-made')
const safe = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const inHead = (html: string, title: string, more: string) => html.replace(/<title>[^<]*<\/title><meta name="description"[^>]*>/, () => `<title>${safe(title)}</title>${more}`)

/** The lines Google and link previews read. site: "https://our-address". Without it the ones that need the whole address are left out. */
function head(html: string, { heads }: Ready, path: string, site: string) {
  const { title, about, address } = heads[path]
  const lines = [`<meta name="description" content="${safe(about)}"/>`, `<meta property="og:type" content="website"/>`, `<meta property="og:site_name" content="StatementSense"/>`,
    `<meta property="og:title" content="${safe(title)}"/>`, `<meta property="og:description" content="${safe(about)}"/>`]
  if (site) lines.push(`<link rel="canonical" href="${site}${address}"/>`, `<meta property="og:url" content="${site}${address}"/>`, `<meta property="og:image" content="${site}/share.jpg"/>`,
    `<meta property="og:image:width" content="1200"/>`, `<meta property="og:image:height" content="630"/>`, `<meta name="twitter:card" content="summary_large_image"/>`)
  return inHead(html, title, lines.join(''))
}
const hidden = (html: string) => inHead(html, 'StatementSense', '<meta name="robots" content="noindex"/>')

// "/" is the app for someone who is signed in: they do not see the front page for a moment first. Same rule as App.tsx
const forApp = `<script>try{if(/[?&]code=/.test(location.search)||Object.keys(localStorage).some(function(k){return /^sb-.*-auth-token$/.test(k)}))document.getElementById('root').textContent=''}catch(e){}</script>`

/** What the browser may load and send on our pages. Something else that got into a page does not run and cannot send anything away. */
function rules(pages: string[], supabase: string) {
  const own = new Set(pages.flatMap(html => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`)))
  return [`default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval' ${[...own].join(' ')}`, `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`, `font-src 'self' data: https://fonts.gstatic.com`,
    `img-src 'self' data: blob:`, `connect-src 'self' ${supabase}`.trim(), `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`].join('; ')
}

/**
 * After building, dist holds one finished HTML file for each public page (index.html, pricing.html ...), robots.txt and sitemap.xml.
 * app.html is for every other address of the app (/workspaces/..., /billing, /sign-in): the host must answer with it there.
 * For Cloudflare: _worker.js (host/worker.ts, with the rules for the browser), 404.html, _headers and _routes.json.
 * SITE_URL is the address the website will have. While developing only the lines in the head are filled in.
 */
export function publicPages(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'public-pages',
    configResolved(resolved) { config = resolved },
    transformIndexHtml: { order: 'pre', async handler(html, { server, originalUrl }) {
      if (!server) return html
      const ready = await server.ssrLoadModule('/src/ready-made.tsx') as Ready
      const path = (originalUrl ?? '/').split(/[?#]/)[0].replace(/\/+$/, '') || '/'
      return ready.heads[path] ? head(html, ready, path, server.resolvedUrls?.local[0]?.replace(/\/$/, '') ?? '') : hidden(html)
    } },
    async closeBundle() {
      if (config.command !== 'build') return
      const out = resolve(config.root, config.build.outDir), site = (process.env.SITE_URL ?? '').replace(/\/+$/, '')
      const server = await createServer({ configFile: false, root: config.root, mode: config.mode, logLevel: 'error', appType: 'custom', cacheDir: join(tmpdir(), 'statementsense-build'),
        optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
      try {
        const ready = await server.ssrLoadModule('/src/ready-made.tsx') as Ready
        const shell = readFileSync(join(out, 'index.html'), 'utf8'), start = shell.indexOf('<div id="root">'), end = shell.indexOf('</body>')
        if (start < 0 || end < 0) throw new Error('index.html has no root')

        writeFileSync(join(out, 'app.html'), hidden(shell))
        for (const path of Object.keys(ready.heads)) {
          const page = `${shell.slice(0, start)}<div id="root">${ready.pageHtml(path)}</div>${path === '/' ? forApp : ''}${shell.slice(end)}`
          writeFileSync(join(out, path === '/' ? 'index.html' : `${path.slice(1)}.html`), head(page, ready, path, site))
        }
        const pages = readdirSync(out).filter(name => name.endsWith('.html')).map(name => readFileSync(join(out, name), 'utf8'))
        const headers = { 'Content-Security-Policy': rules(pages, loadEnv(config.mode, config.root, 'VITE_').VITE_SUPABASE_URL ?? ''), 'Strict-Transport-Security': 'max-age=31536000',
          'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' }
        writeFileSync(join(out, '404.html'), hidden(shell))
        writeFileSync(join(out, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n`)
        writeFileSync(join(out, '_routes.json'), JSON.stringify({ version: 1, include: ['/*'], exclude: ['/assets/*', '/report/*'] }))
        await bundle({ entryPoints: [join(config.root, 'host/worker.ts')], outfile: join(out, '_worker.js'), bundle: true, format: 'esm', target: 'es2022', define: { RULES: JSON.stringify(headers) }, logLevel: 'warning' })
        const addresses = [...new Set(Object.values(ready.heads).map(item => item.address))]
        writeFileSync(join(out, 'robots.txt'), `User-agent: *\nDisallow: /api/\n${site && `\nSitemap: ${site}/sitemap.xml\n`}`)
        if (site) writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.map(address => `  <url><loc>${site}${address}</loc></url>`).join('\n')}\n</urlset>\n`)
        else config.logger.warn('SITE_URL is not set: no sitemap.xml, and no picture or address for link previews.')
      } finally { await server.close() }
    },
  }
}
