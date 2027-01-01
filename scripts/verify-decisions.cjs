/* Run with: node scripts/verify-decisions.cjs
   M911, M912. The Decisions page's pure half, plus the wiring a render cannot
   show. Each check guards something that would go wrong quietly: a task that
   drops off the list, a key that answers what was not read, an Accept offered
   on content nobody can name. */
const { buildSync } = require('esbuild')
const { readFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/decisions.cjs')
buildSync({ entryPoints: [join(ROOT, 'src/renderer/decisions/decisions-model.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const M = require(out)
const read = (f) => readFileSync(join(ROOT, f), 'utf8')
const say = (x) => JSON.stringify(x)

const item = (id, o = {}) => ({ id, title: id, source: 'typed', state: 'working', createdAt: 1, updatedAt: 1, ...o })
const d = (key, kind, o = {}) => ({ key, kind, text: `${key} asks`, since: 5, evidence: { kind: 'panel', panelId: 'p' }, affects: [], ...o })
const group = (itemId, severity, decisions) => ({ itemId, title: itemId ?? 'Not in a task', severity, why: 'why', decisions, oldest: 5, next: decisions[0], after: [] })
const changes = { files: 2, added: 3, removed: 1 }
const hand = { done: { state: 'ready', standing: 'none', word: 'ready', changes }, read: { state: 'ready', standing: 'current', word: 'reviewed', changes }, busy: { state: 'working', standing: 'none', word: 'working' }, bare: { state: 'no-lane', standing: 'none', word: 'not started' } }
const rows = M.decisionRows({
  groups: [group('done', 'review', [d('r', 'review')]), group('fail', 'failed', [d('f', 'check')]), group('asks', 'blocked', [d('q', 'question')]), group(null, 'blocked', [d('x', 'question', { inbox: { label: 'Codex' } }), d('y', 'question', { inbox: { label: 'Claude' } })])],
  workItems: [item('done', { panelId: 'a' }), item('fail', { panelId: 'b' }), item('asks', { panelId: 'c' }), item('read', { worktreeId: 'w' }), item('busy', { worktreeId: 'w2' }), item('bare', { panelId: 'e' }), item('new', { state: 'todo' }), item('old', { state: 'done' }),
    ...[1, 2, 3, 4, 5, 6, 7].map((n) => item(`m${n}`, { merged: { into: 'main', sha: 'a', at: n } }))],
  handoffOf: (id) => hand[id]
})
const inSection = (s) => rows.filter((r) => r.section === s).map((r) => r.itemId ?? r.title)
ok('decisions.rows.1 every open task is on the list exactly once, in the order asks, failed, finished, working, not started, accepted; a done one is gone',
  say([...new Set(rows.map((r) => r.section))]) === say(['asks', 'broken', 'ready', 'busy', 'waiting', 'accepted']) &&
    new Set(rows.map((r) => r.key)).size === rows.length && !rows.some((r) => r.itemId === 'old') && say(inSection('waiting')) === '["new"]', say(rows.map((r) => [r.key, r.section])))
ok('decisions.rows.2 two agents outside any task are two decisions, each named', say(inSection('asks')) === say(['asks', 'Codex', 'Claude']), say(inSection('asks')))
ok('decisions.rows.3 a change already read and waiting only on Accept stays the person\'s, though the queue let it go', inSection('ready').includes('read'), say(inSection('ready')))
ok('decisions.rows.4 the newest five accepted tasks, newest first', say(inSection('accepted')) === say(['m7', 'm6', 'm5', 'm4', 'm3']), say(inSection('accepted')))
ok('decisions.rows.5 a task with a panel and no branch is never called not started', inSection('busy').includes('bare') && !/not started/i.test(rows.find((r) => r.itemId === 'bare').line), say(rows.find((r) => r.itemId === 'bare')))
{
  const note = /FOLDER_COMING = '([^']+)'/.exec(read('src/renderer/canvas/same-workspace.ts'))[1]
  const at = (o) => M.decisionRows({ groups: [], workItems: [item('x', { state: 'todo', panelId: 'e', note, ...o })], handoffOf: () => undefined })[0]
  ok('decisions.rows.6 a task whose folder is still being made waits, and one with a folder does not', at({}).section === 'waiting' && at({}).line === 'No agent has it yet' && at({ worktreeId: 'w' }).section === 'busy', say([at({}), at({ worktreeId: 'w' })]))
}
ok('decisions.headline.1 only rows that need the person are counted', M.decisionsHeadline(rows) === '6 decisions for you. 2 still working.' && M.decisionsHeadline([]) === 'Nothing needs you.', M.decisionsHeadline(rows))
const need = M.deciding(rows)
ok('decisions.next.1 next wraps through what needs the person and skips the rest; alone, there is no next',
  M.nextDecision(rows, need[0].key) === need[1].key && M.nextDecision(rows, need[need.length - 1].key) === need[0].key && M.nextDecision([need[0]], need[0].key) === null && M.nextDecision(rows, 'task:busy') === need[0].key, say(need.map((r) => r.key)))
ok('decisions.pick.1 the picked row holds while it exists, whatever arrives above it', M.pickedRow(rows, 'task:busy').key === 'task:busy' && M.pickedRow(rows, 'gone').key === rows[0].key && M.pickedRow([], 'x') === null, '')

const receipt = (o = {}) => ({ v: 1, itemId: 't', title: 't', asked: { criteria: [] }, changed: changes, change: { base: 'a', content: 'b' }, checks: [], agents: [], proven: [], unproven: [], verdict: 'ready', ...o })
const offers = { proven: M.acceptOffer(receipt({ unproven: ['not reviewed'] })), missing: M.acceptOffer(receipt({ unproven: ['no check has run on this revision'], verdict: 'unproven' })), working: M.acceptOffer(receipt({ verdict: 'working' })), unnamed: M.acceptOffer(receipt({ change: undefined })), shared: M.acceptOffer(receipt({ changed: { ...changes, shared: true } })), none: M.acceptOffer(receipt({ changed: null })) }
ok('decisions.accept.1 plain Accept only when nothing but the person\'s reading is left; anything unproven says "anyway"', offers.proven.offer && !offers.proven.anyway && offers.missing.offer && offers.missing.anyway, say(offers))
ok('decisions.accept.2 no Accept for work in progress, content git cannot name, a shared folder or nothing at all, each with its reason', ['working', 'unnamed', 'shared', 'none'].every((k) => !offers[k].offer && offers[k].reason.length > 10), say(offers))
const accept = read('src/renderer/decisions/accept-change.ts')
const order = ['review.identity(', 'review.commit(', 'lane.merge({ lane: ctx.lanePath, title: ctx.title, expectHead: head, expectInto: p.into, ', 'ctx.onMarkReviewed('].map((s) => accept.indexOf(s))
ok('decisions.accept.3 landing re-asks what the change is, commits only that content, merges only that commit, only onto the branch and commit the plan named, and records the reading last', order.every((n, i) => n > 0 && (i === 0 || n > order[i - 1])) && /expectIntoHead: p\.intoHead/.test(accept) && /expect: p\.change/.test(accept), say(order))

const back = M.sendBackMessage({ title: 'Export', words: 'Use tabs', comments: [], failing: [{ command: 'npm test', ended: 'exit 1' }], unmet: [] })
ok('decisions.back.1 the message carries the person\'s words and the failed check; with neither there is nothing to send', /Use tabs/.test(back) && /npm test/.test(back) && M.sendBackMessage({ title: 'Export', words: ' ', comments: [], failing: [], unmet: [] }) === '', back)
ok('decisions.home.1 the app opens on Decisions with tasks and no chosen page, and never over a page the person chose', M.homeView({ chosen: false, tasks: 1 }) === 'decisions' && M.homeView({ chosen: true, tasks: 1 }) === null && M.homeView({ chosen: false, tasks: 0 }) === null, '')

const host = read('src/renderer/decisions/DecisionsHost.tsx'), detail = read('src/renderer/decisions/DecisionDetail.tsx')
ok('decisions.keys.1 the answer key ignores a held key and an ask that just replaced another', /if \(e\.repeat \|\| Date\.now\(\) - shown\.current\.at < SETTLE_MS\) return\s+primary\.current\?\.\(\)/.test(host), '')
ok('decisions.keys.2 the key allows once, never for a dangerous request or an unread plan', /first\.risk !== 'high' && first\.toolName !== PLAN_TOOL/.test(detail) && /doors\.onAnswer\(first\.id, first\.requestId, true\); onDecided/.test(detail), '')
const chrome = read('src/renderer/shell/useShellChrome.ts'), schema = read('src/shared/settings-schema.ts')
ok('decisions.wire.1 the page is a stored view, has ⌘⇧D, a palette row and a page block', /'decisions', 'orchestration'/.test(schema) && /event\.code === 'KeyD'/.test(chrome) && /setCenterView\('decisions'\)/.test(read('src/renderer/palette/commands/canvas-rows.ts')) && /data-center-view="decisions"/.test(read('src/renderer/canvas/CenterPages.tsx')), '')
ok('decisions.home.2 the launch animation plays over the canvas at every start, so home waits for it to end instead of being dropped, and never replaces a page opened meanwhile',
  /if \(home !== null && suppress\) \{ setHomeAfterSplash\(true\); return \}/.test(chrome) && /if \(!homeAfterSplash \|\| !splashOver\) return[\s\S]{0,250}cur === 'canvas' \? 'decisions' : cur/.test(chrome), '')

{
  const sc = read('src/shared/shortcuts.ts')
  const keys = new Set([...sc.slice(sc.indexOf('const KEY_CODE'), sc.indexOf('const ACCEL')).matchAll(/([A-Z]): 'Key/g)].map((m) => m[1]))
  const used = [...sc.matchAll(/chord: '[⌘⌥⇧]+([A-Z])'/g)].map((m) => m[1])
  const lost = [...new Set(used.filter((k) => !keys.has(k)))]
  ok('decisions.keys.3 every letter a shortcut names is one the table can read (a letter it cannot read makes a rebind or a menu key silently do nothing)', used.length > 20 && lost.every((k) => 'CVZ'.includes(k)), JSON.stringify(lost))
}

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
