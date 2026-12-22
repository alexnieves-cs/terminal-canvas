/* Run with: node scripts/verify-receipt.cjs
   M910. The receipt. Each check guards a receipt that would LIE with nothing
   red: proven off an old revision, a fixed failure still shown as failed, an
   unread lane called unchecked, an unmeasured cost printed as $0. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/receipt.cjs')
buildSync({ entryPoints: [join(ROOT, 'src/shared/receipt.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared') } })
const { receiptOf } = require(out)

const id = (c) => ({ base: 'ab12', content: c.repeat(32) })
const now = id('a')
const check = (o = {}) => ({ key: 'k', source: 'ledger', panelId: 'p', command: 'npm test', context: { cwd: '/w' }, observed: 'passed', outcome: 'passed', exitCode: 0, at: 10, tested: now, ...o })
const changes = { files: 2, added: 9, removed: 1, signature: 's', identity: now }
const item = { id: 't', title: 'Export', brief: 'Export to CSV', criteria: ['quotes work'], criteriaMet: ['quotes work'] }
const r = (o = {}) => receiptOf({ item, handoff: { state: 'ready', standing: 'current', changes }, checks: [check()], ...o })
const say = (x) => JSON.stringify(x)

const good = r()
ok('receipt.proven.1 reviewed, checked on this change and every criterion met is proven, with nothing listed as missing', good.verdict === 'proven' && good.unproven.length === 0 && good.checks[0].onThisChange, say(good))
const ready = r({ handoff: { state: 'ready', standing: 'none', changes } })
ok('receipt.ready.1 only the person\'s reading left is ready, and still says not reviewed', ready.verdict === 'ready' && ready.unproven.join() === 'not reviewed', say(ready))
const stale = r({ checks: [check({ outcome: 'stale', tested: id('b') })] })
ok('receipt.stale.1 a pass on an earlier version is never proof of this one', stale.verdict === 'unproven' && !stale.checks[0].onThisChange, say(stale))
const fixed = r({ checks: [check({ at: 5, outcome: 'failed', observed: 'failed', exitCode: 1 }), check()] })
const broke = r({ checks: [check({ at: 5 }), check({ outcome: 'failed', observed: 'failed', exitCode: 1 })] })
ok('receipt.latest.1 the newest run of a command decides, both ways', fixed.verdict === 'proven' && broke.verdict === 'failed' && broke.checks.length === 1, say([fixed.verdict, broke.verdict]))
const none = r({ checks: [] }), unread = r({ checks: null })
ok('receipt.unread.1 checks not read yet is not the same sentence as no check ran', none.unproven[0] === 'no check has run on this revision' && unread.unproven[0] === 'the checks have not been read yet' && unread.verdict === 'unproven', say([none.unproven, unread.unproven]))
const noCost = r({ agents: [{ name: 'A', tool: 'Codex' }] })
const part = r({ agents: [{ name: 'A', tool: 'Codex' }, { name: 'B', tool: 'Claude Code', costUsd: 0.5 }] })
ok('receipt.cost.1 an unmeasured cost is absent, and a partly measured one says so', !('costUsd' in noCost) && part.costUsd === 0.5 && part.costPartial === true, say([noCost.costUsd, part]))
const shared = r({ handoff: { state: 'shared', standing: 'current', changes: { ...changes, shared: true } } })
ok('receipt.shared.1 a folder two agents wrote in is never proven', shared.verdict === 'unproven' && shared.changed.shared === true, say(shared))
const lane = receiptOf({ item, checks: [] })
ok('receipt.lane.1 no lane read is null, not zero changes', lane.changed === null && lane.verdict === 'unproven', say(lane))
const working = r({ handoff: { state: 'working', standing: 'current', changes } })
const merged = r({ item: { ...item, merged: { into: 'main', sha: 'abc', at: 1 } }, checks: [] })
ok('receipt.state.1 a moving change reads working and a merged one accepted, and accepted still lists what was unproven', working.verdict === 'working' && merged.verdict === 'accepted' && merged.unproven.length > 0, say([working.verdict, merged]))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
