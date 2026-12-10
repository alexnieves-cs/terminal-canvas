# M853: search every panel, and land on the line (WF3)

The user-ready run's lane WF, item WF3 (backlog 16). The plan read "`scrollback:search` exists in
main and no page uses it". That was out of date: M42 and M122 built the search (⌘F opens the
palette's search scope, main reads every panel's durable log and the chat transcripts, and a hit
flies the camera to its panel). What a person still could not do:

1. **Reach it from a file panel.** The file panel's editor takes ⌘F for its own find, so the
   canvas search was out of reach while an editor had focus.
2. **See the line.** A terminal hit framed the panel and stopped there. On a panel with 2 MB of
   output the person was left to scroll for the match by eye, which is the job the search exists
   to do.

## What changed

- **⌘⇧F** is a second chord for the same search, the editors' "find in files" convention. It is a
  row in `src/shared/shortcuts.ts` (`search-panels`, handler `openSearch`), so Settings › Keyboard
  lists it, and `usePalette` accepts Shift only for the F key (⌘⇧K still opens nothing).
- **A terminal hit shows its line.** After the camera move the row asks the panel
  (`revealLine`) to scroll the newest row holding that line to the middle of the view and select
  it. The search's `lineIndex` counts lines in main's log file, not rows in xterm's buffer (the log
  outlives a relaunch, a clear and a rationed scrollback, and a long line is several rows on
  screen), so the panel looks for the TEXT: `src/shared/find-line.ts`, newest row first, trimmed
  and case-blind like the search, and a long enough head of a wrapped line counts.
- **A view change only.** Nothing is written to the PTY and the panel is not woken. A dormant
  panel (restored, never clicked this run) has no buffer, so the camera move is still the whole
  answer for it, as before. The verb table classes `revealLine` with `jumpPrompt`: a view gesture,
  not a plan's verb.

This answers backlog 16's open question ("does a hit scroll the panel's terminal to the match?"):
yes, for a live terminal, because scrolling and selecting are view state the person can scroll
away from, and the running process sees nothing.

No CSS: xterm's own selection colour is the highlight, so the theme already styles it.

## The checks (plain tier, every PR)

- `verify:workflow-fit` (new; the lane's suite) `wf3.chord.1`: ⌘⇧F is a registered canvas chord
  with the `openSearch` handler and no duplicate. `wf3.find.1`: the newest matching row wins,
  spacing and case are ignored, a miss and a blank line are null, a wrapped line's head matches.
  `wf3.wire.1`: the palette hook takes the Shift+F chord and the session reveals through
  `findLineRow`.
- `verify:palette` `wf3.reveal.1`: a terminal hit frames its panel and then reveals that line; a
  chat hit keeps its turn scroll and never asks for a line.

Watched failing first: all four were red before the change (no row, no module, no wiring, and the
hit row called only `goToPanel`).

The camera move to an off-screen panel is M42's and is checked in the Electron tier
(`verify:panels`), which the nightly run covers.

## Held

Held for the launch freeze with the lane's other items: it changes what the app does. Draft PR,
merged after 15 Dec by the plan thread.
