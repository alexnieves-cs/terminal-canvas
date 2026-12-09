# M724: decks removed; the toolbox stays hidden

Finding 11 of the unfinished-features audit (2026-12-08). Two labs had been off by default since
the cut list (M496) with nobody deciding their future: decks (M248/M251) and the toolbox. Alex
handed the call over ("decide decks and the toolbox yourself").

## Decision

- **Decks go.** A Markdown file read as slides, with present, PDF and PowerPoint export, sat behind
  `labs.decks` (off) for the whole streams run. It carried the only use of `pptxgenjs`, a hidden
  print window in main, two IPC channels, six verbs on all four doors and a palette lab, and no
  part of the core job (intention to reviewed result) needed it. Keeping it meant paying for it in
  every verbs, palette and canvas run.
- **The toolbox stays hidden, unchanged.** The Inspector's Tools section already shows what a
  panel's agent may use (its permissions and memory), which is what the toolbox panel showed.
  Removing it saves little; showing it would be a second place saying the same thing.

## What was removed

- Files: `renderer/file/DeckNode.tsx`, `deck-controllers.ts`; `shared/deck.ts`, `deck-session.ts`,
  `deck-pptx.ts`; `main/deck-pdf.ts`, `deck-export.ts`; `verify:deck`, `verify:deck-export`, their
  entries and fixtures; the `pptxgenjs` dependency.
- Channels `export:deck-pdf` and `deck:export-pptx` (and the bridge's `deckPdf` / `deckPptx`).
- The `deck` creation pill and the verbs `deck-edit`, `deck-write`, `deck-review`, `deck-present`,
  `deck-export-pdf` and `deck-export-pptx`, with their palette rows, plan entries and executor cases.
- The `decks` lab and its `labs.decks` setting; the deck styles and the `KindDeck` icon.
- `main/deck-export.ts` from `redactSecrets`' named callers (`verify:verbs gate.2`).

## What a saved deck becomes

A deck was a Markdown file with a `deck` view on its panel. The layout reader now drops a saved
`deck` view quietly, the way M684 drops a `sheet` view, so the panel reopens as a plain file
panel on the same file. Nothing on disk is touched. A portable file carrying `deck: {}` imports
the same way.

`shared/markdown.ts` keeps its `slides` option: the docs site's build renders pictures and tables
with it.

## Checks changed

- `verify:palette palette.verbs.2` now walks the two checklist grammar rows; `labs.3` keeps
  `checklist.edit` and `shape.label` as the verbs-on-existing-objects examples; `labs.4` uses the
  toolbox as the hidden lab at the defaults.
- `verify:verbs creation.registry.1` no longer lists `deck`; `gate.2` drops `main/deck-export.ts`.
- `verify:canvas deck.pdf.1` went with `main/deck-pdf.ts`.
