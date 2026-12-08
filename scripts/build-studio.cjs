#!/usr/bin/env node
/**
 * Stage 1 prototype (M702-M704). Builds the Studio page into out/web/studio.
 *
 *   node scripts/build-studio.cjs            build
 *   node scripts/build-studio.cjs --serve    build, then serve (scripts/serve-studio.cjs)
 *
 * The page is its own entry, beside the web demo, and touches neither the app
 * renderer nor vite.web.config.ts. React and the studio code bundle into
 * app.js; three.js stays in the Airspace and Scene chunks, loaded only when a
 * lens or a Scene panel opens. Each kit folder under src/web/studio/kits is
 * checked against the kit schema here, so a kit with a bad kit.json never
 * reaches a page: the build stops and says which field.
 *
 * Every kit gets: panel.html (refused unless it carries kitCsp() word for
 * word), panel.js (an IIFE: no module script, because an opaque-origin frame
 * can't load one without CORS), tc-kit.js (the runtime), panel.css, kit.json
 * and its images. A kit can't fetch anything, its own folder included
 * (connect-src 'none'), so data comes in the bundle: panel.ts imports .json,
 * .txt, .csv, .bin and .glb files and esbuild inlines them; .frag and .vert
 * files become __NAME__ strings. docs/kits.md says the same to kit authors.
 * Fonts come from the strip-bay branch, merged to main as #110 (f4bbbca);
 * this branch predates the merge. Without them the page falls back to the
 * system faces and says so in the console.
 */
const { buildSync } = require('esbuild')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'src/web/studio')
const OUT = path.join(ROOT, 'out/web/studio')
const alias = { '@shared': path.join(ROOT, 'src/shared'), '@renderer': path.join(ROOT, 'src/renderer') }

function sharedModule(rel) {
  const out = path.join(ROOT, 'out/verify/studio-build', rel.replace(/\W+/g, '_') + '.cjs')
  buildSync({ entryPoints: [path.join(ROOT, rel)], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error', alias })
  delete require.cache[out]
  return require(out)
}

function main() {
  const t0 = Date.now()
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(OUT, { recursive: true })
  const { parseKitManifest } = sharedModule('src/shared/studio/kit-manifest.ts')
  const { kitCsp } = sharedModule('src/shared/studio/kit-sandbox.ts')

  // Kits: check, then bundle each into its own folder.
  const kitsDir = path.join(SRC, 'kits')
  const names = fs.readdirSync(kitsDir).filter((n) => !n.startsWith('_') && fs.statSync(path.join(kitsDir, n)).isDirectory()).sort()
  const index = []
  const runtime = path.join(OUT, '_runtime.js')
  buildSync({ entryPoints: [path.join(kitsDir, '_runtime/tc-kit.ts')], bundle: true, format: 'iife', target: 'es2022', minify: true, outfile: runtime, logLevel: 'error' })
  for (const name of names) {
    const dir = path.join(kitsDir, name)
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'))
    const r = parseKitManifest(raw)
    if (!r.ok) { console.error(`kits/${name}/kit.json:\n  ${r.errors.join('\n  ')}`); process.exit(1) }
    if (r.kit.name !== name) { console.error(`kits/${name}: the folder and kit.json name must match (${r.kit.name})`); process.exit(1) }
    const out = path.join(OUT, 'kits', name)
    fs.mkdirSync(out, { recursive: true })
    const define = {}
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.frag') || f.endsWith('.vert')) define[`__${path.basename(f, path.extname(f)).toUpperCase()}__`] = JSON.stringify(fs.readFileSync(path.join(dir, f), 'utf8'))
    buildSync({ entryPoints: [path.join(dir, 'panel.ts')], bundle: true, format: 'iife', target: 'es2022', minify: true, outfile: path.join(out, 'panel.js'), define, loader: { '.json': 'json', '.txt': 'text', '.csv': 'text', '.bin': 'binary', '.glb': 'binary' }, logLevel: 'error' })
    const html = fs.readFileSync(path.join(dir, r.kit.panel.entry), 'utf8')
    // A kit page carries the kit CSP word for word, ahead of anything it loads, so a scanner
    // reading src/ (verify:electron) sees the policy that ships. The build refuses any other.
    const cspMeta = `<meta http-equiv="Content-Security-Policy" content="${kitCsp()}">`
    const first = html.search(/<(script|link|style|img|video|iframe)\b/i)
    if (!html.includes(cspMeta) || (first >= 0 && html.indexOf(cspMeta) > first)) {
      console.error(`kits/${name}/${r.kit.panel.entry}: its CSP must be the kit CSP, word for word, before anything it loads:\n  ${cspMeta}`); process.exit(1)
    }
    fs.writeFileSync(path.join(out, r.kit.panel.entry), html)
    fs.copyFileSync(runtime, path.join(out, 'tc-kit.js'))
    fs.copyFileSync(path.join(kitsDir, '_runtime/panel.css'), path.join(out, 'panel.css'))
    fs.copyFileSync(path.join(dir, 'kit.json'), path.join(out, 'kit.json'))
    for (const f of fs.readdirSync(dir)) if (/\.(jpg|png|webp)$/.test(f)) fs.copyFileSync(path.join(dir, f), path.join(out, f))
    index.push(name)
  }
  fs.rmSync(runtime)
  fs.writeFileSync(path.join(OUT, 'kits/index.json'), JSON.stringify(index))

  // The page.
  buildSync({
    entryPoints: { app: path.join(SRC, 'app/main.tsx') },
    bundle: true, splitting: true, format: 'esm', target: 'es2022', minify: true, sourcemap: false, external: ['fonts/*'],
    outdir: OUT, chunkNames: 'chunks/[name]-[hash]', alias, jsx: 'automatic', loader: { '.json': 'json', '.frag': 'text' },
    define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error'
  })
  fs.copyFileSync(path.join(SRC, 'studio.html'), path.join(OUT, 'index.html'))
  fs.mkdirSync(path.join(OUT, 'media'), { recursive: true })
  for (const f of ['flight-0412.mp4', 'flight-0412.csv']) fs.copyFileSync(path.join(SRC, 'media', f), path.join(OUT, 'media', f))
  // The Airspace ground, from this repo and its siblings (git ls-files; read here, at build time).
  const world = require('./lib/studio-world.cjs').buildWorld(ROOT)
  fs.writeFileSync(path.join(OUT, 'world.json'), JSON.stringify(world))

  // Fonts, from the strip-bay branch when it is here (merged to main as #110).
  const fonts = ['instrument-sans-latin.woff2', 'geist-mono-latin.woff2', 'geist-mono-symbols.woff2', 'OFL-instrument-sans.txt', 'OFL-geist-mono.txt']
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true })
  let got = 0
  for (const f of fonts) {
    try { fs.writeFileSync(path.join(OUT, 'fonts', f), execFileSync('git', ['show', `strip-bay:src/renderer/fonts/${f}`], { cwd: ROOT, maxBuffer: 1 << 24 })); got++ } catch { /* not here */ }
  }
  const kb = (p) => Math.round(fs.statSync(p).size / 1024)
  console.log(`studio: ${index.length} kits (${index.join(', ')}), world ${world.cities.map((c) => `${c.name} ${c.towers.length}`).join(', ')}, app.js ${kb(path.join(OUT, 'app.js'))} KB, fonts ${got}/${fonts.length}, ${Date.now() - t0} ms`)
}

main()
if (process.argv.includes('--serve')) require('./serve-studio.cjs')
