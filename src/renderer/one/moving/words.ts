import type { MovePlan, Placement, PlannedRoom } from '@shared/moving'

/** M1302. What the moving screens say that is worked out and not only written. */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
const and = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`)

export const inRoom = (r: PlannedRoom): string => and([...(r.agents.length === 0 ? [] : [count(r.agents.length, 'agent')]), ...(r.tasks.length === 0 ? [] : [count(r.tasks.length, 'task')])])

export function sumOf(plan: MovePlan): string {
  const tasks = plan.rooms.reduce((n, r) => n + r.tasks.length, 0), agents = plan.rooms.reduce((n, r) => n + r.agents.length, 0)
  return and([...(tasks === 0 ? [] : [count(tasks, 'task')]), ...(agents === 0 ? [] : [count(agents, 'agent')])])
}

/** What stays, by why it does. What a person made comes before what only joins it. The app's own lists, which every workspace has, are not of this canvas. */
export function staying(plan: MovePlan): { why: string; things: Placement[] }[] {
  const groups = new Map<string, Placement[]>()
  for (const p of plan.fates) {
    if (p.fate.kind !== 'stays' || (p.thing.wide === true && p.thing.sort !== 'teammate')) continue
    // A teammate with nothing here is not something on this canvas that stays.
    if (p.thing.sort === 'teammate' && p.fate.why.startsWith('It has no conversation')) continue
    groups.set(p.fate.why, [...(groups.get(p.fate.why) ?? []), p])
  }
  const rank = (p: Placement | undefined): number => (p === undefined ? 9 : p.thing.sort === 'task' ? 0 : p.thing.sort === 'panel' ? 1 : p.thing.sort === 'teammate' ? 2 : 3)
  return [...groups].map(([why, things]) => ({ why, things })).sort((a, b) => rank(a.things[0]) - rank(b.things[0]))
}

/** The names of what could not be done, a room's or a thing's. */
export const unmetNames = (plan: MovePlan): string => and(plan.unmet.map((x) => `“${plan.rooms.find((r) => r.key === x)?.name ?? plan.fates.find((f) => f.thing.ref === x)?.thing.name ?? 'something that is gone'}”`))
