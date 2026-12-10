import { rmSync } from 'node:fs'
import { RESET_DATA_FLAG, resetDataPaths, type ResetDataWhere } from '../shared/reset-data'

/**
 * M884 (IN4). The second half of Reset app data: run at launch, BEFORE
 * createStores opens a file, and only when the relaunch that the
 * confirmation asked for carries RESET_DATA_FLAG. Each path goes on its own,
 * so one that is missing or refused does not keep the rest; the launch then
 * goes on as a first run. Returns what it removed, for the startup log.
 */
export function wipeAppDataIfAsked(argv: readonly string[], where: ResetDataWhere): string[] {
  if (!argv.includes(RESET_DATA_FLAG)) return []
  const removed: string[] = []
  for (const path of resetDataPaths(where)) {
    try {
      rmSync(path, { recursive: true, force: true })
      removed.push(path)
    } catch (error) {
      console.warn(`[reset] could not remove ${path}`, error)
    }
  }
  console.log(`[reset] app data reset: ${removed.length} path${removed.length === 1 ? '' : 's'} removed`)
  return removed
}
