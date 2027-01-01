'use strict'
/* Run with: node scripts/verify-one-feel.cjs
   M1281. What counts as something happening, and how much is made of it.
   What goes wrong silently: last night played again when the app opens, ten sounds for ten agents, a bell for a
   question a rule answered a moment later, a sound that nobody turned on. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-feel.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/renderer/one/feel/moments'
    export * from './src/renderer/one/feel/notes'
    export { talkOf } from './src/renderer/one/room/view'
    export { SETTINGS, ONE_ZOOM_CATEGORY } from './src/shared/settings-schema'
    export { SETTINGS_PANES } from './src/renderer/settings/panes'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', loader: { '.css': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const say = (x) => JSON.stringify(x)
const T = 1_000_000, change = { base: 'b', head: 'h', tree: 't' }
const room = (events, over = {}) => ({ id: 'r1', name: 'Payments', goal: '', team: [], plan: [], memory: [], rule: 'ask', createdAt: 0, rev: 1, moves: [], handovers: events === null ? [] : [{ itemId: 'w1', events }], ...over })
const kinds = (ms) => ms.map((m) => m.kind).join(' ')
const given = (agent, at = T) => ({ kind: 'assigned', at, agent, by: 'lead' })
const built = { kind: 'built', at: T, agent: 'p:ada', change }
const found = { kind: 'found', at: T, agent: 'p:kit', change, findings: ['x'] }

{
  const all = [given('p:ada'), built, given('p:kit'), found, given('p:ada'), { ...built, kind: 'fixed' }]
  const first = M.momentsBetween(null, [room(all)], T), newRoom = M.momentsBetween([], [room(all)], T)
  const steps = all.map((_, i) => M.momentsBetween([room(all.slice(0, i))], [room(all.slice(0, i + 1))], T)[0])
  ok('one.feel.first.1 nothing is news on a first look, at the rooms or at one of them', first.length === 0 && newRoom.length === 0, say({ first, newRoom }))
  ok('one.feel.record.1 each step of the record is heard as what it was, and handed-over work knows where it came from',
    kinds(steps.filter(Boolean)) === 'handed handed broken handed fixed' && steps[0].from === undefined && steps[2].from === 'p:ada' && steps[2].work === 'check' && steps[4].from === 'p:kit' && steps[4].work === 'build', say(steps))
}
{
  const old = [given('p:ada')]
  const late = M.momentsBetween([room(old)], [room([...old, { ...found, at: T - 60_000 }])], T)
  const other = M.momentsBetween([room([given('p:ada', 5)])], [room([given('p:kit', 6), found])], T)
  const shorter = M.momentsBetween([room([...old, built, found])], [room(old)], T)
  const takenBack = M.momentsBetween([room(old)], [room([...old, found, { kind: 'undone', at: T, by: 'you' }])], T)
  ok('one.feel.record.2 what is a minute old, another record under the same name, a step taken back: none of it is played', late.length + other.length + shorter.length + takenBack.length === 0, say({ late, other, shorter, takenBack }))
  const same = M.momentsBetween([room(old)], [room([...old, given('p:ada')])], T), back = [...old, built, { kind: 'sent-back', at: T, by: 'you', reasons: ['x'] }]
  const anew = M.momentsBetween([room(back)], [room([...back, given('p:kit')])], T)
  ok('one.feel.record.8 given back to the one who had it nothing travels, and after it was sent back it comes from the lead', same.length === 0 && anew.length === 1 && anew[0].from === undefined, say({ same, anew }))
  const again = M.momentsBetween([room(old)], [room([...old, found, { kind: 'undone', at: T, by: 'you' }, given('p:kit')])], T)
  ok('one.feel.record.5 what is done after a step was taken back is still heard, in the same reading', kinds(again) === 'handed' && again[0].agent === 'p:kit', say(again))
}
{
  const merged = { into: 'main', sha: 's', at: T }
  const ends = (e) => M.momentsBetween([room([])], [room([e])], T)[0]
  const night = ends({ kind: 'accepted', at: T, by: 'outside', merged: { ...merged, at: T - 25 * 3_600_000 } })
  const soon = ends({ kind: 'accepted', at: T, by: 'outside', merged: { ...merged, at: T - 70_000 } })
  ok('one.feel.record.6 a merge made while the app was closed is not news when it is written down in the morning, and one the room waited a minute to write is', night === undefined && soon?.kind === 'accepted', say({ night, soon }))
  const clean = ends({ kind: 'read', at: T, agent: 'p:b', change, clean: true, said: '' }), not = ends({ kind: 'read', at: T, agent: 'p:b', change, clean: false, said: '' }), yes = ends({ kind: 'accepted', at: T, by: 'rule', rule: 'go', risk: 'low', change, merged })
  ok('one.feel.record.3 a clean read is good, one that is not is a break, and accepting says who did', clean.kind === 'read' && not.kind === 'broken' && yes.kind === 'accepted' && /rule/.test(M.wordsOf(yes, undefined, 'x')), say({ clean, not, yes }))
}
{
  const seat = (over = {}) => ({ at: 0, value: { agentId: 't:kit', ...over } })
  const move = (kind, seq, changes) => ({ id: `m${seq}`, kind, by: 'lead', at: T, seq, changes })
  const lend = move('lend', 2, [{ roomId: 'r1', part: 'team', key: 't:kit', before: seat(), after: seat({ lentTo: 'r2' }) }, { roomId: 'r2', part: 'team', key: 't:kit', after: seat({ lentFrom: 'r1' }) }])
  const was = [room(null), room(null, { id: 'r2' })]
  const hired = M.momentsBetween(was, [room(null, { moves: [move('hire', 1, [{ roomId: 'r1', part: 'team', key: 't:kit', after: seat() }])] }), was[1]], T)
  const undone = M.momentsBetween(was, [room(null, { moves: [{ ...move('hire', 1, [{ roomId: 'r1', part: 'team', key: 't:kit', after: seat() }]), undone: { at: T, by: 'you' } }] }), was[1]], T)
  const one = move('hire', 1, [{ roomId: 'r1', part: 'team', key: 't:kit', after: seat() }]), known = M.momentsBetween([room(null, { moves: [one] })], [room(null, { rev: 2, moves: [one] })], T)
  ok('one.feel.record.7 a hire that was taken back, or was in the last reading, is not played', undone.length + known.length === 0, say({ undone, known }))
  const lent = M.momentsBetween(was, [room(null, { moves: [lend] }), room(null, { id: 'r2', moves: [lend] })], T)
  ok('one.feel.record.4 an agent is hired once, and lending one is one thing though two rooms write it down', kinds(hired) === 'hired' && lent.length === 1 && lent[0].kind === 'lent' && lent[0].toRoom === 'r2' && M.gestureOf(lent).glances.length === 1 && M.wordsOf(lent[0], 'Kit', undefined, 'Search') === 'Kit was lent to Search', say({ hired, lent }))
}
{
  const ask = [{ key: 'q 1', roomId: 'r1', agent: 'p:ada' }]
  const open = M.hearNeeds(null, ask, 0), after = M.hearNeeds(open.needs, ask, 60_000)
  const quiet = M.hearNeeds(null, [], 0).needs, came = M.hearNeeds(quiet, ask, 10_000), soon = M.hearNeeds(came.needs, ask, 10_400), due = M.hearNeeds(soon.needs, ask, 11_300), again = M.hearNeeds(due.needs, ask, 20_000)
  const ask0 = (agentId) => ({ kind: 'request', agentId, requestId: '0' })
  const two = M.needing('r1', [ask0('p:ada'), ask0('p:kit'), { ...ask0('p:ada'), kind: 'question', questionId: '0' }])
  ok('one.feel.needs.2 two agents that number their questions alike are both told', new Set(two.map((n) => n.key)).size === 3, say(two))
  const ruled = M.hearNeeds(came.needs, [], 10_500)
  ok('one.feel.needs.1 it is told once, after a moment in which a rule may answer, and never for what waited when the app opened',
    open.moments.length + after.moments.length === 0 && came.moments.length === 0 && came.next === 11_200 && soon.moments.length === 0 && kinds(due.moments) === 'needs-you' && again.moments.length === 0 && ruled.moments.length === 0, say({ open: open.moments, after: after.moments, came, soon: soon.next, due: due.moments, again: again.moments }))
}
{
  const chat = (over) => ({ status: 'idle', ...over }), seat = (c) => [{ roomId: 'r1', agent: 'p:ada', chat: c }]
  const after = (...chats) => { let up = new Map(), said = []; for (const c of chats) { const r = M.hearFailures(up, seat(c), T); up = r.up; said = r.moments } return kinds(said) }
  const crash = chat({ status: 'exited', exitCode: 1 })
  ok('one.feel.failed.1 a program that ends badly is told once, and one that was down or not read yet when it was first looked at is not', after(chat(), crash) === 'failed' && after(chat(), crash, crash) === '' && after(crash) === '' && after(null, crash) === '')
  ok('one.feel.failed.2 stopped by a person or a limit is not a failure, and red is not shown for it', [143, 130, 0, null, undefined].every((exitCode) => after(chat(), chat({ status: 'exited', exitCode })) === '') && after(chat(), { ...crash, withYou: { state: 'yours' } }) === '' && after(chat(), chat({ status: 'exited', exitCode: 137 })) === 'failed' && after(chat(), chat({ status: 'exited', exitCode: null, exitSignal: 'SIGSEGV' })) === 'failed' && after(chat(), chat({ status: 'exited', exitCode: null, exitSignal: 'SIGTERM' })) === '')
  ok('one.feel.failed.4 a new turn is under way: the error of the one before it is not told again', after(chat({ status: 'streaming' }), chat({ status: 'streaming', lastTurn: { kind: 'error', at: T } })) === '')
  const wrong = (at) => chat({ lastTurn: { kind: 'error', at } })
  ok('one.feel.failed.3 a turn that ends in an error is a failure though the program lives, unless it is an old one read back', after(chat({ status: 'streaming' }), wrong(T)) === 'failed' && after(chat(), wrong(T - 60_000)) === '')
}
{
  const many = Array.from({ length: 30 }, (_, i) => ({ kind: ['handed', 'read', 'broken', 'fixed', 'needs-you'][i % 5], roomId: `r${i % 6}`, itemId: `w${i}`, agent: `p:${i}`, at: T + i }))
  const g = M.gestureOf(many)
  ok('one.feel.many.1 thirty at once are one gesture: what needs you leads it, one word a room, three rooms, three journeys', g.main.kind === 'needs-you' && g.glances.length === 3 && new Set(g.glances.map((x) => x.moment.roomId)).size === 3 && g.trips.length === 3 && g.glances.every((x) => x.more >= 1), say(g))
  const one = M.gestureOf([{ kind: 'read', roomId: 'r', itemId: 'w', agent: 'a', at: T }, { kind: 'needs-you', roomId: 'r', itemId: 'w', at: T }])
  ok('one.feel.many.2 two things about one piece of work are not said to be two pieces', one.glances.length === 1 && one.glances[0].more === 0, say(one))
}
{
  const every = M.RANK, reds = every.filter((k) => M.TONE[k] === 'fail')
  const words = every.map((k) => M.wordsOf({ kind: k, roomId: 'r', at: T, ...(k === 'failed' ? {} : { itemId: 'w' }) }, 'Ada', 'Export'))
  ok('one.feel.words.1 every kind has a colour and its own words, and red is only what broke or stopped', every.length === Object.keys(M.TONE).length && new Set(words).size === words.length && reds.join() === 'failed,broken' && words.every((w) => !w.includes('—')), say({ words, reds }))
}
{
  const at = (kind, when, focused, since) => M.heard(kind, when, focused, since)?.after === 0
  ok('one.feel.sound.1 off is silent, in the background means only behind another window, and quiet news keeps its distance', !at('needs-you', 'off', false, 1e9) && !at('needs-you', 'behind', true, 1e9) && at('needs-you', 'behind', false, 1e9) && at('read', 'on', true, 1e9) && !at('read', 'on', true, 3000) && at('needs-you', 'on', true, 3000) && !at('needs-you', 'on', true, 300) && !at('handed', 'on', true, 1e9))
  const late = M.heard('needs-you', 'on', true, 300)
  ok('one.feel.sound.3 what needs you is told once, so on the heels of another sound it waits and is not left out', late !== null && late.after === 600 && M.heard('read', 'on', true, 300) === null, say(late))
  const longest = Math.max(...Object.values(M.NOTES).flat().map((n) => n.after + n.soft + n.rings)), loudest = Math.max(...Object.values(M.NOTES).map((ns) => ns.reduce((s, n) => s + n.loud, 0))) * M.LOUDNESS
  ok('one.feel.sound.2 every sound is short and quiet', longest < 1.3 && loudest < 0.2, say({ longest, loudest }))
}
{
  const mine = M.SETTINGS.filter((s) => s.category === M.ONE_ZOOM_CATEGORY)
  ok('one.feel.settings.1 light is on, sound is off until it is turned on, and the current app shows neither', mine.find((s) => s.id === 'one.light')?.default === true && mine.find((s) => s.id === 'one.sound')?.default === 'off' && M.SETTINGS_PANES.every((p) => !p.categories.includes(M.ONE_ZOOM_CATEGORY)), say(mine.map((s) => [s.id, s.default])))
}
{
  // M1283. Where an accepted proof lands: the line about THIS accept, in the room's own list, and no other line of yours.
  const merged = { into: 'main', sha: 's', at: T + 5 }, yes = (by) => ({ kind: 'accepted', at: T + 5, by, merged, ...(by === 'rule' ? { rule: 'go-ahead' } : {}) })
  const asked = { kind: 'sent-back', at: T + 1, by: 'you', words: 'Make the button bigger' }, mine = [given('p:ada'), asked, built]
  const later = { itemId: 'w2', events: [given('p:kit'), { ...asked, at: T + 9, words: 'Not this one' }] }
  const look = (events, more = []) => { const r = room(events); r.handovers.push(...more); const lines = M.talkOf(r); return lines[M.acceptedLine(r, 'w1', lines)]?.text ?? null }
  const at = { you: look([...mine, yes('you')]), newer: look([...mine, yes('you')], [later]), rule: look([...mine, yes('rule')]), outside: look([...mine, yes('outside')]), undone: look([...mine, yes('you'), { kind: 'undone', at: T + 6, by: 'you' }]) }
  ok('one.feel.home.1 accepted work lands on the line that says so, and where the room has none it does not take another line of yours', at.you === 'Accepted. It is in main.' && at.newer === at.you && at.rule === null && at.outside === null && at.undone === null, say(at))
}
{
  const px = (file, at) => Number(at.exec(require('node:fs').readFileSync(join(ROOT, 'src/renderer/one', file), 'utf8'))?.[1])
  const floor = px('OneZoom.tsx', /const CLEAR = \{[^}]*?bottom: (\d+)/), feel = px('feel/stage.ts', /const PROMPT_PX = (\d+)/)
  ok('one.feel.home.2 a full floor that does not scroll is known ahead: both keep the same clear at the bottom', floor > 0 && floor === feel, say({ floor, feel }))
}
const bad = results.filter((r) => !r.pass)
console.log(`${results.length - bad.length} of ${results.length} checks passed`)
if (bad.length > 0) process.exitCode = 1
