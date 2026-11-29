#!/usr/bin/env node
/**
 * Stage 1 prototype. Serves out/web/studio on loopback and gives every kit
 * its own site, http://<kit>.localhost:<port>/, because the browser isolates
 * by site: two kits on one site would share a process, and a kit that hangs
 * its thread would stall its neighbour. Chromium resolves every *.localhost
 * name to loopback itself (no hosts file, no loopback aliases, so it works
 * the same on macOS and Linux). Nothing here listens beyond this machine.
 *
 *   node scripts/serve-studio.cjs [--port 5190]
 *
 * The page learns the kit origins from a meta tag this server writes into
 * index.html, and its CSP frame-src lists exactly those origins. A kit's
 * site serves only that kit's folder, and the page's own host serves no
 * kit's scripts.
 *
 * Also a module: require('./serve-studio.cjs').start({ port: 0 }) for the
 * live check, which counts every request the server sees.
 */
const http = require('http')
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '../out/web/studio')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.csv': 'text/csv', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.frag': 'text/plain' }

function start({ port = 5190, onRequest } = {}) {
  if (!fs.existsSync(path.join(ROOT, 'kits/index.json'))) throw new Error('out/web/studio is not built: run npm run build:studio first')
  const kits = JSON.parse(fs.readFileSync(path.join(ROOT, 'kits/index.json'), 'utf8'))
  let origins = {}
  const page = () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    const frames = Object.values(origins).map((o) => o.replace(/\/$/, '')).join(' ')
    return html
      .replace("frame-src 'self'", `frame-src 'self' ${frames}`)
      .replace('<meta name="tc-kit-origins" content="">', `<meta name="tc-kit-origins" content='${JSON.stringify(origins)}'>`)
  }
  const serve = (req, res) => {
    const host = String(req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase()
    const url = new URL(req.url, 'http://x')
    let rel = decodeURIComponent(url.pathname)
    onRequest?.({ host, path: rel, method: req.method })
    if (rel === '/') rel = '/index.html'
    const file = path.normalize(path.join(ROOT, rel))
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return }
    // The page is served only on the page's host; a kit's host serves only its own kit.
    const kitHost = /^([a-z][a-z0-9-]{1,39})\.localhost$/.exec(host)
    if (kitHost) {
      if (!kits.includes(kitHost[1]) || !rel.startsWith(`/kits/${kitHost[1]}/`)) { res.writeHead(404); res.end(); return }
    } else if (host !== '127.0.0.1' && host !== 'localhost') { res.writeHead(421); res.end(); return }
    // The page's own host serves no kit code. It hands out a kit's kit.json and its page (both
    // read as text by the review sheet), but a kit's scripts, styles and media come only from the
    // kit's own site, so the page's script-src 'self' covers the app's bundle and nothing a kit wrote.
    // Judged on the normalized path, so /kits//chart/ or /kits/x/../ can't slip past.
    else {
      const parts = path.relative(ROOT, file).split(path.sep)
      if (parts[0] === 'kits' && parts.length > 2 && !(parts.length === 3 && /^(kit\.json|[a-z0-9-]+\.html)$/.test(parts[2]))) { res.writeHead(404); res.end(); return }
    }
    if (rel === '/index.html') { res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' }); res.end(page()); return }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); res.end(); return }
      const type = TYPES[path.extname(file)] ?? 'application/octet-stream'
      const range = req.headers.range && /^bytes=(\d+)-(\d*)$/.exec(req.headers.range)
      if (range) {
        const s = Number(range[1]); const e = range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1
        res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${s}-${e}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': e - s + 1 })
        fs.createReadStream(file, { start: s, end: e }).pipe(res)
        return
      }
      // A kit page has an opaque origin (sandbox without allow-same-origin), so its own
      // images arrive cross-origin; three.js asks for them with CORS, and WebGL refuses an
      // image that isn't CORS-clean. The kit's static files say anyone may read them.
      const cors = rel.startsWith('/kits/') ? { 'access-control-allow-origin': '*' } : {}
      res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes', 'cache-control': 'no-store', ...cors })
      fs.createReadStream(file).pipe(res)
    })
  }
  return new Promise((resolve, reject) => {
    const v4 = http.createServer(serve)
    v4.once('error', reject)
    v4.listen(port, '127.0.0.1', () => {
      const bound = v4.address().port
      origins = Object.fromEntries(kits.map((k) => [k, `http://${k}.localhost:${bound}/`]))
      // *.localhost may resolve to ::1 first; answer there too when the machine has it.
      const v6 = http.createServer(serve)
      v6.once('error', () => resolve({ port: bound, origins, kits, close: () => v4.close() }))
      v6.listen(bound, '::1', () => resolve({ port: bound, origins, kits, close: () => { v4.close(); v6.close() } }))
    })
  })
}

module.exports = { start }

if (require.main === module) {
  const portArg = process.argv.indexOf('--port')
  start({ port: portArg > 0 ? Number(process.argv[portArg + 1]) : 5190 }).then(({ port, kits }) => {
    console.log(`studio: http://127.0.0.1:${port}/  (each kit on its own site: ${kits.map((k) => `${k}.localhost`).join(', ')})`)
  }, (e) => { console.error(String(e.message ?? e)); process.exit(1) })
}
