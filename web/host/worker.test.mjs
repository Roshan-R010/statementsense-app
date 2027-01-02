// The website's own small server. Run: npm test
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { serve } from './serve.ts'

const files = { '/': 'front page', '/pricing': 'prices', '/app': 'the app' }
let asked
beforeEach(() => { asked = [] })
const env = {
  // As Cloudflare Pages does: an unknown address gets 404.html, which is the app
  ASSETS: { fetch: async request => { const got = files[new URL(request.url).pathname]; return new Response(got ?? 'the app', { status: got ? 200 : 404, headers: { etag: 'x' } }) } },
  API: { fetch: async request => { asked.push(request); return new Response('{}', { status: 401 }) } },
}
const get = (path, more) => serve(new Request(`https://site.example${path}`, more), env, { 'Content-Security-Policy': 'rules' })
const seen = async answer => [answer.status, await answer.text(), answer.headers.get('content-security-policy')]

test('/api goes to our API as it is, with the sign-in and the visitor\'s address', async () => {
  const answer = await get('/api/reports?cursor=1', { method: 'POST', body: '{"a":1}', headers: { authorization: 'Bearer t', 'cf-connecting-ip': '1.2.3.4' } })
  const [request] = asked
  assert.equal(answer.status, 401)
  assert.deepEqual([request.method, new URL(request.url).pathname, new URL(request.url).search, request.headers.get('authorization'), request.headers.get('cf-connecting-ip'), await request.text()],
    ['POST', '/api/reports', '?cursor=1', 'Bearer t', '1.2.3.4', '{"a":1}'])
})

test('a public page is its own file, with the rules for the browser', async () => {
  assert.deepEqual(await seen(await get('/')), [200, 'front page', 'rules'])
  assert.deepEqual(await seen(await get('/pricing?from=x')), [200, 'prices', 'rules'])
})

test('the app opens at its own addresses', async () => {
  for (const path of ['/new-analysis', '/sign-in', '/billing?payment=1', '/settings', '/support', '/workspaces', '/workspaces/', '/workspaces/a', '/workspaces/a/reports/b'])
    assert.deepEqual(await seen(await get(path)), [200, 'the app', 'rules'], path)
})

test('a wrong address shows "Page not found", and search engines are told', async () => {
  for (const path of ['/nothing', '/workspaces/a/b', '/workspaces/a/reports/b/c', '/apis', '/.env']) assert.deepEqual(await seen(await get(path)), [404, 'the app', 'rules'], path)
  assert.equal(asked.length, 0)
})

test('nothing can be sent to a page', async () => {
  assert.equal((await get('/billing', { method: 'POST', body: 'x' })).status, 405)
})
