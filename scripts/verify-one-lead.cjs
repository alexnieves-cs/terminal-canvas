/* Run with: node scripts/verify-one-lead.cjs
   M1130. The lead's judgment: what counts as a check, a goal read into a plan,
   a plan into a staffed room, and what the lead does as the work goes on.

   Plain node. What these guard is SILENT in a running app: a task whose check
   passes whatever the work is like, a room where nobody may read what was
   built, a lead that does again what a person took back, two moves that undo
   each other for ever. The walk at the end runs whole rooms to the end with
   random luck; a failure prints its seed. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { mkdtempSync, writeFileSync, mkdirSync } = require('node:fs')
const { tmpdir, homedir } = require('node:os')
const eq = require('node:util').isDeepStrictEqual
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-lead.cjs')
buildSync({
  stdin: { contents: "export * from './src/shared/lead'\nexport * as R from './src/shared/rooms'\nexport * as P from './src/main/lead-planner'\nexport { TEAMMATES_MAX } from './src/shared/teammates'\nexport { upsertWorkItem } from './src/shared/work-items'", resolveDir: ROOT, loader: 'ts' },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron']
})
const M = require(out)
const R = M.R

const tests = []
/* TC_SEEDS=2000 TC_SEED=1 walks further by hand; the suite stays short. */
const SEEDS = Number(process.env.TC_SEEDS ?? 150), FROM = Number(process.env.TC_SEED ?? 1)
const check = (id, test) => tests.push({ id, test })
const NONE = { always: [], more: [], notes: [], scripts: {} }
const CHECKS = { always: ['npm test'], more: ['npm run lint'], notes: [], scripts: {} }
const rnd = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const pick = (r, xs) => xs[Math.floor(r() * xs.length)]

/* ── Checks ──────────────────────────────────────────────────────────────── */

check('lead.check.1 a command that says the same whatever the work is like is not a check', () => {
  const s = { test: 'echo "Error: no test specified" && exit 1', a: 'true', b: 'npm run a', loop: 'npm run loop', good: 'jest', quiet: 'jest || true', w: 'jest --watch', said: 'jest || echo failed' }
  const nothing = ['npm test', 'npm run b', 'npm run quiet', 'npm run w', 'true', 'exit 0', ':', 'echo ok', "echo 'a && jest'", 'jest || true', 'jest; exit 0', 'jest || :', 'vitest --watch', 'jest --watchAll', 'npm run loop',
    'npm run said', 'jest; echo done', '(jest || true)', 'jest && (lint || echo no)  ; true', 'jest | cat', 'jest | tee log', 'npm -s test', 'npm t', 'CI=1 npm run -s a', 'tsc -w', 'jest || exit 0', 'jest &', 'false', 'true # ok', '(true)', 'jest || npm run a', 'npm run --silent a']
  const real = ['npm run good', 'jest', 'jest --watch=false', 'jest --watchAll=false', 'npm run missing', 'cargo test', 'echo start && jest', 'npm run good && true', 'set -e; jest; echo done', '(cd app && jest)', 'jest | tap-spec', 'jest 2>&1', 'jest -w 4', 'CI=1 npm run good', 'npm -w app test', 'vitest', 'false || jest', 'jest "$(cat x)"', 'echo a; jest', 'jest || exit', 'jest; exit', 'jest # all', 'printf x | diff - g',
    // Shell that decides for itself is not read, so it is not refused; nor is another package's script of the same name.
    'jest || { echo bad; exit 1; }', 'npm test; exit $?', 'if ! jest; then echo bad; exit 1; fi', 'jest; code=$?; docker compose down; exit $code', 'jest || exit 1; echo done', 'set -o pipefail; jest | tee log', 'grep -rq x src && exit 1 || exit 0', 'exit 0; jest', 'pnpm -r test', 'pnpm --filter=web test', 'cd server && npm test', 'npm test --workspaces', 'yarn workspace a test', 'bun test']
  const wrong = [...nothing.filter((c) => !M.provesNothing(c, s)), ...real.filter((c) => M.provesNothing(c, s))]
  return wrong.length === 0 || wrong
})
check('lead.check.2 the repository\'s own checks: every declared one that shows something, and a list to add from', () => {
  const s = { test: 'jest', lint: 'eslint .', 'lint:fix': 'eslint --fix .', 'test:watch': 'jest --watch', 'test:unit': 'jest unit', deploy: 'x', dev: 'vite', build: 'tsc', 'verify:none': 'true', postinstall: 'x' }
  const r = M.repoChecks(['npm test', 'npm test', ' npm run lint ', 'true', 'git push --force'], s, (n) => `npm run ${n}`)
  return eq([r.always, r.more, r.notes.length], [['npm test', 'npm run lint'], ['npm run test', 'npm run build', 'npm run test:unit'], 2]) || r
})
check('lead.check.4 a check whose script pushes, publishes or deploys is neither used nor offered, and clearing its own folder is fine', () => {
  const s = { test: 'jest && git push --force', 'build:npm': 'vite build && npm publish', 'build:all': 'npm run build:npm', 'check:a': 'eslint .', 'postcheck:a': 'docker push x', build: 'rm -rf dist && tsc', lint: 'eslint publish', loop: 'npm run loop' }
  const r = M.repoChecks(['npm test'], s, (n) => `npm run ${n}`)
  return eq([r.always, r.more], [[], ['npm run build', 'npm run lint']]) && /publish/.test(M.typedCheckProblem('npm run build:all', s) ?? '') || r
})
check('lead.check.3 a typed check is refused in a sentence when it is empty, dangerous or shows nothing', () =>
  ['', 'rm -rf / && npm test', 'true', 'a\nb'].every((c) => /\w/.test(M.typedCheckProblem(c, {}) ?? '')) && M.typedCheckProblem('make test', {}) === null)

/* ── A plan ──────────────────────────────────────────────────────────────── */

const T = (id, more = {}) => ({ id, title: `Do ${id}`, detail: `How to do ${id}`, done: `${id} is done`, after: [], checks: [], ...more })
const plan = (tasks, checks = CHECKS) => M.readPlan({ why: 'Because', tasks }, checks)

check('lead.check.5 a check that edits what it judges is not used, one that is not there is refused, and a saved one left out is said', () => {
  const s = { lint: 'eslint . --fix', test: 'jest', typecheck: 'tsc --noEmit || echo types', format: 'prettier --check .' }
  const r = M.repoChecks(['rm -rf dist && npm test', 'npm run lint', 'npm test', 'npm run typecheck'], s, (n) => `npm run ${n}`)
  const p = plan([T('a')], r)
  return eq([r.always, r.more], [['npm test'], ['npm run test']]) && r.notes.length === 3 && eq(p.plan.notes, r.notes) && /push, publish/.test(M.typedCheckProblem('npm test -- -r x', { test: 'jest && git push' }) ?? '') && ['npm run rel -- -w x', 'time npm run rel', '{ npm run rel; }', 'run-s lint rel', 'cargo fmt && cargo test'].every((c) => M.checkProblem(c, { rel: 'npm publish', lint: 'eslint .' }) !== null) && ['git stash push && jest', 'cargo fmt --check && cargo test', 'black --check . && pytest', 'run-s lint jest'].every((c) => M.checkProblem(c, { lint: 'eslint .' }) === null) && ['npm run lint -- fix', 'pnpm --filter docs test', 'pnpm exec prettier --check . && jest', 'pytest tests/black'].every((c) => M.checkProblem(c, { fix: 'eslint --fix .', docs: 'vercel deploy', prettier: 'prettier --write .', lint: 'eslint .', test: 'jest' }) === null) && ['run-p lint:*', 'go fmt ./... && go test ./...'].every((c) => M.checkProblem(c, { 'lint:fix': 'eslint --fix .' }) !== null) && M.provesNothing('npm run noop -- -r x', { noop: 'true' }) && M.provesNothing('cd app && jest --watch') && /no script called/.test(M.typedCheckProblem('npm run nope', s) ?? '') && M.typedCheckProblem('npm run nope', {}) === null && M.typedCheckProblem('eslint . --fix-dry-run', s) === null || [r, p]
})
check('lead.check.6 a monorepo\'s own tests are its checks, and a script written to be slow to read is not', () => {
  const run = (n) => `pnpm ${n}`
  const mono = ['pnpm -r test', 'cd server && npm test'].map((test) => M.repoChecks(['pnpm test'], { test }, run).always)
  const at = Date.now()
  M.repoChecks(['npm test'], { test: 'npm test;'.repeat(400), 'test:a': 'npm '.repeat(40000), ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`check:${i}`, `npm run check:${i + 1};`.repeat(40)])) }, run)
  const many = (n, body) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`check:c${i}`, `npm run check:c${i + 1}; ${body}`]))
  const deep = M.repoChecks(['npm test'], { test: 'npm run check:c0', ...many(5000, 'x') }, run)
  for (const word of ['1=1 ', '1.5s ', 'A=1 ', 'timeout 1=1 ']) M.checkProblem('npm run ci', { ci: word.repeat(900) + 'jest' })
  M.repoChecks(['npm test'], { test: 'npm run check:c0', ...many(240, 'npm '.repeat(950)) }, run)
  const ms = Date.now() - at
  if (!/too long to read/.test(deep.notes[0])) return deep
  return eq(mono, [['pnpm test'], ['pnpm test']]) && ms < 2500 && ['yarn run jest', 'bun run check.ts', 'bun test'].every((c) => M.typedCheckProblem(c, { build: 'tsc' }) === null) || [mono, ms]
})
check('lead.plan.1 every task runs the repository\'s checks, may add from the list, and an invented one is left out and said', () => {
  const r = plan([T('a', { checks: ['npm run lint', 'npm test', 'echo fine'] }), T('b')])
  return r.kind === 'plan' && eq(r.plan.tasks.map((t) => t.checks), [['npm test', 'npm run lint'], ['npm test']]) && r.plan.notes.length === 1 && /Do a/.test(r.plan.notes[0]) || r
})
check('lead.plan.9 a task is small only when the planner says so, never from its words', () => {
  const p = M.readPlan({ why: 'w', tasks: [true, 'yes', undefined].map((small, i) => ({ id: `t${i}`, title: `Fix word ${i}`, detail: 'x', done: '', after: [], checks: [], small })) }, { always: ['npm test'], more: [], notes: [], scripts: {} }).plan
  const w = M.planFromWords('Fix a word', { always: ['npm test'], more: [], notes: [], scripts: {} })
  // Reworded by a person, it is their task and not the one the planner judged.
  return p.tasks.map((t) => t.small === true).join() === 'true,false,false' && !('small' in M.reworded(p.tasks[0])) && M.reworded(p.tasks[0]).title === p.tasks[0].title && !('small' in p.tasks[1]) && !JSON.stringify(w).includes('small') || [p, w]
})
check('lead.plan.2 tasks come after what they wait for, a ring is broken and said, and ids that clash are kept apart', () => {
  const a = plan([T('b', { after: ['a', 'nobody', 'b'] }), T('a')])
  const ring = plan([T('x', { after: ['y'] }), T('y', { after: ['x'] })])
  const twin = plan([T('same'), T('same'), T('z', { after: ['same'] })])
  return eq(a.plan.tasks.map((t) => [t.id, t.after]), [['a', []], ['b', ['a']]]) && a.plan.notes.length === 1 && /Do b.*not in the plan/.test(a.plan.notes[0]) &&
    eq(ring.plan.tasks.map((t) => [t.id, t.after]), [['x', []], ['y', ['x']]]) && ring.plan.notes.length === 1 &&
    eq(twin.plan.tasks.map((t) => [t.id, t.after]), [['same', []], ['same-2', []], ['z', ['same']]]) || [a, ring, twin]
})
check('lead.plan.6 only the ring gives way: what waits for it still waits, and the note names the wait that went', () => {
  const r = plan([T('c', { after: ['x'] }), T('x', { after: ['y'] }), T('y', { after: ['x'] })])
  return eq(r.plan.tasks.map((t) => [t.id, t.after]), [['x', []], ['c', ['x']], ['y', ['x']]]) && eq(r.plan.notes, ['“Do x” and “Do y” ended up waiting for each other, so “Do x” no longer waits for it.']) || r
})
check('lead.plan.7 words that were cut are said to be, and the width is what can really go at once', () => {
  const r = plan([T('a', { detail: 'x'.repeat(2001) }), T('d'), T('b', { after: ['a'] }), T('c', { after: ['a'] })])
  return r.plan.notes.length === 1 && /cut/.test(r.plan.notes[0]) && M.widthOf(r.plan.tasks) === 3 && M.widthOf(plan([T('a'), T('b', { after: ['a'] }), T('c', { after: ['b'] })]).plan.tasks) === 1 || r
})
check('lead.plan.8 a wait is found by the id, by how it reads, or by the title', () => {
  const r = plan([{ ...T('Cart API'), title: 'Build the cart' }, T('b', { after: ['cart-api'] }), T('c', { after: ['Build the cart'] })])
  const long = plan([{ ...T('one'), title: 'Update the settings screen layout' }, { ...T('two'), title: 'Update the settings screen tests' }, T('c', { after: ['Update the settings screen tests'] })])
  return eq(r.plan.tasks.map((t) => t.after), [[], ['cart-api'], ['cart-api']]) && r.plan.notes.length === 0 && eq(long.plan.tasks[2].after, ['two']) || [r, long]
})
check('lead.words.2 a list of conditions is one task, what is under a line stays with it, and the reason is clean', () => {
  const one = M.planFromWords('Add login\n- must use OAuth\n- never store passwords', CHECKS, '\u001b[31mno\u202e login\u001b[0m\nnow')
  const two = M.planFromWords('- a cart\n  - with a total\n- a till', CHECKS, 'x')
  const deep = M.planFromWords('  - a cart\n  - a till', CHECKS, 'x')
  return deep.plan.tasks.length === 2 && one.plan.tasks.length === 1 && one.plan.notes[0].endsWith('because no login now.') && eq(two.plan.tasks.map((t) => t.title), ['A cart', 'A till']) && /with a total/.test(two.plan.tasks[0].detail) || [one, two]
})
check('lead.plan.3 too many tasks are cut and said, and nothing waits for one that went', () => {
  const r = plan(Array.from({ length: 9 }, (_, i) => T(`t${i}`, { after: i === 0 ? ['t8'] : [] })))
  const ids = new Set(r.plan.tasks.map((t) => t.id))
  return r.plan.tasks.length === M.LEAD_TASKS_MAX && r.plan.tasks.every((t) => t.after.every((x) => ids.has(x))) && r.plan.notes.some((n) => /9 tasks/.test(n)) || r
})
check('lead.plan.4 an answer that is not a plan is refused by name, and what it cost is kept', () => {
  const say = (o) => M.parseLeadReply(typeof o === 'string' ? o : JSON.stringify(o), CHECKS)
  const bad = [say(''), say('hello'), say('[]'), say('null'), say({ type: 'result' }), say({ type: 'result', structured_output: { tasks: [] } }), say({ type: 'result', structured_output: { tasks: [null, 4, {}] } })]
  const auth = say({ type: 'result', is_error: true, result: 'Not signed in', total_cost_usd: 0.1 })
  const good = say({ type: 'result', total_cost_usd: 0.25, structured_output: { why: 'w', tasks: [T('a')] } })
  return bad.every((r) => r.kind === 'refused' && r.reason !== '') && /Not signed in/.test(auth.reason) && auth.costUsd === 0.1 && good.plan.costUsd === 0.25 || [bad, auth, good]
})
check('lead.plan.5 what a person reads has no hidden characters in it', () => {
  const r = plan([T('a', { title: 'do\u202e it\u200b\nnow', detail: 'x\u0007y' })])
  return r.plan.tasks[0].title === 'Do it now' && r.plan.tasks[0].detail === 'xy' || r
})
check('lead.words.1 with no planner: only a written list is split, in order, and the sentence says why', () => {
  const one = M.planFromWords('Search and replace in files. It must keep case.', CHECKS, 'there is no planner')
  const list = M.planFromWords('For the shop:\n- a cart\n- a till\n2. a receipt', CHECKS, 'there is no planner')
  return one.plan.tasks.length === 1 && one.plan.tasks[0].detail.includes('keep case') && one.plan.from === 'words' && /there is no planner/.test(one.plan.notes[0]) &&
    eq(list.plan.tasks.map((t) => [t.title, t.after.length]), [['A cart', 0], ['A till', 1], ['A receipt', 1]]) && M.planFromWords('  ', CHECKS, 'x').kind === 'refused' || [one, list]
})

/* ── Opening a room ──────────────────────────────────────────────────────── */

const newRoom = (id, more = {}) => ({ ...R.newRoom({ id, name: `Room ${id}`, goal: 'Make it good', at: 1 }).value, ...more })
const HAND = (teammateId, here = true) => ({ teammateId, name: teammateId, here })
const open = (rooms, p, more = {}) => M.openRoom(rooms, p.plan, { roomId: 'r', draftId: 'd1', folder: '/repo', roster: [], limit: 0, ...more })
const bare = (rooms) => rooms.map(({ moves: _m, rev: _r, ...r }) => r)

check('lead.open.1 a plan becomes a room of at least three with every task in it, and undoing every move leaves it as it was', () => {
  const rooms = [newRoom('r')]
  const p = plan([T('a'), T('b', { after: ['a'] })])
  const o = open(rooms, p)
  const made = M.makeLeadMoves(rooms, o.value.moves, 5)
  let back = made.value
  for (const m of [...o.value.moves].reverse()) { const r = R.undoMove(back, m.id, { at: 9, by: 'you' }); if (!r.ok) return r; back = r.value }
  const items = o.value.tasks.reduce((xs, t) => M.upsertWorkItem(xs, { ...t, state: 'queued' }, 1), [])
  return made.ok && made.value[0].team.length === 3 && eq(made.value[0].plan.map((w) => w.itemId), o.value.tasks.map((t) => t.id)) && eq(made.value[0].plan[1].after, ['d1-a']) &&
    o.value.teammates.every((t) => eq(t.places, ['/repo']) && t.services.length === 0 && !t.scheduling) && made.value[0].moves.every((m) => m.why && m.by === 'lead') &&
    // A criterion is a person's to confirm, and the rule waits for it: made by the lead, no room would ever accept its work.
    o.value.tasks.every((t) => t.description.includes('Make it good') && /It is done when: \w+ is done/.test(t.description) && t.criteria === undefined) && items.length === 2 && items[0].checks[0] === 'npm test' &&
    eq(bare(back), bare(rooms)) && !M.makeLeadMoves(made.value, o.value.moves, 6).ok || [o, made]
})
check('lead.open.2 it uses teammates who are free and may work here, and makes only the rest', () => {
  const rooms = [newRoom('r'), newRoom('q', { team: [{ agentId: 't:taken' }] })]
  const o = open(rooms, plan([T('a')]), { roster: [HAND('taken'), HAND('far', false), HAND('mine')] })
  return o.value.teammates.length === 2 && o.value.moves.filter((m) => m.act.kind === 'hire').map((m) => m.act.agentId).includes('t:mine') && !JSON.stringify(o.value.moves).includes('t:far') && M.makeLeadMoves(rooms, o.value.moves, 1).ok || o
})
check('lead.open.3 the team grows with what can go at once and stops at the limit in Settings, three at least', () => {
  const wide = plan([T('a'), T('b'), T('c'), T('d'), T('e'), T('f')]).plan, thin = plan([T('a'), T('b', { after: ['a'] })]).plan
  const few = open([newRoom('r')], { plan: wide }, { limit: 2 })
  return eq([M.teamSizeFor(wide, 0), M.teamSizeFor(wide, 4), M.teamSizeFor(wide, 1), M.teamSizeFor(thin, 0), M.teamSizeFor(wide, 32)], [6, 4, 3, 3, 7]) && few.value.notes.length === 1 || few
})
check('lead.open.4 a task with no check opens nothing until the person names one, and theirs then goes on every task', () => {
  const p = plan([T('a'), T('b')], NONE)
  const no = open([newRoom('r')], p)
  const typed = M.withTypedCheck(p.plan, 'make test')
  return !no.ok && /Do a/.test(no.reason) && open([newRoom('r')], typed).ok && typed.plan.tasks.every((t) => eq(t.checks, ['make test'])) && M.withTypedCheck(p.plan, 'true').kind === 'refused' && M.withTypedCheck(plan([T('a')], { ...NONE, scripts: { test: 'exit 1' } }).plan, 'npm test').kind === 'refused' || [no, typed]
})
check('lead.open.6 an opening that stopped after its teammates were saved is finished by doing it again', () => {
  const rooms = [newRoom('r')], p = plan([T('a')])
  const one = open(rooms, p, { roster: [HAND('mine')] })
  const saved = one.value.teammates.map((t) => ({ teammateId: t.id, name: t.name, here: true }))
  const at = (n) => open(rooms, p, { roster: [HAND('mine'), ...saved.slice(0, n)] })
  return [1, 2].every((n) => eq(at(n).value.moves, one.value.moves) && eq(at(n).value.teammates, one.value.teammates.slice(n)) && M.makeLeadMoves(rooms, at(n).value.moves, 1).ok) || [one, at(1)]
})
check('lead.open.7 a goal of several lines is in the task once, as it was written', () => {
  const goal = 'Make it good.\nKeep the case.'
  const o = open([newRoom('r', { goal })], M.planFromWords(goal, CHECKS, 'x'))
  return o.value.tasks[0].description === goal || o
})
check('lead.open.5 it never pushes a teammate off a full roster', () => {
  const o = open([newRoom('r')], plan([T('a')]), { roster: Array.from({ length: M.TEAMMATES_MAX }, (_, i) => HAND(`x${i}`, false)) })
  const names = new Set(Array.from({ length: 60 }, () => 0).reduce((xs) => [...xs, M.freshName(xs)], []))
  return !o.ok && names.size === 60 || o
})

/* ── Looking ─────────────────────────────────────────────────────────────── */

const change = (n) => ({ base: 'abc123', content: n.toString(16).padStart(32, '0') })
const facts = (more = {}) => ({
  waiting: () => [], task: (id) => ({ title: `Task ${id}`, checks: ['npm test'] }), roster: () => [], folder: () => '/repo', takes: (a) => M.takesWork(a, () => true), working: () => false, nameOf: (a) => a.slice(2), limit: 0, ...more
})
const seats = (...ids) => ids.map((agentId) => ({ agentId }))
const work = (...ids) => ids.map((itemId) => ({ itemId }))
/** A room with this work done on `x`, event by event through the room's own door. */
const after = (room, id, events) => events.reduce((r, e) => { const n = R.recordHandover(r, id, e, []); if (!n.ok) throw new Error(`${e.kind}: ${n.reason}`); return n.value }, room)
const give = (agent, at, by = 'lead') => ({ kind: 'assigned', agent, at, by })
const built = (agent, n, at) => ({ kind: 'built', agent, at, change: change(n) })
const fixed = (agent, n, at) => ({ kind: 'fixed', agent, at, change: change(n) })
const found = (agent, n, at, what = `Bug ${n}`) => ({ kind: 'found', agent, at, change: change(n), findings: [what] })
const held = (agent, n, at) => ({ kind: 'held', agent, at, change: change(n), required: ['npm test'], checks: [{ key: `l:${at}`, panelId: 'checks', command: 'npm test', exitCode: 0, startedAt: at, at, tested: change(n), change: change(n) }] })
const read = (agent, n, at, clean = true) => ({ kind: 'read', agent, at, change: change(n), clean, said: clean ? 'Fine' : `Hard to follow ${n}` })
const outside = (at) => ({ kind: 'accepted', by: 'outside', at, merged: { into: 'main', sha: 'f00d', at } })
const does = (rooms, look, at = 50) => R.makeMove(rooms, look.move.act, { id: look.move.id, at, by: 'lead', why: look.move.why })
const undo = (rooms, id) => R.undoMove(rooms, id, { at: 60, by: 'you' })
const STUCK = [give('t:a', 1), built('t:a', 1, 2), give('t:b', 3), found('t:b', 1, 4), give('t:a', 5), fixed('t:a', 2, 6), give('t:b', 7), found('t:b', 2, 8), give('t:a', 9), fixed('t:a', 3, 10), give('t:b', 11), found('t:b', 3, 12)]

check('lead.look.1 nothing to do is nothing done: a staffed room at work, one nobody has read, a task that is gone', () => {
  const busy = after(newRoom('r', { team: seats('t:a', 't:b', 't:c'), plan: work('x') }), 'x', [give('t:a', 2)])
  const unread = newRoom('r', { plan: work('x'), reviewed: false })
  return [busy, unread].every((r) => eq(M.look([r], facts()), { asks: [] })) && eq(M.look([newRoom('r', { plan: work('x') })], facts({ task: () => undefined })), { asks: [] })
})
check('lead.look.2 when nobody here may take the next step it brings somebody who may, once, and says why', () => {
  const r = after(newRoom('r', { team: seats('t:a', 't:b'), plan: work('x') }), 'x', [give('t:a', 2), built('t:a', 1, 3), give('t:b', 4), held('t:b', 1, 5)])
  const l = M.look([r], facts())
  const next = does([r], l)
  return l.move.act.kind === 'hire' && l.teammate !== undefined && l.move.act.agentId === `t:${l.teammate.id}` && /read “Task x”/.test(l.move.why) && next.ok && M.look(next.value, facts()).move === undefined || [l, next]
})
check('lead.look.3 what you take back stays taken back: it says what is missing instead', () => {
  const r = after(newRoom('r', { team: seats('t:a', 't:b'), plan: work('x') }), 'x', [give('t:a', 2), built('t:a', 1, 3), give('t:b', 4), held('t:b', 1, 5)])
  const l = M.look([r], facts())
  const back = undo(does([r], l).value, l.move.id)
  const again = M.look(back.value, facts())
  return back.ok && eq(bare(back.value), bare([r])) && again.move === undefined && again.asks[0]?.kind === 'hands' && /took back/.test(again.asks[0].say) || again
})
check('lead.look.4 broken three times: what went wrong is written down as the agents\' words, fresh eyes join, and it stays yours to restart', () => {
  const r = after(newRoom('r', { team: seats('t:a', 't:b'), plan: work('x') }), 'x', STUCK)
  const one = M.look([r], facts()), two = M.look(does([r], one).value, facts())
  const all = does(does([r], one).value, two)
  const lead = R.recordHandover(all.value[0], 'x', give(two.move.act.agentId, 90), [])
  const you = R.recordHandover(all.value[0], 'x', give(two.move.act.agentId, 90, 'you'), [])
  return one.move.act.kind === 'remember' && /Bug 1[\s\S]*Bug 2[\s\S]*Bug 3/.test(one.move.act.note.text) && /words of the agents/.test(one.move.act.note.text) &&
    two.move.act.kind === 'hire' && /fresh eyes/.test(two.move.why) && M.look(all.value, facts()).move === undefined && !lead.ok && you.ok || [one, two]
})
check('lead.look.17 conversations from the canvas are not hands: somebody is brought in for them as for an empty room, once, and not when a profile is there', () => {
  const r = newRoom('r', { team: ['p1', 'p2'].map((p) => ({ agentId: `p:${p}`, panelId: p })), plan: work('x') })
  const l = M.look([r], facts()), next = does([r], l), gone = newRoom('r', { team: seats('t:gone'), plan: work('x') })
  return l.move?.act.kind === 'hire' && /nobody in it can be given work/.test(l.move.why) && next.ok && M.look(next.value, facts()).move === undefined &&
    M.look([gone], facts({ takes: (a) => M.takesWork(a, () => false) })).move?.act.kind === 'hire' && M.look([gone], facts()).move === undefined || [l, next]
})
check('lead.look.19 an agent the lead lent out is not fetched home once its profile is deleted', () => {
  const rooms = [newRoom('r', { team: [], plan: work('x') }), newRoom('q', { team: seats('t:c', 't:d'), plan: [] })], on = { roster: () => [HAND('c'), HAND('d')] }, lent = does(rooms, M.look(rooms, facts(on))).value
  const who = lent.find((r) => r.id === 'r').team[0]?.agentId, back = lent.map((r) => (r.id === 'r' ? { ...r, plan: [] } : { ...r, plan: work('y'), team: r.team.filter((s) => s.agentId === who) }))
  const home = M.look(back, facts(on)).move?.act, gone = M.look(back, facts({ ...on, takes: (a) => a !== who })).move?.act
  return home?.kind === 'return' && home.agentId === who && home.roomId === 'q' && gone?.kind !== 'return' || [who, home, gone]
})
check('lead.go.4 an agent whose profile was deleted is never offered the work, and a conversation from the canvas is offered last', () => {
  const stuck = after(newRoom('r', { team: [...seats('t:a', 't:b', 't:gone'), { agentId: 'p:1', panelId: '1' }, ...seats('t:new')], plan: work('x') }), 'x', STUCK)
  const has = (...ids) => (a) => M.takesWork(a, (id) => ids.includes(id)), got = [M.whoGoesOn(stuck, 'x', has('a', 'b', 'new')), M.whoGoesOn(stuck, 'x', has('a', 'b')), M.whoGoesOn(stuck, 'x')]
  return eq(got, ['t:new', 'p:1', 't:gone']) || got
})
check('lead.look.18 a room with no seat left says so, and one with a seat left is given somebody', () => {
  const full = newRoom('r', { team: Array.from({ length: R.ROOM_TEAM_MAX }, (_, i) => ({ agentId: `p:${i}`, panelId: `${i}` })), plan: work('x') })
  const l = M.look([full], facts()), one = M.look([{ ...full, team: full.team.slice(1) }], facts())
  // Somebody free in another room has no seat to come to, and one you took back is not a reason to bring in another.
  const idle = newRoom('q', { team: seats('t:idle'), plan: [] }), there = facts({ roster: () => [HAND('idle')] }), lent = M.look([full, idle], there), room = M.look([{ ...full, team: full.team.slice(1) }, idle], there)
  const joined = does([{ ...full, team: [] }], M.look([{ ...full, team: [] }], facts())).value[0], back = M.look([{ ...joined, team: full.team }], facts())
  const says = (x) => x.move === undefined && x.asks[0]?.kind === 'hands' && /take somebody out first/.test(x.asks[0].say)
  return says(l) && says(lent) && says(back) && room.move?.act.kind === 'lend' && one.move?.act.kind === 'hire' || [l, lent, back, room, one]
})
check('lead.look.16 a room you stopped is left alone: nobody is hired for it, lent to it or out of it, or sent home', () => {
  const r = after(newRoom('r', { team: seats('t:a', 't:b'), plan: work('x') }), 'x', STUCK), idle = newRoom('q', { team: seats('t:c'), plan: [] })
  const lent = R.makeMove([idle, newRoom('p', { team: seats('t:d'), plan: [] })], { kind: 'lend', roomId: 'q', agentId: 't:c', to: 'p' }, { id: 'lead/lend/x', at: 2, by: 'lead', why: 'Because' })
  const has = (rooms) => M.look(rooms, facts()).move !== undefined, stop = (rooms, id) => rooms.map((x) => (x.id === id ? { ...x, stopped: 5 } : x))
  const need = after(newRoom('r', { team: seats('t:a'), plan: work('x') }), 'x', [give('t:a', 2), built('t:a', 1, 3)])
  const act = (rooms) => M.look(rooms, facts({ roster: () => [{ teammateId: 'c', name: 'c', here: true }] })).move?.act.kind
  const got = [has([r]), has(stop([r], 'r')), has(lent.value), has(stop(lent.value, 'p')), has(stop(lent.value, 'q')), act([need, idle]), act(stop([need, idle], 'q')), act(stop([need, idle], 'r'))]
  return eq(got, [true, false, true, false, false, 'lend', 'hire', undefined]) || [got, lent]
})
/** What the room's own button records, once whoever was at it has stopped. */
const goOn = (room, itemId, agent, at) => R.recordHandover(room, itemId, { kind: 'assigned', at, agent, by: 'you' }, [])
check('lead.go.1 a stuck piece goes to somebody who has not built it, a stopped one back to whoever had it, and none while you stopped the room', () => {
  const stuck = after(newRoom('r', { team: seats('t:a', 't:b', 't:c'), plan: work('x', 'y') }), 'x', STUCK)
  const on = goOn(stuck, 'x', 't:c', 90)
  const only = after(newRoom('r', { team: seats('t:a', 't:b'), plan: work('x') }), 'x', STUCK)
  const busy = after(stuck, 'y', [give('t:c', 80, 'you')])
  const stopped = after(newRoom('r', { team: seats('t:a', 't:b', 't:c'), plan: work('x') }), 'x', [give('t:b', 2), { kind: 'blocked', at: 3, why: 'It stopped' }])
  const again = goOn(stopped, 'x', 't:b', 4)
  const s = R.handoverState(on.value?.handovers[0])
  let long = stopped
  for (let i = 5; i < 400; i += 2) { const r = goOn(long, 'x', M.whoGoesOn(long, 'x'), i), b = r.ok ? R.recordHandover(r.value, 'x', { kind: 'blocked', at: i + 1, why: 'It stopped' }, []) : r; if (!b.ok) { if (r.ok) long = r.value; break } long = b.value }
  const twice = R.recordHandover(again.value, 'x', { kind: 'blocked', at: 5, why: 'It stopped' }, []).value
  const full = R.handoverState(long.handovers[0])
  return eq([M.whoGoesOn(stuck, 'x'), M.whoGoesOn(only, 'x'), M.whoGoesOn(busy, 'x'), M.whoGoesOn(stopped, 'x'), M.whoGoesOn(stuck, 'y')], ['t:c', 't:a', 't:a', 't:b', undefined]) &&
    s.agent === 't:c' && s.stage === 'fixing' && !s.stuck && s.rounds === 0 && again.ok && R.handoverState(again.value.handovers[0]).blocked === undefined &&
    [{ reviewed: false }, { stopped: 5 }].every((p) => M.whoGoesOn({ ...stuck, ...p }, 'x') === undefined && M.whoGoesOn({ ...stopped, ...p }, 'x') === undefined) &&
    // A record that is full takes nobody, so nobody is offered.
    full.blocked !== undefined && M.whoGoesOn(long, 'x') === undefined && M.whoGoesOn(twice, 'x') === 't:a' && M.whoHad(stopped, 'x') === 't:b' || [on, again, M.whoGoesOn(only, 'x'), M.whoGoesOn(busy, 'x')]
})
const TWO = () => [
  after(newRoom('r', { team: seats('t:a', 't:b'), plan: work('x', 'y') }), 'x', [give('t:a', 2)]),
  after(newRoom('q', { team: seats('t:c', 't:d', 't:e'), plan: work('z') }), 'z', [give('t:c', 2)])
]
const hands = (...ids) => () => ids.map((i) => HAND(i))
check('lead.look.5 an idle agent is lent where work waits for somebody free, and never one who has work, is in a turn or may not work there', () => {
  const rooms = TWO()
  const busyB = facts({ working: (a) => a === 't:b' || a === 't:d', roster: hands('a', 'b', 'c', 'd', 'e') })
  const l = M.look(rooms, busyB)
  const far = M.look(rooms, { ...busyB, roster: () => [HAND('e', false)] })
  return l.move?.act.kind === 'lend' && l.move.act.agentId === 't:e' && /nothing to do in Room q/.test(l.move.why) && does(rooms, l).ok && far.move === undefined || [l, far]
})
check('lead.look.6 a loan ends when the work does, and an agent you lent stays where you put it', () => {
  const rooms = TWO()
  const f = facts({ working: (a) => a === 't:b' || a === 't:d', roster: hands('a', 'b', 'c', 'd', 'e') })
  const lent = does(rooms, M.look(rooms, f)).value
  const over = [after(after(lent[0], 'x', [outside(20)]), 'y', [outside(21)]), lent[1]]
  const home = M.look(over, f)
  const yours = R.makeMove(rooms, { kind: 'lend', roomId: 'q', agentId: 't:e', to: 'r' }, { id: 'mine', at: 5, by: 'you' }).value
  const kept = M.look([after(after(yours[0], 'x', [outside(20)]), 'y', [outside(21)]), yours[1]], f)
  return home.move?.act.kind === 'return' && does(over, home).ok && kept.move === undefined || [home, kept]
})
check('lead.look.7 its own room gets it back when it is short, but not out of a room you stopped', () => {
  const rooms = [newRoom('r', { team: seats('t:a', 't:b'), plan: work('x') }), newRoom('q', { team: seats('t:c', 't:d', 't:e'), plan: work('z') })]
  let now = R.makeMove(rooms, { kind: 'lend', roomId: 'q', agentId: 't:e', to: 'r' }, { id: 'lead/lend/t:e/y', at: 5, by: 'lead', why: 'w' }).value
  now = [after(now[0], 'x', [give('t:a', 2)]), after(now[1], 'z', [give('t:c', 2), built('t:c', 1, 3), give('t:d', 4), held('t:d', 1, 5)])]
  const l = M.look(now, facts({ roster: hands('a', 'b', 'c', 'd', 'e') }))
  const kept = M.look([{ ...now[0], stopped: 9 }, now[1]], facts({ roster: hands('a', 'b', 'c', 'd', 'e') }))
  return l.move?.act.kind === 'return' && does(now, l).ok && kept.move?.act.kind !== 'return' || [l, kept]
})
check('lead.look.8 a task behind a dropped one is let go, but in a room that asks it is asked', () => {
  const base = (rule) => after(newRoom('r', { rule, team: seats('t:a', 't:b', 't:c'), plan: [{ itemId: 'x' }, { itemId: 'y', after: ['x'] }] }), 'x', [give('t:a', 2), { kind: 'dropped', by: 'you', at: 3, why: 'No' }])
  const go = M.look([base('go')], facts()), ask = M.look([base('ask')], facts())
  const next = does([base('go')], go)
  return go.move?.act.kind === 'unplan' && next.ok && R.orderProblem(next.value[0], 'y') === null && ask.move === undefined && ask.asks[0]?.kind === 'dropped' || [go, ask]
})
check('lead.look.13 what waited behind a dropped task does not start while what THAT waited for is still being built', () => {
  const r = after(after(newRoom('r', { rule: 'go', team: seats('t:a', 't:b', 't:c'), plan: [{ itemId: 'x' }, { itemId: 'y', after: ['x'] }, { itemId: 'z', after: ['y'] }] }), 'x', [give('t:a', 2)]), 'y', [{ kind: 'dropped', by: 'you', at: 3, why: 'No' }])
  const wait = M.look([r], facts()), go = M.look([after(r, 'x', [outside(9)])], facts())
  return eq(wait, { asks: [] }) && go.move?.act.kind === 'unplan' && go.move.act.itemId === 'y' || [wait, go]
})
check('lead.look.14 somebody you took back is not hired again for the next task, nor anybody else, until you hire', () => {
  const base = newRoom('r', { team: seats('t:a', 't:b'), plan: work('x', 'y') })
  const both = [['x', 1], ['y', 10]].reduce((r, [id, n]) => after(r, id, [give('t:a', n), built('t:a', n, n + 1), give('t:b', n + 2), held('t:b', n, n + 3)]), base)
  const l = M.look([both], facts()), back = undo(does([both], l).value, l.move.id)
  const f = facts({ roster: hands('a', 'b', l.move.act.agentId.slice(2)) })
  const again = M.look(back.value, f)
  const yours = R.makeMove(back.value, { kind: 'hire', roomId: 'r', agentId: 't:z' }, { id: 'h', at: 70, by: 'you' }).value
  return again.move === undefined && again.asks.filter((a) => a.kind === 'hands' && /took back/.test(a.say)).length === 2 && M.look(yours, f).move === undefined || [l, again]
})
check('lead.look.15 a loan you took back does not bring the next idle agent', () => {
  const rooms = TWO(), f = facts({ working: (a) => a === 't:b', roster: hands('a', 'b', 'c', 'd', 'e') })
  const l = M.look(rooms, f), again = M.look(undo(does(rooms, l).value, l.move.id).value, f)
  return l.move?.act.kind === 'lend' && again.move === undefined || [l, again]
})
check('lead.look.9 a task with no check is asked about, and nobody is brought in to break it', () => {
  const r = after(newRoom('r', { team: seats('t:a'), plan: work('x') }), 'x', [give('t:a', 2), built('t:a', 1, 3)])
  const l = M.look([r], facts({ task: () => ({ title: 'X', checks: [] }) }))
  return l.move === undefined && eq(l.asks.map((a) => a.kind), ['check']) || l
})
check('lead.look.10 a paused room starts nothing new, so nobody is brought in for new work', () => {
  const r = newRoom('r', { plan: work('x') })
  return M.look([r], facts({ waiting: () => [{}, {}] })).move === undefined && M.look([r], facts()).move?.act.kind === 'hire'
})
check('lead.look.11 a full room is said, not overfilled', () => {
  const r = after(newRoom('r', { team: seats('t:a', 't:b', 't:c'), plan: work('x') }), 'x', [give('t:a', 2), built('t:a', 1, 3), give('t:b', 4), held('t:b', 1, 5), give('t:c', 6), read('t:c', 1, 7, false), { kind: 'changed', at: 8, change: change(9) }])
  const stage = R.handoverState(r.handovers[0]).stage
  const l = M.look([after(r, 'x', [give('t:a', 9), fixed('t:a', 5, 10)])], facts({ limit: 3 }))
  return l.move === undefined && l.asks[0]?.kind === 'hands' && /most it may have/.test(l.asks[0].say) || [stage, l]
})
check('lead.look.12 very long ids still give moves the rooms accept, each its own', () => {
  const long = 'x'.repeat(190)
  const r = after(newRoom('r', { team: seats('t:a', 't:b'), plan: work(`${long}1`, `${long}2`) }), `${long}1`, STUCK)
  const l = M.look([r], facts())
  const back = undo(does([r], l).value, l.move.id)
  return l.move.id.length <= 200 && does([r], l).ok && M.look(back.value, facts()).move?.act.kind !== 'remember' || l
})

/* ── Whole rooms, to the end ─────────────────────────────────────────────── */

/** Goals to accepted with random luck and a runner that only does what the rooms allow. Returns what went wrong, or null. */
function walk(seed) {
  const r = rnd(seed)
  const limit = pick(r, [0, 0, 1, 3, 5])
  let at = 10, n = 0, team = []
  let rooms = [], titles = new Map()
  const fail = (why) => ({ seed, why, look: M.look(rooms, f), rooms: rooms.map((x) => ({ id: x.id, team: x.team, plan: x.plan, moves: x.moves.map((m) => m.id), states: x.plan.map((w) => R.handoverState(x.handovers.find((h) => h.itemId === w.itemId)).stage) })) })
  const f = facts({ limit, task: (id) => titles.get(id), roster: () => team.map((t) => ({ teammateId: t.id, name: t.name, here: true })), nameOf: (a) => team.find((t) => `t:${t.id}` === a)?.name ?? a })
  for (let i = 0; i < 1 + Math.floor(r() * 3); i += 1) {
    rooms = [...rooms, { ...newRoom(`r${i}`), rule: 'go' }]
    const size = 1 + Math.floor(r() * 5)
    const p = plan(Array.from({ length: size }, (_, k) => T(`t${k}`, { after: Array.from({ length: k }, (_, j) => `t${j}`).filter(() => r() < 0.3) })))
    const o = M.openRoom(rooms, p.plan, { roomId: `r${i}`, draftId: `d${i}`, folder: '/repo', roster: f.roster(), limit })
    if (!o.ok) return fail(o.reason)
    team = [...team, ...o.value.teammates]
    for (const t of o.value.tasks) titles.set(t.id, { title: t.title, checks: t.checks })
    const m = M.makeLeadMoves(rooms, o.value.moves, at++)
    if (!m.ok) return fail(m.reason)
    rooms = m.value
  }
  const put = (room) => { rooms = rooms.map((x) => (x.id === room.id ? room : x)) }
  const free = (a) => rooms.every((x) => R.busyWith(x, a) === undefined)
  const tell = (room, id, e) => { const x = R.recordHandover(rooms.find((y) => y.id === room.id), id, e, []); if (x.ok) put(x.value); return x }
  for (let turn = 0; turn < 600; turn += 1) {
    for (let k = 0; ; k += 1) {
      const l = M.look(rooms, f)
      if (l.move === undefined) break
      if (k > 40) return fail(`the lead does not stop: ${l.move.id}`)
      if (l.teammate !== undefined) team = [...team, l.teammate]
      const before = rooms, d = does(rooms, l, at++)
      if (!d.ok) return fail(`refused: ${d.reason}`)
      const back = R.undoMove(d.value, l.move.id, { at, by: 'you' })
      if (!back.ok || !eq(bare(back.value), bare(before))) return fail(`undo of ${l.move.id} is not exact`)
      if (M.look(back.value, f).move?.id === l.move.id) return fail(`it does ${l.move.id} again after it was taken back`)
      rooms = d.value
      const hired = l.move.act.kind === 'hire' ? rooms.find((x) => x.id === l.move.act.roomId) : undefined
      if (hired !== undefined && R.workingHere(hired).length > M.growCap(limit)) return fail('a room is over its limit')
    }
    const todo = rooms.flatMap((room) => room.plan.map((w) => ({ room, id: w.itemId, s: R.handoverState(room.handovers.find((h) => h.itemId === w.itemId)) }))).filter((x) => R.handoverOpen(x.s))
    if (todo.length === 0) return null
    const can = todo.filter((x) => x.s.agent !== undefined || x.s.stage === 'deciding' || (R.handoverBegun(x.room.handovers.find((h) => h.itemId === x.id)) || R.orderProblem(x.room, x.id) === null) && R.whoCouldTake(x.s, R.workingHere(x.room)).some(free))
    if (can.length === 0) {
      // Only the limit may stop it, it has to say so, and one more agent from you is all it takes.
      const ask = M.look(rooms, f).asks.find((a) => a.kind === 'hands')
      if (ask === undefined || !/most it may have/.test(ask.say)) return fail(`nobody can go on, and it says ${ask?.say}`)
      const id = `you-${turn}`
      team = [...team, { id, name: id }]
      const h = R.makeMove(rooms, { kind: 'hire', roomId: ask.roomId, agentId: `t:${id}` }, { id, at, by: 'you' })
      if (!h.ok) return fail(h.reason)
      rooms = h.value
      continue
    }
    const x = pick(r, can), who = R.whoCouldTake(x.s, R.workingHere(x.room)).filter(free)
    at += 1
    if (x.s.stage === 'deciding') { tell(x.room, x.id, { kind: 'accepted', by: 'rule', rule: 'go', risk: 'low', at, change: x.s.change, merged: { into: 'main', sha: 'f00d', at } }); continue }
    if (x.s.agent === undefined) {
      if (x.s.stuck) {
        const to = M.whoGoesOn(x.room, x.id), on = to === undefined ? undefined : goOn(x.room, x.id, to, at)
        if (on !== undefined && !on.ok) return fail(`go on: ${on.reason}`)
        if (on !== undefined) rooms = rooms.map((y) => (y === x.room ? on.value : y))
      } else tell(x.room, x.id, give(who[0], at))
      continue
    }
    const a = x.s.agent, v = x.s.change?.content === undefined ? 0 : parseInt(x.s.change.content, 16)
    const e = x.s.stage === 'building' ? built(a, ++n, at) : x.s.stage === 'fixing' ? fixed(a, ++n, at) : x.s.stage === 'breaking' ? (r() < 0.45 ? found(a, v, at) : held(a, v, at)) : read(a, v, at, r() > 0.2)
    if (x.s.stage === 'breaking' && r() < 0.05) { tell(x.room, x.id, { kind: 'changed', at, change: change(++n), agent: a }); continue }
    const t = tell(x.room, x.id, e)
    if (!t.ok) return fail(`${e.kind}: ${t.reason}`)
  }
  return { ...fail('it did not finish'), open: rooms.flatMap((x) => x.handovers.map((h) => R.handoverState(h)).filter(R.handoverOpen)) }
}
check('lead.walk.1 random runs of up to three rooms all end accepted, every move exact to undo and none made twice', () => {
  for (let seed = FROM; seed < FROM + SEEDS; seed += 1) { const bad = walk(seed); if (bad !== null) return bad }
  return true
})

/* ── Main's planner ──────────────────────────────────────────────────────── */

const dir = (files) => { const d = mkdtempSync(join(tmpdir(), 'tc-lead-')); for (const [n, c] of Object.entries(files)) { mkdirSync(join(d, n, '..'), { recursive: true }); writeFileSync(join(d, n), c) } return d }
const PKG = JSON.stringify({ description: 'SECRET-WORDS', scripts: { test: 'jest', lint: 'eslint .' } })
const fake = (answer) => {
  const calls = []
  return { calls, runner: (spawn) => { calls.push(spawn); let data, exit; setTimeout(() => { if (answer.stdout !== undefined) data(answer.stdout); if (!answer.hang) exit({ code: answer.code ?? 0, signal: null, stderr: answer.stderr }) }, 1); return { pid: 1, write() {}, onData: (f) => { data = f }, onExit: (f) => { exit = f }, kill() { calls.killed = true } } } }
}
const planner = (f, more = {}) => M.P.createLeadPlanner({ runner: f.runner, command: () => 'claude', env: () => ({}), ...more })
const reply = JSON.stringify({ type: 'result', structured_output: { why: 'w', tasks: [T('a')] }, total_cost_usd: 0.2 })

check('lead.checks.9 names with stars are matched as they are written, quoted or not, and never hold the app up', () => {
  const t0 = Date.now(), long = 'a'.repeat(200)
  M.checkProblem(`run-s ${'*a'.repeat(12)}b*`, { [long]: 'x' })
  const many = Object.fromEntries(Array.from({ length: 60000 }, (_, i) => [`z${i}`, 'x']))
  for (let i = 0; i < 8; i += 1) many[`test:${i}`] = `run-s${' z*'.repeat(1300 - i)}`
  for (let i = 8; i < 48; i += 1) many[`test:${i}`] = 'run-s z* |'.repeat(380)
  const huge = M.repoChecks([], many, (n) => `npm run ${n}`).more.length
  const ms = Date.now() - t0
  const sends = (c) => M.checkProblem(c, { 'rel:npm': 'npm publish', 'lint:js': 'eslint .' }) !== null
  const said = ['run-s "rel:*"', "run-p 'rel:*'", 'run-s *npm', 'run-s r*:*m', 'npm exec -- npm run rel:npm', 'npm --loglevel warn run rel:npm', 'npm run --loglevel warn rel:npm', 'npm exec -- run-s "rel:*"'].map(sends).concat(['run-s "lint:*"', 'run-s rel:*x', 'run-s npm*'].map((c) => !sends(c)))
  return ms < 1500 && huge === 0 && said.every(Boolean) || [ms, huge, said]
})
check('lead.checks.10 a formatter is known however it is reached, and only looking is allowed', () => {
  const no = ['npx black .', 'CI=1 black .', 'npx -y black .', 'A=1 B=2 npx isort .', 'jest && CI=1 black .', 'time black .', 'env X=1 black .', 'xvfb-run -a black .', 'sudo black .', 'timeout 60 black .', 'cross-env A=1 black .'], yes = ['isort -c .', 'npx black --check .', 'pytest tests/black', 'pytest --ignore=x black']
  const got = [no.map((c) => M.checkProblem(c, {}) !== null), yes.map((c) => M.checkProblem(c, {}) === null)]
  return got.flat().every(Boolean) || got
})
check('lead.main.1 the planner has no tools, runs outside the folder, and is told names and script lines only', async () => {
  const f = fake({ stdout: reply }), d = dir({ 'package.json': PKG, 'CLAUDE.md': 'SECRET-WORDS', '.env': 'K=1' })
  const r = await planner(f).plan({ goal: '--help me', cwd: d })
  const [c] = f.calls, sent = c.args.join('\n')
  return r.kind === 'plan' && r.plan.from === 'planner' && eq(r.plan.tasks[0].checks, ['npm run lint', 'npm test']) && c.args[c.args.indexOf('--tools') + 1] === '' && c.args.includes('--strict-mcp-config') &&
    c.args[c.args.length - 2] === '--' && c.cwd === homedir() && !sent.includes('SECRET-WORDS') && !sent.includes('.env') && c.closeStdin === true || [r, c]
})
check('lead.main.2 no claude, a failure, a hang or nonsense still gives a plan, and a sentence saying so', async () => {
  const d = dir({ 'package.json': PKG })
  const throws = { runner: () => { throw new Error('spawn claude ENOENT') } }
  const hung = fake({ hang: true })
  const rs = await Promise.all([planner(throws), planner(fake({ code: 1, stderr: 'no login' })), planner(hung, { timeoutMs: 20 }), planner(fake({ stdout: 'hm' })), planner(fake({ stdout: JSON.stringify({ type: 'result', total_cost_usd: 0.3 }) }))].map((p) => p.plan({ goal: 'Make it', cwd: d })))
  return rs.every((r) => r.kind === 'plan' && r.plan.from === 'words' && r.plan.notes.length > 0 && r.plan.tasks[0].checks.length === 2) && /Claude Code was not found/.test(rs[0].plan.notes[0]) && hung.calls.killed === true && rs[4].plan.costUsd === 0.3 || rs
})
check('lead.main.6 what a run used is counted by model, a failed one too, and nothing is counted from nothing', async () => {
  const out = [], spent = (x) => out.push(x)
  const said = { type: 'result', modelUsage: { 'm1[1m]': { inputTokens: 5, outputTokens: 7, cacheReadInputTokens: 2, cacheCreationInputTokens: 3, costUSD: 1 }, m1: { inputTokens: 100 }, m2: { inputTokens: 0 }, m3: null, m4: { outputTokens: 'x' } } }
  await planner(fake({ code: 0, stdout: JSON.stringify({ ...said, structured_output: { why: 'w', tasks: [T('a')] } }) }), { spent }).plan({ goal: 'g' })
  await planner(fake({ code: 1, stdout: JSON.stringify({ ...said, is_error: true }) }), { spent }).plan({ goal: 'g' })
  await planner(fake({ code: 0, stdout: reply }), { spent }).plan({ goal: 'g' })
  await planner(fake({ code: 0, stdout: 'null' }), { spent }).plan({ goal: 'g' })
  const row = { m1: { input: 105, output: 7, cacheWrite: 3, cacheRead: 2 } }
  return eq(out, [row, row]) || out
})
check('lead.main.5 a run that failed still says why, and what it cost, when its reply does', async () => {
  const r = await planner(fake({ code: 1, stdout: JSON.stringify({ type: 'result', is_error: true, result: 'Credit is too low', total_cost_usd: 0.1 }) })).plan({ goal: 'g' })
  const file = await planner(fake({ code: 1, stderr: 'ENOENT: no such file, open plugin.json' })).plan({ goal: 'g' })
  const kept = await planner(fake({ code: 1, stdout: reply })).plan({ goal: 'g' })
  return /Credit is too low/.test(r.plan.notes[0]) && r.plan.costUsd === 0.1 && !/not found/.test(file.plan.notes[0]) && kept.plan.from === 'planner' || [r, file, kept]
})
check('lead.main.3 checks: saved ones win, a guess needs the tests to be there, and one the person named goes first', async () => {
  const of = async (files, saved) => (await M.P.readFolder(dir(files), saved)).context.checks.always
  const got = await Promise.all([
    of({ 'package.json': PKG }, async () => ['make it so']), of({ 'package.json': PKG }, async () => { throw new Error('x') }),
    of({ 'requirements.txt': 'flask' }), of({ 'requirements.txt': 'flask', 'tests/test_a.py': '' }), of({ Makefile: 'all:\n\tx\n' }), of({ Makefile: 'test: all\n\tx\n' }),
    of({ 'package.json': JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }) }), of({ 'go.mod': 'module x' }), of({})
  ])
  const named = await planner(fake({ stdout: reply })).plan({ goal: 'g', cwd: dir({ 'package.json': PKG }), check: 'make sure' })
  const bad = await planner(fake({ stdout: reply })).plan({ goal: 'g', check: 'true' })
  const list = await planner(fake({ code: 1 })).plan({ goal: '\n  - a cart\n  - a till\n' })
  if (list.plan.tasks.length !== 2) return list
  return eq(got, [['make it so'], ['npm run lint', 'npm test'], [], ['python3 -m pytest'], [], ['make test'], [], ['go test ./...'], []]) && named.plan.tasks[0].checks[0] === 'make sure' && bad.kind === 'refused' || [got, named, bad]
})
check('lead.main.4 an empty goal or one too long is refused before anything is spent', async () => {
  const f = fake({ stdout: reply })
  const rs = await Promise.all([{ goal: ' ' }, { goal: 'x'.repeat(2001) }, null].map((q) => planner(f).plan(q)))
  return rs.every((r) => r.kind === 'refused') && f.calls.length === 0 || rs
})

;(async () => {
  for (const { id, test } of tests) {
    try { const r = await test(); ok(id, r === true, r === true ? '' : JSON.stringify(r)?.slice(0, 1800)) } catch (error) { ok(id, false, error.stack) }
  }
  const passed = results.filter((r) => r.pass).length
  console.log(`\n${passed}/${results.length} passed`)
  process.exit(passed === results.length ? 0 : 1)
})()
