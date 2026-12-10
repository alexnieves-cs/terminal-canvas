import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isRolloutFor, readCodexSession, type CodexSessionRead } from '../shared/codex-session-file'

/**
 * M848 (AG5). The real-fs half of `shared/codex-session-file.ts`: find a
 * thread's rollout under `<codexHome>/sessions/YYYY/MM/DD/` and read it.
 *
 * The folder is dated by when the thread STARTED, and a resumed thread keeps
 * writing to its first file, so the search walks the days newest first and
 * stops at the first match; a found path is remembered per thread, so a long
 * chat walks once. Never throws: a missing folder, an unreadable file or a
 * thread with no file yet is `undefined`, which the caller reads as "nothing
 * known", never as zero.
 */

/** Where codex keeps its state: CODEX_HOME, else `~/.codex`, from the env the CLI runs under. */
export function codexHomeOf(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const set = env.CODEX_HOME
  if (typeof set === 'string' && set.trim() !== '') return set
  const home = env.HOME
  return typeof home === 'string' && home !== '' ? join(home, '.codex') : undefined
}

const dirsDesc = async (dir: string): Promise<string[]> => {
  try {
    return (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory() && /^\d+$/.test(d.name)).map((d) => d.name).sort().reverse()
  } catch {
    return []
  }
}

/** How many day folders a search opens at most: a year of daily use, newest first. */
const MAX_DAYS = 400

export async function findCodexRollout(codexHome: string, threadId: string): Promise<string | undefined> {
  if (threadId === '') return undefined
  const root = join(codexHome, 'sessions')
  let days = 0
  for (const y of await dirsDesc(root)) {
    for (const m of await dirsDesc(join(root, y))) {
      for (const d of await dirsDesc(join(root, y, m))) {
        if (++days > MAX_DAYS) return undefined
        const dir = join(root, y, m, d)
        let names: string[]
        try { names = await readdir(dir) } catch { continue }
        const hit = names.find((n) => isRolloutFor(n, threadId))
        if (hit !== undefined) return join(dir, hit)
      }
    }
  }
  return undefined
}

export interface CodexSessionReader {
  /** The thread's tokens per model, read from its rollout now; undefined when there is none to read. */
  read(threadId: string): Promise<CodexSessionRead | undefined>
}

export function createCodexSessionReader(codexHome: () => string | undefined): CodexSessionReader {
  const found = new Map<string, string>()
  return {
    async read(threadId) {
      const home = codexHome()
      if (home === undefined || threadId === '') return undefined
      let path = found.get(threadId)
      if (path === undefined) {
        path = await findCodexRollout(home, threadId)
        if (path === undefined) return undefined
        found.set(threadId, path)
      }
      let text: string
      try { text = await readFile(path, 'utf8') } catch { found.delete(threadId); return undefined }
      const read = readCodexSession(text)
      // A file that names another thread is not this thread's, whatever its name says.
      if (read === undefined || (read.threadId !== undefined && read.threadId !== threadId)) return undefined
      return read
    }
  }
}
