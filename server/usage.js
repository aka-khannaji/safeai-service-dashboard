const fs = require('node:fs')
const path = require('node:path')

function loadUsage() {
  const file = path.join(__dirname, '..', 'service-usage.json')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

function cleanUsage(raw, roster = []) {
  const groups = new Map()
  const issues = []
  const rows = []

  for (const row of raw) {
    const service = row.service.trim().toLowerCase()
    const key = [row.date, service, row.region].join('|')
    if (!groups.has(key)) groups.set(key, [])
    const group = groups.get(key)
    const duplicate = group.some(other =>
      Object.keys(row).every(field => row[field] === other[field])
    )
    if (duplicate) issues.push({ type: 'duplicate', row })
    else group.push(row)
  }

  for (const group of groups.values()) {
    const service = group[0].service.trim().toLowerCase()
    // Prefer a single canonical spelling. Leave ambiguous ties unresolved.
    const canonical = group.filter(row => row.service === service)
    const chosen = group.length === 1 ? group[0] :
      canonical.length === 1 ? canonical[0] : null

    for (const row of group) {
      if (row !== chosen) issues.push({ type: 'conflict', row })
    }
    if (!chosen) continue

    const cleaned = { ...chosen, service }
    if (chosen.p95_ms === null) issues.push({ type: 'missingLatency', row: chosen })
    if (chosen.cost_usd < 0) {
      issues.push({ type: 'negativeCost', row: chosen })
      cleaned.cost_usd = null
    }
    rows.push(cleaned)
  }

  const dates = new Set(raw.map(row => row.date))
  const services = new Set(raw.map(row => row.service.trim().toLowerCase()))
  for (const name of roster) services.add(name)
  const present = new Set(rows.map(row => row.date + '|' + row.service))
  for (const date of dates) {
    for (const service of services) {
      if (!present.has(date + '|' + service)) {
        issues.push({ type: 'missingService', date, service })
      }
    }
  }
  return { rows, issues }
}

module.exports = { loadUsage, cleanUsage }
