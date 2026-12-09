/* verify:upgrade (M861, RL2). Saved data from every 6.x release loads in the
   current build with nothing lost.

   The fixtures in scripts/fixtures/upgrade/ are layout.json files that each
   release's OWN code wrote (scripts/upgrade-fixtures.cjs cuts them from the
   tags: every panel kind, every top-level record, and a changed value for
   every setting that release had). layout.json is the one file that holds a
   person's canvas, presets, templates, teammates, routines and settings
   (`preferences`), so it is the file an upgrade must not damage.

   For each fixture:
     .1  the current parser reads it with no warning and does not call it a
         future version;
     .2  nothing is lost: every value in the old file is still in what the
         current build would write back (a deep subset, path by path);
     .3  every setting the person changed still reads back as their value;
     .4  writing it again changes nothing (no drift on the second save).
   A setting the app has RETIRED on purpose is listed below with the
   milestone that retired it; any other disappearance is red.

   Plain tier: no Electron, no git, no network. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { readdirSync, readFileSync } = require('node:fs')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const ROOT = join(__dirname, '..')
const DIR = join(ROOT, 'scripts', 'fixtures', 'upgrade')
const bundle = join(ROOT, 'out', 'verify', 'upgrade-entry.cjs')
buildSync({
  stdin: {
    contents: "module.exports = { ...require('./src/shared/layout-schema.ts'), ...require('./src/shared/settings-schema.ts') }",
    resolveDir: ROOT,
    loader: 'js'
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  alias: { '@shared': join(ROOT, 'src', 'shared') },
  logLevel: 'silent'
})
const S = require(bundle)

/* Settings removed on purpose, id -> why. A person's value for one of these
   is not expected back. Add a line only in the PR that retires the setting. */
const RETIRED = {
  'labs.jira': 'M683, Jira removed',
  'labs.sheets': 'M684, Sheets removed',
  'labs.relay': 'M685, Relay terminals removed',
  'labs.decks': 'M724, decks removed'
}
const retiredWarning = (w) => Object.keys(RETIRED).some((id) => w === `dropped an unknown setting: ${id}`)

const save = (snapshot) => {
  const { settings: _legacy, ...onDisk } = snapshot
  return S.serialiseLayout(onDisk)
}

/* Every leaf of `a` (path -> value), for the subset comparison. Arrays of
   records with an `id` are keyed by id, so a reorder is not a loss. */
const leaves = (v, path = '$', out = new Map()) => {
  if (Array.isArray(v)) {
    const byId = v.length > 0 && v.every((x) => x && typeof x === 'object' && typeof x.id === 'string')
    v.forEach((x, i) => leaves(x, `${path}[${byId ? x.id : i}]`, out))
    if (v.length === 0) out.set(path, '[]')
  } else if (v && typeof v === 'object') {
    const keys = Object.keys(v)
    for (const k of keys) leaves(v[k], `${path}.${k}`, out)
    if (keys.length === 0) out.set(path, '{}')
  } else out.set(path, JSON.stringify(v))
  return out
}

const fixtures = readdirSync(DIR).filter((f) => /^v\d+\.\d+\.\d+\.layout\.json$/.test(f)).sort()
ok('upgrade.fixtures.1 a fixture for every 6.x release from 6.0.0 to 6.3.0', ['v6.0.0', 'v6.0.1', 'v6.1.0', 'v6.1.1', 'v6.2.0', 'v6.3.0'].every((t) => fixtures.includes(`${t}.layout.json`)), fixtures.join(', '))

for (const file of fixtures) {
  const tag = file.replace('.layout.json', '')
  const text = readFileSync(join(DIR, file), 'utf8')
  const old = JSON.parse(text)
  const cur = S.parseLayout(text)
  // A retired setting's own warning is expected; any other is a loss the
  // person would see as a reset.
  const warnings = cur.warnings.filter((w) => !retiredWarning(w))
  ok(`upgrade.${tag}.1 reads with no warning but a retired setting's`, warnings.length === 0 && !cur.futureVersion, warnings.slice(0, 5).join(' | '))

  const again = save(cur.snapshot)
  const now = leaves(JSON.parse(again))
  const retiredPath = (p) => Object.keys(RETIRED).some((id) => p === `$.preferences.${id}`)
  const lost = []
  for (const [p, v] of leaves(old)) {
    if (retiredPath(p)) continue
    if (!now.has(p)) lost.push(`${p} (was ${v.slice(0, 40)})`)
    else if (now.get(p) !== v) lost.push(`${p}: ${v.slice(0, 40)} -> ${now.get(p).slice(0, 40)}`)
  }
  ok(`upgrade.${tag}.2 nothing in the old file is lost or changed`, lost.length === 0, lost.slice(0, 8).join('; '))

  const prefs = old.preferences || {}
  const wrong = Object.entries(prefs).filter(([id, v]) => !(id in RETIRED) && JSON.stringify(S.resolveSetting(cur.snapshot.preferences, id)) !== JSON.stringify(v))
  const unknown = Object.keys(prefs).filter((id) => !(id in RETIRED) && S.settingDef(id) === undefined)
  ok(`upgrade.${tag}.3 every changed setting reads back as the person set it`, Object.keys(prefs).length > 20 && wrong.length === 0 && unknown.length === 0,
    JSON.stringify({ settings: Object.keys(prefs).length, wrong: wrong.map(([id]) => id).slice(0, 8), unknown: unknown.slice(0, 8) }))

  ok(`upgrade.${tag}.4 a second save writes the same bytes`, save(S.parseLayout(again).snapshot) === again)
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) { console.log('FAILED: ' + failed.map((r) => String(r.n).split(' ')[0]).join(', ')); process.exitCode = 1 }
