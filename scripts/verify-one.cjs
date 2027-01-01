'use strict'
/* M1001. The One zoom window's frame: that the 7.x app loads none of it while
   the switch is off, and that a step out always ends at the floor. */
const { readFileSync, readdirSync } = require('node:fs')
const { join } = require('node:path')
const { transformSync } = require('esbuild')
const ROOT = join(__dirname, '..')
let failed = 0
const ok = (name, pass, detail = '') => { if (!pass) failed += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !detail ? '' : ` — ${detail}`}`) }

const files = readdirSync(join(ROOT, 'src/renderer'), { recursive: true }).map((f) => f.split('\\').join('/'))
  .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('one/') && !f.startsWith('eight/'))
const statics = files.filter((f) => /^\s*(?:import|export)\b(?!\s+type\b)\s*(?:[^;'"()]*?\bfrom\s*)?(['"])(?:\.\.?\/|@renderer\/)(?:[^'"]*\/)?(?:one|eight)(?:\/[^'"]*)?\1/m.test(readFileSync(join(ROOT, 'src/renderer', f), 'utf8')))
const pages = readFileSync(join(ROOT, 'src/renderer/canvas/CenterPages.tsx'), 'utf8')
const host = readFileSync(join(ROOT, 'src/renderer/canvas/OneZoomHost.tsx'), 'utf8')
ok('one.lazy.1 nothing in the current app imports the new window except through lazy(), behind the switch',
  statics.length === 0 && /lazy\(\(\) => import\('\.\.\/one\/OneZoom'\)\)/.test(host) && /getDerivedStateFromError/.test(host) && /useLab\('oneZoom'\)/.test(pages) && /\{oneZoom && /.test(pages), statics.join(', '))

const src = readFileSync(join(ROOT, 'src/renderer/one/contract.ts'), 'utf8')
const mod = { exports: {} }
new Function('module', 'exports', transformSync(src, { loader: 'ts', format: 'cjs' }).code)(mod, mod.exports)
const { outOf } = mod.exports
const room = { level: 'room', roomId: 'r' }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
ok('one.out.1 a screen and a proof step out to their own room, and a room to the floor',
  same(outOf({ level: 'screen', roomId: 'r', panelId: 'p' }), room) && same(outOf({ level: 'proof', roomId: 'r', itemId: 'i' }), room) && same(outOf(room), { level: 'floor' }) && same(outOf({ level: 'floor' }), { level: 'floor' }))

const frame = readFileSync(join(ROOT, 'src/renderer/one/OneZoom.tsx'), 'utf8'), extras = readFileSync(join(ROOT, 'src/renderer/one/extras.tsx'), 'utf8')
ok('one.depth.1 the control for how much you see is mounted, and every level in a room says which room it is, without which it never shows',
  /<DepthPart \{\.\.\.props\} \/>/.test(extras) && /<DepthRoom id=\{p\.roomId\}>\{part\}<\/DepthRoom>/.test(frame))
process.exit(failed ? 1 : 0)
