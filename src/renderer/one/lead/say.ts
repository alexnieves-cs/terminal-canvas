import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sendRefusalSentence } from '@shared/agent-session'
import { isChatPanel } from '@renderer/panels/panels'
import { panelPath } from '@renderer/palette/panel-name'
import type { PromptAttachment } from '@renderer/eight'
import type { OneEngine } from '../contract'

/** M1132. What the prompt bar needs from the window: files by path, a folder, and the agent on the screen. */

export interface Brought extends PromptAttachment { path?: string }

/** A dropped file is on disk already. A pasted picture is not, so the app keeps it and says where. */
async function pathOf(file: File): Promise<{ path: string } | { problem: string }> {
  const path = window.canvas.file.pathForFile(file)
  if (path !== '') return { path }
  if (!file.type.startsWith('image/')) return { problem: 'could not be found on this computer' }
  const kept = await window.canvas.asset.put({ bytes: new Uint8Array(await file.arrayBuffer()) })
  return kept.kind === 'stored' ? { path: kept.path } : { problem: kept.reason }
}

export interface Files {
  list: readonly Brought[]
  add: (files: File[]) => void
  remove: (id: string) => void
  /** These have arrived. One attached since then stays. */
  sent: (gone: readonly Brought[]) => void
  /** Every one of them, once it is known where it is or why it could not be taken. */
  ready: () => Promise<readonly Brought[]>
}
export function useFiles(): Files {
  const [list, setList] = useState<readonly Brought[]>([])
  const latest = useRef(list)
  const pending = useRef(new Set<Promise<void>>())
  const change = useCallback((fn: (l: readonly Brought[]) => readonly Brought[]) => { latest.current = fn(latest.current); setList(latest.current) }, [])
  return useMemo(() => ({
    list,
    add: (files) => {
      for (const file of files) {
        const id = crypto.randomUUID()
        change((l) => [...l, { id, name: file.name, kind: file.type.startsWith('image/') ? 'picture' : 'file' }])
        const job = pathOf(file).catch((e: unknown) => ({ problem: e instanceof Error ? e.message : String(e) })).then((got) => { change((l) => l.map((a) => (a.id === id ? { ...a, ...got } : a))) })
        pending.current.add(job)
        void job.finally(() => pending.current.delete(job))
      }
    },
    remove: (id) => change((l) => l.filter((a) => a.id !== id)),
    sent: (gone) => change((l) => l.filter((a) => !gone.some((g) => g.id === a.id))),
    ready: async () => { await Promise.all([...pending.current]); return latest.current }
  }), [list, change])
}

/** The repository somebody most likely means: the one most of the canvas is already in. */
export function useLikelyFolder(engine: OneEngine, wanted: boolean): string | undefined {
  const [folder, setFolder] = useState<string>()
  const ref = useRef(engine)
  ref.current = engine
  useEffect(() => {
    if (!wanted) return undefined
    let gone = false
    void (async () => {
      const counts = new Map<string, number>()
      for (const p of ref.current.panelsRef.current) { const dir = panelPath(p); if (dir !== undefined) counts.set(dir, (counts.get(dir) ?? 0) + 1) }
      for (const [dir] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)) {
        const root = await window.canvas.git.root(dir).catch(() => null)
        if (gone) return
        if (root !== null) { setFolder(root); return }
      }
    })()
    return () => { gone = true }
  }, [wanted])
  return folder
}

/** The agent whose screen this is, hears it. Undefined: it was sent, or it will be when its turn ends. */
export async function tellAgent(engine: OneEngine, panelId: string, text: string): Promise<string | undefined> {
  const panel = engine.panelsRef.current.find((p) => p.rect.id === panelId)
  if (panel === undefined) return 'This agent has no screen open'
  if (!isChatPanel(panel)) return 'This agent works in a terminal. Type to it there'
  return sendRefusalSentence(await window.canvas.agentSession.send(panelId, text, [])) ?? undefined
}
