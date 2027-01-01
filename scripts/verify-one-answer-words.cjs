/* Run with: npm run affected -- scripts/verify-one-answer-words.cjs
   M1232. Plain node: the names in a sentence that are ways in, and the questions a person kept. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const eq = require('node:util').isDeepStrictEqual
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const outfile = join(ROOT, 'out/verify/one-answer-words.cjs')
buildSync({ stdin: { contents: "export * from './src/renderer/one/answers/words'\nexport * from './src/renderer/one/answers/store'", resolveDir: ROOT, loader: 'ts' }, outfile, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const M = require(outfile)

const engine = { workItems: [{ id: 'cart', title: 'Build the cart' }, { id: 'long', title: 'Build the cart page' }], teammates: [{ id: 'ann', name: 'Ann' }, { id: 'x', name: 'X' }], rooms: { get: () => [{ id: 'r', name: 'Shop', team: [{ agentId: 't:ann', panelId: 'p1' }, { agentId: 't:x', panelId: 'p2' }] }] } }
const cart = { at: 'proof', roomId: 'r', itemId: 'cart' }, long = { at: 'proof', roomId: 'r', itemId: 'long' }, ann = { at: 'screen', roomId: 'r', panelId: 'p1' }, x = { at: 'screen', roomId: 'r', panelId: 'p2' }, out = { at: 'output', outputId: 'o', command: 'npm test' }
const cut = (text, from) => { const r = M.linked(text, from, engine); return { ways: r.parts.filter((p) => p.to).map((p) => [p.text, p.to]), all: r.parts.map((p) => p.text).join(''), rest: r.rest } }

const a = cut('Ann broke “Build the cart”.', [cart, ann])
ok('answer.words.1 a name in a sentence is the way in, its quotes with it, and not a letter is lost', eq(a.ways, [['Ann', ann], ['“Build the cart”', cart]]) && a.all === 'Ann broke “Build the cart”.' && a.rest.length === 0, JSON.stringify(a))
const b = cut('“Build the cart page” and “Build the cart” wait.', [cart, long])
ok('answer.words.2 a title inside a longer one opens its own task and not the longer one', eq(b.ways, [['“Build the cart page”', long], ['“Build the cart”', cart]]), JSON.stringify(b))
const c = cut('Annual costs: X went up.', [ann, x, out])
ok('answer.words.3 a name inside another word, one letter alone and a run are shown after the sentence instead', c.ways.length === 0 && eq(c.rest, [ann, x, out]), JSON.stringify(c))

const memory = (had = null) => { let text = had; return { read: () => text, write: (t) => { text = t }, now: () => text } }
const question = { topic: 'waiting', about: { roomId: 'r' }, period: 'all', askedAt: 5 }, asked = (id) => ({ id, text: 'What is waiting for me?', at: 5, place: { level: 'room', roomId: 'r' }, roomId: 'r', kind: 'known', question })
const disk = memory(), s = M.createAnswers(disk)
s.open(asked('a')); s.keep('r'); s.keep('r'); s.paid(0.5)
const again = M.createAnswers(disk).get()
ok('answer.words.4 a question kept is there after a restart, once, with what asking cost, and nothing is open', again.kept.length === 1 && eq(again.kept[0].question, question) && again.spent === 0.5 && again.open === undefined, disk.now())
const bad = M.readStored(JSON.stringify({ kept: [{ id: 'b' }, again.kept[0], { ...again.kept[0], question: { topic: 'nonsense' } }, { id: 'j', roomId: 'r', text: 't', at: 1, judged: { at: 1, say: [{ text: 'x', cards: ['c'], from: [] }] } }], spent: -3 }))
ok('answer.words.5 a stored one that cannot be read costs only itself', bad.kept.length === 1 && bad.kept[0].id === 'a' && bad.spent === 0 && M.readStored('{').kept.length === 0, JSON.stringify(bad))
const j = M.createAnswers(memory()), wait = (id) => ({ id, text: 'q', at: 1, place: { level: 'floor' }, kind: 'judge', state: 'asking' })
j.open(wait('1')); j.open(wait('2')); j.answered('1', { state: 'refused', reason: 'late' })
const kept2 = j.get().open; j.keep('r')
const from = (f) => ({ id: 'j', roomId: 'r', text: 't', at: 1, judged: { at: 1, say: [{ text: 'x', cards: ['c'], from: [f] }] } }), reads = (f) => M.readStored(JSON.stringify({ kept: [from(f)] })).kept.length
const cut2 = memory(), w = M.createAnswers(cut2); w.open(wait('p')); w.answered('p', { state: 'said', judged: from({ at: 'output', roomId: 'r', itemId: 'i', outputId: 'o', command: 'npm test --token hunter22' }).judged }); w.keep('r')
ok('answer.words.9 a kept source with a piece missing costs itself, and no command is written whole', eq([{ at: 'output' }, { at: 'output', outputId: 'o', command: {} }, { at: 'proof' }, { at: 'constructor' }, { at: 'floor' }].map(reads), [0, 0, 0, 0, 1]) && /npm test/.test(cut2.now()) && !/hunter22/.test(cut2.now()), cut2.now())
ok('answer.words.6 an answer that comes late never replaces the question asked since, and one still being thought about is not kept', kept2.id === '2' && kept2.state === 'asking' && j.get().kept.length === 0, JSON.stringify(j.get()))
const f = M.createAnswers({ read: () => null, write: () => { throw new Error('full') } }); f.open(asked('z')); f.keep('r')
ok('answer.words.7 a full disk does not take the answer off the screen', f.get().kept.length === 1)
for (let i = 0; i < M.KEPT_MAX + 5; i++) { s.open(asked(`n${i}`)); s.keep('r') }
ok('answer.words.8 the oldest kept goes when there are too many', s.get().kept.length === M.KEPT_MAX && s.get().kept.at(-1).id === `n${M.KEPT_MAX + 4}`)

const failed = results.filter((r) => !r.pass).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed === 0 ? 0 : 1)
