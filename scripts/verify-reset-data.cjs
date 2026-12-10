/* Run with: node scripts/verify-reset-data.cjs
   M884 (IN4's held row). "Reset app data…" in the palette: main's own
   confirmation dialog, then a relaunch that removes the app's data before
   any store opens. What it removes must be what docs/guide/uninstall.md says
   step 3 removes, and what the cask's zap trashes, so the three cannot drift
   (verify:package cask.4 already ties the guide to the cask). Plain node: the
   path list and the dialog's words are pure (src/shared/reset-data.ts); the
   wiring is read as text. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync, readFileSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8') } catch { return '' } }
let m = null
let loadError = null
try {
  const entry = join(ROOT, 'src/shared/reset-data.ts')
  if (!existsSync(entry)) throw new Error('src/shared/reset-data.ts does not exist')
  buildSync({ entryPoints: [entry], outfile: join(ROOT, 'out/verify/reset-data.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  m = require(join(ROOT, 'out/verify/reset-data.cjs'))
} catch (e) { loadError = e.message }
const check = (id, test) => {
  try {
    if (m === null || typeof m.resetDataPaths !== 'function') { ok(id, false, loadError ?? 'resetDataPaths is absent'); return }
    const r = test()
    ok(id, r.pass, JSON.stringify(r.detail))
  } catch (e) { ok(id, false, e.message) }
}
const HOME = '/Users/ana'
const USERDATA = `${HOME}/Library/Application Support/Terminal Canvas`

check('reset-data.paths.1 a packaged build removes exactly the cask\'s zap list, the guide\'s step 3', () => {
  const got = m.resetDataPaths({ userData: USERDATA, home: HOME, packaged: true }).map((p) => p.replace(HOME, '~')).sort()
  const zap = [...(/zap trash: \[([\s\S]*?)\]/.exec(read('Casks/terminal-canvas.rb')) || ['', ''])[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]).sort()
  const guide = read('docs/guide/uninstall.md')
  const inGuide = got.every((p) => guide.includes(p.replace('~/Library/Application Support/Terminal Canvas', 'Application Support/Terminal Canvas').split('/').pop()))
  return { pass: zap.length === 5 && JSON.stringify(got) === JSON.stringify(zap) && inGuide, detail: { got, zap } }
})
check('reset-data.paths.2 the bundle id is the build config\'s appId', () => {
  return { pass: read('build/builder-config.cjs').includes(`appId: '${m.APP_ID}'`), detail: m.APP_ID }
})
check('reset-data.paths.3 an unpackaged build removes its own userData only: its bundle id is Electron\'s, and the per-id folders would be the INSTALLED app\'s', () => {
  const got = m.resetDataPaths({ userData: '/tmp/dev-data', home: HOME, packaged: false })
  return { pass: JSON.stringify(got) === JSON.stringify(['/tmp/dev-data']), detail: got }
})
check('reset-data.paths.4 nothing outside the home folder and nothing above Library is ever named, so a bad input cannot widen the wipe', () => {
  const bad = m.resetDataPaths({ userData: '/', home: HOME, packaged: true })
  const empty = m.resetDataPaths({ userData: '', home: '', packaged: true })
  return { pass: !bad.includes('/') && empty.length === 0 && m.resetDataPaths({ userData: USERDATA, home: HOME, packaged: true }).every((p) => p.startsWith(`${HOME}/Library/`)), detail: { bad, empty } }
})
check('reset-data.dialog.1 the dialog names what goes and what stays, Cancel is the default, and the verb names the act', () => {
  const d = m.resetDataDialog({ userData: USERDATA, home: HOME, packaged: true })
  const pass = d.buttons[0] === 'Cancel' && d.buttons[1] === 'Reset App Data' && d.defaultId === 0 && d.cancelId === 0 && d.type === 'warning' &&
    /canvas/i.test(d.detail) && /settings/i.test(d.detail) && /Keychain/.test(d.detail) && /repositories/.test(d.detail) && d.detail.includes('~/Library/Application Support/Terminal Canvas') && !/[—–]/.test(d.message + d.detail)
  return { pass, detail: d }
})

check('reset-data.dialog.2 the dialog says uncommitted work in a task lane goes, while branches stay', () => {
  const d = m.resetDataDialog({ userData: USERDATA, home: HOME, packaged: true })
  const first = d.detail.split('\n\n')[0]
  const guide = read('docs/guide/uninstall.md')
  const fresh = guide.slice(guide.indexOf('## Start fresh'))
  return { pass: /uncommitted/i.test(first) && /branches/.test(d.detail) && !/[—–]/.test(d.detail) && /uncommitted/i.test(fresh), detail: first }
})
check('reset-data.marker.1 the flag alone never wipes: only a fresh marker from the confirmed dialog does, and a missing, stale, future or garbled one does not', () => {
  const now = 1_800_000_000_000
  const F = [m.RESET_DATA_FLAG]
  const got = {
    noFlag: m.resetDecision([], m.resetMarkerText(now), now),
    noMarker: m.resetDecision(F, null, now),
    fresh: m.resetDecision(F, m.resetMarkerText(now - 30_000), now),
    stale: m.resetDecision(F, m.resetMarkerText(now - m.RESET_MARKER_MAX_AGE_MS - 1), now),
    future: m.resetDecision(F, m.resetMarkerText(now + 10 * 60_000), now),
    garbled: m.resetDecision(F, 'yes please', now)
  }
  const pass = got.noFlag === 'none' && got.noMarker === 'no-marker' && got.fresh === 'wipe' && got.stale === 'stale' && got.future === 'stale' && got.garbled === 'stale' &&
    m.RESET_MARKER_MAX_AGE_MS <= 5 * 60_000
  return { pass, detail: got }
})

// The wipe itself, run for real against a throwaway home: only with the flag,
// and then every listed path is gone while a sibling the list does not name stays.
{
  let detail = ''
  let pass = false
  try {
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync: has } = require('node:fs')
    const { tmpdir } = require('node:os')
    buildSync({ entryPoints: [join(ROOT, 'src/main/reset-data-wipe.ts')], outfile: join(ROOT, 'out/verify/reset-data-wipe.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
    const W = require(join(ROOT, 'out/verify/reset-data-wipe.cjs'))
    const home = mkdtempSync(join(tmpdir(), 'tc-reset-'))
    const userData = join(home, 'Library/Application Support/Terminal Canvas')
    mkdirSync(join(userData, 'kits'), { recursive: true })
    writeFileSync(join(userData, 'layout.json'), '{}')
    mkdirSync(join(home, 'Library/Preferences'), { recursive: true })
    writeFileSync(join(home, 'Library/Preferences/com.alexnieves.terminal-canvas.plist'), 'x')
    writeFileSync(join(home, 'Library/Preferences/com.other.app.plist'), 'keep')
    const where = { userData, home, packaged: true }
    const none = W.wipeAppDataIfAsked(['--x'], where)
    const stillThere = has(join(userData, 'layout.json'))
    writeFileSync(join(userData, m.RESET_MARKER), m.resetMarkerText(Date.now()))
    const removed = W.wipeAppDataIfAsked(['--x', '--tc-reset-data'], where)
    pass = none.length === 0 && stillThere && !has(userData) && !has(join(home, 'Library/Preferences/com.alexnieves.terminal-canvas.plist')) &&
      has(join(home, 'Library/Preferences/com.other.app.plist')) && removed.length === 5
    detail = JSON.stringify({ none: none.length, stillThere, removed: removed.length })
  } catch (e) { detail = e.message }
  ok('reset-data.wipe.1 the wipe does nothing without the flag; with it and a fresh marker, every listed path is removed (missing ones too) and nothing beside them', pass, detail)
}

// The flag without the dialog's proof, run for real: no marker, then a stale
// one. Nothing goes either time, and the stale marker is spent.
{
  let detail = ''
  let pass = false
  try {
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync: has } = require('node:fs')
    const { tmpdir } = require('node:os')
    const W = require(join(ROOT, 'out/verify/reset-data-wipe.cjs'))
    const home = mkdtempSync(join(tmpdir(), 'tc-reset-'))
    const userData = join(home, 'Library/Application Support/Terminal Canvas')
    mkdirSync(userData, { recursive: true })
    writeFileSync(join(userData, 'layout.json'), '{}')
    const where = { userData, home, packaged: true }
    const bare = W.wipeAppDataIfAsked(['--tc-reset-data'], where)
    const afterBare = has(join(userData, 'layout.json'))
    writeFileSync(join(userData, m.RESET_MARKER), m.resetMarkerText(Date.now() - m.RESET_MARKER_MAX_AGE_MS - 60_000))
    const stale = W.wipeAppDataIfAsked(['--tc-reset-data'], where)
    pass = bare.length === 0 && afterBare && stale.length === 0 && has(join(userData, 'layout.json')) && !has(join(userData, m.RESET_MARKER))
    detail = JSON.stringify({ bare: bare.length, afterBare, stale: stale.length, markerLeft: has(join(userData, m.RESET_MARKER)) })
  } catch (e) { detail = e.message }
  ok('reset-data.wipe.2 the flag with no marker, or with a stale one, removes nothing; the stale marker is spent', pass, detail)
}

const menu = read('src/main/bootstrap/menu-actions.ts')
const index = read('src/main/index.ts')
const rows = read('src/renderer/palette/commands/canvas-rows.ts')
const contract = read('src/shared/ipc-contract.ts')
ok('reset-data.wire.1 main asks with its own dialog, and only a yes relaunches with the flag and quits; nothing is removed while the app runs',
  /confirmResetData = async/.test(menu) && /dialog\.showMessageBox\(window, resetDataDialog\(/.test(menu) && /if \(response !== 1\) return[\s\S]{0,800}writeFileSync\(join\(where\.userData, RESET_MARKER\), resetMarkerText\(Date\.now\(\)\)\)[\s\S]{0,700}app\.relaunch\(\{ args: relaunchArgs\(process\.argv\.slice\(1\)\) \}\)[\s\S]{0,200}app\.quit\(\)/.test(menu) && !/rmSync/.test(menu), '')
ok('reset-data.wire.2 the wipe runs at launch, before createStores opens a single file, and only with the flag',
  (() => { const a = index.indexOf('wipeAppDataIfAsked('); const b = index.indexOf('const stores = createStores(state)'); return a > 0 && b > a })(), '')
ok('reset-data.wire.3 the palette row reuses canvas:request-reset with { what: \'app-data\' }, so there is no new channel',
  /id: 'manage\.reset-app-data'[\s\S]{0,800}requestReset\(\{ what: 'app-data' \}\)/.test(rows) && /requestReset\(req\?: \{ what\?: 'canvas' \| 'app-data' \}\): Promise<void>/.test(contract), '')

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
