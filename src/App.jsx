import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { dashboard, shift } from './metrics.mjs'

function percent(rate) {
  if (rate === null) return '—'
  return rate.toFixed(2) + '%'
}

function dateLabel(date) {
  return new Date(date).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  })
}

// Each bar represents one day. Leave a gap for missing data.
function Metric({ label, value, values, color }) {
  const maximum = Math.max(...values.map(value => value ?? 0)) || 1
  return <section className={'metric ' + color}>
    <div><h2>{label}</h2><strong>{value}</strong></div>
    <div className="bars" aria-hidden="true">
      {values.map((number, index) =>
        <i key={index} style={{ height: (number ?? 0) / maximum * 100 + '%' }} />
      )}
    </div>
  </section>
}

function Insight({ report, onView }) {
  const item = report.alert
  if (!item) {
    const compared = report.services.filter(s => s.delta !== null).length
    return <aside>
      {compared ? 'No sharp error increases across ' + compared + ' comparable services.'
        : 'No comparison available. Choose a shorter range with complete prior data.'}
    </aside>
  }
  return <aside className="alert">
    <b className="flag">!</b>
    <div><h2>Rising errors in {item.name}</h2>
      <p>Error rate rose from <b>{percent(item.old)}</b> to <b>{percent(item.rate)}</b> compared with the previous {report.days === 1 ? 'day' : report.days + ' days'}.</p>
    </div>
    {report.services.length > 1 &&
      <button onClick={() => onView(item.name)}>View service →</button>}
  </aside>
}

function ServiceTable({ services, onView }) {
  return <section className="panel">
    <h2>Service breakdown</h2>
    <div className="scroll">
      <table>
        <thead><tr>
          <th>Service</th><th>Region</th><th>Requests</th><th>Error rate ↓</th>
          <th>Change (pp)</th><th>Latest P95</th>
        </tr></thead>
        <tbody>
          {services.map(item => {
            const latest = item.latest
            let change = '—'
            if (item.delta !== null) {
              const sign = item.delta > 0 ? '+' : ''
              change = sign + item.delta.toFixed(2)
            }
            return <tr key={item.name}>
              <td><button onClick={() => onView(item.name)}>{item.name}</button></td>
              <td>{latest.region}</td>
              <td>{item.requests.toLocaleString('en-US')}</td>
              <td><b>{percent(item.rate)}</b></td>
              <td className={item.delta >= 0.5 ? 'rise' : ''}>{change}</td>
              <td title={dateLabel(latest.date)}>{latest.p95_ms === null ? '—' : latest.p95_ms + ' ms'}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
    <footer>Change is measured in percentage points against the preceding equal period. A dash means data is unavailable.</footer>
  </section>
}

function App({ data }) {
  const { meta } = data
  // Anchor the first view to the file, even if today's date is much later.
  const weekStart = shift(meta.endDate, -6)
  const defaultStart = weekStart < meta.startDate ? meta.startDate : weekStart
  const [start, setStart] = useState(defaultStart)
  const [end, setEnd] = useState(meta.endDate)
  const [service, setService] = useState('')
  const [query, setQuery] = useState('')

  function reset() {
    setStart(defaultStart)
    setEnd(meta.endDate)
    setService('')
    setQuery('')
  }

  function viewService(name) {
    setService(name)
    setQuery('')
    window.scrollTo(0, 0)
  }

  // All sections use the same filtered report. No extra API calls on typing.
  const valid = start && end && start >= meta.startDate && start <= end && end <= meta.endDate
  const report = valid ? dashboard(data, start, end, service, query) : null

  // Show coverage gaps even when there are no rows for the selected service.
  const missing = report ? report.issues.filter(issue => issue.type === 'missingService') : []
  const missingNames = [...new Set(missing.map(issue => issue.service))]

  return (
    <main className="wrap">
      <div className="title"><h1>Service overview</h1>
        <small>Data through {dateLabel(meta.endDate)}</small>
      </div>
      <div className="filters">
        <label>Service
          <select value={service} onChange={e => setService(e.target.value)}>
            <option value="">All services</option>
            {meta.services.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label>From<input type="date" min={meta.startDate} max={meta.endDate} value={start} onChange={e => setStart(e.target.value)} /></label>
        <label>To<input type="date" min={meta.startDate} max={meta.endDate} value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label>Search<input type="search" placeholder="Service or region" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <button onClick={reset}>Reset</button>
      </div>
      {!valid && <aside>Choose a valid range within {dateLabel(meta.startDate)} – {dateLabel(meta.endDate)}.</aside>}
      {missing.length > 0 && <aside className="alert" role="status">
        <b>Missing data for {missingNames.join(', ')}</b>
        {report.services.length ? 'Totals are partial. Missing days are excluded.' :
          'No readings for this range. Missing data does not mean zero traffic.'}
      </aside>}
      {valid && !missing.length && report.services.length === 0 && <aside>No matching records. Try changing the filters.</aside>}
      {valid && report.issues.length > 0 &&
        <details><summary>Data quality ({report.issues.length}) · Review affected records</summary>
          {report.issues.map((issue, index) =>
            <p key={index}>{issue.date} · {issue.service} · {issue.message}</p>)}
        </details>}
      {valid && report.services.length > 0 && <>
        <div className="cards">
          <Metric label="Total requests" value={report.requests.toLocaleString('en-US')}
            values={report.daily.map(day => day?.requests)} color="teal" />
          <Metric label="Error rate" value={percent(report.rate)}
            values={report.daily.map(day => day?.rate)} color="purple" />
        </div>
        <Insight report={report} onView={viewService} />
        <ServiceTable services={report.services} onView={viewService} />
      </>}
    </main>
  )
}

// Load once. Keep the loading, empty and error states separate.
async function startApp() {
  const root = createRoot(document.getElementById('root'))
  try {
    const response = await fetch('/api/usage')
    const data = await response.json()
    if (!response.ok) throw new Error(data.error.message)
    if (!data.meta.startDate) {
      root.render(<aside>No usage data available.</aside>)
      return
    }
    root.render(<App data={data} />)
  } catch (error) {
    root.render(<aside role="alert">{error.message} <button onClick={() => location.reload()}>Retry</button></aside>)
  }
}

startApp()

