/* M848 (AG5). Codex closer to Claude: tokens and cost from codex's own
   session file, and the codex app-server door's protocol against the
   current codex. Run with: npm run verify:codex-usage

   Plain node, no Electron, no network, no real CLI. The fixtures were
   RECORDED in the cloud on 2026-12-10 against the real codex-cli 0.175.0
   (exec and app-server) with a custom model provider pointed at a scripted
   server on 127.0.0.1 (scripts/fixtures/agent-session/acp-more/
   fake-models.cjs): every record codex wrote is its own, only the model's
   words and token counts were scripted. So these checks prove the file's
   shape, the arithmetic and the wire. They do NOT prove a signed-in turn
   against OpenAI's own models, nor that the price table matches an
   invoice: that is owed (scripts/handcheck-steps.cjs 28).

   What fails silently without these: a resumed codex turn counted as the
   whole thread again (0.175.0's `exec --json` reports the thread total);
   cached input billed as fresh input (OpenAI's input_tokens includes it);
   a codex chat whose cost column stays blank for ever; the app-server
   wire drifting under a door that is opt-in and so rarely exercised. */
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')

const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'out', 'verify', 'codex-usage.cjs')
mkdirSync(join(ROOT, 'out', 'verify'), { recursive: true })
buildSync({
  entryPoints: [join(__dirname, 'codex-usage-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron', 'node-pty'],
  alias: { '@shared': join(ROOT, 'src', 'shared') },
  logLevel: 'error'
})
const M = require(OUT)
const F = M.file

const { ok, results } = require('./lib/checks.cjs').createChecks()

const FIX = join(__dirname, 'fixtures', 'agent-session')
const ROLLOUT_NAME = 'rollout-2026-12-10T04-58-50-01a25e51-9710-79d3-8931-3e1761330324.jsonl'
const THREAD = '01a25e51-9710-79d3-8931-3e1761330324'
const rollout = readFileSync(join(FIX, 'codex-sessions', ROLLOUT_NAME), 'utf8')
const appRollout = readFileSync(join(FIX, 'codex-sessions', 'app-approval.jsonl'), 'utf8')
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-9

;(async () => {
  /* ---------------------------------------------------------------------- */
  /* The session file                                                        */
  /* ---------------------------------------------------------------------- */
  {
    const read = F.readCodexSession(rollout)
    const g = read && read.usage.byModel['gpt-5.5']
    ok('ag5.file.1 the recorded rollout (codex exec, a turn and a resumed turn, two model calls of 1200 in / 200 cached / 7 out): the thread id and cwd from session_meta; two token_usage_records summed per model, gpt-5.5 fresh input 2000 (cached taken OUT of input), cacheRead 400, output 14; two turns (task_complete)',
      read !== undefined && read.threadId === THREAD && read.cwd === '/tmp/probe/ws' && read.source === 'records' &&
        Object.keys(read.usage.byModel).join() === 'gpt-5.5' && g.input === 2000 && g.cacheRead === 400 && g.cacheWrite === 0 && g.output === 14 &&
        read.usage.totals.input === 2000 && read.usage.turns === 2 && read.usage.subagentTurns === 0,
      JSON.stringify(read))

    // The stream says something else, and the file is why it is not used.
    const streamLines = (name) => readFileSync(join(FIX, 'codex', name), 'utf8').split('\n').filter((l) => l.trim() !== '')
    const usageOf = (name) => M.codex.parseCodexLines(streamLines(name)).filter((e) => e.type === 'result').map((e) => e.usage)
    const first = usageOf('pong-0175.jsonl')[0]
    const resumed = usageOf('resume-0175.jsonl')[0]
    const summed = first && resumed ? first.input + first.cacheRead + resumed.input + resumed.cacheRead : -1
    const inFile = F.readCodexSession(rollout).usage.totals
    ok('ag5.file.2 codex exec --json 0.175.0 (recorded): the RESUMED turn\'s turn.completed usage is the THREAD\'s total (2400 in, not 1200), so summing the stream per turn reads 3600 for a thread whose file says 2400; the file is the figure main sends',
      first !== undefined && resumed !== undefined && first.input + first.cacheRead === 1200 && resumed.input + resumed.cacheRead === 2400 &&
        summed === 3600 && inFile.input + inFile.cacheRead === 2400,
      JSON.stringify({ first, resumed, summed, inFile }))

    // Duplicated records, the fallback, nothing.
    const recordLines = rollout.split('\n').filter((l) => l.includes('"type":"token_usage_record"'))
    const doubled = F.readCodexSession(rollout + '\n' + recordLines[0] + '\n')
    const noRecords = F.readCodexSession(rollout.split('\n').filter((l) => !l.includes('"type":"token_usage_record"')).join('\n'))
    const fb = noRecords && noRecords.usage.byModel['gpt-5.5']
    ok('ag5.file.3 a record repeated under the same response_id counts once; a file with no token_usage_record (an older codex) takes the LAST token_count\'s thread total (never a sum of token_counts) under the turn_context model; a file with neither, or no file text, is undefined, never zero',
      doubled.usage.totals.input === 2000 && noRecords !== undefined && noRecords.source === 'token-count' && fb.input === 2000 && fb.cacheRead === 400 && fb.output === 14 &&
        F.readCodexSession('') === undefined && F.readCodexSession('not json\n{"type":"session_meta","payload":{"id":"x"}}') === undefined,
      JSON.stringify({ doubled: doubled.usage.totals, noRecords }))

    const t = F.codexTotals({ input_tokens: 100, cached_input_tokens: 30, cache_write_input_tokens: 20, output_tokens: 9, reasoning_output_tokens: 4 })
    const clamp = F.codexTotals({ input_tokens: 10, cached_input_tokens: 50, output_tokens: 1 })
    ok('ag5.file.4 the arithmetic: fresh input = input − cached − cache write; output is output_tokens as given (it already holds the reasoning tokens); a cached count above input never makes fresh input negative; a non-usage is undefined',
      t.input === 50 && t.cacheRead === 30 && t.cacheWrite === 20 && t.output === 9 && clamp.input === 0 && clamp.cacheRead === 10 && F.codexTotals(null) === undefined && F.codexTotals({}) === undefined,
      JSON.stringify({ t, clamp }))

    const app = F.readCodexSession(appRollout)
    ok('ag5.file.5 the app-server writes the same file (recorded: one turn with an approval and two model calls): 2000 fresh / 400 cached / 14 out under gpt-5.5, one turn',
      app !== undefined && app.source === 'records' && app.usage.byModel['gpt-5.5'].input === 2000 && app.usage.byModel['gpt-5.5'].cacheRead === 400 && app.usage.turns === 1,
      JSON.stringify(app))
  }

  /* ---------------------------------------------------------------------- */
  /* Cost                                                                    */
  /* ---------------------------------------------------------------------- */
  {
    const read = F.readCodexSession(rollout)
    // The Sessions table's spendOf: costOf per model over the usage main sent.
    let sum = 0
    for (const [model, totals] of Object.entries(read.usage.byModel)) sum += M.pricing.costOf(totals, model)
    ok('ag5.cost.1 the cost column fills from the recorded file: gpt-5.5 at $5 in / $30 out / $0.50 cached per million prices the thread at $0.01062 (2000×5 + 14×30 + 400×0.5, over a million)',
      near(sum, 0.01062), String(sum))
    const unknown = M.pricing.costOf({ input: 1, output: 1, cacheWrite: 0, cacheRead: 0 }, 'gpt-9-imaginary')
    ok('ag5.cost.2 a codex model the table does not price is undefined, never $0: the column stays blank rather than wrong',
      unknown === undefined)
    const R = M.backends.BACKENDS
    const rows = M.backends.BACKEND_IDS.filter((id) => R[id].sessionFile === 'codex-rollout')
    ok('ag5.cost.3 exactly the two codex rows (exec and app server) read the rollout; reportsCost stays false on both, because codex reports no dollar figure of its own (the price is the table\'s)',
      rows.join() === 'codex,codex-app' && !R.codex.reportsCost && !R['codex-app'].reportsCost, JSON.stringify(rows))
    const runtime = readFileSync(join(ROOT, 'src', 'main', 'bootstrap', 'agent-runtime.ts'), 'utf8')
    ok('ag5.cost.4 main reads the file after EVERY result of a rollout row, by the session\'s adopted thread id, and sends it on usage:panel (the channel a terminal\'s usage rides, so the Sessions table reads one store); the codex home is read from the login env at use',
      /sessionFile === 'codex-rollout' && snap\.sessionId\) sendCodexUsage\(event\.id, snap\.sessionId\)/.test(runtime) &&
        /IPC_EVENTS\.USAGE_PANEL, \{ panelId, usage: read\.usage \}/.test(runtime) && /createCodexSessionReader\(\(\) => codexHomeOf\(state\.loginEnv\)\)/.test(runtime))
  }

  /* ---------------------------------------------------------------------- */
  /* Finding the file                                                        */
  /* ---------------------------------------------------------------------- */
  {
    const home = mkdtempSync(join(tmpdir(), 'tc-codex-home-'))
    try {
      const day = join(home, 'sessions', '2026', '12', '10')
      mkdirSync(day, { recursive: true })
      mkdirSync(join(home, 'sessions', '2026', '11', '30'), { recursive: true })
      writeFileSync(join(day, ROLLOUT_NAME), rollout)
      writeFileSync(join(home, 'sessions', '2026', '11', '30', 'rollout-2026-11-30T01-00-00-other-thread.jsonl'), appRollout)
      // A file whose name says THREAD but whose session_meta names another thread.
      const liar = join(home, 'sessions', '2026', '11', '30', 'rollout-2026-11-30T02-00-00-01a25e51-0000-0000-0000-000000000000.jsonl')
      writeFileSync(liar, rollout)
      const found = await M.reader.findCodexRollout(home, THREAD)
      const reader = M.reader.createCodexSessionReader(() => home)
      const read = await reader.read(THREAD)
      const none = await reader.read('no-such-thread')
      const lied = await reader.read('01a25e51-0000-0000-0000-000000000000')
      const noHome = await M.reader.createCodexSessionReader(() => undefined).read(THREAD)
      const missing = await M.reader.createCodexSessionReader(() => join(home, 'nope')).read(THREAD)
      ok('ag5.reader.1 the thread\'s rollout is found under <codex home>/sessions/YYYY/MM/DD by its name ending in the thread id and read to the same usage; an unknown thread, no codex home, a missing folder and a file whose session_meta names a different thread are all undefined, and none throws',
        found === join(day, ROLLOUT_NAME) && read !== undefined && read.usage.byModel['gpt-5.5'].input === 2000 &&
          none === undefined && lied === undefined && noHome === undefined && missing === undefined,
        JSON.stringify({ found, read: read && read.usage.totals, none, lied, noHome, missing }))
      ok('ag5.reader.2 codexHomeOf: CODEX_HOME when set, else ~/.codex from HOME, else undefined',
        M.reader.codexHomeOf({ CODEX_HOME: '/x/codex', HOME: '/h' }) === '/x/codex' && M.reader.codexHomeOf({ HOME: '/h' }) === join('/h', '.codex') &&
          M.reader.codexHomeOf({ CODEX_HOME: '  ', HOME: '/h' }) === join('/h', '.codex') && M.reader.codexHomeOf({}) === undefined)
    } catch (e) {
      ok('ag5.reader.1 the reader runs without throwing', false, String((e && e.stack) || e).slice(0, 300))
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }

  /* ---------------------------------------------------------------------- */
  /* The app-server wire, against codex 0.175.0                              */
  /* ---------------------------------------------------------------------- */
  {
    const CX = M.codexApp
    const cx = (name) => readFileSync(join(FIX, 'codex-app', name), 'utf8').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('## '))
    const replay = (name) => {
      let state = CX.freshCodexAppState()
      for (const [id, m] of [[1, 'initialize'], [2, 'thread/start'], [3, 'turn/start']]) state = CX.noteCodexAppRequest(state, id, m)
      const events = []
      for (const l of cx(name).filter((x) => x.startsWith('<- ')).map((x) => x.slice(3))) { const out = CX.parseCodexAppLine(l, state); state = out.state; events.push(...out.events) }
      return { events, state, kinds: events.map((e) => e.type) }
    }
    const sentBy = (name) => cx(name).filter((x) => x.startsWith('-> ')).map((x) => JSON.parse(x.slice(3)))

    const turn = replay('turn-0175.log')
    const sessions = turn.events.filter((e) => e.type === 'session')
    const result = turn.events.filter((e) => e.type === 'result')
    const text = turn.events.filter((e) => e.type === 'assistant').flatMap((e) => e.blocks).filter((b) => b.type === 'text').map((b) => b.text).join('')
    const loud = turn.events.filter((e) => e.type === 'unknown' || e.type === 'malformed')
    ok('ag5.app.1 turn-0175.log (the real codex app-server 0.175.0): initialize answers a session with no id, thread/start\'s answer is the adopted thread id, the reply reads pong, turn/completed is ONE ok result with usage 1000 fresh / 200 cached / 7 out; the notifications this version adds (configWarning, remoteControl/status/changed, thread/status/changed, account/rateLimits/updated) are ignored, never unknown',
      sessions.length === 2 && sessions[0].sessionId === '' && sessions[1].sessionId !== '' && /pong/i.test(text) &&
        result.length === 1 && result[0].ok === true && result[0].usage.input === 1000 && result[0].usage.cacheRead === 200 && result[0].usage.output === 7 &&
        loud.length === 0 && turn.state.turnId === '',
      JSON.stringify({ sessions, result, text, loud }))

    const ours = [CX.codexAppInitialize(1), CX.CODEX_APP_INITIALIZED].map((l) => JSON.parse(l))
    const rec = sentBy('turn-0175.log')
    ok('ag5.app.2 our handshake is the one 0.175.0 answered: initialize (id 1) then the initialized notification, in that order, with the same method names',
      rec[0].method === 'initialize' && rec[0].id === 1 && ours[0].method === 'initialize' && ours[0].id === 1 && rec[1].method === 'initialized' && rec[1].id === undefined && ours[1].method === 'initialized',
      JSON.stringify({ rec: rec.slice(0, 2), ours }))

    const appr = replay('approval-0175.log')
    const ask = appr.events.find((e) => e.type === 'permission-request')
    const apprResult = appr.events.filter((e) => e.type === 'result')
    const apprLoud = appr.events.filter((e) => e.type === 'unknown' || e.type === 'malformed')
    const answered = sentBy('approval-0175.log').find((r) => r.id === 0 && r.method === undefined)
    const ourAnswer = JSON.parse(CX.codexAppApprovalAnswer('0', CX.codexAppDecision({ allow: true }, false)))
    ok('ag5.app.3 approval-0175.log: item/commandExecution/requestApproval (id 0) is a permission-request naming the command; our answer to allow is byte for byte the { decision: accept } 0.175.0 took (serverRequest/resolved followed and the command ran); serverRequest/resolved is ignored, never unknown; ONE ok result',
      ask !== undefined && ask.requestId === '0' && /touch probe-made\.txt/.test(JSON.stringify(ask.input)) &&
        answered !== undefined && JSON.stringify(answered.result) === JSON.stringify(ourAnswer.result) && ourAnswer.id === 0 &&
        apprResult.length === 1 && apprResult[0].ok === true && apprLoud.length === 0,
      JSON.stringify({ ask, answered, ourAnswer, apprResult, apprLoud }))
    ok('ag5.app.4 a turn of TWO model calls (the approval turn): the result carries only the LAST call\'s usage (1000 fresh), while the file says the turn spent 2000; so the usage main sends for a codex-app chat is the file\'s, and the stream figure stays what the chat panel already shows',
      apprResult.length === 1 && apprResult[0].usage.input === 1000 && F.readCodexSession(appRollout).usage.totals.input === 2000,
      JSON.stringify({ stream: apprResult[0] && apprResult[0].usage }))
  }

  const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.n).join('; '))
    process.exit(1)
  }
})().catch((error) => {
  console.error('infrastructure failure', error)
  process.exit(1)
})
