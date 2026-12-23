import type { PromptAttachment } from '@renderer/eight'

/**
 * M1132. What is written in the prompt bar and not sent, one for each
 * workspace. Outside React, because the bar goes when another workspace opens:
 * a sentence still being sent, or a picture still being kept, has to arrive
 * where it was written and not in whichever bar is on screen by then.
 */
export interface Brought extends PromptAttachment { path?: string }
export interface Written { text: string; files: readonly Brought[]; sending: boolean }

export interface Unsent {
  get(): Written
  subscribe(fn: () => void): () => void
  write(text: string): void
  sending(on: boolean): void
  add(files: File[]): void
  remove(id: string): void
  /** The files here now, once it is known where each is or why it could not be taken. One attached while waiting is not among them. */
  ready(): Promise<readonly Brought[]>
  /** These words and files have arrived. What was written or attached since then stays. */
  sent(text: string, files: readonly Brought[]): void
  /** Words and files that were on their way, back before what is here. */
  back(words: readonly string[], paths: readonly string[]): void
}

/** A dropped file is on disk already. A pasted picture is not, so the app keeps it and says where. */
async function pathOf(file: File): Promise<{ path: string } | { problem: string }> {
  const path = window.canvas.file.pathForFile(file)
  if (path !== '') return { path }
  if (!file.type.startsWith('image/')) return { problem: 'could not be found on this computer' }
  const kept = await window.canvas.asset.put({ bytes: new Uint8Array(await file.arrayBuffer()) })
  return kept.kind === 'stored' ? { path: kept.path } : { problem: kept.reason }
}

function createUnsent(): Unsent {
  let now: Written = { text: '', files: [], sending: false }
  const listeners = new Set<() => void>(), jobs = new Map<string, Promise<void>>()
  const set = (p: Partial<Written>): void => { now = { ...now, ...p }; for (const fn of [...listeners]) fn() }
  return {
    get: () => now,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
    write: (text) => set({ text }),
    sending: (sending) => set({ sending }),
    add(files) {
      for (const file of files) {
        const id = crypto.randomUUID()
        set({ files: [...now.files, { id, name: file.name, kind: file.type.startsWith('image/') ? 'picture' : 'file' }] })
        jobs.set(id, pathOf(file).catch((e: unknown) => ({ problem: e instanceof Error ? e.message : String(e) })).then((got) => {
          jobs.delete(id)
          set({ files: now.files.map((a) => (a.id === id ? { ...a, ...got } : a)) })
        }))
      }
    },
    remove: (id) => set({ files: now.files.filter((a) => a.id !== id) }),
    async ready() {
      const ids = now.files.map((a) => a.id)
      await Promise.all(ids.map((id) => jobs.get(id)))
      return now.files.filter((a) => ids.includes(a.id))
    },
    sent: (text, files) => set({ text: now.text === text ? '' : now.text, files: now.files.filter((a) => !files.some((g) => g.id === a.id)) }),
    back: (words, paths) => set({
      text: [...words, now.text].filter((s) => s.trim() !== '').join('\n'),
      files: [...paths.map((path): Brought => ({ id: crypto.randomUUID(), path, name: path.split('/').pop() ?? path, kind: /\.(?:png|jpe?g|gif|webp|avif|heic)$/i.test(path) ? 'picture' : 'file' })), ...now.files]
    })
  }
}

const all = new Map<string, Unsent>()
export function unsentOf(workspaceId: string): Unsent {
  const had = all.get(workspaceId)
  if (had !== undefined) return had
  const made = createUnsent()
  all.set(workspaceId, made)
  return made
}
