# M831: the first run with only a keyboard, and as a screen reader reads it (FR8)

The user-ready run's lane FR, item FR8. Two halves, because static markup can say what a screen reader
is handed but not where focus goes.

## What a screen reader is handed (plain tier, `verify:a11y fr8.*`, every PR)

The setup card rendered at each of its four steps, on a machine with Claude Code found and two CLIs
missing (so the agents step shows a toggle and two install lines):

- `fr8.dialog.1` every step is one modal dialog named "Set up Terminal Canvas".
- `fr8.heading.1` every step has exactly one `h1`.
- `fr8.name.1` every button has a name; `fr8.name.2` the workspace field is named by its label.
- `fr8.toggle.1` an agent's on/off is `aria-pressed` and named for the agent and its state.
- `fr8.status.1` the doctor's sentence is a `role="status"` region.
- `fr8.kbd-suite.1` the keyboard half below is a nightly suite and moves only with key events.

Watched failing first: with `aria-pressed` and the doctor's `role="status"` removed from the card,
`fr8.toggle.1` and `fr8.status.1` were red; with `aria-current="step"` added to the rail, the held
`fr8.rail.1` was red. With the npm key removed, `fr8.kbd-suite.1` was red.

## With only a keyboard (Electron tier, `verify:a11y:first-run`, nightly)

The FR1 walk's clean machine and fake CLI (`scripts/lib/first-run-walk.cjs`), walked with
`Input.dispatchKeyEvent` alone: Tab and Shift+Tab to move, Enter to press, typed text for the task.
No click and no `focus()` call. Locally (Linux container, Xvfb):

| Measured | Today |
|---|---|
| focus when the card opens | the launcher's "What are you working on?" field, behind the card |
| Tabs to reach the card | 39 |
| focus trap once inside | holds (Skip setup, Continue, the field, round again) |
| keys to finish the card | 4 |
| Tabs from the sheet's field to Choose… | 3, and Enter opens the folder dialog |
| Start task | not reachable with Tab; Shift+Tab reaches it in 1 |
| Tabs to Mark reviewed after the reply | 14 |
| keys for the whole walk | about 125 |

The whole first run can be done by keyboard, so `fr8.kbd.card.2`, `sheet.2`, `sheet.3`, `review.1` and
`trap.1` assert.

## Found, and held (the launch freeze holds app changes until 15 Dec)

1. **Focus starts behind the setup card** (`fr8.kbd.focus.1`, `fr8.kbd.reach.2`). `useModalFocus`
   wraps Tab only once focus is inside the card and never moves focus in, so focus stays on the
   launcher's field behind it, and a keyboard user presses Tab 39 times through the hidden window to
   reach the card. A screen reader starts reading the launcher. Fix: focus the card's first field (or
   its heading) when it opens.
2. **Tab in the new-task sheet never reaches Start task, Cancel or Run tonight** (`fr8.kbd.sheet.4`).
   Forward Tab wraps from the repository field back to Choose…; only Shift+Tab lands on Start task.
   Enter in the task field still starts the task, which is how the walk goes on.
3. **Two buttons named only "Copy"** (`fr8.name.3`, fixed in M832, #196): each install line's copy button. A screen
   reader's button list reads "Copy, Copy". Fix: name each for its CLI ("Copy the Codex CLI install
   line").
4. **The rail does not say which step is current** (`fr8.rail.1`): only `data-current`, which nothing
   reads. Fix: `aria-current="step"`.
5. **A step change is silent** (`fr8.step.1`): Continue swaps the step under the focused button, no
   region is live, and focus stays put, so nothing is read. Fix: move focus to the new step's heading.

Each held check passes while the bug stands and goes red when it is fixed, with "take it off HELD".

## Fixed after the launch (prepared as a draft during the freeze)

All five findings are fixed, and every held check is now asserted:

1. **Focus starts in the card.** The card focuses its step's heading (`tabIndex={-1}`, outside the Tab
   order) when it opens and on every step change. The launcher no longer takes focus at mount when
   focus already sits inside an `aria-modal` dialog. Before this fix, its mount effect ran after the
   card's and pulled focus back behind it. `fr8.kbd.focus.1` and `reach.2` now assert (0 Tabs).
2. **Forward Tab reaches Start task.** The cause was `useModalFocus`'s focusable list, not the sheet.
   It left out `details > summary`. The sheet's Who and Options toggles are summaries, so a Tab from
   one found no place in the list and wrapped to the top. The list now includes them, which also helps
   the palette and Settings. `fr8.kbd.sheet.4` asserts it.
3. **The two "Copy" buttons were fixed by #196** (AG2/FR2 names each setup row's button for its
   agent and takes `fr8.name.3` off HELD), so this change does not touch that button.
4. **The rail sets `aria-current="step"`** on the current step only (`fr8.rail.1`).
5. **A step change is read out** because focus moves to the new heading (`fr8.step.1`).

In this container, the first few keys dispatched right after launch reach no handler at all; `trap.1`
shows the heading repeated four times before Tab moves. A probe that logged every keydown saw none for
those keys, so this is the harness's window focus at startup, not the card.
