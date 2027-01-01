/* Run with: npm run affected -- scripts/verify-one-answer-news.cjs
   M1233. Plain node: what the lead says without being asked. Every failure here is a line that comes back
   after it was read, or one that never comes at all. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const outfile = join(ROOT, 'out/verify/one-answer-news.cjs')
buildSync({ stdin: { contents: "export * from './src/shared/answers'\nexport * from './src/renderer/one/answers/store'\nexport * as R from './src/shared/rooms'", resolveDir: ROOT, loader: 'ts' }, outfile, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const M = require(outfile), R = M.R
const eq = require('node:util').isDeepStrictEqual, say = (x) => JSON.stringify(x)

const events = (itemId, list) => list.reduce((h, e) => { const r = R.applyEvent(h, e); if (!r.ok) throw new Error(r.reason); return r.value }, { itemId, events: [] })
const stoppedAt = (at) => [{ kind: 'assigned', agent: 't:a', at: at - 1, by: 'lead' }, { kind: 'blocked', at, why: 'The merge clashed' }]
const room = (handovers, more = {}) => ({ ...R.newRoom({ id: 'r', name: 'Shop', goal: 'g', at: 1 }).value, team: [{ agentId: 't:a', panelId: 'p' }], plan: handovers.map((h) => ({ itemId: h.itemId })), handovers, ...more })
const facts = (rooms, questions = []) => ({ now: 1000, rooms, day: () => ({ from: 0, to: 9999 }), spent: [], waiting: (r) => R.waitingFor(r, { requests: [], questions, requestsOf: () => [] }), agent: () => ({ name: 'Ada', panelId: 'p', word: 'Idle', mark: 'idle' }), task: (id) => ({ title: `Do ${id}`, line: 'l', mark: 'need', missing: [] }) })
const asks = [{ id: 'q', agentId: 't:a' }], none = new Set(), away = () => false
const one = M.waitsNow(facts([room([events('cart', stoppedAt(50))])])), n1 = M.newsFor(one, none, away)
ok('news.1 one thing is said in its own words, and opens where it is', one.length === 1 && /“Do cart” cannot go on/.test(n1.news.text) && n1.news.from.at === 'proof', say({ one, n1 }))
const two = M.waitsNow(facts([room([events('cart', stoppedAt(50)), events('till', stoppedAt(60))])])), n2 = M.newsFor(two, none, away)
ok('news.2 several are one line and a count, and all of them are told by it', n2.news.text === '2 things wait for you.' && n2.news.from === undefined && n2.news.keys.length === 2, say(n2))
ok('news.3 what was told is not told again, and the same task stopped a second time is', M.newsFor(two, new Set(n2.news.keys), away).news === undefined && M.newsFor(M.waitsNow(facts([room([events('cart', stoppedAt(90))])])), new Set(n2.news.keys), away).news !== undefined)
const looking = M.newsFor(two, none, (w) => w.itemId === 'cart')
ok('news.4 what you are looking at is told already, and only the other is said', eq(looking.seen, [...two.find((w) => w.itemId === 'cart').keys]) && /Do till/.test(looking.news.text), say(looking))
ok('news.5 a room you stopped, and an agent that has gone quiet, are not news', M.waitsNow(facts([room([events('cart', stoppedAt(50).slice(0, 1))], { stopped: 70 })])).length === 0 && M.waitsNow(facts([room([events('cart', stoppedAt(50).slice(0, 1))])])).length === 0)
ok('news.6 a room from somewhere else that nobody has looked over says nothing', M.waitsNow(facts([room([events('cart', stoppedAt(50))], { reviewed: false })])).length === 0)
const q = M.waitsNow(facts([room([])], asks))
ok('news.7 an agent that asks is news', q.length === 1 && q[0].keys[0].startsWith('asks/'), say(q))
const second = M.waitsNow(facts([room([])], [...asks, { id: 'q2', agentId: 't:a' }])), after = M.waitsNow(facts([room([])], [{ id: 'q2', agentId: 't:a' }]))
const heard = new Set(second[0].keys)
const three = M.newsFor([...second, ...one], none, away)
ok('news.15 two questions of one agent are two things, as the floor counts them', three.news.text === '3 things wait for you.', say(three))
ok('news.12 a second question of the same agent is news while the first still waits, and what is left of the two is not', M.newsFor(second, new Set(q[0].keys), away).news !== undefined && M.newsFor(second, heard, away).news === undefined && M.newsFor(after, heard, away).news === undefined, say(second))
const bare = [{ ...q[0], keys: ['asks/t:a/'] }], once = M.newsFor(q, new Set(bare[0].keys), away)
ok('news.14 an agent put away before its request had a name is not told of again when it has one', M.newsFor(bare, new Set(), away).news !== undefined && once.news === undefined && once.seen.join() === q[0].keys.join() && M.newsFor(second, new Set(once.seen), away).news !== undefined && M.newsFor(second, new Set(bare[0].keys), away).news !== undefined, say(once))
const halted = M.waitsNow(facts([room([events('cart', [stoppedAt(50)[0], { kind: 'blocked', at: 50, why: 'The merge clashed. Try again' }])], { stopped: 70 })]))
ok('news.13 in a stopped room nothing says to try again', halted.length === 1 && /Press Go on before you try again/.test(halted[0].text), say(halted))

let text = null
const door = { read: () => text, write: (t) => { text = t } }, s = M.createAnswers(door)
s.tell(['a', 'asks/t:a/']); const again = M.createAnswers(door)
ok('news.8 what was told is still told after the app opens again', eq([...again.get().told], ['a', 'asks/t:a/']), text)
let beats = 0; again.subscribe(() => { beats += 1 })
again.tell([], { forget: () => false }); const still = beats; again.tell([], { forget: (k) => k.startsWith('asks/') })
ok('news.9 nothing new writes nothing, and a question that was answered can be news again', still === 0 && beats === 1 && eq([...again.get().told], ['a']), say({ still, beats, told: again.get().told }))
again.tell(Array.from({ length: 400 }, (_, i) => `k${i}`))
ok('news.10 the list of what was told does not grow for ever', again.get().told.length === 300 && again.get().told.at(-1) === 'k399')
text = '{"kept":[],"spent":0,"told":"broken"}'
ok('news.11 a list that cannot be read is an empty one', M.createAnswers(door).get().told.length === 0)

const failed = results.filter((r) => !r.pass).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed === 0 ? 0 : 1)
