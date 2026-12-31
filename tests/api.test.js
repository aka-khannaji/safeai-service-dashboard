const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { createServer } = require('../server')
const { loadUsage } = require('../server/usage')
const fs = require('node:fs')
const path = require('node:path')

async function start(t, load, roster) {
  const server = createServer(load, roster)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port + '/api/usage'
}

test('GET matches the JSON example in README.md', async t => {
  const doc = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8')
  const example = JSON.parse(doc.split('```json')[1].split('```')[0])
  const url = await start(t, () => loadUsage().filter(r => r.cost_usd < 0), ['search'])
  const response = await fetch(url)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /^application\/json/)
  assert.deepEqual(await response.json(), example)
})

test('full dataset exposes normalized filters, cleaned rows and consistent issues', async t => {
  const url = await start(t)
  const { meta, rows, issues } = await (await fetch(url)).json()
  assert.deepEqual(meta, {
    startDate: '2026-10-01', endDate: '2026-10-30', sourceCount: 241, rowCount: 239,
    services: ['auth-api', 'ledger', 'media-resize', 'notifications', 'payments-api', 'reports', 'search', 'web-gateway']
  })
  assert.equal(rows.length, meta.rowCount)
  assert.deepEqual(issues.map(i => i.type).sort(),
    ['conflict', 'duplicate', 'missingLatency', 'missingLatency', 'missingService', 'negativeCost'])
  for (const issue of issues) {
    assert.deepEqual(Object.keys(issue).sort(), ['date', 'message', 'service', 'type'])
    assert.ok(meta.services.includes(issue.service))
    assert.ok(issue.message.length > 0)
  }
})

test('empty input has stable keys', async t => {
  const url = await start(t, () => [])
  assert.deepEqual(await (await fetch(url)).json(), {
    meta: { startDate: null, endDate: null, services: [], sourceCount: 0, rowCount: 0 },
    rows: [], issues: []
  })
})

test('HTTP errors use JSON and hide internal details', async t => {
  const url = await start(t, () => { throw new Error('private path') })
  for (const [route, method, status, code] of [
    [url, 'GET', 500, 'USAGE_UNAVAILABLE'],
    [url, 'POST', 405, 'METHOD_NOT_ALLOWED'],
    [url + '/unknown', 'GET', 404, 'NOT_FOUND']
  ]) {
    const response = await fetch(route, { method })
    assert.equal(response.status, status)
    const body = await response.json()
    assert.equal(body.error.code, code)
    assert.ok(body.error.message)
    assert.ok(!JSON.stringify(body).includes('private path'))
  }
  assert.equal(await (await fetch(url, { method: 'HEAD' })).text(), '')
})

test('a service missing for the entire file remains selectable with coverage warnings', async t => {
  const url = await start(t, () => loadUsage().filter(row => row.service !== 'search'))
  const data = await (await fetch(url)).json()
  assert.ok(data.meta.services.includes('search'))
  assert.equal(data.rows.some(row => row.service === 'search'), false)
  const gaps = data.issues.filter(i => i.type === 'missingService' && i.service === 'search')
  assert.equal(gaps.length, 30)
})
