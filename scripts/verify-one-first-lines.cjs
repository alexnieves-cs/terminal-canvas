/* Run with: node scripts/verify-one-first-lines.cjs
   M1293. What the first room may say in every state it can be in. A line that is
   not true is worse than none: it is the first thing somebody learns here. */
'use strict'
const { ok, results } = require('./lib/checks.cjs').createChecks()
const load = require('./lib/load-ts.cjs').createLoader('one-first-lines')
const { linesFor, stillSo } = load('src/renderer/one/first/lines.ts', 'lines').mod
const { handoverState } = load('src/shared/rooms/index.ts', 'rooms').mod

const change = (n) => ({ base: 'abc123', content: n.toString(16).padStart(32, '0') })
const [ADA, BRAM, CY] = ['t:ada', 't:bram', 't:cy']
const NAMES = { [ADA]: 'Ada', [BRAM]: 'Bram', [CY]: 'Cy' }
const give = (agent, at) => ({ kind: 'assigned', agent, at, by: 'lead' })
const run = (n, at) => ({ key: `k${at}`, panelId: 'checks', command: 'npm test', exitCode: 0, startedAt: at, at, tested: change(n), change: change(n) })
const breaking = [give(ADA, 1), { kind: 'built', agent: ADA, at: 2, change: change(1) }, give(BRAM, 3)]
const found = [...breaking, { kind: 'found', agent: BRAM, at: 4, change: change(1), findings: ['Two clicks'] }, give(ADA, 5)]
const reading = [...breaking, { kind: 'held', agent: BRAM, at: 4, change: change(1), checks: [run(1, 4)], required: ['npm test'] }, give(CY, 5)]
const read = (clean) => ({ kind: 'read', agent: CY, at: 6, change: change(1), clean, said: 'I read it' })
const deciding = [...reading, read(true)]
const room = (...events) => ({ id: 'r', rule: 'ask', plan: events.map((_, i) => ({ itemId: `i${i}` })), handovers: events.map((e, i) => ({ itemId: `i${i}`, events: e })) })
const stage = (events) => handoverState({ itemId: 'i0', events }).stage
const at = { level: 'room', roomId: 'r' }, proof = { level: 'proof', roomId: 'r', itemId: 'i0' }
const words = (r, place = at, plan = false, asked = null) => linesFor(r, place, plan, asked, (a) => NAMES[a] ?? 'Another agent').map((l) => l.words)
const say = JSON.stringify

const back = words(room(found))
ok('first-lines.1 work that was broken names who broke it and who has it now', stage(found) === 'fixing' && back.length === 1 && back[0].startsWith('Bram broke it, so it went back to Ada.'), say(back))
const turns = words(room([...breaking, give(CY, 4), give(BRAM, 5), { kind: 'found', agent: BRAM, at: 6, change: change(1), findings: ['Two clicks'] }, give(ADA, 7)]))
ok('first-lines.7 it names the one that found it, and not the one who was given it last', turns[0]?.startsWith('Bram broke it'), say(turns))

const others = { reader: [...reading, read(false), give(ADA, 7)], you: [...deciding, { kind: 'sent-back', at: 7, by: 'you', words: 'Bigger' }, give(ADA, 8)], clash: [...deciding, { kind: 'updated', at: 7, change: change(2), from: 'the other task', conflicts: ['a.sh'] }, give(ADA, 8)] }
const went = Object.fromEntries(Object.entries(others).map(([k, e]) => [k, [stage(e), ...words(room(e))]]))
ok('first-lines.2 work that went back for a reader, for you or for a clash is not said to be broken by anybody', Object.values(went).every((w) => w.length === 1 && w[0] === 'fixing'), say(went))

const again = (from, n) => [{ kind: 'fixed', agent: ADA, at: from, change: change(n) }, give(BRAM, from + 1), { kind: 'found', agent: BRAM, at: from + 2, change: change(n), findings: ['Two clicks'] }, give(ADA, from + 3)]
const stuck = [...found, ...again(6, 2), ...again(10, 3).slice(0, 3)]
// Found broken, fixed, held and sent back by the reader; all of it taken back to what Bram found, and given to Ada again.
const undone = { kind: 'undone', at: 20, by: 'you' }
const took = [...found, { kind: 'fixed', agent: ADA, at: 6, change: change(2) }, give(BRAM, 7), { kind: 'held', agent: BRAM, at: 8, change: change(2), checks: [run(2, 8)], required: ['npm test'] }, give(CY, 9), { kind: 'read', agent: CY, at: 10, change: change(2), clean: false, said: 'No' }, undone, undone, undone, undone, undone, give(ADA, 21)]
const odd = { stuck: words(room(stuck)), isStuck: handoverState({ itemId: 'i0', events: stuck }).stuck, took: words(room(took)), at: stage(took) }
ok('first-lines.9 work that waits for you is not explained as going back, and a step taken back leaves the line it had', odd.isStuck && odd.stuck.length === 0 && odd.at === 'fixing' && odd.took[0]?.startsWith('Bram broke it') === true, say(odd))

const breaks = { given: words(room(breaking)), nobody: words(room(breaking.slice(0, 2))), blocked: words(room([...breaking, { kind: 'blocked', at: 4, why: 'No check' }])) }
ok('first-lines.3 breaking is explained when somebody has it, and not when it stands still', breaks.given.length === 1 && breaks.given[0].startsWith('Bram did not build this.') && breaks.nobody.length === 0 && breaks.blocked.length === 0, say(breaks))

const proofs = { deciding: words(room(deciding), proof), blocked: words(room([...deciding, { kind: 'blocked', at: 7, why: 'The merge failed' }]), proof), building: words(room(breaking), proof), over: words(room([...deciding, { kind: 'accepted', by: 'outside', at: 7, merged: { into: 'main', sha: 'f00d', at: 7 } }]), proof) }
ok('first-lines.4 the proof says it is not in your project yet only while it waits for your decision', proofs.deciding.length === 1 && /not in your project yet/.test(proofs.deciding[0]) && proofs.blocked.length + proofs.building.length + proofs.over.length === 0, say(proofs))

const asks = { less: words(room([]), at, false, 'less'), always: words(room([]), at, false, 'always') }
ok('first-lines.5 being asked less is offered only where it would help', /Ask if risky/.test(asks.less[0]) && asks.always.length === 1 && !/risky/.test(asks.always[0]), say(asks))

const all = words(room(found, breaking), at, true, 'less')
const away = [{ level: 'floor' }, { level: 'screen', roomId: 'r', panelId: 'p' }].flatMap((p) => words(room(found, deciding), p, true, 'less'))
ok('first-lines.6 what waits for you comes before what only happens, and only the room and the proof say anything', /waits until you answer/.test(all[0]) && /press Start/.test(all[1]) && all.length === 4 && away.length === 0, say({ all, away }))

const so = { a: stillSo(room(found, breaking, deciding), true, 'less'), b: stillSo(room(reading), false, null) }
ok('first-lines.8 what a line is about is known wherever you are, by the task', say(so) === say({ a: ['ask', 'plan', 'fix i0', 'break i1', 'proof i2'], b: [] }), say(so))

const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
