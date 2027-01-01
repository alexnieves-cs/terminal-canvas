import { commandName, type Card, type Source } from '@shared/answers'
import type { OneEngine, Place } from '../contract'

/** M1232. What the answers' surfaces say. No React, so a check can read it. */

/** Where a claim is checked, in the fewest words that name it. */
export function sourceWords(s: Source, engine: OneEngine): string {
  if (s.at === 'floor') return 'All rooms'
  if (s.at === 'room') return nameOf(s, engine) ?? 'The room'
  if (s.at === 'proof') return `Proof of ${nameOf(s, engine) ?? 'a task that is gone'}`
  if (s.at === 'output') return `What ${commandName(s.command)} printed`
  const name = nameOf(s, engine)
  return name === undefined ? 'Its screen' : `${name}’s screen`
}

/** What the thing a source opens is called, where it has a name of its own. */
export function nameOf(s: Source, engine: OneEngine): string | undefined {
  if (s.at === 'proof') return engine.workItems.find((w) => w.id === s.itemId)?.title
  if (s.at === 'room') return engine.rooms.get()?.find((r) => r.id === s.roomId)?.name
  if (s.at !== 'screen') return undefined
  const seat = engine.rooms.get()?.flatMap((r) => r.team).find((x) => x.panelId === s.panelId)
  return engine.teammates?.find((t) => `t:${t.id}` === seat?.agentId)?.name
}

/**
 * A sentence cut at the names in it that a source opens, so the name itself is the way in. `rest`: the sources it
 * names nowhere, each to be shown after it. A name counts where it stands as itself, never inside another word.
 */
export function linked(text: string, from: readonly Source[], engine: OneEngine): { parts: { text: string; to?: Source }[]; rest: Source[] } {
  let parts: { text: string; to?: Source }[] = [{ text }]
  const rest: Source[] = []
  const named = from.map((s) => ({ s, name: nameOf(s, engine)?.trim() ?? '' })).sort((a, b) => b.name.length - a.name.length)
  for (const { s, name } of named) {
    let done = name === ''
    if (!done) {
      const i = parts.findIndex((p) => p.to === undefined && at(p.text, name) >= 0), p = parts[i]
      if (p === undefined) done = true
      else {
        // The quotes around a title go with it.
        const n = at(p.text, name), end = n + name.length, q = p.text[n - 1] === '“' && p.text[end] === '”' ? 1 : 0
        parts = [...parts.slice(0, i), { text: p.text.slice(0, n - q) }, { text: p.text.slice(n - q, end + q), to: s }, { text: p.text.slice(end + q) }, ...parts.slice(i + 1)].filter((x) => x.text !== '')
      }
    }
    if (done) rest.push(s)
  }
  return { parts, rest: from.filter((s) => rest.includes(s)) }
}
/** A one-letter name is an ordinary word too often to be made a link. */
function at(text: string, name: string): number {
  if (name.length < 2) return -1
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + 1)) if (!/[\p{L}\p{N}]/u.test((text[i - 1] ?? ' ') + (text[i + name.length] ?? ' '))) return i
  return -1
}

/** Undefined: it opens here, not somewhere else. */
export const placeOf = (s: Source): Place | undefined => (s.at === 'output' ? undefined
  : s.at === 'proof' ? { level: 'proof', roomId: s.roomId, itemId: s.itemId } : s.at === 'screen' ? { level: 'screen', roomId: s.roomId, panelId: s.panelId } : s.at === 'room' ? { level: 'room', roomId: s.roomId } : { level: 'floor' })

/** How a screen was opened (`outside`) does not make it another place. */
const spot = (p: Place): string => (p.level === 'floor' ? p.level : [p.level, p.roomId, p.level === 'screen' ? p.panelId : p.level === 'proof' ? p.itemId : ''].join('\n'))
export const samePlace = (a: Place, b: Place): boolean => spot(a) === spot(b)

/** What pressing a card does. */
export const openWords = (c: Card): string => (c.kind === 'work' ? 'Open the proof' : c.kind === 'run' ? 'Read what it printed' : c.kind === 'agent' && c.from.at === 'screen' ? 'Open its screen' : 'Open')

/** What there is to ask, for somebody who has not asked yet. Every one is answered from the record, at once and for nothing. */
export const STARTERS = ['What is waiting for me?', 'What changed today?', 'Who is stuck?', 'What did this cost?', 'Is it safe to accept?'] as const
