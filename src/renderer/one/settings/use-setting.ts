import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { settingDef, type SettingValue } from '@shared/settings-schema'

/** What is kept, for the sheet and for whatever in the new window obeys it. One copy, read again after any write, whoever made it. */
let kept: ReadonlyMap<string, SettingValue> = new Map()
/** Why the last reading failed. What is shown then is not known to be what is kept. */
let unread: string | null = null
const listeners = new Set<() => void>()
let listening = false
let asked = 0

/** What went wrong, without the wrapping a failed call to the main process comes in. */
const plain = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': /, '').replace(/^(?:\w*Error: )+/, '')

function read(): void {
  const mine = ++asked
  const answer = (rows: ReadonlyMap<string, SettingValue>, problem: string | null): void => {
    // Two writes close together: the older answer may arrive last.
    if (mine !== asked) return
    kept = rows
    unread = problem
    for (const l of listeners) l()
  }
  window.canvas.settings.list().then((rows) => answer(new Map(rows.map((r) => [r.id, r.value])), null)).catch((e: unknown) => answer(kept, plain(e)))
}
/** From the first that asks, whether or not it is drawn; and again after a reading that failed. */
function begin(): void {
  if (!listening) { listening = true; window.canvas.settings.onChanged(read); read() }
  else if (unread !== null) { unread = null; read() }
}
function subscribe(l: () => void): () => void {
  begin()
  listeners.add(l)
  return () => { listeners.delete(l) }
}
const valueOf = <T extends SettingValue>(id: string): T => (kept.get(id) ?? settingDef(id)?.default) as T

/** For something that is not drawn. The schema's default until the first reading has come back, which `one/settings` asks for as the window opens. */
export function settingNow<T extends SettingValue>(id: string): T { begin(); return valueOf<T>(id) }

export interface Setting<T> { value: T; set: (value: T) => void; /** Why the last change was not kept. */ problem: string | null }

export function useSetting<T extends SettingValue>(id: string): Setting<T> {
  const value = useSyncExternalStore(subscribe, () => valueOf<T>(id), () => valueOf<T>(id))
  const [problem, setProblem] = useState<string | null>(null)
  const last = useRef(0)
  const set = useCallback((next: T) => {
    const mine = ++last.current
    setProblem(null)
    // One that failed after a later one was kept has nothing left to say.
    window.canvas.settings.set(id, next).catch((e: unknown) => { if (mine === last.current) setProblem(`That was not saved: ${plain(e)}`) })
  }, [id])
  return { value, set, problem }
}
/** Why the settings could not be read, or null. */
export const useUnread = (): string | null => useSyncExternalStore(subscribe, () => unread, () => null)
