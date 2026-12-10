/* AG7 (M843). The agent-state bench: sessions replayed through the detector,
   and what it said scored against what was really happening.

     npm run agents:bench        prints the score per CLI and per state

   verify:agent-state proves each transition of the state machine by itself.
   That cannot say whether the machine, fed a whole session at real timing,
   tells a person the truth: a title ending in BEL, an OSC body cut by a
   flush, a turn's longest quiet gap against the idle threshold. This can. A
   fixture is a session (scripts/fixtures/agent-bench/README.md): every chunk
   with its time, every keystroke, and LABELS, the truth at a moment, written
   by whoever made the session and so knows.

   THE REPLAY IS pty-manager.ts's enqueue, re-stated. For each chunk: scan,
   write the scanner's position back, then output, then bell, then the agent
   signals, in that order; a keystroke is an acknowledge; the idle tick runs
   every 500 ms. It is re-stated and not imported because pty-manager loads
   node-pty, which plain node cannot (it is built for Electron), and this
   bench belongs in the plain tier, on every pull request. verify:agent-bench
   bench.5 reads enqueue's order as text so the two cannot drift silently.

   THE TICK'S PHASE IS NOT THE SESSION'S. The app's 500 ms timer started when
   the app did. A label that is right only when the tick happens to land on
   one side of it is luck, so every label is scored under five phases and
   counts as right only when it is right under all of them.

   A `known` label is a miss the detector is understood to make, with the
   reason beside it. It is printed, never hidden: it is the list of what a
   person is told wrongly today. A known miss that starts passing is reported
   too, so the list stays true. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, readFileSync, readdirSync } = require('node:fs')

const ROOT = join(__dirname, '..')
const FIXTURES = join(__dirname, 'fixtures', 'agent-bench')
const TICK_MS = 500
const PHASES = [0, 100, 200, 300, 400]
/** The plan's words for a state, and the detector's. */
const STATE_OF = { working: 'busy', idle: 'idle', 'needs-you': 'wants-you', exited: 'exited' }

function loadDetector() {
  const out = join(ROOT, 'out', 'verify', 'agent-bench.cjs')
  mkdirSync(join(ROOT, 'out', 'verify'), { recursive: true })
  buildSync({
    entryPoints: [join(__dirname, 'agent-state-entry.cjs')],
    outfile: out, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent',
    external: ['electron', 'node-pty'],
    alias: { '@shared': join(ROOT, 'src', 'shared') }
  })
  return require(out)
}

function loadFixtures() {
  return readdirSync(FIXTURES).filter((f) => f.endsWith('.json')).sort()
    .map((file) => ({ file, ...JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) }))
}

/**
 * One session through the detector at one tick phase. Returns the state the
 * detector held at each label. `scan` replaces the scanner, for the check
 * that proves the bench notices a broken one.
 */
function replayOnce(A, fixture, idleAfterMs, phase, scan = A.scanChunk) {
  let d = A.initialDetector(0)
  const apply = (event, now) => { d = A.nextState(d, event, now, idleAfterMs) }
  const heard = []
  const events = fixture.events
  const end = events.length === 0 ? 0 : events[events.length - 1].at
  let tick = phase === 0 ? TICK_MS : phase
  const ticksUntil = (at) => { for (; tick <= at; tick += TICK_MS) apply({ kind: 'tick' }, tick) }
  for (const e of events) {
    // A tick that lands on the same millisecond as an event runs first: the
    // timer was already due when the bytes arrived.
    ticksUntil(e.at)
    if (e.out !== undefined) {
      const scanned = scan(d.scan, e.out)
      d = { ...d, scan: scanned.pos }
      apply({ kind: 'output' }, e.at)
      if ((scanned.marks ?? []).some((mark) => mark.kind === 'D')) apply({ kind: 'done' }, e.at)
      if (scanned.bells > 0) apply({ kind: 'bell' }, e.at)
      for (const signal of scanned.signals ?? []) {
        const event = A.signalEvent(signal)
        if (event !== null) apply(event, e.at)
      }
    } else if (e.input !== undefined) apply({ kind: 'acknowledge' }, e.at)
    // The three `tc hook` states, mapped as pty-manager.ts's hook() maps them
    // (M534): waiting is a bell, busy is output, stop is done.
    else if (e.hook === 'stop') apply({ kind: 'done' }, e.at)
    else if (e.hook === 'waiting') apply({ kind: 'bell' }, e.at)
    else if (e.hook === 'busy') apply({ kind: 'output' }, e.at)
    else if (e.exit === true) apply({ kind: 'exit' }, e.at)
    else if (e.label !== undefined) heard.push(d.state)
  }
  ticksUntil(end)
  return heard
}

/** Every label of one fixture, scored under every tick phase. */
function score(A, fixture, { idleAfterMs = 1500, scan } = {}) {
  const labels = fixture.events.filter((e) => e.label !== undefined)
  const runs = PHASES.map((phase) => replayOnce(A, fixture, idleAfterMs, phase, scan))
  return labels.map((label, i) => {
    const want = STATE_OF[label.label]
    const heard = [...new Set(runs.map((run) => run[i]))]
    return { at: label.at, truth: label.label, want, heard, right: heard.length === 1 && heard[0] === want, known: label.known }
  })
}

/** The whole bench: per fixture, its labels and the three lists a check reads. */
function bench(A, options) {
  return loadFixtures().map((fixture) => {
    const labels = score(A, fixture, options)
    return {
      file: fixture.file, cli: fixture.cli, source: fixture.source, labels,
      wrong: labels.filter((l) => !l.right && l.known === undefined),
      knownMisses: labels.filter((l) => !l.right && l.known !== undefined),
      staleKnown: labels.filter((l) => l.right && l.known !== undefined)
    }
  })
}

function print(rows) {
  for (const row of rows) {
    const total = row.labels.length
    const right = row.labels.filter((l) => l.right).length
    console.log(`${row.cli} (${row.source}, ${row.file}): ${right} of ${total} moments read right`)
    for (const truth of Object.keys(STATE_OF)) {
      const of = row.labels.filter((l) => l.truth === truth)
      if (of.length > 0) console.log(`  ${truth.padEnd(9)} ${of.filter((l) => l.right).length}/${of.length}`)
    }
    for (const l of row.knownMisses) console.log(`  known miss at ${l.at} ms: was ${l.truth}, read ${l.heard.join(' or ')}. ${l.known}`)
    for (const l of row.wrong) console.log(`  WRONG at ${l.at} ms: was ${l.truth}, read ${l.heard.join(' or ')}`)
    for (const l of row.staleKnown) console.log(`  a known miss at ${l.at} ms now reads right: take its \`known\` off`)
  }
}

module.exports = { FIXTURES, STATE_OF, loadDetector, loadFixtures, score, bench, print }

/**
 * `npm run agents:record -- <scenario.json> <out.rec.json>`. Writes the app's
 * own bash startup file (the OSC 133 hooks main injects into a login shell)
 * to a temporary folder, then hands the scenario to the recorder, so a shell
 * recording is of a shell started the way the app starts one.
 */
function record(scenario, out) {
  const { mkdtempSync, writeFileSync } = require('node:fs')
  const { tmpdir } = require('node:os')
  const { dirname } = require('node:path')
  const { spawnSync } = require('node:child_process')
  const dir = mkdtempSync(join(tmpdir(), 'bench-rc-'))
  const bundle = join(ROOT, 'out', 'verify', 'agent-bench-shell.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src', 'main', 'shell-integration.ts')], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  const made = require(bundle).shellIntegrationFor({ command: '/bin/bash', absentCommand: true, args: [], env: {}, dir })
  for (const file of made.files) { mkdirSync(dirname(file.path), { recursive: true }); writeFileSync(file.path, file.content) }
  const rc = made.files[0]?.path ?? ''
  return spawnSync('python3', [join(__dirname, 'agent-bench-record.py'), `--rc=${rc}`, scenario, out], { stdio: 'inherit' }).status ?? 1
}

if (require.main === module && process.argv[2] === '--record') {
  process.exit(record(process.argv[3], process.argv[4]))
} else if (require.main === module) {
  const rows = bench(loadDetector())
  print(rows)
  process.exit(rows.some((r) => r.wrong.length > 0) ? 1 : 0)
}
