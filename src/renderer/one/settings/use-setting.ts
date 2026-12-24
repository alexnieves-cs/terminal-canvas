import { useCallback, useState, useSyncExternalStore } from 'react'
import { settingDef, type SettingValue } from '@shared/settings-schema'

/** What is kept, for the sheet and for whatever in the new window obeys it. One copy, read again after any write, whoever made it. */
let kept: ReadonlyMap<string, SettingValue> = new Map()
const listeners = new Set<() => void>()
let started = false
let asked = 0

function read(): void {
  const mine = ++asked
  window.canvas.settings.list().then((rows) => {
    // Two writes close together: the older answer may arrive last.
    if (mine !== asked) return
    kept = new Map(rows.map((r) => [r.id, r.value]))
    for (const l of listeners) l()
  }).catch((e: unknown) => console.warn(`the settings could not be read: ${String(e)}`))
}
function subscribe(l: () => void): () => void {
  if (!started) { started = true; read(); window.canvas.settings.onChanged(read) }
  listeners.add(l)
  return () => { listeners.delete(l) }
}

/** For something that is not drawn. Until the first read, the setting's default. */
export function settingNow<T extends SettingValue>(id: string): T { return (kept.get(id) ?? settingDef(id)?.default) as T }

export interface Setting<T> { value: T; set: (value: T) => void; /** Why the last change was not kept. */ problem: string | null }

export function useSetting<T extends SettingValue>(id: string): Setting<T> {
  const value = useSyncExternalStore(subscribe, () => settingNow<T>(id), () => settingNow<T>(id))
  const [problem, setProblem] = useState<string | null>(null)
  const set = useCallback((next: T) => {
    setProblem(null)
    window.canvas.settings.set(id, next).catch((e: unknown) => setProblem(`That was not saved: ${e instanceof Error ? e.message : String(e)}`))
  }, [id])
  return { value, set, problem }
}
