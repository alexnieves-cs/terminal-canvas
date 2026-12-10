/* Run with: node scripts/verify-guide-help.cjs
   M837 (FR6). Help where you are. Every top-level view names a guide page
   (and a section where one fits); the palette's "Help for this view" opens
   it, and every guide page is a palette row found by its title. The map and
   the titles are pure (src/shared/guide-help.ts) and pinned here against
   docs/guide itself: a page renamed, a heading reworded or a view added with
   no page turns this red instead of sending a person to a 404. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync, readFileSync, readdirSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8') } catch { return '' } }
const alias = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
let m = null
let rows = null
let loadError = null
try {
  if (!existsSync(join(ROOT, 'src/shared/guide-help.ts'))) throw new Error('src/shared/guide-help.ts does not exist')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/guide-help.ts')], outfile: join(ROOT, 'out/verify/guide-help.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias })
  m = require(join(ROOT, 'out/verify/guide-help.cjs'))
  buildSync({ entryPoints: [join(ROOT, 'src/renderer/palette/commands/guide-rows.ts')], outfile: join(ROOT, 'out/verify/guide-rows.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias })
  rows = require(join(ROOT, 'out/verify/guide-rows.cjs'))
} catch (e) { loadError = e.message }
const check = (id, test) => {
  try {
    if (m === null) { ok(id, false, loadError ?? 'not loaded'); return }
    const r = test()
    ok(id, r.pass, JSON.stringify(r.detail))
  } catch (e) { ok(id, false, e.message) }
}
// The site's own heading slug (scripts/build-site.cjs), so an anchor here is one the page has.
const slug = (text) => text.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/ /g, '-')
const guideFiles = readdirSync(join(ROOT, 'docs/guide')).filter((f) => f.endsWith('.md')).sort()
const headingsOf = (f) => [...read(`docs/guide/${f}`).matchAll(/^#{1,6}\s+(.+)$/gm)].map((h) => slug(h[1].replace(/`/g, '')))
const views = (() => { const u = /export type CenterView = ([^\n]+)/.exec(read('src/renderer/shell/useShellChrome.ts')); return u === null ? [] : [...u[1].matchAll(/'([a-z]+)'/g)].map((x) => x[1]) })()

check('guide-help.map.1 every top-level view maps to a guide page that exists, at a section the page has', () => {
  const bad = []
  for (const v of [...views, 'world']) {
    const g = m.VIEW_GUIDE[v]
    if (g === undefined) { bad.push(`${v}: no page`); continue }
    if (!guideFiles.includes(g.file)) bad.push(`${v}: ${g.file} is not in docs/guide`)
    else if (g.anchor !== undefined && !headingsOf(g.file).includes(g.anchor)) bad.push(`${v}: ${g.file} has no #${g.anchor}`)
  }
  const extra = Object.keys(m.VIEW_GUIDE).filter((k) => !views.includes(k) && k !== 'world')
  return { pass: views.length >= 8 && bad.length === 0 && extra.length === 0, detail: { views, bad, extra } }
})
check('guide-help.titles.1 the palette knows every guide page by its own first heading, and no page that is not there', () => {
  const want = guideFiles.map((f) => ({ file: f, title: (/^#\s+(.+)$/m.exec(read(`docs/guide/${f}`)) || ['', ''])[1].trim() }))
  const got = [...m.GUIDE_PAGES].sort((a, b) => (a.file < b.file ? -1 : 1))
  const diff = want.filter((w) => !got.some((g) => g.file === w.file && g.title === w.title)).concat(got.filter((g) => !want.some((w) => w.file === g.file)))
  return { pass: diff.length === 0, detail: diff }
})
check('guide-help.url.1 a page\'s address is the published site\'s: the overview at docs/, every other page at docs/<name>.html, with its section', () => {
  const a = m.guideUrl('README.md')
  const b = m.guideUrl('review.md', 'lessons')
  const pass = a === 'https://alexnieves-cs.github.io/terminal-canvas/docs/' && b === 'https://alexnieves-cs.github.io/terminal-canvas/docs/review.html#lessons' &&
    /\['review\.md', 'review'/.test(read('scripts/build-site.cjs'))
  return { pass, detail: { a, b } }
})
check('guide-help.rows.1 "Help for this view" opens the current view\'s page; each guide page is a row found by its title; none of them sits in the resting list', () => {
  if (rows === null) return { pass: false, detail: loadError }
  const opened = []
  const list = rows.guideRows('review', (u) => opened.push(u))
  const here = list.find((r) => r.id === 'help.here')
  here.run()
  const page = list.find((r) => r.id === 'guide.review.md')
  const none = rows.guideRows(undefined, () => {})
  const pass = here !== undefined && here.title === 'Help for this view' && opened[0] === m.guideUrl('review.md') &&
    page !== undefined && page.title === 'Guide: Review' && list.filter((r) => r.id.startsWith('guide.')).length === guideFiles.length &&
    list.every((r) => r.hiddenAtRest === true) && none.find((r) => r.id === 'help.here') !== undefined
  return { pass, detail: { here: here && { title: here.title, subtitle: here.subtitle }, opened, count: list.length } }
})
check('guide-help.rows.2 a page row answers its own words ("review", "uninst", "kits command") and never a scattered subsequence ("undo" lit up the Kits page)', () => {
  if (rows === null) return { pass: false, detail: loadError }
  buildSync({ entryPoints: [join(ROOT, 'src/renderer/palette/palette-model.ts')], outfile: join(ROOT, 'out/verify/guide-help-model.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias })
  const pm = require(join(ROOT, 'out/verify/guide-help-model.cjs'))
  const list = rows.guideRows('canvas', () => {})
  const ids = (q) => pm.filterCommands(list, q).map((c) => c.id).filter((id) => id.startsWith('guide.'))
  const got = { review: ids('review'), uninst: ids('uninst'), kits: ids('kits command'), undo: ids('undo') }
  return { pass: got.review.includes('guide.review.md') && got.uninst.includes('guide.uninstall.md') && got.kits.includes('guide.kits-and-wires.md') && got.undo.length === 0, detail: got }
})
{
  const cmds = read('src/renderer/palette/commands.ts')
  const host = read('src/renderer/canvas/HostOverlays.tsx')
  const pal = read('src/renderer/palette/Palette.tsx')
  ok('guide-help.wire.1 the palette builds the rows with the view on screen, and they open through the existing link door',
    /guideRows\(ctx\.helpView/.test(cmds) && /helpView=\{/.test(host) && /helpView/.test(pal) && /links\.open\(\{ panelId: '', target: url \}\)/.test(cmds), '')
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
