/* Run with: node scripts/verify-one-proof-walk.cjs
   M1141. What the proof says about how a piece of work was made. Everything on
   it must have been recorded: what an agent claims is quoted and never told as
   a fact, a denied edit is not an edit, and a step that did not happen is named. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-proof-walk.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export { commentsThatFit } from './src/renderer/one/proof/send-back'
    export { ROOM_TEXT_MAX, applyEvent, handoverState } from './src/shared/rooms'
    export { receiptOf } from './src/shared/receipt'
    export * from './src/renderer/one/proof/steps'
    export { recordYourAccept } from './src/renderer/one/proof/record'
    export * from './src/renderer/one/proof/hops'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', loader: { '.css': 'empty', '.svg': 'empty', '.woff2': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const C = (n) => ({ base: 'a'.repeat(40), content: String(n).padStart(32, '0') })
const run = (n, exitCode) => ({ key: `k${n}${exitCode}`, panelId: 'w', command: 'npm test', exitCode, startedAt: n === 1 ? 32 : 72, at: n === 1 ? 36 : 76, tested: C(n), change: C(n) })
const who = (n) => ({ agent: `p:${n}`, panelId: String(n) })
const E = [
  { kind: 'assigned', at: 10, by: 'lead', ...who(1) }, { kind: 'built', at: 20, change: C(1), said: 'It is finished and perfect', ...who(1) },
  { kind: 'assigned', at: 30, by: 'lead', ...who(2) }, { kind: 'found', at: 40, change: C(1), findings: ['two clicks run it twice'], check: run(1, 1), ...who(2) },
  { kind: 'assigned', at: 50, by: 'lead', ...who(1) }, { kind: 'fixed', at: 60, change: C(2), ...who(1) },
  { kind: 'assigned', at: 70, by: 'lead', ...who(2) }, { kind: 'held', at: 80, change: C(2), checks: [run(2, 0)], required: ['npm test'], ...who(2) },
  { kind: 'assigned', at: 90, by: 'lead', ...who(3) }, { kind: 'read', at: 95, change: C(2), clean: true, said: 'fine', ...who(3) }
]
const all = E.reduce((h, e) => { const r = T.applyEvent(h, e); if (!r.ok) throw new Error(r.reason); return r.value }, { itemId: 't', events: [] }).events
const state = (es) => T.handoverState({ itemId: 't', events: es })

const hops = T.hopsOf(all, C(2))
ok('one-proof.story.1 who built it, who broke it and how, who fixed it, who tried again and who read it cold, in that order and each once', say(hops.map((h) => [h.agent, h.did, h.to])) === say([
  ['p:1', 'built it', 'p:2'], ['p:2', 'broke it', 'p:1'], ['p:1', 'fixed it', 'p:2'], ['p:2', 'tried to break it and could not', 'p:3'], ['p:3', 'read it cold and would accept it', undefined]]), say(hops.map((h) => [h.agent, h.did, h.to])))
ok('one-proof.story.2 what an agent says is its own words, apart from what the app tells and what the app saw', hops.every((h) => !/perfect|twice|fine/.test(h.did + h.saw.join())) && say(hops[0].words) === '["It is finished and perfect"]' && say(hops[1].saw) === '["npm test failed"]' && say(hops[3].saw) === '["npm test passed"]', say(hops))
ok('one-proof.story.3 what was said about a version that is not this one is marked', say(hops.map((h) => h.earlier)) === '[true,true,false,false,false]', say(hops.map((h) => h.earlier)))
const waits = T.hopsOf(all.slice(0, 1), undefined), stopped = T.hopsOf([...all.slice(0, 1), { kind: 'blocked', at: 12, why: 'no folder' }, { kind: 'assigned', at: 13, by: 'lead', ...who(2) }], undefined)
ok('one-proof.story.4 being given it is told on its own only while nothing came of it', waits.length === 1 && /was given it/.test(waits[0].did) && stopped.at(-1).agent === 'p:2', say([waits, stopped]))
const kinds = [...all, { kind: 'changed', at: 1, change: C(3) }, { kind: 'changed', at: 1, by: 'you', change: C(3) }, { kind: 'updated', at: 1, change: C(3), from: 'main', conflicts: ['a.ts'] }, { kind: 'blocked', at: 1, why: 'x' }, { kind: 'sent-back', at: 1, by: 'you', words: 'again' }, { kind: 'dropped', at: 1, by: 'you', why: 'no' }, { kind: 'undone', at: 1, by: 'lead' },
  ...['you', 'outside'].map((by) => ({ kind: 'accepted', at: 1, by, merged: { into: 'main', sha: 's', at: 1 } })), { kind: 'accepted', at: 1, by: 'rule', rule: 'go', risk: 'low', change: C(2), merged: { into: 'main', sha: 's', at: 1 } }]
ok('one-proof.story.5 every kind of event the room keeps has words, and an unknown author is called unknown', new Set(kinds.map((e) => e.kind)).size === 13 && kinds.every((e) => T.eventWords(e).did.length > 5) && /nobody saw/.test(T.eventWords(kinds[10]).did) && /outside this room/.test(T.eventWords(kinds.at(-2)).did) && /Go ahead/.test(T.eventWords(kinds.at(-1)).did), say(kinds.map((e) => T.eventWords(e).did)))

const left = (n, change) => T.stepsLeft(all.slice(0, n), state(all.slice(0, n)), change)
ok('one-proof.left.1 the steps that have not happened are named, and none are when all of them have', say([left(10, C(2)), left(8, C(2)), left(6, C(2)), left(0, undefined)]) === say([[], ['reading'], ['breaking', 'reading'], ['building', 'breaking', 'reading']]), say([left(10, C(2)), left(8, C(2)), left(6, C(2)), left(0, undefined)]))
ok('one-proof.left.2 a folder holding something else than what was read has not been tried and not been read', say(left(10, C(9))) === say(['breaking', 'reading']), say(left(10, C(9))))
const early = [...all.slice(0, 2), { kind: 'accepted', at: 99, by: 'you', change: C(1), merged: { into: 'main', sha: 's', at: 99 } }]
ok('one-proof.left.3 after an acceptance it still says what never happened', T.leftWords(T.stepsLeft(early, state(early), undefined), true).join(' ').includes('Nobody read it cold before it was accepted'), '')

const ready = T.receiptOf({ item: { id: 't', title: 't' }, handoff: { state: 'ready', standing: 'none', changes: { files: 1, added: 1, removed: 0, signature: 's', identity: C(2) } }, checks: [{ key: 'k', source: 'watcher', panelId: 'w', command: 'npm test', context: { cwd: '/' }, observed: 'passed', outcome: 'passed', exitCode: 0, at: 1, tested: C(2) }] })
const offer = (n, change = C(2)) => T.offerOf(ready, state(all.slice(0, n)), left(n, change))
ok('one-proof.offer.1 plain Accept only when every step happened to this change; otherwise it says "anyway"', say([offer(10).anyway, offer(8).anyway, offer(10, C(9)).anyway]) === '[false,true,true]', say([offer(10), offer(8), offer(10, C(9))]))
const line = (n, change = C(2)) => T.standing(ready, state(all.slice(0, n)), n > 0, left(n, change))
ok('one-proof.offer.2 the line at the top says proven only then, and never while it is still going round', /Proven on this exact change/.test(line(10).word) && !/Proven/i.test(line(0).word + line(8).word + line(6).word + line(10, C(9)).word) && /changed after/.test(line(10, C(9)).word), say([line(10), line(0), line(8), line(10, C(9))]))
ok('one-proof.back.1 it can be sent back when it has reached you, and says why not before and after', T.sendBackProblem(state(all)) === null && [6, 0].every((n) => typeof T.sendBackProblem(state(all.slice(0, n))) === 'string') && /merged/.test(T.sendBackProblem(state(early))), say([all, all.slice(0, 6), [], early].map((x) => T.sendBackProblem(state(x)))))

const stop = [...all.slice(0, 1), { kind: 'blocked', at: 12, why: 'no folder' }]
const lineOf = (r, s, yours) => T.standing(r, s, true, [], yours).word
ok('one-proof.offer.3 a failed check, a stop, work that keeps coming back and a rule that accepted are each said in the line at the top', /fail/i.test(lineOf({ ...ready, verdict: 'failed' }, state(all.slice(0, 6)))) && /no folder/.test(lineOf(ready, state(stop))) && /came back broken 3 times/.test(lineOf(ready, { ...state(all), stuck: true, rounds: 3 }))
  && /by the room's rule/.test(lineOf({ ...ready, verdict: 'accepted' }, { ...state(all), stage: 'accepted', accepted: { by: 'rule' } })) && !/Yours/.test(lineOf(ready, state(all), false)), say([lineOf({ ...ready, verdict: 'failed' }, state(all)), lineOf(ready, state(stop)), lineOf(ready, state(all), false), lineOf({ ...ready, verdict: 'accepted' }, { ...state(all), stage: 'accepted', accepted: { by: 'rule' } }), lineOf(ready, { ...state(all), stuck: true, rounds: 3 })]))
const back = T.hopsOf([...all, { kind: 'sent-back', at: 99, by: 'you', words: 'again' }], C(2)).at(-1)
ok('one-proof.offer.4 a step has one colour, in the story and on the track', back.mark === 'fail' && T.markOfEvent({ kind: 'sent-back' }) === 'fail', say(back))
const came = T.eventWords({ kind: 'updated', at: 1, change: C(3), from: 'main', conflicts: ['a.ts'] })
ok('one-proof.story.6 a newer branch brought in names no one, and a clash is not called the same lines: a file may be gone on one side', !/the app|same lines/i.test(say(came)) && /a\.ts/.test(say(came.saw)), say(came))
const moved = (conflicts) => T.goes([...all, { kind: 'updated', at: 96, change: C(3), from: 'main', conflicts }, { kind: 'assigned', at: 97, by: 'lead', ...who(conflicts.length > 0 ? 1 : 2) }], 99).at(-1).mark
ok('one-proof.moved.1 after the branch moved on, a clash is a go at building, and no clash is a go at checking', moved(['a.ts']) === 'build' && moved([]) === 'check', say([moved(['a.ts']), moved([])]))
const elsewhere = [{ handovers: [{ itemId: 't', events: all }] }, { handovers: [{ itemId: 'u', events: [{ kind: 'assigned', at: 1, by: 'lead', ...who(2) }] }] }]
const priced = T.pricedFor(elsewhere, all, 't', new Set(['2', '3']))
ok('one-proof.cost.1 one lent to another room is not charged here, and a builder with no open chat is still named', say(priced) === say({ ours: ['3'], shared: ['2'], silent: ['p:1'] }), say(priced))
const yours = T.recordYourAccept([{ id: 'r', name: 'r', goal: '', team: [1, 2, 3].map((n) => ({ agent: `p:${n}`, job: 'build' })), plan: [{ itemId: 't', needs: [] }], handovers: [{ itemId: 't', events: all }], memory: [], rule: 'ask', moves: [], createdAt: 1, rev: 0 }], 't', C(2), { into: 'main', sha: 'f'.repeat(40) }, 100)
const nobody = T.pricedFor([], [{ kind: 'assigned', at: 1, by: 'lead', agent: 't:ada' }], 't', new Set())
ok('one-proof.cost.2 a teammate whose panel was never recorded is named too', say(nobody.silent) === '["t:ada"]', say(nobody))
ok('one-proof.offer.5 your Accept is written down as yours, at the change you read', yours.ok && yours.value[0].handovers[0].events.at(-1).by === 'you' && yours.value[0].handovers[0].events.at(-1).change.content === C(2).content, say(yours))

const use = (id, name, input) => ({ id: `u${id}`, role: 'assistant', at: 0, blocks: [{ type: 'tool_use', id, name, input }] })
const res = (id, at, content = 'ok', isError = false) => ({ id: `r${id}`, role: 'user', at, blocks: [{ type: 'tool_result', toolUseId: id, content, isError }] })
const turns = {
  1: [use('0', 'Bash', { command: 'before it had this' }), res('0', 5), use('a', 'Edit', { file_path: 'x.ts', old_string: 'one', new_string: 'two\nthree' }), res('a', 12), use('b', 'Write', { file_path: 'denied.ts', content: 'no' }), res('b', 13, 'denied', true),
    use('c', 'Bash', { command: 'npm test' }), res('c', 14, 'red', true), use('d', 'Read', { file_path: 'x.ts' }), res('d', 15), use('e', 'Write', { file_path: 'other.ts', content: 'for something else' }), res('e', 35), use('f', 'Write', { file_path: 'y.ts', content: 'fixed' }), res('f', 55), use('g', 'Edit', { file_path: 'z.ts', old_string: 'a', new_string: 'b' })],
  2: [use('h', 'Bash', { command: 'click click' }), res('h', 38)]
}
const steps = T.walkOf(all, (p) => turns[p] ?? null, 100)
const told = steps.map((s) => (s.kind === 'event' ? s.event.kind : s.kind === 'edit' ? `edit ${s.path}` : `run ${s.command}`)), [, edited, tested, , clicked] = steps
ok('one-proof.walk.1 every step is in the order it happened, with each agent\'s own edits and commands before what it said at the end', say(told) === say(['assigned', 'edit x.ts', 'run npm test', 'built', 'run click click', 'found', 'edit y.ts', 'fixed', 'held', 'read']), say(told))
ok('one-proof.walk.2 a denied edit, one with no result, one made for other work and a file only opened are not shown as made', !/denied|z\.ts|other|before/.test(say(told)), '')
ok('one-proof.walk.3 an edit shows the lines it took out and put in, and a command that failed says so', say(edited.lines) === say([{ sign: '-', text: 'one' }, { sign: '+', text: 'two' }, { sign: '+', text: 'three' }]) && tested.failed === true && clicked.failed === false, say([edited, tested]))
const gone = T.walkOf(all, () => null, 100)
ok('one-proof.walk.4 a builder whose conversation was not kept says so, and a reader, who types nothing, does not', say(gone.filter((s) => s.lost).map((s) => s.event.kind)) === '["built","fixed"]' && gone.length === 6, say(gone))
const live = T.walkOf(all.slice(0, 1), (p) => turns[p] ?? null, 14), fresh = T.walkOf(all.slice(0, 1), () => [], 14)
ok('one-proof.walk.5 work still going on shows what it has done so far, and being given it when that is all there is', say(live.map((s) => s.kind)) === '["event","edit","run"]' && fresh.length === 1 && fresh[0].event.kind === 'assigned', say([live, fresh]))
ok('one-proof.walk.6 nothing recorded is no walk, and a track is still a colour', T.walkOf([], () => null, 1).length === 0 && /var\(--z-idle\)/.test(T.trackOf([])) && T.trackOf(steps).split('var(').length - 1 === steps.filter((s, i) => s.mark !== steps[i - 1]?.mark).length, T.trackOf(steps))
ok('one-proof.walk.8 it opens on the last thing that was made, or at the end when nothing was', steps[T.opensAt(steps)].path === 'y.ts' && T.opensAt(gone) === gone.length - 1, say(T.opensAt(steps)))
const pem = ['-----BEGIN RSA PRIVATE KEY-----', ...Array.from({ length: 30 }, (_, i) => `MIIsecret${i}${'A'.repeat(50)}`), '-----END RSA PRIVATE KEY-----'].join('\n'), filler = Array.from({ length: 395 }, (_, i) => `line ${i}`).join('\n')
const typed = T.walkOf(all, (p) => p === '1' ? [use('k', 'Write', { file_path: 'k.ts', content: `${filler}\n${pem}` }), res('k', 12), use('l', 'Edit', { file_path: 'l.ts', old_string: pem, new_string: 'process.env.K' }), res('l', 13), use('m', 'Bash', { command: 'cat' }), res('m', 14, `${pem}\n${'x'.repeat(5500)}`)] : null, 100)
ok('one-proof.walk.9 a key is taken out before anything is cut, whole or with its end missing, and what was added stays marked as added', !/MIIsecret/.test(say(typed.filter((s) => s.kind === 'edit').map((s) => s.lines)) + T.outputOf(typed[3].output) + T.outputOf(pem.slice(0, 200))) && say(typed[2].lines) === say([{ sign: '-', text: '[redacted private key]' }, { sign: '+', text: 'process.env.K' }]), say(typed[2]))
const split = T.editOf('apply_patch', { patch: `*** Update File: a\n ${pem.split('\n').join('\n+')}` }, '')
ok('one-proof.walk.10 nor does one that runs across the lines of a patch get through', !/MIIsecret/.test(say(split)), say(split))
const removed = [T.editOf('apply_patch', { patch: `*** Update File: a\n${pem.split('\n').map((l) => `-${l}`).join('\n')}\n+process.env.K` }, ''), T.editOf('Edit', { changes: [{ path: 'a' }] }, `--- a/a\n+++ b/a\n@@ -1 +1 @@\n${pem.split('\n').map((l) => `-${l}`).join('\n')}\n+process.env.K`)]
ok('one-proof.walk.11 a key that was taken out of a file is not shown on its way out', removed.every((r) => say(r.lines) === say([{ sign: '-', text: '[redacted private key]' }, { sign: '+', text: 'process.env.K' }])), say(removed))
const tail = T.safe(`first\n${pem.split('\n').slice(-4).join('\n')}\nlast`)
ok('one-proof.walk.12 the last lines of a key go too, and what stands around them stays', tail === 'first\n[redacted private key]\nlast', tail)
const END = '-----END RSA PRIVATE KEY-----'
const ends = pem.split('\n').slice(-4)
const tails = [ends.map((l) => `-${l}`), ends.map((l, i) => `    ${i + 40}\t${l}`), [...ends.slice(0, -1), '', ends.at(-1)], ends.map((l, i) => `${i + 40}→${l}`), ends.map((l, i) => `${i + 40} | -${l}`), ends.map((l, i) => `-\t${i + 40}\t${l}`), ends.map((l) => `> ${l}`), ends.map((l) => `${' '.repeat(12)}${l}`), ends.map((l, i) => `k.pem:${i + 6}:${l}`), ends.map((l) => `"${l}\\n",`), ends.map((l) => `\u001b[31m-${l}\u001b[m`)].map((t) => T.safe(['first words', ...t, 'last words'].join('\n')))
ok('one-proof.walk.13 nor do they behind a diff sign, a line number or an empty line', tails.every((t) => !/MIIsecret/.test(t) && /^first words\n/.test(t) && /\nlast words$/.test(t)) && T.safe(`${END} and more`) === '[redacted private key] and more', say(tails))
const slow = ['A'.repeat(30), '', '1234567', '- ', ' '.repeat(40), `${'A'.repeat(30)}\n${END}`, '\n'.repeat(4) + END, END.repeat(4), `1${' '.repeat(40)}!`].map((l) => { const t = Date.now(); T.safe(`${`${l}\n`.repeat(20000)}no key ends here\n${`${l}\n`.repeat(20000)}${END}`); return Date.now() - t }).concat((() => { const t = Date.now(); T.safe(`1${' '.repeat(200000)}!\n${END}`); return Date.now() - t })())
ok('one-proof.walk.15 a long log that ends like a key does not hold the window up', slow.every((ms) => ms < 500), say(slow))
const sql = T.editOf('Edit', { changes: [{ path: 'q.sql' }] }, '--- a/q.sql\n+++ b/q.sql\n@@ -1,2 +1,1 @@\n--- old comment\n-select 1\n+select 2')
ok('one-proof.walk.14 a comment that was taken out is not mistaken for the name of the file', say(sql.lines.map((l) => l.sign + l.text)) === say(['--- old comment', '-select 1', '+select 2']), say(sql))
const pair = T.editOf('Edit', { changes: [{ path: 'q.sql' }] }, '--- a/q.sql\n+++ b/q.sql\n@@ -1 +1 @@\n--- old\n+++ new\n')
ok('one-proof.walk.16 nor one that was replaced by another', say(pair.lines.map((l) => l.sign + l.text)) === say(['--- old', '+++ new']), say(pair))
const nine = Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, path: 'a.ts', side: 'new', line: i, quote: 'let a', body: 'please '.repeat(60), at: 1 }))
const fit = T.commentsThatFit('t', nine, 'words')
ok('one-proof.back.2 as many comments go along as the room can keep, and the rest are left unsent', fit.comments.length > 0 && fit.comments.length < 9 && fit.points.length + 7 <= T.ROOM_TEXT_MAX, say([fit.comments.length, fit.points.length]))
const patch = T.editOf('apply_patch', { patch: '*** Begin Patch\n*** Update File: a.ts\n@@\n-old\n+new\n*** End Patch' }, '')
ok('one-proof.walk.7 a patch names its file and shows its lines without the wrapping', patch.path === 'a.ts' && say(patch.lines) === say([{ sign: '-', text: 'old' }, { sign: '+', text: 'new' }]) && T.editOf('Read', { file_path: 'a' }, '') === null, say(patch))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
