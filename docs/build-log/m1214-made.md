# M1214: the files and checks on a proof open at three depths

- Under "Changed", a file's one line says what was changed in it: "retries: 3 → 5", "New, 11 lines". Open it a little for the first
  changed lines, and wholly to review it. A check opens the same way: its result, where it went wrong and how it ended, then all of
  it with where it ran and who saw it. It is YD's `<Depth>` (`one/proof/Made.tsx`), so pinching, keys and remembering are the same.
- Its diffs are read when the proof opens, four at a time: without the diff there is no such line. Until then the plain row stands there.
- The review door gives the first 600 lines of a file, and a renamed one as if it were new. Then the plain row stays, and so it does
  whenever the lines are not as many as git counted (`as-change.ts`), because a card that counts what it was
  given would say something untrue.
- One key in place of another reads the same when both are taken out, so the line says that it is another one.
- Decisions, outside One zoom, draws the plain rows as before: `ReceiptView` takes `draw` from the proof only.

To look at it: `npm run dev:web`, then `/one-proof/?scene=ready`. Check: `verify-one-proof-made.cjs`.

The practice room (`src/web/try`) plays the slider too: each of its commits keeps what it held, and its agents type edits that lead
there (`editFor`). A practice file is as long as the part of it that a change shows. `practice.orders.1` plays every story through
`historyOf` and wants no hole.
