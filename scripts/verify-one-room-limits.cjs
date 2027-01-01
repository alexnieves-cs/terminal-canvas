'use strict'
/* Run with: node scripts/verify-one-room-limits.cjs
   M1243. What Settings allows holds for a room: how many agents work at once, and what may be spent. The keeper of
   agents is the app's own (AgentSessionManager), with made-up programs behind it; the room, its runner and git are real.
   What goes wrong silently: a room that reaches an agent past the keeper spends what nobody allowed. */
const { roomWorld } = require('./lib/room-world.cjs')
const { M, world, check, run, sleep, builds, V, blocked } = roomWorld('one-room-limits', require('./lib/checks.cjs').createChecks())

/** The app's keeper. A program begins when its input arrives, and each turn costs `usd`. `most` is how many ever worked at once. */
function keeper(limits, usd = 0) {
  const begins = new Map(), procs = new Map(), at = { now: 0, most: 0, began: 0 }
  let next = 0
  const manager = new M.AgentSessionManager({
    command: '/fake/claude', env: {}, newSessionId: () => `s${(next += 1)}`, interruptGraceMs: 30, coalesceMs: 5, limits: () => limits,
    runner: (spawn) => {
      const p = [...begins.keys()].find((k) => spawn.args.includes(manager.get(k)?.sessionId ?? "-")), data = []
      const proc = { pid: 1, spent: 0, write: (line) => { if (JSON.parse(line).type !== 'user') return; at.began += 1; at.now += 1; at.most = Math.max(at.most, at.now); begins.get(p).shift()() }, onData: (f) => data.push(f), onExit() {}, kill() {}, emit: (o) => data.forEach((f) => f(`${JSON.stringify(o)}\n`)) }
      procs.set(p, proc)
      return proc
    }
  })
  const send = (p, words, begin) => {
    if (!begins.has(p)) { begins.set(p, []); manager.create({ id: p, cwd: '/lane' }) }
    begins.get(p).push(begin)
    const answer = manager.send(p, words)
    if (answer !== 'sent' && answer !== 'queued') begins.get(p).pop()
    return answer
  }
  const done = (p) => { const proc = procs.get(p); at.now -= 1; proc.spent += usd; proc.emit({ type: 'result', subtype: 'success', is_error: false, total_cost_usd: proc.spent, usage: { input_tokens: 1, output_tokens: 1 } }) }
  return { send, done, at, manager }
}

check('one-room.limits.3 with one agent allowed at a time, the room waits for one that works elsewhere, is not called stuck, and then goes on by itself', async () => {
  const main = keeper({ maxConcurrent: 1, budgetUsd: 0 })
  main.send('elsewhere', 'Something else', () => {})
  const w = await world({ main, script: { ann: [builds()], bob: [() => V('held')], cat: ['hang'] } })
  for (let i = 0; i < 6; i += 1) { w.pass(3_600_000); await w.look() }
  const waits = { told: w.told.length, stage: w.state().stage, blocked: w.state().blocked, began: main.at.began }
  main.done('elsewhere')
  const went = await w.until((s) => s.stage === 'reading')
  return { pass: waits.told === 0 && waits.stage === 'building' && waits.blocked === undefined && waits.began === 1 && went && main.at.most === 1, waits, kinds: w.kinds(), at: main.at }
})
check('one-room.limits.4 once what may be spent is spent, no other agent of the room is started, whoever is next, and it goes on when you allow more', async () => {
  const limits = { maxConcurrent: 0, budgetUsd: 1 }, main = keeper(limits, 0.6)
  const w = await world({ main, script: { ann: [builds()], bob: [() => V('held')], cat: ['hang'] } })
  await w.until(blocked)
  const why = w.state().blocked ?? '', began = main.at.began
  for (let i = 0; i < 4; i += 1) { w.pass(60_000); await w.look(); await sleep(5) }
  const quiet = main.at.began === began && w.told.length === began
  limits.budgetUsd = 5; await w.you({ kind: 'undone', by: 'you' })
  return { pass: began === 2 && quiet && why.includes('budget') && await w.until(() => w.told.some((t) => t.mate === 'cat')), why, began, kinds: w.kinds() }
})
check('one-room.limits.6 an agent stopped half way by a limit of its own says which one, and one you stopped does not', async () => {
  const held = { unit: 'usd', spent: 2.1, limit: 2, own: true }, stops = (meter) => async ({ chat }) => { chat.state = { ...chat.state, snapshot: { ...chat.state.snapshot, ...meter } }; return { kind: 'interrupted' } }
  const [a, b] = await Promise.all([{ meter: { held } }, {}].map(async (m) => { const w = await world({ script: { ann: [stops(m)], bob: [], cat: [] } }); await w.until(blocked); return w.state().blocked ?? '' }))
  return { pass: a.includes('is held at its own $2.00 spend cap') && a.includes('Try again') && b.includes('was stopped before the work was done') && !b.includes('cap'), a, b }
})
check('one-room.limits.7 a refusal names the setting as Settings shows it', () => {
  const read = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8'), schema = read('src/shared/settings-schema.ts')
  const label = (id) => new RegExp(`id: '${id.replace('.', '\\.')}',\\s+label: '([^']+)'`).exec(schema)?.[1]
  const main = read('src/main/bootstrap/agent-handlers.ts'), shared = read('src/shared/agent-session.ts'), want = [[main, 'agents.budgetUsd'], [main, 'agents.budgetWindowPercent'], [shared, 'agents.budgetUsd'], [shared, 'agents.nodeCapUsd']]
  const says = (text) => [...text.matchAll(/raise (?:“([^”]+)”|agents\.)/g)].map((m) => m[1])
  return { pass: want.every(([text, id]) => label(id) !== undefined && text.includes(`“${label(id)}”`)) && [main, shared].every((t) => !says(t).includes(undefined)) && label('agents.nodeCapContextK').startsWith('Context cap for each agent'), says: says(main).concat(says(shared)) }
})
check('one-room.limits.5 whoever has waited longest is next, closing one that works lets another begin, and closing them all begins nothing', async () => {
  const { manager, send, at } = keeper({ maxConcurrent: 1, budgetUsd: 0 }), began = []
  for (const p of ['a', 'b', 'c', 'd']) { send(p, p, () => began.push(p)); await sleep(3) }
  manager.dispose('a'); await sleep(400); const one = began.join()
  // One after another, as a workspace is closed.
  manager.dispose('b'); await sleep(20); manager.dispose('c'); manager.disposeAll(); await sleep(400)
  return { pass: one === 'a,b' && began.join() === 'a,b' && at.began === 2, one, began }
})
check('one-room.limits.12 once the budget was reached and raised, no more begin than may, and reaching it again stops them again', async () => {
  const limits = { maxConcurrent: 1, budgetUsd: 1 }, { manager, send, done, at } = keeper(limits, 1.2), began = []
  for (const [p, words] of [['a', 'a'], ['b', 'b1'], ['c', 'c'], ['b', 'b2'], ['b', 'b3']]) { send(p, words, () => began.push(words)); await sleep(3) }
  done('a'); await sleep(5); const spent = began.join()
  limits.budgetUsd = 3; manager.capsChanged(); const raised = began.join()
  done('b'); await sleep(5); const after = [began.length, at.now]
  limits.maxConcurrent = 0; limits.budgetUsd = 3.5; manager.capsChanged(); await sleep(5)
  const busy = at.now, stops = []
  manager.cut = (id) => { stops.push(id); return true }
  done(began[2] === 'c' ? 'c' : 'b'); await sleep(5)
  return { pass: spent === 'a' && raised === 'a,b1' && after[0] === 3 && at.most <= 2 && busy === 2 && stops.length === 1, spent, raised, after, began, busy, stops, most: at.most }
})
check('one-room.limits.11 an engine that cannot be asked to stop, ended by a limit, was stopped by that limit and did not fail', () => {
  const turns = [{ id: 'u', role: 'user', at: 1, blocks: [{ type: 'text', text: 'Build this.\n\nHandover item/7.' }] }]
  const read = (reason, meter) => M.goingOf({ snapshot: { status: 'exited', queued: 0, pending: [], ...(meter === undefined ? {} : { meter }) }, turns, lastTurn: { kind: 'aborted', reason, at: 2 } }, 'Handover item/7.', false, undefined)
  const cap = read('cap', { held: { unit: 'usd', spent: 2.1, limit: 2, own: true } }), budget = read('budget'), crash = read('exited')
  return { pass: cap.kind === 'stopped' && cap.held.includes('$2.00 spend cap') && budget.kind === 'stopped' && budget.held.includes('may spend') && crash.kind === 'failed', cap, budget, crash }
})
check('one-room.limits.8 stopping them all starts nobody: one that only waited keeps its message, marked as never sent, and a room does not send it again by itself', async () => {
  const { manager, send, done, at } = keeper({ maxConcurrent: 1, budgetUsd: 0 }), began = []
  const ORDER = 'Handover item/7.'
  for (const p of ['a', 'b', 'c']) { send(p, `Build this.\n\n${ORDER}`, () => began.push(p)); await sleep(3) }
  const said = ['a', 'b', 'c'].map((p) => manager.interrupt(p))
  done('a'); await sleep(5)
  const left = ['b', 'c'].map((p) => manager.transcript(p).map((t) => `${t.delivery}: ${t.deliveryNote}`).join())
  // What the room reads of it: an order that was let go is a stop, which waits for the person, and not work nobody was told of.
  const reads = (first) => M.goingOf({ snapshot: manager.get('b'), turns: manager.transcript('b') }, first ? 'Handover x/1.' : ORDER, first, undefined).kind
  return { pass: began.join() === 'a' && at.began === 1 && said.every(Boolean) && left.every((t) => t === 'not-delivered: not delivered: you stopped this agent before the message was sent') && reads(false) === 'stopped' && reads(true) === 'stopped', began, said, left, reads: [reads(false), reads(true)] }
})
check('one-room.limits.9 allowing more begins whoever waited at once, and what was said first is heard first', async () => {
  const limits = { maxConcurrent: 1, budgetUsd: 0 }, { manager, send, at } = keeper(limits), began = []
  for (const p of ['a', 'b', 'c']) { send(p, p, () => began.push(p)); await sleep(3) }
  limits.maxConcurrent = 2; manager.capsChanged()
  const two = began.join()
  limits.maxConcurrent = 0; send('c', 'later', () => began.push('later'))
  const heard = manager.transcript('c').filter((t) => t.delivery === undefined).map((t) => t.blocks[0].text).join()
  const ids = /\[([^\]]+)\]\.includes\(id\)\) agents\.capsChanged/.exec(require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/main/ipc.ts'), 'utf8'))?.[1] ?? ''
  return { pass: two === 'a,b' && heard === 'c' && at.began === 3 && ['agents.maxConcurrent', 'agents.budgetUsd', 'agents.budgetWindowPercent'].every((x) => ids.includes(x)), two, heard, began, ids }
})
check('one-room.limits.10 handed back while others fill the places, it waits its turn', async () => {
  const { manager, send, done, at } = keeper({ maxConcurrent: 1, budgetUsd: 0 }), began = []
  send('a', 'a', () => began.push('a')); await manager.takeOver('b')
  send('b', 'b', () => began.push('b')); manager.takeOver('b'); send('b', 'later', () => began.push('later'))
  void manager.handBack('b'); await sleep(20)
  const early = began.join(); done('a'); await sleep(20)
  return { pass: early === 'a' && began.join() === 'a,b' && at.most === 1, early, began }
})
void run()
