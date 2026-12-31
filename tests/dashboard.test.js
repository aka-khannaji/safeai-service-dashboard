const test = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('../server')
const { once } = require('node:events')
const { dashboard, totals } = require('../src/metrics.mjs')

test('rates use total requests and handle no traffic', () => {
  assert.equal(totals([{requests: 1, errors: 1}, {requests: 99, errors: 0}]).rate, 1)
  assert.equal(totals([]).rate, null)
})

test('page assets and API support the default view and filters', async t => {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  for (const path of ['/', '/style.css', '/app.js']) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200)
    assert.ok((await response.text()).length > 100)
  }
  const data = await (await fetch(base + '/api/usage')).json()
  const week = dashboard(data, '2026-10-24', '2026-10-30', '', '')
  assert.equal(week.services.length, 8)
  assert.equal(week.alert.name, 'search')
  assert.equal(week.alert.old.toFixed(2), '0.84')
  assert.equal(week.alert.rate.toFixed(2), '2.70')
  assert.equal(week.services.find(s => s.name === 'web-gateway').delta, null)
  const search = dashboard(data, '2026-10-24', '2026-10-30', 'search', 'SOUTHEAST')
  assert.equal(search.requests, 1564182)
  assert.equal(dashboard(data, '2026-10-30', '2026-10-30', 'search', '').requests, 276439)
  assert.equal(dashboard(data, '2026-10-30', '2026-10-30', 'search', 'ledger').services.length, 0)
  const full = dashboard(data, '2026-10-01', '2026-10-30', '', '')
  assert.equal(full.issues.length, 6)
  assert.equal(full.alert, undefined)
})
