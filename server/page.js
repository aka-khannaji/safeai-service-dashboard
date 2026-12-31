const fs = require('node:fs')
const path = require('node:path')
const assets = {
  '/favicon.svg': ['favicon.svg', 'image/svg+xml'],
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript']
}

function servePage(req, res, route) {
  if (!Object.hasOwn(assets, route)) return false
  if (req.method !== 'GET' && req.method !== 'HEAD') return false
  const [file, type] = assets[route]
  fs.readFile(path.join(__dirname, '..', 'public', file), (error, content) => {
    if (error) {
      res.writeHead(500)
      res.end('Page unavailable')
      return
    }
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' })
    res.end(content)
  })
  return true
}

module.exports = servePage
