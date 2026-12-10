import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { RESET_MARKER, resetDataPaths, resetDecision, type ResetDataWhere } from '../shared/reset-data'

/**
 * M884 (IN4). The second half of Reset app data: run at launch, BEFORE
 * createStores opens a file, and only when the relaunch that the
 * confirmation asked for carries RESET_DATA_FLAG AND the fresh marker that
 * a yes in the dialog leaves (the flag alone is not a person's yes). Each path goes on its own,
 * so one that is missing or refused does not keep the rest; the launch then
 * goes on as a first run. Returns what it removed, for the startup log.
 */
export function wipeAppDataIfAsked(argv: readonly string[], where: ResetDataWhere, now: number = Date.now()): string[] {
  const marker = where.userData === '' ? '' : join(where.userData, RESET_MARKER)
  let markerText: string | null = null
  try { markerText = marker === '' ? null : readFileSync(marker, 'utf8') } catch { markerText = null }
  const decision = resetDecision(argv, markerText, now)
  if (decision !== 'wipe') {
    // One-shot: a marker that did not lead to a wipe is spent all the same.
    if (markerText !== null) rmSync(marker, { force: true })
    if (decision !== 'none') console.warn(`[reset] --tc-reset-data ignored: ${decision === 'no-marker' ? 'no confirmation marker' : 'the confirmation marker is stale'}, nothing removed`)
    return []
  }
  const removed: string[] = []
  for (const path of resetDataPaths(where)) {
    try {
      rmSync(path, { recursive: true, force: true })
      removed.push(path)
    } catch (error) {
      console.warn(`[reset] could not remove ${path}`, error)
    }
  }
  // userData normally goes with the list; when it is not on it, the marker goes alone.
  rmSync(marker, { force: true })
  console.log(`[reset] app data reset: ${removed.length} path${removed.length === 1 ? '' : 's'} removed`)
  return removed
}
