import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { serialiseLayout, type LayoutSnapshot } from '../shared/layout-schema'
import { makeRooms, planMove, unmakeRooms, type MoveChanges, type MoveLook, type MoveMade, type MovePlan, type MoveUndone } from '../shared/moving'
import { ROOMS_MAX, type Room, type RoomsSave, type RoomsSaveResult } from '../shared/rooms'
import { STAYS } from '../shared/moving/words'
import { resolveSetting } from '../shared/settings-schema'
import { writeFileAtomicDurable } from './atomic-file'

/**
 * M1301. The move itself: a saved canvas becomes rooms, and stops being them again.
 *
 * It only adds rooms. No panel, task, conversation or teammate is written to, so
 * the canvas goes on as it was, whatever is going in it keeps going, and taking
 * the rooms away again is the whole of the undo.
 *
 * The layout from before is kept all the same, in a file of its own that nothing
 * trims: the snapshots of saves are twenty, and a day of work pushes this one out.
 * It is written FIRST. With no copy there is no move.
 */
export interface MovingDeps {
  /** Where the layouts from before are kept: `<dir>/<move id>.json`. */
  dir: string
  store: {
    current(): LayoutSnapshot
    /** A newer app wrote the file, so what is open here is an empty canvas and not the person's. */
    backupWritten(): boolean
    rooms(workspaceId: string): Room[]
    saveRooms(workspaceId: string, save: RoomsSave): RoomsSaveResult
  }
  now?: () => number
}

export interface Moving {
  look(workspaceId: unknown, changes?: unknown): MoveLook
  make(workspaceId: unknown, changes: unknown, seal: unknown): MoveMade
  undo(workspaceId: unknown, moveId: unknown): MoveUndone
}

const away = { kind: 'refused', reason: 'This window cannot bring a canvas into rooms' } as const
export const INERT_MOVING: Moving = { look: () => away, make: () => away, undo: () => away }

const text = (v: unknown): v is string => typeof v === 'string'
const words = (v: unknown): Record<string, string> => typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => text(e[1]))) : {}

/** From the window, so read and not trusted. What is not a change is not one. */
export function changesFrom(v: unknown): MoveChanges {
  const c = (typeof v === 'object' && v !== null ? v : {}) as { names?: unknown; without?: unknown; put?: unknown }
  return { names: words(c.names), without: Array.isArray(c.without) ? c.without.filter(text) : [], put: words(c.put) }
}

/** What the plan would DO. A panel renamed on the canvas between the look and the yes is no other plan unless a room says so. */
export const sealOf = (plan: MovePlan): string => createHash('sha256').update(JSON.stringify([plan.workspaceId, plan.rooms, plan.unmet])).digest('hex')

/** Made once the layout has been read, because it asks then whether the window was given that layout. */
export function createMoving(deps: MovingDeps): Moving {
  const now = deps.now ?? Date.now
  const refused = (reason: string): { kind: 'refused'; reason: string } => ({ kind: 'refused', reason })

  const restores = (): boolean => resolveSetting(deps.store.current().preferences, 'restore.layout') !== false
  // As it was when the window got its canvas, or at any look since: turned on again, the file is still the older one.
  let wasOff = !restores()

  function look(workspaceId: unknown, changes?: unknown): MoveLook {
    // Said and not planned: "nothing to bring" would be wrong of a canvas this app cannot read.
    if (deps.store.backupWritten()) return { kind: 'refused', newer: true, reason: 'A newer Terminal Canvas saved your canvas, and this one cannot read it. It is kept beside this app’s own file, with .bak on the end of its name' }
    // Then the file still holds the panels from before that was turned off, and the canvas on screen is another one. It does not
    // say to turn it on: the next save would put what is on screen over them.
    if (!restores()) wasOff = true
    if (wasOff) return refused('“Restore panel layout” is off, or was when the app opened, so the app has not kept the canvas you see and cannot bring it into rooms')
    const plan = text(workspaceId) ? planMove(deps.store.current(), workspaceId, changesFrom(changes)) : null
    if (plan === null) return refused('That workspace is not here')
    return { kind: 'plan', plan, seal: sealOf(plan) }
  }

  return {
    look,
    make(workspaceId, changes, seal) {
      const seen = look(workspaceId, changes)
      if (seen.kind === 'refused') return seen
      const { plan } = seen
      if (seen.seal !== seal) return { kind: 'changed', plan, seal: seen.seal }
      const full = STAYS.tooMany(ROOMS_MAX)
      if (plan.rooms.length === 0) return refused(plan.fates.some((f) => f.fate.kind === 'stays' && f.fate.why === full) ? full : 'There is nothing to bring into a room')
      let at = now()
      // Two workspaces moved in one instant would share an id, and the second would write over the first one's copy.
      while (existsSync(join(deps.dir, `${at.toString(36)}.json`))) at += 1
      const id = at.toString(36), copy = join(deps.dir, `${id}.json`)
      const made = makeRooms(plan, deps.store.rooms(plan.workspaceId), { id, at })
      if (!made.ok) return refused(made.reason)
      try {
        // Everything the store writes, and only that: settings are a view of the preferences.
        const { settings: _view, ...onDisk } = deps.store.current()
        writeFileAtomicDurable(copy, serialiseLayout(onDisk), { mkdir: true, mode: 0o600 })
      } catch (error) {
        return refused(`Your canvas as it is now could not be kept, so nothing was moved (${(error as NodeJS.ErrnoException).code ?? 'the copy could not be made'}). Check that the disk is not full and that the app may write to its own folder`)
      }
      const saved = deps.store.saveRooms(plan.workspaceId, { rooms: made.value, removed: [] })
      if (saved.kind === 'saved') return { kind: 'moved', moveId: id, roomIds: made.value.map((r) => r.id) }
      // The canvas from before a move that was not made is only clutter.
      try { rmSync(copy, { force: true }) } catch { /* it does no harm */ }
      return refused(saved.kind === 'stale' ? 'The rooms changed at the same moment. Try again' : saved.reason)
    },
    undo(workspaceId, moveId) {
      if (!text(workspaceId) || !text(moveId) || !/^[\w-]{1,60}$/.test(moveId)) return refused('That move is not here')
      const before = deps.store.rooms(workspaceId)
      const left = unmakeRooms(before, moveId)
      if (!left.ok) return refused(left.reason)
      const removed = before.filter((r) => !left.value.some((x) => x.id === r.id)).map(({ id, rev }) => ({ id, rev }))
      if (removed.length === 0) return refused('That move is not here')
      // Somebody one of these rooms was lent goes home, so the room they came from changed too.
      const was = new Map(before.map((r) => [r.id, JSON.stringify(r)]))
      const saved = deps.store.saveRooms(workspaceId, { rooms: left.value.filter((r) => was.get(r.id) !== JSON.stringify(r)), removed })
      if (saved.kind === 'saved') return { kind: 'undone', roomIds: removed.map((r) => r.id) }
      return refused(saved.kind === 'stale' ? 'The rooms changed at the same moment. Try again' : saved.reason)
    }
  }
}
