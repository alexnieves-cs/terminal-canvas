# M720: small finishes from the unfinished-features sweep

Batch A of the 2026-12-08 sweep of half-built and owed work (the project library's
`2026-12-08-unfinished-audit/report.md`, findings 8, 10 and 11). Four small things that were
written down as open and were still open on `main`. No goldens change: nothing here alters a
frame at rest.

## Canvas no longer re-renders on every mouse move (backlog #87)

`useCanvasPointer` wrote a world-space `cursor` state on every mousemove over `.canvas` so the HUD
could print it. M173 removed the HUD readout and left the write (`const [, setCursor]`), so the
whole Canvas component re-rendered at pointer speed to feed nothing.

- The state, its setter and the pointer hook's `onMouseMove` are gone. The corrected-clone guard
  (`isCorrectedEvent`) that lived in that handler moved to Canvas's own `onMouseMove`, in front of
  the one write left there (the spawn cursor), which it now protects too.
- The one thing that leaned on the re-render was the Space-armed cursor class: it read
  `spaceHeld.isHeld()` (a ref) and caught up on the next mousemove. `useSpaceHeld` now also
  returns `held`, state set only on the edge (down, up, blur), and the class reads that.
- Three comments that justified a `useCallback` by the mousemove churn are reworded: the identities
  stay stable, because Canvas still re-renders on other state changes.
- `verify:ux cursor.1`.

## `tc tonight [stop]` (Q-002)

A short form of `tc plan tonight [stop]`: the same plan line with the panel token, so the same
refusals apply (a teammate's plan may not start a night). Any other argument is refused.
`verify:borrow tonight.cli.1`.

## The lit orchestration connector stands down under reduced motion (Q-007)

The reduced-motion `animation: none` for `.orch__connector--lit` sat in the orchestration block
above the base rule, at the same specificity, so the base rule won. Restated after it.
`verify:styles motion.order.1`.

## A sandboxed run says so after its lane has left (Q-009)

`AutoStatus.sandboxed` is set when an auto run starts in a sandboxed lane (the auto door's
`sandboxed: true`, and each sandboxed Tonight task), carried on every status main emits for that
run including the resolved one, and kept by the chat store. The task queue's review line reads
"(sandboxed)" and the morning queue's item " · sandboxed". `verify:ux sandboxed.1`.

## Also

- `docs/streams/requests.md`: the format block had Q-001's real status pasted into it, and Q-001
  itself still read open (it landed in M481). Both put right; Q-002, Q-007 and Q-009 marked done.
