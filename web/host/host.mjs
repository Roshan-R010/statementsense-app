// Puts the website online.  npm run host            builds and checks, uploads nothing
//                           npm run host -- --live  also uploads it, and tries it there
// SITE_URL is for another address, once there is one.
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const site = (process.env.SITE_URL || 'https://statementsense.pages.dev').replace(/\/+$/, ''), live = process.argv.includes('--live')
const stop = why => { console.error(`STOP: ${why}`); process.exit(1) }
const out = command => execSync(command, { encoding: 'utf8' }).trim()
const run = command => execSync(command, { stdio: 'inherit', env: { ...process.env, SITE_URL: site } })

if (!/^https:\/\/[a-z0-9.-]+$/.test(site)) stop('SITE_URL must be the address, such as https://statementsense.in')
const settings = existsSync('.env.local') ? readFileSync('.env.local', 'utf8') : ''
if (!/^VITE_SIGN_IN=on\s*$/m.test(settings)) stop('VITE_SIGN_IN is not on in web/.env.local: visitors would get sample data')
if (live) {
  if (out('git status --porcelain -- .. ')) stop('some changes are not committed')
  run('git fetch -q origin main')
  if (out('git diff --stat HEAD origin/main -- . ../contracts')) stop('this is not the website that is in main')
}
run('npm test'); run('npm run build')

const texts = readdirSync('dist', { recursive: true }).filter(name => /\.(html|js|mjs|css|txt|xml)$/.test(name)).map(name => readFileSync(`dist/${name}`, 'utf8')).join('\n')
for (const [what, found] of [['a secret key', /sb_secret_\w{8}|rzp_(live|test)_\w{8}|sk-ant-\w{4}|BEGIN (RSA )?PRIVATE/], ['an address of this computer', /https?:\/\/(localhost|127\.0\.0\.1):(5180|8787)/]])
  if (found.test(texts)) stop(`the website holds ${what}`)
if (!readFileSync('dist/sitemap.xml', 'utf8').includes(`<loc>${site}/</loc>`)) stop('the sitemap has another address')

if (!live) { console.log('READY. Nothing was uploaded.'); process.exit(0) }
run('npx wrangler pages deploy --branch main')

const wrong = []
for (const [path, status] of [['/', 200], ['/pricing', 200], ['/sample-report', 200], ['/banks', 200], ['/privacy', 200], ['/support', 200], ['/billing', 200], ['/workspaces/a', 200], ['/nothing', 404], ['/assets/none.js', 404], ['/api/account', 401], ['/robots.txt', 200], ['/sitemap.xml', 200]]) {
  let got
  for (let i = 0; i < 6; i++) { // a new address takes a moment
    got = await fetch(site + path, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
    if (got?.status === status) break
    await new Promise(done => setTimeout(done, 5_000))
  }
  if (got?.status !== status) wrong.push(`${path}: ${got?.status ?? 'no answer'}, not ${status}`)
  else if (path === '/' && !got.headers.get('content-security-policy')) wrong.push('/: the rules for the browser are missing')
}
if (wrong.length) stop(`it is online, but:\n${wrong.join('\n')}`)
console.log(`ONLINE: ${site}`)
