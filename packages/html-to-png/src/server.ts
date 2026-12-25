import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createMemoryRenderer } from './chromium.ts'

const address = '127.0.0.1:4173'
const dist = new URL('../../../apps/gui/dist/', import.meta.url)
const renderer = await createMemoryRenderer()
const limit = 8 * 1024 * 1024
let active = 0

const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.headers.host !== address) return res.writeHead(403).end()
  const path = req.url ?? ''
  if (req.method === 'GET') {
    const file = path === '/' ? 'index.html' : path.slice(1)
    const type = file === 'index.html' ? 'text/html' :
      /^assets\/[\w-]+\.js$/.test(file) ? 'text/javascript' :
      /^assets\/[\w-]+\.css$/.test(file) ? 'text/css' : null
    if (!type) return res.writeHead(404).end()
    try {
      const body = await readFile(new URL(file, dist))
      res.setHeader('Content-Security-Policy', "default-src 'self'; img-src blob: data:; font-src data: blob:; connect-src 'self' blob:; frame-ancestors 'none'")
      return res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' }).end(body)
    } catch {
      return res.writeHead(404).end()
    }
  }
  if (req.method !== 'POST' || path !== '/render') return res.writeHead(404).end()
  if (req.headers.origin !== 'http://' + address || req.headers['content-type'] !== 'text/html') {
    return res.writeHead(403).end()
  }
  if (active >= 2) return res.writeHead(429).end()
  active++
  try {
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > limit) return res.writeHead(413).end()
      chunks.push(chunk)
    }
    const html = Buffer.concat(chunks).toString('utf8')
    if (!html.trim()) return res.writeHead(400).end()
    const config = JSON.parse(String(req.headers['x-canvas'] ?? '{}'))
    const png = await renderer.renderHtml(html, {
      width: config.width ?? 1080, height: config.height ?? 1440, scale: config.scale,
      transparent: config.transparent === true, fullPage: config.fullPage === true, scripts: req.headers['x-experimental-js'] === '1',
    })
    res.writeHead(200, { 'Content-Type': 'image/png' }).end(png)
  } catch {
    res.writeHead(422).end()
  } finally {
    active--
  }
})
server.listen(4173, '127.0.0.1', () => console.log('http://' + address))

function stop() {
  server.close()
  server.closeAllConnections()
  void renderer.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
