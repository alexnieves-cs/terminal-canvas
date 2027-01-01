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
  statics.length === 0 && /lazy\(\(\) => import\('\.\.\/one\/OneZoom'\)\)/.test(host) && /getDerivedStateFromError/.test(host) && /useLab\('oneZoom'\)/.test(pages) && /\{oneZoom && /.test(pages) && /lazy\(\(\) => import\('\.\.\/one\/behind'\)\)/.test(host), statics.join(', '))

const src = readFileSync(join(ROOT, 'src/renderer/one/contract.ts'), 'utf8')
const mod = { exports: {} }
new Function('module', 'exports', transformSync(src, { loader: 'ts', format: 'cjs' }).code)(mod, mod.exports)
const { outOf, roomWith } = mod.exports
const room = { level: 'room', roomId: 'r' }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
ok('one.out.1 a screen and a proof step out to their own room, and a room to the floor',
  same(outOf({ level: 'screen', roomId: 'r', panelId: 'p' }), room) && same(outOf({ level: 'proof', roomId: 'r', itemId: 'i' }), room) && same(outOf(room), { level: 'floor' }) && same(outOf({ level: 'floor' }), { level: 'floor' }))

const rooms = [{ id: 'a', team: [{ agentId: 't:ann' }, { agentId: 'p:c1' }] }, { id: 'b', team: [{ agentId: 't:bob', panelId: 'c2' }], yours: ['mine'] }]
ok('one.show.1 a panel shown from outside is found in its room, as an agent there or as a terminal the person keeps there',
  ['c1', 'c2', 'mine', 'nowhere'].map((id) => roomWith(rooms, id)?.id).join() === 'a,b,b,')

const frame = readFileSync(join(ROOT, 'src/renderer/one/OneZoom.tsx'), 'utf8'), extras = readFileSync(join(ROOT, 'src/renderer/one/extras.tsx'), 'utf8')
ok('one.depth.1 the control for how much you see is mounted, and every level in a room says which room it is, without which it never shows',
  /<DepthPart \{\.\.\.props\} \/>/.test(extras) && /<DepthRoom id=\{p\.roomId\}>\{part\}<\/DepthRoom>/.test(frame))
const depthCss = readFileSync(join(ROOT, 'src/renderer/one/depth/depth.css'), 'utf8'), feed = readFileSync(join(ROOT, 'src/renderer/one/screen/FullScreen.tsx'), 'utf8'), work = readFileSync(join(ROOT, 'src/renderer/one/screen/ChatWork.tsx'), 'utf8')
ok('one.depth.2 that control and the level bar share the top of the window: the bar keeps clear of it, and in a narrow window it is not there',
  /:has\(\.zd-all\) \.one-bar \{ padding-inline: 3[12]\dpx; \}/.test(depthCss) && /!some \|\| hidden \? null/.test(readFileSync(join(ROOT, 'src/renderer/one/depth/index.tsx'), 'utf8')))
ok('one.depth.3 a step is remembered by its agent as well as its number, since two agents in a room number their steps alike',
  /<MomentView [^>]*panel=\{panelId\}/.test(feed) && /id = `\$\{panel\} \$\{m\.id\}`/.test(work) && !/Depth [^>]*id=\{m\.id\}/.test(work))
process.exit(failed ? 1 : 0)
