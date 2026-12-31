const servePage = require('./page')
const http = require('node:http')
const { loadUsage, cleanUsage } = require('./usage')

function formatIssue(issue) {
  const source = issue.row || issue
  const messages = {
    duplicate: 'Removed an identical copy.',
    conflict: 'Excluded a conflicting record for ' + source.service + '.',
    missingService: 'No usable record for this service.',
    missingLatency: 'Daily P95 latency is unavailable.'
  }
  let message = messages[issue.type]
  if (issue.type === 'negativeCost') {
    message = 'Excluded -$' + Math.abs(source.cost_usd).toFixed(2) + ' from spend pending review.'
  }
  return {
    type: issue.type,
    date: source.date,
    service: source.service.trim().toLowerCase(),
    message
  }
}

// A service can disappear from the file entirely. Keep the expected roster separately.
const expectedServices = [
  'auth-api', 'ledger', 'media-resize', 'notifications',
  'payments-api', 'reports', 'search', 'web-gateway'
]

function usageResponse(raw, roster) {
  const { rows, issues } = cleanUsage(raw, roster)
  const dates = raw.map(row => row.date).sort()
  const names = raw.map(row => row.service.trim().toLowerCase())
  const meta = {
    startDate: dates[0] ?? null,
    endDate: dates.at(-1) ?? null,
    services: raw.length ? [...new Set([...roster, ...names])].sort() : [],
    sourceCount: raw.length,
    rowCount: rows.length
  }
  return { meta, rows, issues: issues.map(formatIssue) }
}

function createServer(load = loadUsage, roster = expectedServices) {
  return http.createServer((req, res) => {
    function send(status, body) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(body))
    }

    const route = req.url.split('?')[0]
    if (servePage(req, res, route)) return
    if (route !== '/api/usage') {
      return send(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } })
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.setHeader('Allow', 'GET, HEAD')
      return send(405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Use GET or HEAD.' } })
    }
    try {
      send(200, usageResponse(load(), roster))
    } catch (error) {
      send(500, { error: { code: 'USAGE_UNAVAILABLE', message: 'Unable to load usage data.' } })
    }
  })
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3001)
  // A hosted platform assigns PORT and routes to the container, so the port has to be
  // bound on every interface there. Locally, stay on loopback.
  const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1')
  const server = createServer()
  // If the default port is taken, print the free port chosen by the OS.
  server.once('error', error => {
    if (!['EADDRINUSE', 'EACCES'].includes(error.code) || process.env.PORT) throw error
    server.listen(0, '127.0.0.1')
  })
  server.on('listening', () => {
    const bound = server.address().port
    console.log(
      host === '127.0.0.1'
        ? 'Dashboard at http://127.0.0.1:' + bound + '/'
        : 'Dashboard listening on port ' + bound
    )
  })
  server.listen(port, host)
}

module.exports = { createServer }

