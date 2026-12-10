# M834: a "what's new" card after an update (FR5)

Lane FR of the user-ready run, item FR5. Changes what the app shows, so it is held for the launch
freeze (a draft PR until after 15 Dec).

**The check first.** `verify:whats-new` (plain tier) was written before the card and watched red:
the four wiring checks failed with no card, and `whats-new.notes.3` failed on the real 6.4.0 notes,
where `` `]` and `[` `` let the link rule eat the text between two code spans. Code spans are now
kept whole before any other rule runs.

- **`src/shared/whats-new.ts`** (pure): `whatsNewDecision` and `whatsNewCard`.
  - Shown once per version: the version is written under `tc.whatsNew.seen` when the card is
    decided, like the splash, so a crash while it is up cannot bring it back.
  - Never on a first install: no `seen` key and nothing an earlier install leaves behind means
    a first install. The version is still written, so the next update is told apart.
  - Why a key of its own: `tc.splash.lastVersion` is written only when a splash starts, so anyone
    with the startup animation off or reduced motion on would read as a first install on every
    launch. The splash key and `tc.onboarding.done` are read only as evidence of an earlier
    install, for the one launch that has no `seen` key yet (the update that brings this card).
  - A downgrade (a `seen` newer than this version) is written but not shown: those notes describe
    what the person just left.
  - The harness (`?tc-splash=off`) and an unknown version change nothing, not even storage.
- **The notes ship inside the app.** `renderer/shell/WhatsNewCard.tsx` bundles
  `docs/release-notes/*.md` with an eager raw `import.meta.glob`, the same files the changelog page
  is built from. The CSP is `'self'`, and a fetched card would say nothing offline.
- **What the card says:** "What's new in 6.4.1", the notes' opening paragraph, and up to four lines
  from the first section. Each line is its bold lead when that lead is a whole sentence
  ("**Lenses.**"), otherwise the first sentence of the bullet, with links, emphasis and the trailing
  `(M834, #201)` refs taken out. One verb: Got it. No notes for a version means no card.
- **Where:** mounted in `App.tsx` beside `Canvas` and the toaster (it owns no canvas state), fixed
  in the bottom-left corner. CSS in the `st:FR` fence only.

**Walked in the web build with Playwright** (`npm run build:web`, served locally): with
`tc.whatsNew.seen = 6.4.0` the card shows the 6.4.1 notes, Got it removes it, and a reload does not
bring it back; a fresh profile (the demo stamps the splash key with this version) shows nothing and
writes `6.4.1`; a profile already at `6.4.1` shows nothing.

Not done: a link from the card to the full changelog. `link:open` is a terminal panel's door (it
takes a panel id), and the card is not worth a new IPC channel during the freeze.
