/* M847 (AG4). Gemini CLI, OpenCode and a custom ACP command as chat panels,
   through the ACP door Copilot already uses (M119). Run with:
   npm run verify:agents-acp

   Plain node, no Electron, no network, no real CLI. The fixtures under
   scripts/fixtures/agent-session/acp-more/ were RECORDED in the cloud on
   2026-12-10 against the real Gemini CLI 0.73.0 and OpenCode 1.19.6: every
   line the CLI wrote is its own; only the MODEL behind it was scripted
   (fake-models.cjs on 127.0.0.1), because no vendor model or key is reachable
   from there. So these checks prove the protocol, the permission answers and
   the sign-in refusal against what the CLIs really say. They do NOT prove a
   real signed-in turn against Google's or OpenCode's own models: that is
   owed, by hand, and the rows stay opt-in (`labs.agents`) until it is paid
   (scripts/handcheck-steps.cjs, docs/manual/owed-checks.md).

   What fails silently without these: a deny answered with the wrong option
   (the old id-matching rule fell back to the FIRST option, so a "no" on
   Gemini answered `proceed_always`, granting the tool for the session); a
   signed-out Gemini whose failed turn says only "API key is missing" with no
   next step; an opt-in row offered on a fresh install before anyone has
   watched it work. */
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, readFileSync } = require('node:fs')

const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'out', 'verify', 'agents-acp.cjs')
mkdirSync(join(ROOT, 'out', 'verify'), { recursive: true })
buildSync({
  entryPoints: [join(__dirname, 'agents-acp-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron', 'node-pty'],
  // Both are load-bearing: agent-session-args reaches a value through @shared,
  // and reasons.ts imports useLabs and chat-model through @renderer.
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') },
  logLevel: 'error'
})
const M = require(OUT)
const ACP = M.acp
const B = M.backends

const { ok, results } = require('./lib/checks.cjs').createChecks()

const FIX = join(__dirname, 'fixtures', 'agent-session', 'acp-more')
const lines = (name) => readFileSync(join(FIX, name), 'utf8').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('## '))
const sent = (name) => lines(name).filter((l) => l.startsWith('-> ')).map((l) => JSON.parse(l.slice(3)))
const heard = (name) => lines(name).filter((l) => l.startsWith('<- ')).map((l) => l.slice(3))
const answerTo = (name, id) => heard(name).find((l) => { const j = JSON.parse(l); return j.id === id && j.method === undefined })
const updates = (name) => heard(name).filter((l) => l.includes('"method":"session/update"'))
const tick = (ms) => new Promise((r) => setTimeout(r, ms))
const OWED = ['gemini', 'opencode', 'acp-custom']
const EM_DASH = '—'

/* Replay a recording through the codec: our encoders re-make the probe's
   requests (registering each, as the adapter does), then every agent line is
   parsed. The probe's own requests are compared to ours field by field. */
function replay(name) {
  let state = ACP.freshAcpState()
  const ours = []
  for (const r of sent(name).filter((x) => x.method !== undefined)) {
    let line
    if (r.method === 'initialize') line = ACP.acpInitialize(r.id)
    else if (r.method === 'session/new') line = ACP.acpSessionNew(r.id, r.params.cwd)
    else if (r.method === 'session/load') line = ACP.acpSessionLoad(r.id, r.params.sessionId, r.params.cwd)
    else if (r.method === 'session/prompt') line = ACP.acpPrompt(r.id, r.params.sessionId, r.params.prompt[0].text, [])
    if (line !== undefined) { ours.push({ recorded: r, ours: JSON.parse(line) }); state = ACP.noteRequest(state, r.id, r.method, r.params && r.params.sessionId) }
  }
  const events = []
  for (const l of heard(name)) { const out = ACP.parseAcpLine(l, state); state = out.state; events.push(...out.events) }
  return { events, ours, kinds: events.map((e) => e.type) }
}
const sameRequests = (ours) => ours.length > 0 && ours.every(({ recorded, ours: o }) => o.jsonrpc === '2.0' && o.id === recorded.id && o.method === recorded.method &&
  JSON.stringify(o.params.clientCapabilities) === JSON.stringify(recorded.params.clientCapabilities) &&
  (recorded.method !== 'session/new' || o.params.cwd === recorded.params.cwd) &&
  (recorded.method !== 'session/load' || (o.params.cwd === recorded.params.cwd && o.params.sessionId === recorded.params.sessionId)) &&
  (recorded.method !== 'session/prompt' || (o.params.sessionId === recorded.params.sessionId && JSON.stringify(o.params.prompt) === JSON.stringify(recorded.params.prompt))))
const clean = (kinds) => kinds.every((k) => k !== 'malformed' && k !== 'unknown')
const textOf = (events) => events.filter((e) => e.type === 'assistant' && e.replay !== true).flatMap((e) => e.blocks).filter((b) => b.type === 'text').map((b) => b.text).join('')

/* The manager over a hand-driven process, verify-agent-session's shape. */
function fakeProcess(pid) {
  const proc = {
    pid, stdin: [], killed: 0, dataCbs: [], exitCbs: [],
    write(line) { proc.stdin.push(line) },
    onData(cb) { proc.dataCbs.push(cb) },
    onExit(cb) { proc.exitCbs.push(cb) },
    kill() { proc.killed += 1 },
    emitLines(ls) { for (const cb of proc.dataCbs) cb(ls.join('\n') + '\n') },
    exit(code, signal, stderr) { for (const cb of proc.exitCbs) cb({ code, signal, stderr }) }
  }
  return proc
}
function makeManager(overrides = {}) {
  const spawns = []
  let pid = 2000
  let n = 0
  const events = []
  const manager = new M.session.AgentSessionManager({
    runner: (spawn) => { const proc = fakeProcess(++pid); spawns.push({ ...spawn, proc }); return proc },
    command: '/fake/bin/claude',
    env: { PATH: '/fake/bin', HOME: '/fake/home' },
    newSessionId: () => `uuid-${++n}`,
    interruptGraceMs: 30,
    coalesceMs: 5,
    ...overrides
  })
  manager.subscribe((e) => events.push(e))
  return { manager, spawns, events }
}
const parsed = (proc) => proc.stdin.map((l) => JSON.parse(l))
const lastLine = (proc) => JSON.parse(proc.stdin[proc.stdin.length - 1])

;(async () => {
  /* ---------------------------------------------------------------------- */
  /* The rows                                                                */
  /* ---------------------------------------------------------------------- */
  {
    const rows = OWED.map((id) => B.BACKENDS[id])
    const reasonText = rows.flatMap((r) => (r ? [r.label, r.owed || '', ...Object.values(r.reasons || {})] : []))
    ok('ag4.rows.1 gemini, opencode and acp-custom are registered rows on the ACP door: resident, a handshake, interrupts, images, asks permission, adopts the thread id; no sandbox mode, no cost; each carries an `owed` sentence, and acp-custom takes its command from the setting',
      rows.every((r) => r !== undefined && B.BACKEND_IDS.includes(r.id) && r.handshake === true && r.interrupts === true && r.images === true && r.asksPermission === true &&
        r.adoptsThreadId === true && r.oneProcessPerTurn !== true && r.sandboxArgs === undefined && r.reportsCost === false && typeof r.owed === 'string' && r.owed.length > 20) &&
        B.BACKENDS.gemini.binary === 'gemini' && B.BACKENDS.opencode.binary === 'opencode' && B.BACKENDS['acp-custom'].commandFromSetting === true,
      JSON.stringify(rows.map((r) => r && { id: r.id, owed: r.owed, binary: r.binary })))
    ok('ag4.rows.2 no user-facing word on the three rows (label, owed, reasons) carries an em dash',
      reasonText.length > 6 && reasonText.every((t) => !t.includes(EM_DASH)), JSON.stringify(reasonText.filter((t) => t.includes(EM_DASH))))
    ok('ag4.rows.3 backendOffered: an owed row is offered only with the opt-in on; every proven row is offered either way',
      OWED.every((id) => B.backendOffered(id, false) === false && B.backendOffered(id, true) === true) &&
        B.BACKEND_IDS.filter((id) => !OWED.includes(id)).every((id) => B.backendOffered(id, false) === true && B.BACKENDS[id].owed === undefined))
    const split = [M.adapters.splitAcpCommand('  my-agent  --acp --x '), M.adapters.splitAcpCommand(''), M.adapters.splitAcpCommand('   '), M.adapters.splitAcpCommand(7)]
    ok('ag4.rows.4 splitAcpCommand reads the setting as a program and its arguments on whitespace; empty, blank and non-string are undefined (no command, never a guess)',
      split[0] !== undefined && split[0].program === 'my-agent' && JSON.stringify(split[0].args) === JSON.stringify(['--acp', '--x']) && split[1] === undefined && split[2] === undefined && split[3] === undefined,
      JSON.stringify(split))
  }

  /* ---------------------------------------------------------------------- */
  /* The codec over the recordings                                           */
  /* ---------------------------------------------------------------------- */
  {
    const pong = replay('gemini-pong.log')
    const init = pong.events.find((e) => e.type === 'session' && e.negotiated !== undefined)
    const opened = pong.events.find((e) => e.type === 'session' && e.sessionId !== '')
    const result = pong.events.find((e) => e.type === 'result')
    ok('ag4.gemini.1 gemini-pong.log (Gemini CLI 0.73.0): our requests match the probe\'s; initialize answers version 0.73.0 with negotiated { loadSession: true, image: true }; session/new adopts the minted id; the reply is one assistant turn reading pong, then a result with usage input 1200 / output 7 / cacheRead 200; usage_update and available_commands_update are ignored, nothing malformed or unknown',
      sameRequests(pong.ours) && init !== undefined && init.version === '0.73.0' && init.negotiated.loadSession === true && init.negotiated.image === true &&
        opened !== undefined && opened.sessionId === '5183c5fd-7bba-4492-8441-372c0fc0fbba' && textOf(pong.events) === 'pong' &&
        result !== undefined && result.ok === true && result.stopReason === 'end_turn' && result.usage.input === 1200 && result.usage.output === 7 && result.usage.cacheRead === 200 &&
        pong.kinds.indexOf('assistant') < pong.kinds.indexOf('result') && pong.kinds.filter((k) => k === 'ignored').length === 2 && clean(pong.kinds),
      JSON.stringify({ same: sameRequests(pong.ours), init, opened, kinds: pong.kinds, result }))

    const shell = replay('gemini-shell.log')
    const ask = shell.events.find((e) => e.type === 'permission-request')
    const use = shell.events.find((e) => e.type === 'assistant' && e.blocks.some((b) => b.type === 'tool_use'))
    const res = shell.events.find((e) => e.type === 'user' && e.blocks.some((b) => b.type === 'tool_result'))
    ok('ag4.gemini.2 gemini-shell.log: the tool call is an assistant tool_use, session/request_permission (id 0) is a permission-request carrying Gemini\'s OWN option ids [proceed_always, proceed_once, cancel] with their kinds [allow_always, allow_once, reject_once], its completed update is the tool_result under the same id, and the turn ends with the result; nothing malformed or unknown',
      ask !== undefined && ask.requestId === '0' && JSON.stringify(ask.input.__options) === JSON.stringify(['proceed_always', 'proceed_once', 'cancel']) &&
        JSON.stringify(ask.input.__optionKinds) === JSON.stringify(['allow_always', 'allow_once', 'reject_once']) &&
        use !== undefined && res !== undefined && use.blocks.find((b) => b.type === 'tool_use').id === res.blocks.find((b) => b.type === 'tool_result').toolUseId &&
        shell.kinds[shell.kinds.length - 1] === 'result' && clean(shell.kinds),
      JSON.stringify({ ask, kinds: shell.kinds }))

    const load = replay('gemini-load.log')
    const replayed = load.events.filter((e) => (e.type === 'user' || e.type === 'assistant') && e.replay === true)
    const loaded = load.events.find((e) => e.type === 'session' && e.sessionId !== '')
    const fresh = load.events.filter((e) => e.type === 'assistant' && e.replay !== true)
    ok('ag4.gemini.3 gemini-load.log: session/load\'s replayed history (the user turns, the tool call, the agent\'s text) arrives marked replay: true and never as deltas before the load answers; the load\'s answer is the session naming the LOADED id, and the prompt after it is a fresh turn with its own result',
      sameRequests(load.ours) && replayed.length >= 3 && loaded !== undefined && loaded.sessionId === 'fba90dd2-344d-41c1-a4a3-c68c8e4e2928' &&
        load.kinds.indexOf('block-delta') > load.kinds.indexOf('session', 1) && fresh.length >= 1 && load.kinds[load.kinds.length - 1] === 'result' && clean(load.kinds),
      JSON.stringify({ kinds: load.kinds, loaded }))

    const out = replay('gemini-signed-out.log')
    const failed = out.events.find((e) => e.type === 'result')
    ok('ag4.gemini.4 gemini-signed-out.log: a signed-out Gemini answers session/new with error -32000 (ACP\'s authRequired); the failed result keeps the CLI\'s own sentence and adds the next step, the sign-in sentence, with no em dash',
      failed !== undefined && failed.ok === false && failed.error.startsWith('Gemini API key is missing or not configured. ') && failed.error.endsWith(ACP.ACP_SIGN_IN_STEP) &&
        ACP.ACP_AUTH_REQUIRED === -32000 && !failed.error.includes(EM_DASH) && clean(out.kinds),
      JSON.stringify(failed))
    const other = ACP.parseAcpLine(JSON.stringify({ jsonrpc: '2.0', id: 3, error: { code: -32000, message: 'x' } }), ACP.noteRequest(ACP.freshAcpState(), 3, 'session/prompt', 's')).events.find((e) => e.type === 'result')
    ok('ag4.gemini.5 the sign-in step is added only on session/new and session/load: the same -32000 on a prompt keeps the agent\'s message as it is',
      other !== undefined && other.error === 'x', JSON.stringify(other))

    const op = replay('opencode-pong.log')
    const opOpened = op.events.find((e) => e.type === 'session' && e.sessionId !== '')
    const opInit = op.events.find((e) => e.type === 'session' && e.negotiated !== undefined)
    const opResult = op.events.find((e) => e.type === 'result')
    ok('ag4.opencode.1 opencode-pong.log (OpenCode 1.19.6): our requests match the probe\'s; negotiated { loadSession: true, image: true }; the ses_ id is adopted; the reply reads pong and the result carries input 1000 / output 7 / cacheRead 200; nothing malformed or unknown',
      sameRequests(op.ours) && opInit !== undefined && opInit.negotiated.loadSession === true && opInit.negotiated.image === true &&
        opOpened !== undefined && opOpened.sessionId === 'ses_da1b2cc56ffeJIte41oUnXCeVv' && textOf(op.events) === 'pong' &&
        opResult !== undefined && opResult.ok === true && opResult.usage.input === 1000 && opResult.usage.output === 7 && opResult.usage.cacheRead === 200 && clean(op.kinds),
      JSON.stringify({ kinds: op.kinds, opInit, opOpened, opResult }))

    const oa = replay('opencode-ask.log')
    const oAsk = oa.events.find((e) => e.type === 'permission-request')
    ok('ag4.opencode.2 opencode-ask.log: the permission request carries OpenCode\'s own ids [once, always, reject] with kinds [allow_once, allow_always, reject_once]; the run continues to a result, nothing malformed or unknown',
      oAsk !== undefined && oAsk.requestId === '0' && JSON.stringify(oAsk.input.__options) === JSON.stringify(['once', 'always', 'reject']) &&
        JSON.stringify(oAsk.input.__optionKinds) === JSON.stringify(['allow_once', 'allow_always', 'reject_once']) && oa.kinds[oa.kinds.length - 1] === 'result' && clean(oa.kinds),
      JSON.stringify({ oAsk, kinds: oa.kinds }))

    const ol = replay('opencode-load.log')
    const olLoaded = ol.events.find((e) => e.type === 'session' && e.sessionId !== '')
    ok('ag4.opencode.3 opencode-load.log: the loaded history is replay: true, the load names ses_da1b28912ffeI2uIURP4eihTop, and the next prompt is a fresh turn reading pong',
      sameRequests(ol.ours) && ol.events.filter((e) => e.replay === true).length >= 2 && olLoaded !== undefined && olLoaded.sessionId === 'ses_da1b28912ffeI2uIURP4eihTop' &&
        textOf(ol.events) === 'pong' && clean(ol.kinds),
      JSON.stringify({ kinds: ol.kinds, olLoaded }))
  }

  /* ---------------------------------------------------------------------- */
  /* The permission answer, by KIND                                          */
  /* ---------------------------------------------------------------------- */
  {
    const G = { ids: ['proceed_always', 'proceed_once', 'cancel'], kinds: ['allow_always', 'allow_once', 'reject_once'] }
    const O = { ids: ['once', 'always', 'reject'], kinds: ['allow_once', 'allow_always', 'reject_once'] }
    const C = { ids: ['allow_once', 'allow_always', 'reject_once'] }
    const pick = (o, allow, grant) => ACP.acpOptionFor(o.ids, { allow }, grant, o.kinds)
    ok('ag4.perm.1 Gemini: allow answers proceed_once, a session grant proceed_always, and a DENY answers cancel (the old id rule fell back to the first option and answered proceed_always: a no that granted the tool for the session)',
      pick(G, true, false) === 'proceed_once' && pick(G, true, true) === 'proceed_always' && pick(G, false, false) === 'cancel' && pick(G, false, true) === 'cancel',
      JSON.stringify([pick(G, true, false), pick(G, true, true), pick(G, false, false)]))
    ok('ag4.perm.2 OpenCode: allow answers once, a grant always, a deny reject',
      pick(O, true, false) === 'once' && pick(O, true, true) === 'always' && pick(O, false, false) === 'reject',
      JSON.stringify([pick(O, true, false), pick(O, true, true), pick(O, false, false)]))
    ok('ag4.perm.3 Copilot (no kinds passed: its ids ARE the kinds) answers as before: allow_once, allow_always, reject_once',
      pick(C, true, false) === 'allow_once' && pick(C, true, true) === 'allow_always' && pick(C, false, false) === 'reject_once')
    const noReject = ACP.acpOptionFor(['ok'], { allow: false }, false, ['allow_once'])
    const cancelled = JSON.parse(ACP.acpPermissionAnswer('4', noReject))
    const always = ACP.acpOptionFor(['r2', 'a'], { allow: false }, false, ['reject_always', 'allow_once'])
    ok('ag4.perm.4 a deny NEVER falls back to an allow option: with no reject offered it is null, and the answer is ACP\'s { outcome: cancelled } on the agent\'s numeric id; reject_always stands in when reject_once is absent',
      noReject === null && cancelled.id === 4 && cancelled.result.outcome.outcome === 'cancelled' && cancelled.result.outcome.optionId === undefined && always === 'r2',
      JSON.stringify({ noReject, cancelled, always }))
  }

  /* ---------------------------------------------------------------------- */
  /* The manager drives the new rows                                         */
  /* ---------------------------------------------------------------------- */
  try {
    // Gemini: the spawn, the handshake, the recorded permission, by kind.
    const { manager, spawns } = makeManager({ binaries: { gemini: { command: '/fake/bin/gemini' } } })
    manager.create({ id: 'g', cwd: '/tmp/probe', backend: 'gemini' })
    const r = manager.send('g', 'run the probe command')
    const s = spawns[0]
    s.proc.emitLines([answerTo('gemini-shell.log', 1)])
    await tick(10)
    s.proc.emitLines([answerTo('gemini-shell.log', 2)])
    await tick(10)
    const wrote = parsed(s.proc).map((l) => l.method)
    const ask = heard('gemini-shell.log').find((l) => l.includes('session/request_permission'))
    s.proc.emitLines([ask])
    await tick(10)
    manager.answerPermission('g', '0', { allow: true })
    const allowLine = lastLine(s.proc)
    s.proc.emitLines([ask.replace('"id":0', '"id":8')])
    await tick(10)
    manager.answerPermission('g', '8', { allow: false, message: 'no' })
    const denyLine = lastLine(s.proc)
    ok('ag4.manager.1 a gemini send spawns the gemini binary with --acp, writes initialize, session/new, then session/prompt on the adopted id; the recorded permission answered allow writes proceed_once, and a deny writes cancel, never proceed_always',
      r === 'sent' && s.command === '/fake/bin/gemini' && JSON.stringify(s.args) === JSON.stringify(['--acp']) &&
        JSON.stringify(wrote) === JSON.stringify(['initialize', 'session/new', 'session/prompt']) && parsed(s.proc)[2].params.sessionId === 'fba90dd2-344d-41c1-a4a3-c68c8e4e2928' &&
        allowLine.id === 0 && allowLine.result.outcome.optionId === 'proceed_once' && denyLine.id === 8 && denyLine.result.outcome.optionId === 'cancel',
      JSON.stringify({ r, args: s && s.args, wrote, allowLine, denyLine }))

    // OpenCode: `opencode acp`, and a session grant answers `always`.
    let granted = new Set()
    const o = makeManager({ binaries: { opencode: { command: '/fake/bin/opencode' } }, preAnswer: (id, tool) => granted.has(`${id}/${tool}`) })
    o.manager.create({ id: 'o', cwd: '/tmp/probe', backend: 'opencode' })
    o.manager.send('o', 'run the probe command')
    const os = o.spawns[0]
    os.proc.emitLines([answerTo('opencode-ask.log', 1)])
    await tick(10)
    os.proc.emitLines([answerTo('opencode-ask.log', 2)])
    await tick(10)
    const oAsk = heard('opencode-ask.log').find((l) => l.includes('session/request_permission'))
    os.proc.emitLines([oAsk])
    await tick(10)
    const pending = o.manager.get('o').pending
    const toolName = pending[0] && pending[0].toolName
    granted.add(`o/${toolName}`)
    o.manager.answerPermission('o', '0', { allow: true })
    const grantLine = lastLine(os.proc)
    ok('ag4.manager.2 an opencode send spawns `opencode acp`; the recorded request is pending, and an answer under a session grant writes OpenCode\'s own `always`',
      os.command === '/fake/bin/opencode' && JSON.stringify(os.args) === JSON.stringify(['acp']) && pending.length === 1 && grantLine.id === 0 && grantLine.result.outcome.optionId === 'always',
      JSON.stringify({ args: os.args, pending, grantLine }))
    granted = new Set()

    // A custom ACP command: the program and its arguments from the setting.
    M.adapters.setCustomAcpCommand(() => ({ command: '/opt/agent/bin/my-agent', args: ['--acp', '--quiet'] }))
    const c = makeManager({ binaries: { get 'acp-custom'() { const cmd = M.adapters.customAcpCommand(); return cmd === undefined ? undefined : { command: cmd.command } } } })
    c.manager.create({ id: 'c', cwd: '/w', backend: 'acp-custom' })
    const cr = c.manager.send('c', 'hello')
    const cs = c.spawns[0]
    ok('ag4.manager.3 an acp-custom send spawns the command the setting names with ITS arguments, and speaks ACP (initialize first)',
      cr === 'sent' && cs !== undefined && cs.command === '/opt/agent/bin/my-agent' && JSON.stringify(cs.args) === JSON.stringify(['--acp', '--quiet']) && parsed(cs.proc)[0].method === 'initialize',
      JSON.stringify({ cr, cs: cs && { command: cs.command, args: cs.args } }))

    M.adapters.setCustomAcpCommand(() => undefined)
    const none = makeManager({ binaries: { get 'acp-custom'() { const cmd = M.adapters.customAcpCommand(); return cmd === undefined ? undefined : { command: cmd.command } } } })
    none.manager.create({ id: 'n', cwd: '/w', backend: 'acp-custom' })
    const nr = none.manager.send('n', 'hello')
    ok('ag4.manager.4 with no custom command set, an acp-custom send spawns nothing (the binary is read per send, so setting the command later needs no restart)',
      none.spawns.length === 0 && nr !== 'sent', JSON.stringify({ nr, spawns: none.spawns.length }))
  } catch (e) {
    ok('ag4.manager.1 the manager drives the new rows without throwing', false, String((e && e.stack) || e).slice(0, 400))
  }

  /* ---------------------------------------------------------------------- */
  /* Opt-in: the lab, the setting, availability and the pickers             */
  /* ---------------------------------------------------------------------- */
  {
    const L = M.labs
    const lab = L.LABS.find((l) => l.id === 'agents')
    const labDef = M.settings.settingDef('labs.agents')
    const cmdDef = M.settings.settingDef('agents.acpCommand')
    ok('ag4.optin.1 the `agents` lab is `labs.agents`, default OFF and not part of Full; it hides no palette rows (no owed row has a read-only mode, so no sandbox row is minted for one); the custom command is a text setting, empty by default; neither label nor description has an em dash',
      lab !== undefined && lab.setting === 'labs.agents' && lab.full !== true && labDef !== undefined && labDef.default === false && labDef.type === 'boolean' &&
        lab.rows.length === 0 && /if \(row\.owed !== undefined\) continue/.test(readFileSync(join(ROOT, 'src', 'renderer', 'palette', 'commands', 'new-panel-rows.ts'), 'utf8')) && L.labsOff(() => undefined).has('agents') && !L.labsOff((id) => (id === 'labs.agents' ? true : undefined)).has('agents') &&
        cmdDef !== undefined && cmdDef.type === 'text' && cmdDef.default === '' &&
        [labDef, cmdDef].every((d) => d && !String(d.label).includes(EM_DASH) && !String(d.description || '').includes(EM_DASH)),
      JSON.stringify({ lab, labDef, cmdDef }))

    const R = M.reasons
    const preset = (command, available) => ({ id: command, name: command, command, builtIn: true, available, agent: undefined })
    const found = [preset('gemini', true), preset('opencode', false)]
    const off = { on: false, customCommand: true }
    const on = { on: true, customCommand: true }
    const onNoCmd = { on: true, customCommand: false }
    ok('ag4.optin.2 backendAvailable: with the switch OFF no owed row is available even when its CLI is found; ON, gemini follows its preset\'s probe (found), opencode its own (not found), acp-custom whether a command is set; a proven row is untouched by the switch',
      OWED.every((id) => R.backendAvailable(found, id, off) === false) &&
        R.backendAvailable(found, 'gemini', on) === true && R.backendAvailable(found, 'opencode', on) === false &&
        R.backendAvailable(found, 'acp-custom', on) === true && R.backendAvailable(found, 'acp-custom', onNoCmd) === false &&
        R.backendAvailable([{ id: 'claude', name: 'Claude', command: 'claude', builtIn: true, available: true, agent: 'claude-code' }], 'claude', off) === true,
      JSON.stringify(OWED.map((id) => [id, R.backendAvailable(found, id, off), R.backendAvailable(found, id, on)])))

    const S = M.sheet
    const ids = (opts) => opts.map((o) => o.id)
    const closed = ids(S.backendOptions({ claude: true }))
    const opened = ids(S.backendOptions({ claude: true, gemini: true }))
    ok('ag4.optin.3 the spawn sheet lists an owed row only when it is available (so never with the switch off), and a proven row always, disabled by name when absent',
      OWED.every((id) => !closed.includes(id)) && opened.includes('gemini') && !opened.includes('opencode') && closed.includes('codex') && closed.includes('claude'),
      JSON.stringify({ closed, opened }))

    const facts = M.support.supportFacts(M.support.AGENT_SUPPORT.find((r) => r.id === 'gemini'))
    ok('ag4.optin.4 the guide\'s support table does not count an owed row: Gemini CLI still reads no chat panel until its real turn is seen',
      facts !== undefined && facts.chat === false && facts.cost === false, JSON.stringify(facts))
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
