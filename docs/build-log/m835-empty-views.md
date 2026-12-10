# M835: the empty views audit (FR7)

Lane FR of the user-ready run, item FR7: each empty page says what it is for and has one verb.
Changes what the app shows, so it is held for the launch freeze. CSS only inside the `st:FR` fence.

## How it was walked

The web build (`npm run build:web`) served locally, with the demo's `layout.load` answer emptied in
flight (the demo always loads its sample canvas, and it refuses a new workspace), then every page and
navigator pane opened with Playwright and screenshotted, recording each empty view's text and
buttons. The walk script is not committed: it patches a minified bundle, which is a one-off tool and
not a check. The checks below keep what it fixed.

## What it found, and what changed

| View | Before | After |
|---|---|---|
| Command (page) | "Nothing here yet. Agents show up as they start." No verb | "No agents yet. Each one you start shows up here, sorted by what it needs from you." **New task** (the same door as Review's empty page, `beginStartWork`) |
| Board (pane) | "Nothing on the board. Add a GitHub item, or ⌘K, then Add a task to the board…", a sentence giving directions to the palette | "Nothing on the board yet. A task added here is a card you can start when you are ready." **Add a task…** (the palette row's own door, `beginNewWorkItem`) |
| Panels (pane) | "No panels yet. ⌘N starts one." No button | Same words (pinned by `empty.1`), plus **New task**, which is what ⌘N does; also on the shapes variant |
| Files (pane) | "select a panel to list its directory" | "Select a panel to list its folder." |
| Skills (pane) | "no directory; select a panel with one to read what it can do" | "No folder to read yet. Select a panel that has one to see what it can do." |
| Notifications (pane) | "nothing waiting" | "Nothing is waiting. An agent that needs you is listed here." |
| Orchestrate's activity feed | Its second half hung off an em dash, no full stop | Full stops |
| Palette, palette search, a skills column | No full stop, or a fragment ("drop a card here") | Sentences |

Already right, left alone: Review (sentence and New task), Sessions (sentence; New session is in the
page header), Notes (sentence and Choose a folder…), Agent profiles (sentence under the name field),
Workspaces, Runs and History (sentences; their fix is elsewhere, so no verb), the blank canvas card.
The minimap's "Nothing placed yet" is a caption under a picture and is pinned by its words in
`rd-empty.verb.1`, so `copy.1` names it as the one exception.

## The check first

`verify:empty-views` (plain tier) was written before the fixes and watched red, 0/5:

- `copy.1`: every shared empty state (`src/shared/empty-states.ts`) is a sentence, a capital first, a
  full stop last, no dash.
- `copy.2`: the four surfaces that keep their own sentence (Command, Board, Skills, Files) do too.
- `verb.1`, `verb.2`, `verb.3`: Command offers New task, Board offers Add a task…, the Panels list
  offers New task, each wired to the palette's own door.

Then the walk again on the fixed build: every verb above opened what it says (the New task sheet,
the board's title field). `verify:rail` (276), `verify:command` (20), `verify:orchestration` (145),
`verify:rd-l-a` (15), `verify:a11y` (24), `verify:styles` and `verify:polish` stay green.
