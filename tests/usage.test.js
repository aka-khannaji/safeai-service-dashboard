const test = require('node:test')
const assert = require('node:assert/strict')
const { loadUsage, cleanUsage } = require('../server/usage')

const raw = loadUsage()
const { rows, issues } = cleanUsage(raw)
const find = (date, service) => rows.filter(r => r.date === date && r.service === service)

test('load the original file and count each service-day once', () => {
  assert.deepEqual(raw, loadUsage())
  assert.equal(raw.length, 241)
  assert.equal(rows.length, 239)
  assert.equal(new Set(rows.map(r => r.date + r.service)).size, 239)
  assert.equal(find('2026-10-12', 'payments-api').length, 1)
  assert.equal(issues.filter(i => i.type === 'duplicate').length, 1)
})

test('keep the usual payment record and flag the gap without guessing', () => {
  for (const input of [raw, [...raw].reverse()]) {
    const result = cleanUsage(input)
    const day = result.rows.filter(r => r.date === '2026-10-19')
    assert.deepEqual(day.filter(r => r.service === 'payments-api').map(r => r.requests), [95398])
    assert.deepEqual(result.issues.filter(i => i.type === 'conflict').map(i => i.row.requests), [588035])
    assert.deepEqual(result.issues.filter(i => i.type === 'missingService'), [
      { type: 'missingService', date: '2026-10-19', service: 'web-gateway' }
    ])
  }
})

test('exclude only the affected metrics and retain the original warnings', () => {
  assert.deepEqual(rows.filter(r => r.p95_ms === null).map(r => [r.date, r.service]).sort(), [
    ['2026-10-05', 'media-resize'], ['2026-10-15', 'auth-api']
  ])
  assert.equal(issues.filter(i => i.type === 'missingLatency').length, 2)
  assert.deepEqual(issues.filter(i => i.type === 'negativeCost').map(i => i.row.cost_usd), [-130.28])
  const [search] = find('2026-10-09', 'search')
  assert.equal(search.cost_usd, null)
  assert.equal(search.requests, 273809)
  assert.equal(search.p95_ms, 248)
})

test('match the independent manual totals', () => {
  assert.equal(rows.reduce((sum, r) => sum + r.requests, 0), 44229319)
  assert.equal(rows.reduce((sum, r) => sum + r.errors, 0), 167518)
  const costs = rows.filter(r => r.cost_usd !== null)
  assert.equal(costs.length, 238)
  assert.equal(costs.reduce((sum, r) => sum + Math.round(r.cost_usd * 100), 0), 1671325)
})
