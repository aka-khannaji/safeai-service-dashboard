// Date strings use UTC so local time zones cannot shift a day.
export function shift(date, days) {
  const time = Date.parse(date) + days * 86400000
  return new Date(time).toISOString().slice(0, 10)
}

export function totals(rows) {
  // Add counts first. Averaging daily rates would overweight quiet days.
  let requests = 0
  let errors = 0
  for (const row of rows) {
    requests += row.requests
    errors += row.errors
  }
  return { requests, rate: requests ? errors / requests * 100 : null }
}

export function dashboard(data, start, end, service, query) {
  const days = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
  const before = shift(start, -days)
  // Search narrows the service dropdown selection.
  const names = data.meta.services.filter(name => {
    const region = data.rows.find(row => row.service === name)?.region || ''
    return (!service || name === service) &&
      (name + ' ' + region).includes(query.trim().toLowerCase())
  })
  const matches = row => names.includes(row.service) && row.date >= start && row.date <= end
  const rows = data.rows.filter(matches).sort((a,b) => a.date.localeCompare(b.date))
  const previous = data.rows.filter(r => names.includes(r.service) && r.date >= before && r.date < start)
  const dates = Array.from({length: days}, (_, i) => shift(start, i))
  const daily = dates.map(date => {
    const group = rows.filter(r => r.date === date)
    return group.length ? totals(group) : null
  })
  const services = []
  for (const name of names) {
    const current = rows.filter(r => r.service === name)
    if (!current.length) continue
    const past = previous.filter(r => r.service === name)
    // A missing day could make the change misleading.
    const complete = new Set(current.map(r => r.date)).size === days &&
      new Set(past.map(r => r.date)).size === days
    const old = complete ? totals(past).rate : null
    const {requests, rate} = totals(current)
    const delta = old === null || rate === null ? null : rate - old
    services.push({ name, requests, rate, old, delta, latest: current.at(-1) })
  }
  services.sort((a,b) => (b.rate ?? -1) - (a.rate ?? -1))
  // Require both a doubling and a rise of at least 0.5 percentage points.
  const alert = services.filter(s => s.delta >= 0.5 && s.rate >= 2 * s.old)
    .sort((a,b) => b.delta - a.delta)[0]
  return { ...totals(rows), daily, services, alert, days, issues: data.issues.filter(matches) }
}

