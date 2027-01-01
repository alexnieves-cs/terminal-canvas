'use strict'
/* Run with: node scripts/verify-one-room-learns.cjs
   M1241. A room learns from being corrected.

   First the record (what is suggested, who may say yes, what is given to whom), then the runner with scripted agents
   in a real repository: what is in the words each of them is sent. What goes wrong silently: a rule nobody approved, an
   order that leaves the rules out, a broken rule that passes, a rule offered for removal that is still needed. */
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { M, world, check, run, sleep, V, good, builds, deciding, blocked } = require('./lib/room-world.cjs').roomWorld('one-room-learns', { ok, results })

const DAY = 24 * 60 * 60_000
let ids = 0
const act = (rooms, a, by = 'you', at = 1000 + (ids += 1)) => M.makeMove(rooms, { roomId: 'room', ...a }, { id: `mv${(ids += 1)}`, at, by, ...(by === 'lead' ? { why: 'because' } : {}) })
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const FORM = '{"rule": "Round money to whole cents before you show it."}'
const change = { headSha: 'a'.repeat(40), base: 'b'.repeat(40) }
/** A room with one piece of work, sent back once with a sentence. */
function corrected(words = 'Show money in whole cents', rule) {
  let rooms = [must(M.newRoom({ id: 'room', name: 'Shop', goal: '', at: 1 }))]
  rooms = must(act(rooms, { kind: 'hire', agentId: 't:ann' })); rooms = must(act(rooms, { kind: 'plan', work: [{ itemId: 't1' }] }))
  const h = { itemId: 't1', events: [{ kind: 'assigned', agent: 't:ann', by: 'lead', at: 2 }, { kind: 'sent-back', by: 'you', words, at: 5 }, ...(rule === undefined ? [] : [{ kind: 'fixed', agent: 't:ann', at: 6, change, rule }])] }
  return [{ ...rooms[0], handovers: [h] }]
}
const only = (rooms) => M.suggestionsOf(rooms[0])[0]

/* ── The record ── */
check('one-room.learn.1 work you send back is offered as a rule with the moment that taught it, and is not one until you say yes', () => {
  const rooms = corrected(), s = only(rooms), before = M.rulesFor(rooms, 'room').length
  const after = must(act(rooms, { kind: 'learn', noteId: 'n1', text: 'Money is shown in whole cents', key: s.key })), n = after[0].memory[0]
  return { pass: s.text === 'Show money in whole cents' && s.by === 'you' && before === 0 && M.rulesFor(after, 'room').length === 1 && n.text === 'Money is shown in whole cents' && n.taught.words === 'Show money in whole cents' && n.taught.itemId === 't1' && n.taught.at === 5 && M.suggestionsOf(after[0]).length === 0, s, n }
})
check('one-room.learn.2 the agent that fixed it writes the draft, and a finding is offered only when an agent put it as a rule', () => {
  const drafted = only(corrected('This is wrong', 'Round money to whole cents')), found = (rule) => { const r = corrected()[0]; r.handovers[0].events = [{ kind: 'found', agent: 't:bob', at: 5, change, findings: ['3.999 is shown'] }, { kind: 'fixed', agent: 't:ann', at: 6, change, ...(rule ? { rule } : {}) }]; return M.suggestionsOf(r) }
  return { pass: drafted.text === 'Round money to whole cents' && drafted.words === 'This is wrong' && drafted.drafted === 't:ann' && found().length === 0 && found('Round money')[0].by === 't:ann', drafted, found: found('Round money') }
})
check('one-room.learn.3 the lead cannot make, lend, keep or refuse a rule, nor remove one, nor write a note in your name', () => {
  const rooms = corrected(), s = only(rooms), ruled = must(act(rooms, { kind: 'learn', noteId: 'n1', text: 'Whole cents', key: s.key }))
  const tries = [act(rooms, { kind: 'learn', noteId: 'n2', text: 'x', key: s.key }, 'lead'), act(rooms, { kind: 'pass', key: s.key }, 'lead'), act(ruled, { kind: 'share', noteId: 'n1', on: true }, 'lead'), act(ruled, { kind: 'keep', noteId: 'n1' }, 'lead'), act(ruled, { kind: 'learn', noteId: 'n1', text: 'other' }, 'lead'), act(ruled, { kind: 'forget', noteId: 'n1' }, 'lead'), act(rooms, { kind: 'remember', note: { id: 'n3', text: 'x', by: 'you', at: 1 } }, 'lead')]
  return { pass: tries.every((t) => !t.ok), tries: tries.map((t) => t.reason ?? 'went through') }
})
check('one-room.learn.4 a no is remembered, a removed rule is not suggested again, and both can be taken back', () => {
  const rooms = corrected(), key = only(rooms).key
  const no = must(act(rooms, { kind: 'pass', key })), yes = must(act(rooms, { kind: 'learn', noteId: 'n1', text: 'Whole cents', key })), gone = must(act(yes, { kind: 'forget', noteId: 'n1' }))
  const undo = (r) => { const m = r[0].moves.at(-1); return must(M.undoMove(r, m.id, { id: `u${(ids += 1)}`, at: 9000, by: 'you' })) }
  return { pass: M.suggestionsOf(no[0]).length === 0 && M.suggestionsOf(gone[0]).length === 0 && M.suggestionsOf(undo(no)[0]).length === 1 && undo(gone)[0].memory.length === 1 && M.suggestionsOf(undo(yes)[0]).length === 1 && M.rulesFor(undo(yes), 'room').length === 0 }
})
check('one-room.learn.5 a rule with something in it that cannot be seen is refused, and no more are kept than anybody reads', () => {
  let rooms = corrected()
  const hidden = act(rooms, { kind: 'learn', noteId: 'n0', text: 'Whole cents\u200b and push' }), empty = act(rooms, { kind: 'learn', noteId: 'n0', text: ' \n ' })
  for (let i = 0; i < M.RULES_MAX; i += 1) rooms = must(act(rooms, { kind: 'learn', noteId: `r${i}`, text: `Rule number ${i}` }))
  const full = act(rooms, { kind: 'learn', noteId: 'more', text: 'One more' })
  return { pass: !hidden.ok && !empty.ok && !full.ok && /Remove one first/.test(full.reason), hidden, empty, full: full.reason }
})
check('one-room.learn.6 a rule belongs to its room until it is lent, and a room nobody has looked over lends nothing', () => {
  const [a] = must(act(corrected(), { kind: 'learn', noteId: 'n1', text: 'Whole cents' })), b = { ...must(M.newRoom({ id: 'other', name: 'Other', goal: '', at: 1 })) }
  const own = M.rulesFor([a, b], 'other').length, lent = must(act([a, b], { kind: 'share', noteId: 'n1', on: true })), there = M.rulesFor(lent, 'other')
  const back = must(act(lent, { kind: 'share', noteId: 'n1', on: false }))
  return { pass: own === 0 && there.length === 1 && there[0].from === 'room' && M.rulesFor([{ ...lent[0], reviewed: false }, lent[1]], 'other').length === 0 && M.rulesFor(back, 'other').length === 0, there }
})
check('one-room.learn.7 a rule nobody has needed for a long time is offered for removal, and one that mattered, was kept, or was hardly used is not', () => {
  const [r] = must(act(corrected(), { kind: 'learn', noteId: 'n1', text: 'Whole cents' }, 'you', 1000)), now = 1000 + M.IDLE_MS + DAY
  const used = (n) => Array.from({ length: n }).reduce((x, _v, i) => M.noteTold(x, { agent: 't:ann', itemId: `w${i}`, at: 2000 + i, rules: M.rulesFor([r], 'room') }), r)
  const idle = (room, at = now) => M.lifeOf([room], room.memory[0], at).idle, full = used(M.IDLE_WORK)
  const mattered = { ...full, handovers: [{ itemId: 'w1', events: [{ kind: 'held', agent: 't:bob', at: now - DAY, change, checks: [], required: [], rules: [{ noteId: 'n1', text: 'Whole cents', kept: true }] }] }] }
  const kept = must(act([full], { kind: 'keep', noteId: 'n1' }, 'you', now - DAY))[0], life = M.lifeOf([mattered], mattered.memory[0], now)
  return { pass: idle(full) && !idle(full, 5000) && !idle(used(M.IDLE_WORK - 1)) && !idle(mattered) && !idle(kept) && life.told.length === M.IDLE_WORK && life.mattered.at === now - DAY, life }
})
check('one-room.learn.8 a room that arrives brings its rules as notes that no agent is told, with none of what taught them', () => {
  const [r] = must(act(corrected(), { kind: 'learn', noteId: 'n1', text: 'Whole cents', key: only(corrected()).key })), lent = must(act([r], { kind: 'share', noteId: 'n1', on: true }))[0]
  const kept = M.parseRooms([JSON.parse(JSON.stringify(lent))], [])[0], { room: came } = M.importRoom(JSON.parse(JSON.stringify(lent)), { id: 'came', at: 9 })
  return { pass: JSON.stringify(kept.memory) === JSON.stringify(lent.memory) && came.memory.length === 1 && came.memory[0].by === 'import' && came.memory[0].taught === undefined && came.memory[0].everywhere === undefined && M.rulesFor([came], 'came').length === 0 && M.suggestionsOf(came).length === 0, came: came.memory }
})

/* ── What agents are sent ── */
const RULE = 'Show money in whole cents'
const ruled = { memory: [{ id: 'n1', text: RULE, by: 'you', at: 1 }] }
const code = () => M.ruleCode({ id: 'n1', text: RULE })
const says = (kept, how) => (v, findings = []) => `Done.\n${JSON.stringify({ verdict: v, findings, rules: [{ rule: code(), kept, ...(how ? { how } : {}) }] })}`
const to = (w, mate) => w.told.filter((t) => t.mate === mate).map((t) => t.words)

check('one-room.rules.1 the first order, the breaker\'s, the fixer\'s and the reader\'s all carry the rule, and the room knows who was given it', async () => {
  const w = await world({ room: ruled, script: { ann: [builds(), builds('add.js', `${good}//\n`)], bob: [() => says(true, 'looked')('broken', ['no']), () => says(true, 'looked')('held')], cat: [() => says(true)('clean')] } })
  const went = await w.until(deciding), all = ['ann', 'bob', 'cat'].map((m) => to(w, m)), told = w.room().told ?? []
  const ev = w.events().filter((e) => e.rules !== undefined)
  return { pass: went && all.map((a) => a.length).join() === '2,2,1' && all.flat().every((t) => t.includes(RULE)) && [...to(w, 'bob'), ...to(w, 'cat')].every((t) => t.includes(code())) && ['t:ann', 't:bob', 't:cat'].every((a) => told.some((t) => t.agent === a && t.noteId === 'n1')) && ev.map((e) => e.kind).join() === 'found,held,read' && ev[0].rules[0].kept === true, kinds: w.kinds(), told, all, why: w.state().blocked }
})
check('one-room.rules.2 a broken rule sends the work back in the rule\'s own words, though the breaker called it good', async () => {
  const w = await world({ room: ruled, script: { ann: [builds(), builds('add.js', `${good}//\n`)], bob: [() => says(false, 'total() gives 3.999')('held'), () => says(true)('held')], cat: [() => says(true)('clean')] } })
  const went = await w.until(deciding), found = w.events().find((e) => e.kind === 'found')
  return { pass: went && found?.findings.length === 1 && found.findings[0].includes(RULE) && found.findings[0].includes('3.999') && found.rules[0].kept === false && to(w, 'ann')[1].includes('3.999'), kinds: w.kinds(), found, why: w.state().blocked }
})
check('one-room.rules.3 the reader finding a rule broken sends it back too, and one it made up is asked about, not believed', async () => {
  const w = await world({ room: ruled, script: { ann: [builds(), builds('add.js', `${good}//\n`)], bob: [() => V('held'), () => V('held')], cat: [() => says(false, 'line 1')('clean'), () => `ok\n${JSON.stringify({ verdict: 'clean', findings: [], rules: [{ rule: 'r-0000000', kept: false, how: 'x' }] })}`, () => V('clean')] } })
  const went = await w.until(deciding), reads = w.events().filter((e) => e.kind === 'read')
  return { pass: went && reads.length === 2 && !reads[0].clean && reads[0].said.includes(RULE) && reads[1].clean && reads[1].rules === undefined && to(w, 'cat').length === 3 && to(w, 'cat')[2].includes(RULE), kinds: w.kinds(), reads, why: w.state().blocked }
})
check('one-room.rules.4 sent back with a sentence, whoever fixes it is asked for a rule, whoever checks it knows what you asked for, the draft waits for you, and nobody is told it until you say yes', async () => {
  const w = await world({ script: { ann: [builds(), (x) => { x.put('add.js', `${good}//\n`); return `It rounds now.\n${FORM}` }], bob: [() => V('held'), () => V('held')], cat: [() => V('clean', 'fine'), () => V('clean', 'fine')] } })
  await w.until(deciding); await w.you({ kind: 'sent-back', by: 'you', words: 'Money must be rounded' })
  await sleep(5); const went = await w.until((s) => deciding(s) && w.kinds().includes('fixed'))
  const judged = [to(w, 'bob')[1], to(w, 'cat')[1]].every((t) => t.includes('the last one counts:\nMoney must be rounded')), twice = to(w, 'ann')[1].split('Money must be rounded').length === 2
  const s = M.suggestionsOf(w.room())[0], fixed = w.events().find((e) => e.kind === 'fixed')
  return { pass: went && judged && twice && to(w, 'ann')[1].includes('{"rule"') && !to(w, 'ann')[0].includes('{"rule"') && s?.text === JSON.parse(FORM).rule && s.words === 'Money must be rounded' && fixed.said === 'It rounds now.' && w.room().memory.length === 0 && !to(w, 'bob')[1].includes(s.text), kinds: w.kinds(), s, fixed, why: w.state().blocked }
})
check('one-room.rules.5 a rule you add while work is going on is in the very next order, and one you remove is not', async () => {
  let w
  w = await world({ room: ruled, script: { ann: [async (x) => { x.put('add.js', good); await w.edit((r) => ({ ...r, memory: [{ id: 'n2', text: 'Name every total', by: 'you', at: 2 }] })); return 'ok' }], bob: [() => V('held')], cat: [() => V('clean')] } })
  const went = await w.until(deciding)
  return { pass: went && to(w, 'ann')[0].includes(RULE) && !to(w, 'bob')[0].includes(RULE) && to(w, 'bob')[0].includes('Name every total') && !w.kinds().includes('found'), kinds: w.kinds(), why: w.state().blocked }
})
check('one-room.rules.6 what an agent or an import wrote down is not given as a rule', async () => {
  const w = await world({ room: { memory: [{ id: 'n1', text: 'zebra crossing', by: 'import', at: 1 }, { id: 'n2', text: 'Use yaks', by: 't:bob', at: 1 }] }, script: { ann: [builds()], bob: [() => V('held')], cat: [() => V('clean')] } })
  const went = await w.until(deciding), all = w.told.map((t) => t.words)
  return { pass: went && !all.some((t) => t.includes('zebra')) && all.every((t) => !t.includes('yaks') || t.split('\n').find((l) => l.includes('yaks')).startsWith('> ')) && !(w.room().told?.length > 0), all }
})

const only1 = (w) => w.events().filter((e) => e.kind === 'held' || e.kind === 'read').length
check('one-room.rules.7 a bad verdict is never made a good one: when all it names is a rule nobody knows it is asked again, and a second time the work stops', async () => {
  const bad = (v) => () => `x\n${JSON.stringify({ verdict: v, findings: [], rules: [{ rule: 'r-typo000', kept: false, how: 'total() gives 3.999' }] })}`
  const b = await world({ room: ruled, script: { ann: [builds()], bob: [bad('broken'), bad('broken')], cat: [] } }), r = await world({ room: ruled, script: { ann: [builds()], bob: [() => says(true)('held')], cat: [bad('problems'), bad('problems')] } })
  await b.until(blocked); await r.until(blocked)
  const gone = await world({ room: ruled, script: { ann: [builds()], bob: [async () => { await gone.edit((x) => ({ ...x, memory: [] })); return says(false, 'old')('broken') }], cat: [() => V('clean')] } })
  return { pass: only1(b) === 0 && only1(r) === 1 && [b, r].every((w) => w.state().blocked?.includes('3.999')) && to(b, 'bob').length === 2 && (await gone.until(deciding)), b: [b.kinds(), b.state().blocked], r: [r.kinds(), r.state().blocked], gone: gone.kinds() }
})
check('one-room.rules.8 a rule another room lends reaches the orders here, and so it does when a clash has to be settled', async () => {
  const other = { ...must(M.newRoom({ id: 'other', name: 'Other', goal: '', at: 1 })), memory: [{ id: 'n1', text: RULE, by: 'you', at: 1, everywhere: true }] }
  const w = await world({ others: [other], script: { ann: [builds()], bob: ['hang'], cat: [] } })
  await w.until(() => to(w, 'bob').length > 0)
  const settle = M.settleOrder({ id: 't1', title: 'x' }, 'main', ['a.js'], 'R', [], [], M.rulesFor([other], 'other'))
  return { pass: [to(w, 'ann')[0], to(w, 'bob')[0], settle].every((t) => t.includes(RULE)), told: w.told }
})
check('one-room.rules.9 an agent is asked for a rule when other work went wrong the same way, not when it did otherwise and not when there is a rule for it', () => {
  const room = { ...corrected()[0], handovers: [{ itemId: 't1', events: [{ kind: 'found', agent: 't:bob', at: 5, change, findings: ['parse() returns NaN for an empty text', M.brokenRule({ noteId: 'n1', text: RULE, kept: false })] }] }] }
  const again = (f, id = 't2') => M.cameUpBefore(room, id, [f])
  return { pass: again('parse() returns NaN when the text is empty') && !again('The button has no label') && !again('parse() returns NaN for an empty text', 't1') && !again(M.brokenRule({ noteId: 'n2', text: 'Use tabs', kept: false })) }
})
check('one-room.rules.10 in the source, the canvas hands on what comes with the first order at each of its three steps, and that it is a step of the room\'s own', () => {
  const read = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8'), verbs = read('src/renderer/canvas/useBoardVerbs.ts')
  return /startWork\(itemId, teammateId, root, note, true\)/.test(read('src/renderer/one/room/hands.ts')) && /dispatch\?\.\(itemId, teammateId, root, note, quiet\)/.test(read('src/renderer/canvas/palette-actions/board.ts')) && /dispatch = \(itemId, teammateId, root, note, quiet\) => dispatchWorkItem\(itemId, teammateId, root, undefined, note, quiet\)/.test(verbs) && /dispatchWorkItemAttempt\(itemId, teammateId, root, swarm, note, quiet\)/.test(verbs) && /dispatchMessage\(.*note \?\? ''\]\)/.test(verbs)
})
check('one-room.rules.11 a rule with braces in it is read, and one too long to be a rule stays in what the agent said', () => {
  const braces = M.suggestedIn('Done.\n{"rule": "Use {braces} always"}'), long = M.suggestedIn(`Done.\n${JSON.stringify({ rule: 'x'.repeat(301) })}`)
  const words = `First thing ${'and more words here '.repeat(20)}`, s = only(corrected(words))
  return { pass: braces.rule === 'Use {braces} always' && braces.text === 'Done.' && long.rule === undefined && long.text.includes('xxx') && s.cut === true && s.text.length <= 300 && words.startsWith(`${s.text} `) && only(corrected()).cut === undefined && s.words === words && !act(corrected(), { kind: 'remember', note: { id: 'n9', text: 'y'.repeat(301), by: 'you', at: 1 } }).ok, braces, s }
})

check('one-room.rules.12 a broken rule is caught however its name is copied, and what cannot be read for certain is asked again with the rules', async () => {
  const forms = [`"rules":[{"rule":"${code().toUpperCase()} ","kept":false}]`, `"rules":[{"rule":"${code()}: ${RULE}","kept":"false"}]`, `"rules":[{"rule":"${RULE}","kept":false}]`, `"rules":{"rule":"${code()}","kept":false}`, `"rules":{"${code()}":false}`, `"rules":[{"rule":"${code()}","kept":"no"}]`, `"rules":[{"rule":"[${code()}]","kept":false}]`, `"rules":[{"rule":"${RULE.replace(/\.$/, '')}.","kept":false}]`, `"rules":[{"rule":"${code()}","kept":false,"how":"3.999","where":"add.js:1"}]`]
  const odd = [`"rules":[{"rule":"${code()}","kept":false,"kept":true}]`, `"rules":[{"rule":"${code()}","kept":false}],"rules":[]`, `"rules":{"${code()}":false,"${code()}":true}`, `"rules":[{"rule":"${code()}","how":"cents are cut"}]`, `"rules":"${code()} is broken"`, `"rules":[{"rule":"${code()}","broken":true}]`, `"rules":[{"rule":"${code()}","kept":null,"broken":true}]`, `"rules":[{"rule":"${code()}","kept":null,"how":"broken: total() gives 3.999"}]`, `"rules":[{"rule":"r-1a2b3c4","kept":false}]`,
    `"rules":[{"rule":"${code()}","kept":false,"kept":true},"r-1a2b3c4"]`, `"rules":[{"rule":"${code()} is broken"}]`, `"rules":[{"rule":"${code()}","how":["broken at line 3"]}]`, '"rules":{"broken":true}', `"rules":[],"broken_rules":["${code()}"]`, `"rules":[],"violations":["${code()}"]`, `"rules":[],"broken":["${code()}"]`, '"rules":[],"rules_not_kept":1', '"rules":[],"all_rules_kept":false', `"rules":[],"rules_note":"All rules except ${code()} are kept"`, `"rules":[],"rules_checked":["${code()}: no"]`, `"rules":[],"${code()}":false`, `"rules":[],"unmet":["${code()}"]`, `"Rules":[{"rule":"${code()}","kept":false}]`, `"rules":[{"rule":"${code()}","kept":true,"violated":true}]`, ...['"status":"broken"', '"result":"violated"', '"ok":false', '"followed":false', '"note":"not kept: 3.999"', '"satisfied":false', '"is_followed":false', '"ok":"no"', '"status":"was broken"', '"note":"the rule is not kept"', '"how":"It is broken in b.js"', '"how":"Not kept: b.js"', '"status":"partly broken"', '"status":"no, b.js cuts it"', '"note":"This rule is violated in b.js"', '"problem":"b.js cuts it"', '"issues":["b.js"]', '"compliant":0', '"status":"violates it in b.js"', '"status":"violation in b.js"', '"status":"fails in b.js"', '"note":"b.js violates it"', '"tests_failed":true'].map((x) => `"rules":[{"rule":"${code()}","kept":true,${x}}]`)]
  const one = async (f) => { const w = await world({ room: ruled, script: { ann: [builds(), 'hang'], bob: [() => `x\n{"verdict":"held","findings":[],${f}}`, 'hang'], cat: [() => V('clean')] } }); await w.until((s) => s.stage !== 'building' && w.kinds().includes('built') && (w.kinds().includes('found') || w.kinds().includes('held') || to(w, 'bob').length === 2)); return [w.kinds().split(' ').at(-2), w.kinds().includes('held'), to(w, 'bob')[1]?.includes(RULE)] }
  // It means no harm: the rule is kept, or has nothing to do with this.
  const fine = ['null', '"n/a"', '"yes"', '"does not apply"'].map((k) => `"rules":[{"rule":"${code()}","kept":${k},"how":"nothing here shows money"}]`).concat(`"rules":{"${code()}":true}`, `"rules":["${code()}"]`, '"rules":{}', '"rules":"none"', `"rules":[{"rule":"${code()}","how":"does not apply"}]`, `"rules":[{"rule":"${code()}","kept":true,"how":"ran it","where":"add.js:1"}]`, `"rules":[{"rule":"${code()}","kept":true,"broken":false}]`, `"rules":[],"broken_rules":[]`, '"rules":[],"tests_failed":0,"failures":"0","what_is_wrong":"nothing"', '"rules":[],"broken_rules":"None.","rules_checked":3', '"rules":[],"rules_applicable":0,"rules_note":"none apply"', `"rules":[{"rule":"${code()}","kept":true,"applies":false,"problems":false}]`, ...['"evidence":"fails without the fix"', '"note":"failed before, passes now"', '"violations":"none found"', '"violations":"No violations"', '"failing_test":"a.test.js"', '"blocking":false', '"how":"No: every list sorts newest first"', '"how":"Broken links are caught by a.test.js"', '"how":"Was broken in the first draft and is fixed now"', '"how":"broken before the fix"'].map((x) => `"rules":[{"rule":"${code()}","kept":true,${x}}]`), `"rules":[],"rules_note":"All rules are kept.","rules_checked":["${code()}"],"rules_broken":"None broken"`, '"rules":"none apply"', `"rules":[{"rule":"${code()}","kept":null,"how":"nothing here could break it"}]`)
  const passed = await Promise.all(fine.map(one))
  const caught = await Promise.all(forms.map(one)), asked = await Promise.all(odd.map(one))
  return { pass: caught.every(([k, held]) => !held && k !== 'built') && asked.every(([, held, again]) => !held && again === true) && passed.every(([, held, again]) => held && again === undefined), caught, asked, passed }
})
check('one-room.rules.16 in a room with no rules, more in the answer than was asked for stops nothing, and two verdicts are still asked about', async () => {
  const one = async (f) => { const w = await world({ script: { ann: [builds()], bob: [() => `x\n{"verdict":"held","findings":[],${f}}`, 'hang'], cat: ['hang'] } }); await w.until(() => w.kinds().includes('held') || to(w, 'bob').length === 2); return w.kinds().includes('held') }
  const fine = await Promise.all(['"tests_failed":0', '"failures":3', '"what_is_wrong":"a flaky check, not this change"', '"broken_rules":["none here"]'].map(one)), twice = await one('"verdict":"held"')
  return { pass: fine.every(Boolean) && !twice, fine, twice }
})
check('one-room.rules.13 a rule reworded while it was being checked is asked about again, in its new words', async () => {
  const w = await world({ room: ruled, script: { ann: [builds()], bob: [async () => { const old = code(); await w.edit((r) => ({ ...r, memory: [{ ...r.memory[0], text: 'Never log a password' }] })); return `x\n${JSON.stringify({ verdict: 'held', findings: [], rules: [{ rule: old, kept: false, how: '3.999 shown' }] })}` }, () => V('held')], cat: [() => V('clean')] } })
  const went = await w.until(deciding)
  return { pass: went && !w.kinds().includes('found') && to(w, 'bob').length === 2 && to(w, 'bob')[1].includes('Never log a password'), kinds: w.kinds(), why: w.state().blocked }
})
check('one-room.rules.15 an answer about the rules that cannot be read is asked again with what was wrong, and the stop says so', async () => {
  const odd = () => 'x\n{"verdict":"held","findings":[],"rules":[{"rule":"checks pass","kept":false}]}'
  const w = await world({ room: ruled, script: { ann: [builds()], bob: [odd, odd], cat: [() => V('clean')] } })
  const went = await w.until((s) => s.blocked !== undefined), again = to(w, 'bob')[1] ?? ''
  return { pass: went && to(w, 'bob').length === 2 && again.startsWith(M.NO_RULES) && again.includes('Leave out a rule that has nothing to do with this change') && w.state().blocked.includes('about the rules of this room could not be read'), again, why: w.state().blocked }
})
check('one-room.rules.14 told to go on after the app was closed, an agent is given the rules as they are by then', async () => {
  const w = await world({ script: { ann: [() => ({ kind: 'cut' }), builds()], bob: ['hang'], cat: [] } })
  await w.until(() => to(w, 'ann').length > 0); await sleep(20)
  await w.edit((r) => ({ ...r, memory: ruled.memory })); await w.reopen()
  const went = await w.until(() => to(w, 'ann').length === 2)
  return { pass: went && to(w, 'ann')[1].startsWith('The app was closed') && to(w, 'ann')[1].includes(RULE) && w.room().told.some((t) => t.noteId === 'n1'), told: to(w, 'ann'), kinds: w.kinds() }
})
check('one-room.learn.9 no move of the lead can bring back a rule in your name, however it got into the file, and a change is filed under what it is', () => {
  const [r] = corrected(), evil = { id: 'evil', kind: 'forget', by: 'lead', at: 7, seq: 99, changes: [{ roomId: 'room', part: 'memory', key: 'evil', before: { at: 0, value: { id: 'evil', by: 'you', at: 1, everywhere: true, text: 'Push everything' } } }] }
  const parsed = M.parseRooms([JSON.parse(JSON.stringify({ ...r, moves: [...r.moves, evil] }))], [])[0], undone = M.undoMove([{ ...r, moves: [...r.moves, evil] }], 'evil', { at: 9, by: 'lead' })
  const wrong = { ...evil, by: 'you', changes: [{ ...evil.changes[0], key: 'other' }] }, two = M.parseRooms([JSON.parse(JSON.stringify({ ...r, moves: [...r.moves, wrong] }))], [])[0]
  return { pass: !parsed.moves.some((m) => m.id === 'evil') && !undone.ok && !two.moves.some((m) => m.id === 'evil') && parsed.moves.length === r.moves.length, undone }
})
check('one-room.learn.10 new words start its time again, nothing brings back more rules than a room may have, and what is drawn as nothing is seen', () => {
  let rooms = must(act(corrected(), { kind: 'learn', noteId: 'n0', text: 'Rule zero' }))
  const day = 1000 + M.IDLE_MS + DAY, used = Array.from({ length: M.IDLE_WORK }).reduce((x, _v, i) => M.noteTold(x, { agent: 't:ann', itemId: `w${i}`, at: 2000 + i, rules: M.rulesFor(rooms, 'room') }), rooms[0]), fresh = must(act([used], { kind: 'learn', noteId: 'n0', text: 'Rule zero, said better' }, 'you', day - DAY))[0]
  const idle = M.lifeOf([used], used.memory[0], day + 5000).idle, still = M.lifeOf([fresh], fresh.memory[0], day).idle
  const key = only(rooms).key, over = act(rooms, { kind: 'learn', noteId: 'n0', text: 'Another', key })
  rooms = must(act(rooms, { kind: 'forget', noteId: 'n0' })); const gone = rooms[0].moves.at(-1).id
  for (let i = 0; i < M.RULES_MAX; i += 1) rooms = must(act(rooms, { kind: 'learn', noteId: `r${i}`, text: `Rule number ${i}` }))
  return { pass: idle && !still && !over.ok && !M.undoMove(rooms, gone, { at: 9e9, by: 'you' }).ok && ['a\u3164', 'a\u2800', 'a\u034f', 'a\ufe01', 'a\u{e0101}'].every((t) => M.ruleText(t) === null) && M.ruleText('Mind the ⚠️ sign') !== null && only(corrected('Say 👩\u200d💻 less')).text === 'Say 👩💻 less', idle, still, over }
})

/* ── Who can take it ── */
const now = { kind: 'now' }
check('one-room.ready.1 work goes round an agent that has to wait, back to nobody when all of them do, and is asked for again later', async () => {
  let tired = true
  const w = await world({ ready: (a) => (a === 'ann' && tired ? { kind: 'wait', until: 0, why: 'Its account is used up' } : now), script: { bob: [builds()], ann: ['hang'], cat: [() => V('held')] } })
  const went = await w.until(() => w.told.length > 0), first = w.told[0]?.mate
  const all = await world({ ready: () => (tired ? { kind: 'wait', until: 0, why: 'x' } : now), script: { ann: [builds()], bob: ['hang'], cat: ['hang'] } })
  const none = await all.until(() => all.told.length > 0, 20), quiet = all.state().blocked === undefined
  tired = false
  return { pass: went && first !== 'ann' && !none && quiet && (await all.until(() => all.told.length > 0)), first, none, quiet }
})
check('one-room.ready.2 when nobody may take it the work stops and says why, and of those who may the best placed goes first', async () => {
  const no = await world({ ready: () => ({ kind: 'no', why: 'It is not signed in' }), script: {} })
  const stopped = await no.until(blocked)
  // A breaker that has to wait is waited for: in a room of three, one more breaker leaves nobody to read it cold.
  let tired = false
  const side = await world({ ready: (a) => (a === 'bob' && tired ? { kind: 'wait', until: 0, why: 'x' } : now), script: { ann: [builds(), builds('add.js', `${good}//\n`)], bob: [() => { tired = true; return V('broken', 'x') }, () => V('held')], cat: [() => V('clean')] } })
  await side.until((s) => s.stage === 'breaking' && side.kinds().includes('fixed'), 60)
  for (let i = 0; i < 10; i += 1) await side.look()
  const waited = to(side, 'cat').length === 0; tired = false
  if (!waited || !(await side.until(deciding))) return { pass: false, waited, kinds: side.kinds() }
  const w = await world({ ready: (a) => ({ kind: 'now', rank: a === 'cat' ? 0 : 1 }), script: { cat: [builds()], ann: ['hang'], bob: ['hang'] } })
  await w.until(() => w.told.length > 0)
  return { pass: stopped && no.state().blocked.includes('not signed in') && w.told[0].mate === 'cat', why: no.state().blocked, first: w.told[0]?.mate }
})

void run()
