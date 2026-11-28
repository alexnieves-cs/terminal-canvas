/* A small store: one state object, replaced on change, read with a selector. */
import { useSyncExternalStore } from 'react'

export interface Store<T> { get(): T; set(fn: (s: T) => T): void; sub(f: () => void): () => void }

export function createStore<T>(init: T): Store<T> {
  let s = init
  const subs = new Set<() => void>()
  return {
    get: () => s,
    set: (fn) => { const n = fn(s); if (n !== s) { s = n; for (const f of subs) f() } },
    sub: (f) => { subs.add(f); return () => { subs.delete(f) } }
  }
}

export function useStore<T, U>(store: Store<T>, sel: (s: T) => U): U {
  return useSyncExternalStore(store.sub, () => sel(store.get()))
}
