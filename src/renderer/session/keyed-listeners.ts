/**
 * M767. The per-key listener set every keyed store here carried its own copy
 * of: a `Map<key, Set<listener>>`, a subscribe that adds and, on the last
 * unsubscribe, drops the key, and a notify. One copy, so the "drop the empty
 * set" half cannot be forgotten again (last-line-store's never dropped it, so
 * every id a card ever showed kept a key for the life of the renderer).
 *
 * The VALUE half stays in each store on purpose: what a snapshot is, when it
 * counts as changed, and that the hook hands React the STORED object (never
 * one built per call, which useSyncExternalStore reads as a new value every
 * render and loops on) differ per store and are each store's to state.
 */
export interface KeyedListeners<K> {
  /** For useSyncExternalStore's first argument. Returns the unsubscribe. */
  subscribe(key: K, listener: () => void): () => void
  /** Calls every listener on `key`, none when nobody listens. */
  notify(key: K): void
  /** Does anybody listen on `key`? For a caller that would do work only to notify. */
  has(key: K): boolean
  /** How many keys have a listener now. For checks. */
  keys(): number
}

export function createKeyedListeners<K>(): KeyedListeners<K> {
  const byKey = new Map<K, Set<() => void>>()
  return {
    subscribe(key, listener) {
      let set = byKey.get(key)
      if (set === undefined) { set = new Set(); byKey.set(key, set) }
      set.add(listener)
      const mine = set
      return () => {
        mine.delete(listener)
        // Only the set this subscription joined: a later subscriber may have
        // made a fresh one for the same key after this one emptied.
        if (mine.size === 0 && byKey.get(key) === mine) byKey.delete(key)
      }
    },
    notify(key) {
      const set = byKey.get(key)
      if (set === undefined) return
      for (const listener of [...set]) listener()
    },
    has: (key) => byKey.has(key),
    keys: () => byKey.size
  }
}
