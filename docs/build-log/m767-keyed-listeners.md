# M767: one keyed listener set for the session stores

Refactor audit finding 7.

Ten stores in `src/renderer/session/` (agent-state, file, last-active, last-line, live-session,
machine-cost, scrollback, subagent, toolbox, usage) each carried the same `Map<key, Set<listener>>`
with a hand-written subscribe and notify. They now use `createKeyedListeners()` from
`session/keyed-listeners.ts`.

- **A small leak fixed on the way.** `last-line-store`'s inline subscribe never removed an empty
  set, so every id a card ever showed kept a map key for the life of the renderer. The shared
  subscribe drops the key on the last unsubscribe, and only if the set is still the one it joined,
  so a stale unsubscribe cannot drop a newer subscriber.
- **notify iterates a copy**, so a listener that unsubscribes or subscribes while being called
  cannot change who else is called in the same round.
- **The value half stays in each store.** What a snapshot is, when it counts as changed, and that a
  hook hands React the stored object (never a fresh one, which `useSyncExternalStore` reads as a
  change every render) differ per store, so the factory takes none of it.
- Left alone: the eight keyed stores outside `session/` (chat, watcher, skill trail, agent links,
  edge activity, template draft, pool, and the global-set stores). Each is owned by an area that
  other threads are editing now, and they can move to the factory when next touched.
- `verify:usage keyed.1` drives the factory in plain node: a key's listeners fire and no other
  key's, the last unsubscribe drops the key, and a stale unsubscribe leaves a fresh one in place.
