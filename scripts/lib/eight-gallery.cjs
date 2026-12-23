/* The One zoom gallery (src/web/eight/), built and served to a window: what
   verify:eight:gallery drives and the eight-* shot scenes photograph. Served over
   http and not opened as a file, because a module script does not load from file://. */
'use strict'
const { join, resolve, extname, sep } = require('node:path')
const { createServer } = require('node:http')
const { readFile } = require('node:fs/promises')
const ROOT = resolve(__dirname, '../..')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }

/** Builds, serves, and answers `{ url(query), close() }`. `page` is a folder of src/web, each with its own output so two suites can run at once. */
async function openGallery(page = 'eight') {
  const outDir = join(ROOT, `out/${page}-gallery`)
  const { build } = await import('vite')
  await build({
    configFile: join(ROOT, 'vite.web.config.ts'), logLevel: 'error',
    build: { outDir, emptyOutDir: true, minify: false, reportCompressedSize: false, rollupOptions: { input: { index: join(ROOT, `src/web/${page}/index.html`) } } }
  })
  const server = createServer((req, res) => {
    const file = resolve(outDir, `.${decodeURIComponent(new URL(req.url, 'http://x').pathname)}`)
    if (!file.startsWith(outDir + sep)) { res.writeHead(404).end(); return }
    readFile(file).then((body) => res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body), () => res.writeHead(404).end())
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { url: (query) => `http://127.0.0.1:${server.address().port}/${page}/index.html?${query}`, close: () => server.close() }
}
module.exports = { openGallery }
