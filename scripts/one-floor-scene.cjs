'use strict'
/** Rooms made through the app's own moves and reports, for a suite that needs a floor with something on it. `agents` are panel ids, `tasks` ids on the board. */
const NOW = 1_766_500_000_000
exports.roomScene = (r, agents, tasks = ['w1', 'w2', 'p1']) => {
  let list = [], at = NOW, n = 0
  const must = (x) => { if (!x.ok) throw new Error(x.reason); return x.value }
  const add = (id, name, goal) => { list = [...list, must(r.newRoom({ id, name, goal, at: at += 1000 }))] }
  const move = (act, why, by = 'lead') => { n += 1; list = must(r.makeMove(list, act, { id: `m${n}`, at: at += 1000, by, ...(why === undefined ? {} : { why }) })) }
  const report = (roomId, itemId, event) => { list = list.map((x) => (x.id === roomId ? must(r.recordHandover(x, itemId, { at: at += 1000, ...event }, [])) : x)) }
  const [w1, w2, p1] = tasks
  const [a, b, c, d, e, f, g, h] = agents.map((id) => `p:${id}`)
  add('web', 'Web app', 'Members can take their recipes with them')
  add('pay', 'Payments', 'No charge is ever taken twice')
  add('api', 'Search API', 'Answers in 80 milliseconds')
  for (const [roomId, agentId] of [['web', a], ['web', b], ['web', c], ['pay', d], ['pay', e], ['pay', f], ['api', g], ['api', h]]) move({ kind: 'hire', roomId, agentId, panelId: agentId.slice(2) }, 'The work needs somebody')
  move({ kind: 'plan', roomId: 'web', work: [{ itemId: w1 }, { itemId: w2, after: [w1] }] }, 'Hardest part first')
  move({ kind: 'plan', roomId: 'pay', work: [{ itemId: p1 }] }, 'One thing at a time')
  const change = { base: 'b'.repeat(40), content: 'c'.repeat(32) }
  report('web', w1, { kind: 'assigned', agent: a, panelId: a.slice(2), by: 'lead' })
  report('pay', p1, { kind: 'assigned', agent: d, panelId: d.slice(2), by: 'lead' })
  report('pay', p1, { kind: 'built', agent: d, panelId: d.slice(2), change, said: 'Every retry now carries a key' })
  report('pay', p1, { kind: 'blocked', why: 'The test needs a clean database' })
  return { rooms: list, move, now: () => list, agents: { a, b, c, d, e, f, g, h } }
}
