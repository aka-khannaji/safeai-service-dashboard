const { chromium } = require('playwright')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const { createServer } = require('../server')

async function run() {
  // Let Windows pick an unused port so another project cannot affect the test.
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  let browser
  try {
    const url = 'http://127.0.0.1:' + server.address().port
    const response = await fetch(url + '/api/usage')
    assert.equal(response.status, 200)
    assert.equal((await response.json()).meta.rowCount, 239)
    console.log('API ready at ' + url)

    const options = { timeout: 15000 }
    if (process.env.BROWSER_CHANNEL) options.channel = process.env.BROWSER_CHANNEL
    if (process.argv.includes('--edge')) options.channel = 'msedge'
    browser = await chromium.launch(options)
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(url)
    const cards = page.locator('.metric strong')
    const rows = page.locator('tbody tr')
    const reset = page.getByRole('button', { name: 'Reset' })
    await page.getByText('Rising errors in search').waitFor()
    assert.deepEqual(await cards.allTextContents(), ['10,454,127', '0.60%'])
    assert.equal(await rows.count(), 8)

    await page.getByRole('button', { name: 'View service' }).click()
    assert.deepEqual(await cards.allTextContents(), ['1,564,182', '2.70%'])
    assert.equal(await rows.count(), 1)
    await reset.click()
    await page.getByRole('combobox').selectOption('reports')
    assert.deepEqual(await cards.allTextContents(), ['74,303', '0.91%'])
    await reset.click()
    await page.getByRole('searchbox').fill('EU-WEST')
    assert.equal(await rows.count(), 1)
    assert.equal(await rows.locator('button').innerText(), 'reports')
    await page.getByRole('searchbox').fill('xyz')
    await page.getByText(/No matching records/).waitFor()

    await reset.click()
    await page.getByLabel('From').fill('2026-10-01')
    await page.locator('summary').click()
    assert.equal(await page.locator('details p').count(), 6)
    assert.deepEqual(await cards.allTextContents(), ['44,229,319', '0.38%'])
    await page.setViewportSize({ width: 375, height: 820 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
    // Break only the response in this browser. Leave the original file untouched.
    const { loadUsage } = require('../server/usage')
    const broken = createServer(() => loadUsage().filter(row => row.service !== 'search'))
    broken.listen(0, '127.0.0.1')
    await once(broken, 'listening')
    try {
      await page.goto('http://127.0.0.1:' + broken.address().port)
      await page.getByText('Missing data for search').waitFor()
      assert.equal(await rows.count(), 7)
      await page.getByRole('combobox').selectOption('search')
      await page.getByText(/No readings for this range/).waitFor()
      assert.equal(await cards.count(), 0)
    } finally {
      broken.close()
    }
    assert.deepEqual(errors, [])
    console.log('Dashboard E2E passed')
  } finally {
    if (browser) await browser.close()
    server.close()
  }
}

run().catch(error => {
  console.error(error.message.split('\n')[0])
  process.exitCode = 1
})

