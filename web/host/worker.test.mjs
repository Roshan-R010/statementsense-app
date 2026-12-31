// The website's own small server. Run: npm test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from './worker.ts'

const files = { '/app': ['the app', { 'content-security-policy': 'rules' }] }
const asked = []
const env = {
  ASSETS: { fetch: async url => { const got = files[new URL(url).pathname]; return got ? new Response(got[0], { headers: { ...got[1], etag: 'x' } }) : new Response(null, { status: 404 }) } },
  API: { fetch: async request => { asked.push(request); return new Response('{}', { status: 401 }) } },
}
const get = (path, more) => worker.fetch(new Request(`https://site.example${path}`, more), env)

test('/api goes to our API as it is, with the sign-in and the visitor\'s address', async () => {
  const answer = await get('/api/reports?cursor=1', { method: 'POST', body: '{"a":1}', headers: { authorization: 'Bearer t', 'cf-connecting-ip': '1.2.3.4' } })
  const [request] = asked
  assert.equal(answer.status, 401)
  assert.deepEqual([request.method, new URL(request.url).pathname, new URL(request.url).search, request.headers.get('authorization'), request.headers.get('cf-connecting-ip'), await request.text()],
    ['POST', '/api/reports', '?cursor=1', 'Bearer t', '1.2.3.4', '{"a":1}'])
})

test('the app opens at its own addresses, with the rules for the browser', async () => {
  for (const path of ['/new-analysis', '/sign-in', '/billing?payment=1', '/settings', '/workspaces', '/workspaces/', '/workspaces/a', '/workspaces/a/reports/b']) {
    const answer = await get(path)
    assert.deepEqual([answer.status, await answer.text(), answer.headers.get('content-security-policy')], [200, 'the app', 'rules'], path)
  }
})

test('a wrong address shows "Page not found", and search engines are told', async () => {
  for (const path of ['/nothing', '/workspaces/a/b', '/workspaces/a/reports/b/c', '/apis', '/.env']) assert.equal((await get(path)).status, 404, path)
  assert.equal(await (await get('/nothing')).text(), 'the app')
})

test('a missing file is no page', async () => {
  for (const path of ['/assets/old.js', '/report/none.pdf']) {
    const answer = await get(path)
    assert.deepEqual([answer.status, await answer.text()], [404, ''], path)
  }
})

test('nothing can be sent to a page', async () => {
  assert.equal((await get('/billing', { method: 'POST', body: 'x' })).status, 405)
})
