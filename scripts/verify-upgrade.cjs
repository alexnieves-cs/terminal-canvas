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
  'labs.decks': 'M724, decks removed',
  'labs.world': 'M952, the back of the window replaced the World'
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

/* M805 — upgrade.sealed.1. THE SEALED FILES, AS 6.4 LEFT THEM. Beside
   layout.json, a person's data folder holds two files sealed by the
   keychain's old sync call: credentials.json (M14: a bare base64 cipher per
   service) and agent-transcripts/*.jsonl (M382: `enc1:` lines among older
   plaintext ones). Electron 46 removes that call, so the first launch of this
   build moves both under the data key. The layout below is that folder in 6.4's
   exact shapes; the keychain is a stand-in (the real one cannot run in the
   plain tier), so what is proven is the MOVE: every value reads back, the one
   value no keychain can open is kept byte for byte, and a second launch moves
   nothing and loses nothing. */
async function sealedUpgrade() {
  const { buildSync: build } = require('esbuild')
  const fs = require('node:fs')
  const { tmpdir } = require('node:os')
  const out = join(ROOT, 'out', 'verify', 'upgrade-sealed-entry.cjs')
  build({
    stdin: {
      contents: "module.exports = { ...require('./src/main/data-key.ts'), ...require('./src/main/credential-store.ts'), ...require('./src/main/agent-transcript-log.ts'), ...require('./src/main/bootstrap/sealing.ts') }",
      resolveDir: ROOT,
      loader: 'js'
    },
    outfile: out, bundle: true, platform: 'node', format: 'cjs',
    alias: { '@shared': join(ROOT, 'src', 'shared') }, logLevel: 'silent'
  })
  const M = require(out)
  const rev = (t) => [...t].reverse().join('')
  const wrapper = { available: async () => true, wrap: async (t) => Buffer.from('W:' + rev(t)), unwrap: async (b) => { const t = b.toString(); if (!t.startsWith('W:')) throw new Error('x'); return rev(t.slice(2)) } }
  const legacySeal = (t) => Buffer.from('L:' + t).toString('base64')
  const openLegacy = async (b) => { const t = b.toString(); if (!t.startsWith('L:')) throw new Error('not this keychain'); return t.slice(2) }

  const user = fs.mkdtempSync(join(tmpdir(), 'tc upgrade sealed '))
  const td = join(user, 'agent-transcripts')
  fs.mkdirSync(td)
  const foreignCred = Buffer.from('X:another-mac').toString('base64')
  fs.writeFileSync(join(user, 'credentials.json'), JSON.stringify({ version: 1, credentials: {
    github: { label: 'octocat', cipher: legacySeal('ghp_from_6_4'), addedAt: '2026-11-01T00:00:00.000Z', verifiedAt: '2026-11-02T00:00:00.000Z' },
    'supabase:github:5': { label: 'Account', cipher: foreignCred, addedAt: '2026-11-03T00:00:00.000Z', rejectedAt: '2026-11-04T00:00:00.000Z' }
  } }, null, 2))
  const turn = (id, text) => JSON.stringify({ t: 'turn', turn: { id, role: id.startsWith('u') ? 'user' : 'assistant', blocks: [{ type: 'text', text }], at: 1 } })
  const meta = JSON.stringify({ t: 'meta', meta: { usage: { input: 10, output: 5, cacheWrite: 0, cacheRead: 0 }, spentUsd: 0.25, turns: 2 } })
  const foreignLine = 'enc1:' + Buffer.from('X:elsewhere').toString('base64')
  // One chat written before M382 (plain), one after (enc1), one with a line from another Mac.
  fs.writeFileSync(join(td, 'old.jsonl'), [turn('u1', 'plain before M382'), turn('a1', 'reply')].join('\n') + '\n')
  fs.writeFileSync(join(td, 'new.jsonl'), ['enc1:' + legacySeal(turn('u2', 'sealed in 6.4')), 'enc1:' + legacySeal(turn('a2', 'answer')), 'enc1:' + legacySeal(meta), 'enc1:' + legacySeal(JSON.stringify({ t: 'drop', id: 'a2' }))].join('\n') + '\n')
  fs.writeFileSync(join(td, 'mixed.jsonl'), ['enc1:' + legacySeal(turn('u3', 'mine')), foreignLine].join('\n') + '\n')

  const launch = () => {
    const keyring = M.createKeyring({ file: join(user, 'data-key.json'), wrapper })
    const credentialStore = M.createCredentialStore({ filePath: join(user, 'credentials.json'), crypto: keyring, onWarning: () => {} })
    const agentTranscripts = M.createAgentTranscriptLog({ dir: td, crypto: keyring })
    return { credentialStore, agentTranscripts, sealing: M.createSealing({ keyring, credentialStore, agentTranscripts, openLegacy }) }
  }
  const first = launch()
  const r1 = await first.sealing.ready()
  const second = launch()
  const r2 = await second.sealing.ready()
  const creds = JSON.parse(fs.readFileSync(join(user, 'credentials.json'), 'utf8')).credentials
  const list = second.credentialStore.list()
  const read = (id) => second.agentTranscripts.read(id)
  const oldR = read('old'), newR = read('new'), mixedR = read('mixed')
  const disk = fs.readdirSync(td).map((n) => fs.readFileSync(join(td, n), 'utf8')).join('\n')
  const lines = disk.split('\n').filter(Boolean)
  ok('upgrade.sealed.1 a 6.4 data folder (M14 credentials, enc1 and pre-M382 plaintext transcripts) opens in this build after one move: every value reads back with its dates and marks, the drop and the meter survive, a value no keychain here can open is kept byte for byte and still counted, no plaintext is left on disk, and a second launch moves and loses nothing',
    (r1.state === 'created') && r1.credentials.migrated.join(',') === 'github' && r1.credentials.kept.join(',') === 'supabase:github:5' &&
      r1.transcripts.files === 3 && r1.transcripts.kept === 1 && r1.transcripts.deferred === 0 &&
      r2.state === 'unlocked' && r2.credentials.migrated.length === 0 && r2.transcripts.files === 0 && r2.transcripts.lines === 0 &&
      second.credentialStore.read('github') === 'ghp_from_6_4' && creds['supabase:github:5'].cipher === foreignCred &&
      JSON.stringify(list.map((m) => [m.service, m.label, m.addedAt, m.verifiedAt ?? null, m.rejectedAt ?? null])) === JSON.stringify([
        ['github', 'octocat', '2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z', null],
        ['supabase:github:5', 'Account', '2026-11-03T00:00:00.000Z', null, '2026-11-04T00:00:00.000Z']]) &&
      oldR.turns.map((t) => t.id).join(',') === 'u1,a1' && oldR.unreadable === undefined &&
      newR.turns.map((t) => t.id).join(',') === 'u2' && newR.meta?.spentUsd === 0.25 && newR.unreadable === undefined &&
      mixedR.turns.map((t) => t.id).join(',') === 'u3' && mixedR.unreadable === 1 &&
      lines.filter((l) => l.startsWith('enc1:')).length === 1 && lines.includes(foreignLine) && !/plain before|sealed in 6.4|"t":"turn"/.test(disk),
    JSON.stringify({ r1, r2, old: oldR.turns.length, new: newR.turns.length, mixed: [mixedR.turns.length, mixedR.unreadable] }))
  fs.rmSync(user, { recursive: true, force: true })
}

void sealedUpgrade().catch((error) => ok('upgrade.sealed.1 ran', false, String(error && error.stack))).finally(() => {
  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  if (failed.length) { console.log('FAILED: ' + failed.map((r) => String(r.n).split(' ')[0]).join(', ')); process.exitCode = 1 }
})
