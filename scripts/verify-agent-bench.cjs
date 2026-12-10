/* AG7 (M843). Verifies the agent-state bench (scripts/agent-bench.cjs).
   Run with: npm run verify:agent-bench

   Plain node. verify:agent-state proves the detector's transitions one at a
   time; this replays whole sessions at their real timing and is red when the
   detector tells a person something that was not so. The silent failure it
   guards: a change to the scanner, the state machine or the idle default that
   passes every unit check and still paints a working agent idle, or a title
   change as a request for attention. */
'use strict'
const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const B = require('./agent-bench.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const ROOT = join(__dirname, '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const A = B.loadDetector()

// The bench scores at the default a fresh install runs with, read from the
// setting itself so a re-pinned default is scored without touching this file.
const schema = read('src/shared/settings-schema.ts')
const at = schema.indexOf("id: 'agent.idleAfterMs'")
const idleAfterMs = Number((/default:\s*(\d+)/.exec(schema.slice(at, schema.indexOf('category:', at))) ?? [])[1])

const fixtures = B.loadFixtures()
const rows = B.bench(A, { idleAfterMs })
const byCli = (cli) => rows.filter((r) => r.cli === cli)
const brief = (labels) => labels.map((l) => `${l.at}ms was ${l.truth}, read ${l.heard.join('|')}`)

// bench.1. The fixtures are sessions the bench can score: times in order,
//          every label a state the bench knows, and the two CLIs the plan
//          names (Claude Code and a shell) each asked about all three states.
{
  const problems = []
  for (const f of fixtures) {
    const times = f.events.map((e) => e.at)
    if (times.some((t, i) => i > 0 && t < times[i - 1])) problems.push(`${f.file}: events out of order`)
    for (const e of f.events) if (e.label !== undefined && B.STATE_OF[e.label] === undefined) problems.push(`${f.file}: unknown label ${e.label}`)
  }
  for (const cli of ['claude', 'bash']) {
    const truths = new Set(fixtures.filter((f) => f.cli === cli).flatMap((f) => f.events.map((e) => e.label)))
    for (const truth of ['working', 'idle', 'needs-you']) if (!truths.has(truth)) problems.push(`${cli}: no moment labelled ${truth}`)
  }
  ok('bench.1 every fixture is in time order with labels the bench knows, and Claude Code and bash are each asked about working, idle and needs-you', Number.isFinite(idleAfterMs) && problems.length === 0, JSON.stringify({ idleAfterMs, fixtures: fixtures.map((f) => f.file), problems }))
}

// bench.2. The point of the suite: at the shipped idle default, under every
//          phase of the idle tick, the detector reads every labelled moment
//          right, except the misses written down as known.
{
  const wrong = rows.flatMap((r) => brief(r.wrong).map((w) => `${r.file}: ${w}`))
  const tally = Object.fromEntries(rows.map((r) => [r.file, `${r.labels.filter((l) => l.right).length}/${r.labels.length}`]))
  ok('bench.2 the detector reads every labelled moment of every session right, save the known misses', wrong.length === 0 && rows.length > 0, JSON.stringify({ tally, wrong }))
}

// bench.3. A known miss is still a miss and says why. One that starts
//          reading right must lose its `known`, or the list of what a person
//          is told wrongly stops being true.
{
  const stale = rows.flatMap((r) => brief(r.staleKnown).map((w) => `${r.file}: ${w}`))
  const unexplained = rows.flatMap((r) => r.knownMisses.filter((l) => typeof l.known !== 'string' || l.known.length < 40).map((l) => `${r.file}: ${l.at}ms`))
  ok('bench.3 every known miss is still a miss and carries its reason', stale.length === 0 && unexplained.length === 0, JSON.stringify({ known: rows.flatMap((r) => r.knownMisses.map((l) => `${r.file} ${l.at}ms: was ${l.truth}, read ${l.heard.join('|')}`)), stale, unexplained }))
}

// bench.4. The bench can fail. A scanner that counts every BEL, the mistake
//          `scanForBell` exists to prevent (a title or a shell mark ends in
//          BEL), must turn both CLIs red here. A bench that stays green with
//          the detector's central trap sprung would be measuring nothing.
{
  const everyBel = (pos, chunk) => ({ ...A.scanChunk(pos, chunk), bells: (chunk.match(/\x07/g) ?? []).length })
  const broken = B.bench(A, { idleAfterMs, scan: everyBel })
  const red = (cli) => broken.filter((r) => r.cli === cli).some((r) => r.wrong.length > 0)
  ok('bench.4 a scanner that rings on every BEL turns the Claude Code and the bash session red', red('claude') && red('bash'), JSON.stringify({ claude: broken.filter((r) => r.cli === 'claude').flatMap((r) => brief(r.wrong)).slice(0, 2), bash: broken.filter((r) => r.cli === 'bash').flatMap((r) => brief(r.wrong)).slice(0, 2) }))
}

// bench.5. The idle default sits above every quiet stretch measured inside a
//          turn. Two measurements: Claude Code's headless stream went quiet for
//          as long as 1226 ms (settings-schema.ts, beside the default), and the
//          recorded TUI, whose spinner repaints between those, is quieter for
//          less: the longest silence inside a working span of the recordings is
//          read here from the fixtures (M849: under 500 ms, with a model that
//          paused 3 s). A working span runs from the prompt a person sent (the
//          last keystroke ending in Enter before the first working label) to
//          the Stop hook, less any gap a needs-you label sits in. And
//          the bench can see a default that is too low: at 100 ms, under the
//          spinner's own beat, a working Claude Code reads idle.
{
  const spans = []
  for (const f of fixtures.filter((x) => x.cli === 'claude')) {
    const outs = f.events.filter((e) => e.out !== undefined).map((e) => e.at)
    const asks = f.events.filter((e) => e.label === 'needs-you').map((e) => e.at)
    const stops = f.events.filter((e) => e.hook === 'stop').map((e) => e.at)
    const firstWorking = f.events.find((e) => e.label === 'working')?.at
    const end = stops.find((t) => firstWorking !== undefined && t > firstWorking)
    const sent = f.events.filter((e) => typeof e.input === 'string' && e.input.endsWith('\r') && firstWorking !== undefined && e.at <= firstWorking).pop()?.at
    if (firstWorking === undefined || end === undefined || sent === undefined) continue
    for (let i = 1; i < outs.length; i++) {
      const [a, b] = [outs[i - 1], outs[i]]
      if (a < sent || b > end) continue
      if (asks.some((t) => t > a && t < b)) continue
      spans.push({ file: f.file, at: a, quiet: b - a })
    }
  }
  const longest = spans.reduce((m, s) => (s.quiet > m.quiet ? s : m), { quiet: -1 })
  const low = B.bench(A, { idleAfterMs: 100 }).filter((r) => r.cli === 'claude')
  const flickers = low.flatMap((r) => r.wrong).filter((l) => l.truth === 'working' && l.heard.includes('idle'))
  ok('bench.5 the idle default is above the longest quiet stretch inside a turn, headless and in the recorded TUI, and a default under the spinner\'s beat reads a working Claude Code as idle', idleAfterMs > 1226 && longest.quiet > 0 && idleAfterMs > longest.quiet && flickers.length > 0, JSON.stringify({ idleAfterMs, longestInTurn: longest, at100: brief(flickers) }))
}

// bench.ask.1. M809. A permission ask reads needs-you when it is drawn, not
//          about 6 s later at the bell or the Notification hook. Each Claude
//          recording's first needs-you label sits 1.3 s after the dialog
//          appears, and the one started by hand, with none of the app's hooks,
//          scores as well as the one the app's preset starts. Proved by
//          replaying with the screen read taken out: those moments go wrong.
{
  const claude = rows.filter((r) => r.cli === 'claude')
  const asks = claude.flatMap((r) => r.labels.filter((l) => l.truth === 'needs-you').map((l) => ({ file: r.file, at: l.at, right: l.right, known: l.known })))
  const score = (file) => { const r = claude.find((x) => x.file === file); return r === undefined ? -1 : r.labels.filter((l) => l.right).length / r.labels.length }
  const noScreen = (pos, chunk) => { const r = A.scanChunk(pos, chunk); return { ...r, signals: r.signals.filter((x) => x.source !== 'output') } }
  const blind = B.bench(A, { idleAfterMs, scan: noScreen }).filter((r) => r.cli === 'claude').flatMap((r) => r.wrong.filter((l) => l.truth === 'needs-you').map((l) => `${r.file} ${l.at}ms read ${l.heard.join('|')}`))
  ok('bench.ask.1 every permission ask in the Claude recordings reads needs-you from when it is drawn, the hand-started one as well as the app-started one, and not without the screen read',
    asks.length >= 8 && asks.every((a) => a.right && a.known === undefined) && score('claude-code-bare.rec.json') >= score('claude-code.rec.json') && score('claude-code.rec.json') === 1 && blind.length > 0,
    JSON.stringify({ asks: asks.map((a) => `${a.file} ${a.at}ms ${a.right ? 'right' : 'WRONG'}`), blind }))
}

// bench.ask.2. M809. The screen read never asks on ordinary output: across
//          every recording, a screen ask happens only while a needs-you label
//          is the next truth (the dialog is up), and the bash session, with
//          its own bell and answers, yields none.
{
  const stray = []
  let seen = 0
  for (const f of fixtures) {
    let pos = A.initialDetector(0).scan
    for (const e of f.events) {
      if (e.out === undefined) continue
      const r = A.scanChunk(pos, e.out)
      pos = r.pos
      for (const s of r.signals.filter((x) => x.source === 'output')) {
        seen += 1
        const next = f.events.find((x) => x.at >= e.at && (x.label !== undefined || x.input !== undefined))
        if (f.cli !== 'claude' || next?.label !== 'needs-you') stray.push(`${f.file} ${e.at}ms: ${s.ask}`)
      }
    }
  }
  ok('bench.ask.2 a screen ask comes only while a permission dialog is up, never from a shell or a working agent', seen > 0 && stray.length === 0, JSON.stringify({ seen, stray }))
}

// bench.6. The replay is pty-manager's enqueue re-stated (it cannot be
//          imported: node-pty). Read as text, the order there is still
//          output, then the shell's end mark, then bell, then the agent
//          signals, and a keystroke is
//          still an acknowledge. If this goes red, change the replay with it.
{
  const pm = read('src/main/pty-manager.ts')
  const body = pm.slice(pm.indexOf('private enqueue(session: Session, data: string)'))
  const out = body.indexOf("this.applyEvent(session, { kind: 'output' }")
  const bell = body.indexOf("this.applyEvent(session, { kind: 'bell' }")
  const endMark = body.indexOf("if (scanned.marks.some((mark) => mark.kind === 'D')) this.applyEvent(session, { kind: 'done' }")
  const signals = body.indexOf('const event = signalEvent(signal)')
  const scanBack = body.indexOf('session.detector = { ...session.detector, scan: scanned.pos }')
  const write = pm.slice(pm.indexOf('write(panelId: PanelId, data: string): boolean'))
  const ack = write.slice(0, write.indexOf('return true')).includes("{ kind: 'acknowledge' }")
  ok('bench.6 pty-manager still applies output, then a shell end mark as done, then bell, then the agent signals for a chunk, and an acknowledge for a keystroke', scanBack >= 0 && scanBack < out && out < endMark && endMark < bell && bell < signals && ack, JSON.stringify({ scanBack, out, endMark, bell, signals, ack }))
}

// bench.7. A fixture says what it is. `recorded` means a real PTY and names
//          how; `scripted` means written by hand and says so in words, with
//          what each part stands on. The bash recording carries the app's own
//          OSC 133 marks, and nothing of the machine that made it.
{
  const problems = []
  for (const f of fixtures) {
    if (f.source === 'recorded') { if (!/agent-bench-record\.py/.test(f.how ?? '')) problems.push(`${f.file}: recorded, but not how`) }
    else if (f.source === 'scripted') { if (!/NOT captured/.test(f.basis ?? '')) problems.push(`${f.file}: scripted, but does not say it was not captured`) }
    else problems.push(`${f.file}: source is neither recorded nor scripted`)
    if (/\/(home|Users|root)\//.test(JSON.stringify(f.events))) problems.push(`${f.file}: a home path in the session`)
  }
  const bash = fixtures.find((f) => f.cli === 'bash')
  const marks = bash === undefined ? '' : bash.events.map((e) => e.out ?? '').join('')
  ok('bench.7 every fixture says whether it was recorded or written by hand, and the bash one is a real recording with the app\'s OSC 133 marks', problems.length === 0 && bash?.source === 'recorded' && marks.includes('\x1b]133;C;') && marks.includes('\x1b]133;D;'), JSON.stringify({ problems, sources: Object.fromEntries(fixtures.map((f) => [f.file, f.source])) }))
}

const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length > 0 ? 1 : 0)
