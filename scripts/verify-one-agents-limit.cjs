'use strict'
/* Run with: node scripts/verify-one-agents-limit.cjs
   M1253. A turn that meets the end of its plan half way waits for it to open and goes on once, in a real room with real
   git. What goes wrong silently: an agent told to go on with work you stopped, dropped or gave to somebody else. */
const { roomWorld } = require('./lib/room-world.cjs')
const { M, world, check, run, good, V, blocked } = roomWorld('one-agents-limit', require('./lib/checks.cjs').createChecks())

const OPEN = 'The plan you run on was used up', hit = (x) => { x.put('add.js', 'half\n'); return { kind: 'error', reason: 'You have hit your limit' } }
const fixed = (x) => { x.put('add.js', good); return 'Done now.' }
/** Ann meets the end of her plan. `at.plan` is what the service says. */
async function met(more = {}) {
  const at = { plan: 'full', asked: [] }
  const w = await world({ ...more, full: (mate, item, since) => { at.asked.push([mate, item.id, since]); return at.plan }, script: { ann: [hit, ...(more.ann ?? [fixed])], bob: [() => V('held')], cat: ['hang'] } })
  await w.until(() => at.asked.length > 0)
  const wait = async (n = 8) => { for (let i = 0; i < n; i += 1) { w.pass(3_600_000); await w.look() } }
  const ons = () => w.told.filter((t) => t.words.startsWith(OPEN))
  return { w, at, wait, ons }
}
const sum = (w) => ({ told: w.told.map((t) => `${t.mate}: ${t.words.slice(0, 50)}`), kinds: w.kinds(), blocked: w.state().blocked })

check('limit.goes-on.1 it waits for hours without being called stuck or quiet, and goes on once when the plan is open', async () => {
  const { w, at, wait, ons } = await met(); await wait()
  const still = { told: w.told.length, blocked: w.state().blocked, stage: w.state().stage }
  at.plan = 'open'
  const went = await w.until((s) => s.stage === 'breaking' || s.stage === 'reading')
  return { pass: still.told === 1 && still.blocked === undefined && still.stage === 'building' && went && ons().length === 1 && ons()[0].mate === 'ann' && /Handover \S+$/.test(ons()[0].words) && M.orderIn(ons()[0].words) === 'The room asked it to go on' && at.asked.every((a) => a[0] === 'ann' && a[1] === 't1' && a[2] === at.asked[0][2]), still, ...sum(w) }
})
check('limit.goes-on.2 until the service has said, nothing is decided, and any other error stops the work as before', async () => {
  const { w, at, wait, ons } = await met(); at.plan = 'asking'; await wait(2)
  const a = w.state().blocked === undefined
  const x = await world({ full: () => null, script: { ann: [hit], bob: [], cat: [] } }); await x.until(blocked)
  return { pass: a && ons().length === 0 && /stopped with an error: You have hit your limit/.test(x.state().blocked ?? '') && x.told.length === 1, ...sum(x) }
})
check('limit.once.1 one that meets the end of its plan twice in one go is yours to see', async () => {
  const { w, at, ons } = await met({ ann: [hit, fixed] }); at.plan = 'open'
  await w.until(() => ons().length === 1); at.plan = 'full'
  await w.until(blocked)
  return { pass: ons().length === 1 && /stopped with an error/.test(w.state().blocked ?? ''), ...sum(w) }
})
check('limit.once.2 the app closed and opened while it waited: it is told to go on once for each reason, and never again', async () => {
  const { w, at, wait, ons } = await met({ ann: [hit, fixed] })
  await w.reopen(); await w.until(() => w.told.length === 2 && at.asked.at(-1)[2] !== at.asked[0][2]); await wait(3)
  const closed = w.told[1]?.words.startsWith('The app was closed') && ons().length === 0
  at.plan = 'open'; await w.until(() => ons().length === 1)
  at.plan = 'full'; await w.until((s) => s.stage === 'breaking' || s.stage === 'reading' || blocked(s)); await w.reopen(); await w.until((s) => s.stage === 'reading' || blocked(s))
  return { pass: closed && ons().length === 1 && w.state().blocked === undefined, ...sum(w) }
})
check('limit.reopen.1 what the program itself said of a limit is never the agent’s answer after the app opens again', async () => {
  const ref = 'Handover x/1', turn = (role, text, model) => ({ id: text, role, at: 1, blocks: [{ type: 'text', text }], ...(model ? { model } : {}) })
  const of = (model) => M.goingOf({ snapshot: { status: 'not-started', queued: 0, pending: [] }, turns: [turn('user', `Build this.\n\n${ref}`), turn('assistant', 'You have hit your limit', model)] }, ref, false, undefined).kind
  return { pass: of('<synthetic>') === 'cut-off' && of('some-model') === 'ended', got: [of('<synthetic>'), of('some-model')] }
})
check('limit.yours.1 a room you stopped, work you dropped or gave away, and an agent you took over are told nothing', async () => {
  const acts = {
    stopped: async ({ w }) => w.edit((r) => ({ ...r, stopped: { at: Date.now() } })),
    dropped: async ({ w }) => w.you({ kind: 'dropped', by: 'you', why: 'Not now' }),
    given: async ({ w }) => w.you({ kind: 'assigned', agent: 't:cat', by: 'you' }),
    held: async ({ hold }) => { hold.on = true }
  }
  const got = await Promise.all(Object.entries(acts).map(async ([name, act]) => {
    const hold = { on: false }, m = await met({ held: () => hold.on })
    await act({ ...m, hold }); m.at.plan = 'open'; await m.wait(3)
    return [name, m.ons().length, m.w.told.filter((t) => t.mate === 'ann').length]
  }))
  return { pass: got.every(([, a, b]) => a === 0 && b === 1), got }
})
run()
