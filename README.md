# SafeAI service overview

A morning dashboard for an operations lead reviewing eight services. The React page and Node HTTP API run together. The supplied snapshot covers October 1–30, 2026.

## Run

Install Node.js 24 with npm, clone the repository and open a terminal in the folder containing package.json. To run the dashboard immediately, use:

```sh
npm start
```

Open the address printed in the terminal, normally http://127.0.0.1:3001/. If the default port is unavailable, the server chooses a free local port. Stop with Ctrl+C.

No package installation, API key or database is needed to view the dashboard. The repository includes the generated React bundle in public/app.js. The server uses only built-in Node modules.

## Install and run for development

To install the locked dependencies and start the same dashboard in one command, run `npm run setup` instead of `npm start`. This needs registry access on a fresh machine and replaces any existing node_modules folder. Use `npm start` for subsequent runs.

## Try it

1. The default seven days show 10,454,127 requests and a 0.60% error rate. Request volume helps spot demand changes. Error rate shows the share of requests that failed, calculated from summed errors and requests.
2. Choose **View service** on the warning. Search rose from 0.84% to 2.70% compared with the preceding seven days. The warning selects the largest increase among services whose rate at least doubled and rose by at least 0.5 percentage points. Both periods need full daily coverage.
3. Reset and search for a service or region. The inclusive date filters, service selection and search apply together.
4. Select web-gateway for October 19. A missing-data warning replaces the totals. Widen the range to see how partial coverage is reported.

## Implementation and assumptions

GET /api/usage returns cleaned rows, filter metadata and quality issues. With 241 input rows, filtering locally keeps the controls responsive and the API small. The source JSON stays unchanged.

- Count the exact October 12 duplicate once. Normalize service names for matching.
- On October 19 two payment records conflict. Keep the usual lowercase record provisionally and flag the other. Its traffic resembles web-gateway, but the label cannot be confirmed. Leave the missing web-gateway day empty.
- Keep traffic when latency is missing. The table uses the latest observed day's P95, which cannot be combined into a period percentile by averaging.
- Flag the negative search cost and return null for that amount pending confirmation of a credit.

## API

`GET /api/usage` takes no parameters and returns the cleaned dataset as JSON: `meta`, `rows` and `issues`. React filters locally and calculates metrics from rows only; issues describe data quality and are never added to totals.

Illustrative one-row response, using the October 9 search record:

```json
{
  "meta": {
    "startDate": "2026-10-09",
    "endDate": "2026-10-09",
    "services": ["search"],
    "sourceCount": 1,
    "rowCount": 1
  },
  "rows": [
    {
      "date": "2026-10-09",
      "service": "search",
      "region": "ap-southeast-1",
      "requests": 273809,
      "errors": 1695,
      "p95_ms": 248,
      "cost_usd": null
    }
  ],
  "issues": [
    {
      "type": "negativeCost",
      "date": "2026-10-09",
      "service": "search",
      "message": "Excluded -$130.28 from spend pending review."
    }
  ]
}
```

- `meta`: `startDate`, `endDate`, `services`, `sourceCount`, `rowCount`. Dates are inclusive `YYYY-MM-DD`. For nonempty input, `services` combines the expected roster with observed names, normalized and sorted, so a missing service stays selectable. `endDate` sets the default window.
- `rows`: `date`, `service`, `region`, `requests`, `errors`, `p95_ms`, `cost_usd`. Counts are integers. Latency and cost are numbers or null: skip nulls, show unavailable when no readings remain, and show partial coverage when filtered records or metrics are missing.
- `issues`: `type`, `date`, `service`, `message`. Display `message` as text and use `type` for logic.

| type | Meaning |
| --- | --- |
| duplicate | Extra copy removed |
| conflict | Conflicting source row excluded |
| missingService | No usable record for the service on this date |
| missingLatency | Only P95 unavailable |
| negativeCost | Only spend excluded |

Empty input returns 200 with null bounds, zero counts and three empty arrays. Row and issue order is unspecified.

Errors share one shape, `{"error":{"code":"USAGE_UNAVAILABLE","message":"Unable to load usage data."}}`: 500 for a load or processing failure, 404 for an unknown path, and 405 for an unsupported method on this route. HEAD returns headers only.

## Verification and development

Run `npm test` for the 11 data, API and dashboard checks. These use Node's test runner and require no package installation.

For browser tests, run `npm ci`, then `npx playwright install chromium` and `npm run e2e`. Alternatively, after `npm ci`, use `npm run e2e:edge` with Microsoft Edge installed. The test starts a temporary server and simulates a missing service without editing the file.

To change the frontend, run `npm ci` once. Edit src/App.jsx or src/metrics.mjs, run `npm run bundle` and include the refreshed public/app.js in the commit. CSS lives in public/style.css. Restart the server after edits to server/.

## What I would improve

Confirm the disputed row and credit with the data owner. Move the expected roster and alert thresholds into service configuration. Compare against an expected calendar to detect dates missing across every service. For larger datasets, move filtering and aggregation to the API.
