/* Run with: node scripts/verify-whats-new.cjs
   M834 (FR5). The "what's new" card: once after an update, never on a first
   install, from the release notes the app ships with. Plain node: the
   decision and the notes reader are pure (src/shared/whats-new.ts), and the
   card's wiring is read as text. Every check reports even when the module is
   missing, so one absent export cannot hide red. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync, readFileSync, readdirSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const ENTRY = join(ROOT, 'src/shared/whats-new.ts')
const OUT = join(ROOT, 'out/verify/whats-new.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { readStyles } = require('./lib/styles.cjs')
let m
let loadError
try {
  if (!existsSync(ENTRY)) throw new Error('src/shared/whats-new.ts does not exist')
  buildSync({ entryPoints: [ENTRY], outfile: OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  m = require(OUT)
} catch (error) { loadError = error.message }

const check = (id, test) => {
  try {
    if (typeof m?.whatsNewDecision !== 'function' || typeof m?.whatsNewCard !== 'function') { ok(id, false, loadError ?? 'whatsNewDecision or whatsNewCard is absent'); return }
    const r = test()
    ok(id, r.pass, JSON.stringify(r.detail))
  } catch (error) { ok(id, false, error.message) }
}
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8') } catch { return '' } }
const base = { seen: null, splashLast: null, onboardingDone: false, version: '6.5.0', harnessOff: false }
const decide = (over) => m.whatsNewDecision({ ...base, ...over })

check('whats-new.first.1 a first install shows nothing and writes its version, so the next update is told apart', () => {
  const d = decide({})
  return { pass: d.show === false && d.write === '6.5.0', detail: d }
})
check('whats-new.first.2 a first install whose splash already ran this version (the web demo stamps it) shows nothing', () => {
  const d = decide({ splashLast: '6.5.0' })
  return { pass: d.show === false && d.write === '6.5.0', detail: d }
})
check('whats-new.update.1 an older seen version is an update: shown, and the new version written so it is shown once', () => {
  const d = decide({ seen: '6.4.1' })
  return { pass: d.show === true && d.write === '6.5.0', detail: d }
})
check('whats-new.update.2 the same version again shows nothing and writes nothing', () => {
  const d = decide({ seen: '6.5.0', splashLast: '6.4.1', onboardingDone: true })
  return { pass: d.show === false && d.write === null, detail: d }
})
check('whats-new.update.3 the update that brings the card: no seen key, but an older splash version or a finished first-run card is an earlier install', () => {
  const a = decide({ splashLast: '6.4.1' })
  const b = decide({ onboardingDone: true })
  return { pass: a.show && b.show && a.write === '6.5.0' && b.write === '6.5.0', detail: { a, b } }
})
check('whats-new.update.4 a downgrade is written but not shown: the older notes describe what the person just left', () => {
  const d = decide({ seen: '6.10.0', version: '6.9.2' })
  const up = decide({ seen: '6.9.2', version: '6.10.0' })
  return { pass: d.show === false && d.write === '6.9.2' && up.show === true, detail: { d, up } }
})
check('whats-new.still.1 the harness and an unknown version change nothing, not even storage', () => {
  const a = decide({ seen: '6.4.1', harnessOff: true })
  const b = decide({ seen: '6.4.1', version: '' })
  return { pass: !a.show && a.write === null && !b.show && b.write === null, detail: { a, b } }
})

const NOTES = `# Terminal Canvas 9.9.9

Two things, said plainly. With a [link](../guide/x.md) and **bold**.

## New

- **A thing.** It does a thing (M834, #300).
- **Half a lead** and the rest. Then more.
- A second thing that wraps
  onto a next line (M835).
- \`[x]\` and \`[\` three. Then more
- four
- five

## Fixes

- not shown
`
check('whats-new.notes.1 the card reads the summary and the first section, as plain text (a bold lead that is a sentence, else the first sentence; a code span kept whole), without milestone and PR refs', () => {
  const c = m.whatsNewCard('9.9.9', NOTES)
  const pass = c !== null && c.summary === 'Two things, said plainly. With a link and bold.' && c.heading === 'New' &&
    c.items[0] === 'A thing.' && c.items[1] === 'Half a lead and the rest.' && c.items[2] === 'A second thing that wraps onto a next line.' &&
    c.items[3] === '[x] and [ three.' && c.items.length === m.MAX_ITEMS && c.more === 2 && !c.items.some((i) => /not shown/.test(i))
  return { pass, detail: c }
})
check('whats-new.notes.2 no notes, or notes that say nothing, is no card rather than an empty one', () => {
  const a = m.whatsNewCard('1.0.0', undefined)
  const b = m.whatsNewCard('1.0.0', '# Terminal Canvas 1.0.0\n')
  return { pass: a === null && b === null, detail: { a, b } }
})
check('whats-new.notes.3 every shipped notes file makes a card with a summary and no markdown left in it', () => {
  const dir = join(ROOT, 'docs/release-notes')
  const files = readdirSync(dir).filter((f) => /^\d+\.\d+\.\d+\.md$/.test(f))
  const bad = files.filter((f) => {
    const c = m.whatsNewCard(f.replace(/\.md$/, ''), readFileSync(join(dir, f), 'utf8'))
    return c === null || c.summary === '' || [c.summary, ...c.items].some((t) => /\*\*|\]\(|`/.test(t))
  })
  return { pass: files.length > 0 && bad.length === 0, detail: { files: files.length, bad } }
})
check('whats-new.notes.4 the version package.json will ship has a notes file (a release with no notes would show no card)', () => {
  const v = JSON.parse(read('package.json')).version
  return { pass: existsSync(join(ROOT, 'docs/release-notes', `${v}.md`)), detail: v }
})

// The wiring, read as text: the notes are bundled (no fetch, CSP is 'self'),
// the boot inputs are the ones main.tsx read before this launch wrote them,
// and the card is mounted where every launch reaches it.
const card = read('src/renderer/shell/WhatsNewCard.tsx')
const app = read('src/renderer/App.tsx')
ok('whats-new.wire.1 the card bundles docs/release-notes with an eager raw glob, so the notes ship inside the app',
  /import\.meta\.glob\(\s*'[./]*docs\/release-notes\/\*\.md'[^)]*eager:\s*true/.test(card) && /query:\s*'\?raw'/.test(card), '')
ok('whats-new.wire.2 the card decides with whatsNewDecision, writes WHATS_NEW_KEY when it decides, and reads the splash key from the boot input, not storage',
  /whatsNewDecision\(/.test(card) && /setItem\(WHATS_NEW_KEY/.test(card) && /splashLast:\s*startup\.lastVersion/.test(card) && !/getItem\(LAST_VERSION_KEY/.test(card), '')
ok('whats-new.wire.3 App mounts the card beside Canvas with the startup input',
  /<WhatsNewCard startup=\{startup\} \/>/.test(app), '')
ok('whats-new.wire.4 the card has one verb, a spoken name, and its CSS inside the st:FR fence',
  (card.match(/<button/g) ?? []).length === 1 && /aria-label=\{`What's new in/.test(card) &&
    (() => { const css = readStyles(); const a = css.indexOf('/* ── st:FR ── */'); const b = css.indexOf('/* ── /st:FR ── */'); return a >= 0 && b > a && css.slice(a, b).includes('.whats-new') && css.slice(0, a).indexOf('.whats-new') < 0 && css.slice(b).indexOf('.whats-new') < 0 })(), '')

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
