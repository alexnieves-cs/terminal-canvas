import type { MoveChanges, MovePlan, Placement, PlannedRoom } from '@shared/moving'
import { ROOM_TEAM_MAX, ROOM_YOURS_MAX } from '@shared/rooms'

/** M1302. What the moving screens say that is worked out and not only written. */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
const and = (parts: readonly string[]): string => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`)

/** A name in the middle of a sentence. */
export const short = (name: string): string => { const c = [...name]; return c.length > 32 ? `${c.slice(0, 31).join('').trimEnd()}…` : name }

export const inRoom = (r: PlannedRoom): string => and([...(r.agents.length === 0 ? [] : [count(r.agents.length, 'agent')]), ...(r.tasks.length === 0 ? [] : [count(r.tasks.length, 'task')]), ...(r.yours.length === 0 ? [] : [count(r.yours.length, 'terminal of yours', 'terminals of yours')])])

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

/**
 * What main is asked, of what the person did. A name that is being typed has nothing in it for a moment, and what was put
 * in a room that is left out stays with it: brought back, the room has it again.
 */
export function askedOf(c: MoveChanges): MoveChanges {
  const without = c.without ?? [], put = Object.entries(c.put ?? {}), gone = put.filter(([, to]) => without.includes(to))
  return {
    names: Object.fromEntries(Object.entries(c.names ?? {}).filter(([, name]) => /[^\s\p{Cf}]/u.test(name))),
    without: [...new Set([...without, ...gone.map(([ref]) => ref)])],
    put: Object.fromEntries(put.filter(([, to]) => !without.includes(to)))
  }
}

/** Of what they asked for, what could not be done and why. A name for a room that is no longer made is nothing they need to hear about. */
export function trouble(plan: MovePlan, asked: MoveChanges): string | null {
  const things = plan.unmet.flatMap((ref) => {
    const to = asked.put?.[ref], thing = plan.fates.find((f) => f.thing.ref === ref)?.thing
    return to === undefined || thing === undefined ? [] : [{ name: `“${thing.name}”`, here: plan.rooms.some((r) => r.key === to), own: thing.kind === 'terminal' && (plan.rooms.find((r) => r.key === to)?.yours.length ?? 0) >= ROOM_YOURS_MAX }]
  })
  if (things.length === 0) return null
  const why = [...(things.some((t) => t.here && !t.own) ? [`A room holds at most ${ROOM_TEAM_MAX} agents, and an agent is in one room.`] : []), ...(things.some((t) => t.own) ? [`A room holds at most ${ROOM_YOURS_MAX} terminals of yours.`] : []), ...(things.some((t) => !t.here) ? ['The room it was for is not here now.'] : [])]
  return `This could not be done: ${and(things.map((t) => t.name))}. ${why.join(' ')}`
}
