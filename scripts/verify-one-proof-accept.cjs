/* Run with: node scripts/verify-one-proof-accept.cjs
   M1141. The person's Accept from the proof, pressed for real: the hook itself
   over a real repository, a real lane, and main's own identity, commit and
   merge. Only React is stood in for, by the few lines below, because all the
   hook needs of it is state that causes another run. */
const { buildSync } = require('esbuild')
const { execFileSync, execFile } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const dir = join(ROOT, 'out/verify')
fs.mkdirSync(dir, { recursive: true })
const react = join(dir, 'one-proof-react.cjs')
fs.writeFileSync(react, `
let cells, i, again
const same = (a, b) => a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]))
exports.mount = (hook) => {
  const own = []; let props, value, dirty = false, running = false
  const run = () => {
    if (running) { dirty = true; return }
    running = true
    do { dirty = false; cells = own; i = 0; again = run; value = hook(props); for (const c of own) if (c.due) { c.due = false; if (typeof c.off === 'function') c.off(); c.off = c.fn() } } while (dirty)
    running = false
  }
  return { render(p) { props = p; run(); return value }, get now() { return value } }
}
exports.useState = (first) => { const mine = cells, k = i++, r = again; mine[k] ??= { v: typeof first === 'function' ? first() : first }; const c = mine[k]; return [c.v, (n) => { const v = typeof n === 'function' ? n(c.v) : n; if (!Object.is(v, c.v)) { c.v = v; r() } }] }
exports.useRef = (v) => { const k = i++; return (cells[k] ??= { current: v }) }
exports.useEffect = (fn, deps) => { const k = i++, c = (cells[k] ??= {}); if (deps === undefined || !same(c.deps, deps)) { c.deps = deps; c.fn = fn; c.due = true } }
`)
const out = join(dir, 'one-proof-accept.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export { mount } from 'react'
    export { useDecisionAccept } from './src/renderer/decisions/useDecisionAccept'
    export { createReviewEngine } from './src/main/review-engine'
    export { createReviewCommitter } from './src/main/review-commit'
    export { createLaneMerger } from './src/main/lane-merge'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'node-pty'], alias: { react, '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const gitRun = (args, opts = {}) => new Promise((done) => execFile('git', args, { env: { ...process.env, ...(opts.env ?? {}) }, encoding: opts.encoding ?? 'utf8', maxBuffer: 1 << 26 }, (error, stdout, stderr) => done({ ok: error === null, stdout: String(stdout), stderr: String(stderr) })))
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-one-accept-')))
const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const put = (at, file, text) => fs.writeFileSync(join(at, file), text)
let made = 0

/** One lane with one edit, and the hook over it. `log` is what happened, in order. */
async function scene(o = {}) {
  const n = (made += 1), root = join(base, `r${n}`), lane = join(base, `l${n}`)
  fs.mkdirSync(root)
  g(root, 'init', '-q', '-b', 'main'); g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@example.invalid')
  put(root, 'a.ts', 'let a = 1\n'); put(root, 'b.ts', 'let b = 1\n'); g(root, 'add', '-A'); g(root, 'commit', '-qm', 'first')
  g(root, 'worktree', 'add', '-q', '-b', `task-${n}`, lane)
  put(lane, 'b.ts', 'let b = 2\n')
  if (o.commit) g(lane, 'commit', '-qam', 'work')
  const engine = T.createReviewEngine({ run: gitRun, baselineOf: () => undefined, peersInRepo: () => 0 })
  const read = () => engine.identityOf(lane, g(lane, 'merge-base', 'HEAD', 'main'))
  const log = []
  const doors = {
    lane: { merge: T.createLaneMerger({ run: gitRun, commonRootOf: (p) => engine.commonRootOf(p) }) },
    review: {
      identity: ({ root: r, base: b }) => engine.identityOf(r, b),
      commit: T.createReviewCommitter({ run: gitRun, tempIndexPath: () => join(base, `index-${n}`), removeTempIndex: (p) => fs.rmSync(p, { force: true }), identityOf: (r, b) => engine.identityOf(r, b) })
    }
  }
  const change = await read()
  const props = {
    receipt: { change }, files: [{ path: 'b.ts' }], refresh: () => log.push('read again'), onLanded: (s) => log.push(`landed: ${s}`),
    context: { itemId: 't', title: 'Work', lanePath: lane, paths: ['b.ts'], handoff: { changes: { signature: 's' } }, onMarkReviewed: () => log.push('reviewed'), onAccepted: () => log.push('task told') },
    onMerged: async (r, c) => { await new Promise((d) => setTimeout(d, 20)); log.push(`room told ${c.content === change.content && r.sha === g(root, 'rev-parse', 'HEAD')}`); if (o.roomFails) throw new Error('disk full') }
  }
  // Each scene has its own doors, so scenes can run side by side.
  const hook = T.mount((p) => { globalThis.window = { canvas: doors }; return T.useDecisionAccept(p) })
  const press = async (what) => { globalThis.window = { canvas: doors }; hook.now[what](); while (hook.now.busy) { await new Promise((d) => setTimeout(d, 10)); globalThis.window = { canvas: doors } } }
  hook.render(props)
  await press('arm')
  const plan = { armed: hook.now.armed, behind: hook.now.behind, outcome: hook.now.outcome }
  if (o.between) await o.between({ root, lane, hook, props, read })
  if (hook.now.armed !== null && !o.stop) { if (o.twice) hook.now.confirm(); await press('confirm') }
  return { root, lane, plan, log, outcome: hook.now.outcome, armed: hook.now.armed, merges: g(root, 'log', '--merges', '--format=%s').split('\n').filter(Boolean).length, main: () => fs.readFileSync(join(root, 'b.ts'), 'utf8').trim() }
}
const elsewhere = (root) => { put(root, 'a.ts', 'let a = 3\n'); g(root, 'commit', '-qam', 'other') }

async function main() {
  const loose = await scene(), kept = await scene({ commit: true })
  ok('one-proof.accept.1 it lands work left uncommitted, and work already committed, as one merge', loose.merges === 1 && kept.merges === 1 && loose.main() === 'let b = 2' && kept.main() === 'let b = 2' && /Commit what you see here/.test(loose.plan.armed) && /Merge 1 commit/.test(kept.plan.armed), say([loose, kept]))
  ok('one-proof.accept.2 the room is told first, with the change that was read and the merge that is there, and only then the task', say(loose.log.map((l) => l.split(':')[0])) === say(['room told true', 'reviewed', 'task told', 'landed', 'read again']), say(loose.log))
  const deaf = await scene({ roomFails: true })
  ok('one-proof.accept.3 a room that cannot write it down does not leave the task thinking it was never merged', deaf.merges === 1 && deaf.log.includes('task told'), say(deaf.log))

  const moved = await scene({ between: ({ lane }) => put(lane, 'b.ts', 'let b = 9\n') })
  ok('one-proof.accept.4 the change moved while it was read: nothing lands, it says so, and it is read again', moved.merges === 0 && /moved while you were reading it, so nothing was accepted/.test(moved.outcome) && say(moved.log) === '["read again"]', say(moved))
  const newer = await scene({ stop: true, between: async ({ lane, hook, props, read }) => { put(lane, 'b.ts', 'let b = 9\n'); hook.render({ ...props, receipt: { change: await read() } }) } })
  ok('one-proof.accept.5 a newer receipt under an open plan takes the plan away', newer.plan.armed !== null && newer.armed === null, say(newer))
  const tip = await scene({ between: ({ root }) => elsewhere(root) })
  ok('one-proof.accept.6 main moved between the plan and the press: nothing lands, and it says what to do', tip.merges === 0 && /main has a new commit/.test(tip.outcome) && /Accept again/.test(tip.outcome), say(tip))

  // The second of two pieces: the first has landed since this one was checked.
  const second = await (async () => {
    const s = await scene({ stop: true })
    elsewhere(s.root)
    return s
  })()
  ok('one-proof.accept.7 a branch that starts from the tip of main is not called behind', second.plan.behind === null, say(second.plan))
  const lagging = await scene({ stop: true, between: async ({ root, hook }) => { elsewhere(root); hook.now.cancel(); hook.now.arm(); while (hook.now.busy) await new Promise((d) => setTimeout(d, 10)); lagging0 = { behind: hook.now.behind } } })
  ok('one-proof.accept.8 one whose main has moved on says which branch holds what it was never checked with', lagging0.behind === 'main' && lagging.merges === 0, say(lagging0))

  const clash = await scene({ between: async ({ root, hook }) => { put(root, 'b.ts', 'let b = 7\n'); g(root, 'commit', '-qam', 'same line'); hook.now.cancel(); hook.now.arm(); while (hook.now.busy) await new Promise((d) => setTimeout(d, 10)) } })
  ok('one-proof.accept.9 a conflict lands nothing, leaves your folder as it was, names the file and says to send it back', clash.merges === 0 && /b\.ts/.test(clash.outcome) && /Send it back/.test(clash.outcome) && clash.main() === 'let b = 7' && g(clash.root, 'status', '--porcelain') === '', say(clash))
  const twice = await scene({ twice: true })
  ok('one-proof.accept.10 pressed twice it lands once', twice.merges === 1 && twice.log.filter((l) => l === 'task told').length === 1, say(twice.log))
}
let lagging0 = {}
main().catch((e) => ok('one-proof.accept.ran the checks ran to the end', false, String(e?.stack ?? e))).finally(() => {
  fs.rmSync(base, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
