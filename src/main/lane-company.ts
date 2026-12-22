import { readFileSync } from 'node:fs'
import { writeFileAtomic } from './atomic-file'

/**
 * M961. WHO WAS EVER IN A LANE. A review baseline goes when its panel closes,
 * so once another agent's panel is shut nothing says its work is in the same
 * folder, and a shared lane would read as one agent's. This keeps the ids by
 * folder, in its own file, and only the rules read it. It is asked for the ids
 * that are NOT the task's, so an id it holds for too long costs a rule a merge
 * the person then makes; one it lost would cost them the reason not to.
 */
export interface LaneCompany {
  note(panelId: string, cwd: string): void
  /** Every id that was opened in this folder or below it. Null when that cannot be said. */
  in(lane: string): string[] | null
}

/** Past this many in one folder it is shared by any reading, and the rest are not kept. */
const COMPANY_MAX = 64

export function createLaneCompany(deps: { file: string; real: (p: string) => string; exists: (p: string) => boolean }): LaneCompany {
  /** `undefined` until read; `null` once the file cannot be read or written: from there nothing can be said. */
  let book: Map<string, string[]> | null | undefined
  const load = (): Map<string, string[]> | null => {
    if (book !== undefined) return book
    try {
      const raw = JSON.parse(readFileSync(deps.file, 'utf8')) as { v?: unknown; lanes?: unknown }
      const lanes = raw?.v === 1 && typeof raw.lanes === 'object' && raw.lanes !== null ? Object.entries(raw.lanes) : null
      book = lanes !== null && lanes.every(([, ids]) => Array.isArray(ids) && ids.every((i) => typeof i === 'string')) ? new Map(lanes as [string, string[]][]) : null
    } catch (e) {
      book = (e as NodeJS.ErrnoException).code === 'ENOENT' ? new Map() : null
    }
    return book
  }
  return {
    note(panelId, cwd) {
      const b = load()
      if (b === null) return
      const at = deps.real(cwd)
      const ids = b.get(at) ?? []
      if (ids.includes(panelId) || ids.length >= COMPANY_MAX) return
      b.set(at, [...ids, panelId])
      // A removed worktree takes its record with it.
      for (const dir of b.keys()) if (dir !== at && !deps.exists(dir)) b.delete(dir)
      try { writeFileAtomic(deps.file, JSON.stringify({ v: 1, lanes: Object.fromEntries(b) }), { mkdir: true, mode: 0o600 }) } catch { book = null }
    },
    in(lane) {
      const b = load()
      return b === null ? null : [...b].flatMap(([dir, ids]) => (dir === lane || dir.startsWith(`${lane}/`) ? ids : []))
    }
  }
}
