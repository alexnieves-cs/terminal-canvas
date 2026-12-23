# M1120: a running terminal can be lent to another screen, taken over, and handed back with nothing lost

Lane ZV. A terminal has one xterm and one host element, and the covered canvas holds it. The One zoom window has
to show it bigger, let a person type into it, and give it back while the program keeps printing and reading.

**What it does**

- `registry.lend(id, slot)` moves the one host into another slot and returns the function that gives it back. The
  grid never changes: the LETTERS are sized until the columns and rows it already has fill the new slot. So the
  process hears no resize, going or coming, and an agent's full-screen program does not repaint.
- While it is lent, `attachSlot`, `detachSlot`, `refit` and `focus` leave the host alone. `TerminalPanel` draws its
  card, and puts the terminal back when `lentSeq` moved, even if React never drew the moment it was away.
- `hold` and `release` are taking over. While a person holds it, everything else that would be pasted waits in an
  outbox and goes in, in order, on release. Broadcast neither sends from it nor reaches it. Releasing over words
  that were typed and not sent asks first, because the next message would land on the same line.
- `tell` pastes a message and presses Enter 120 ms later. Nothing gets between the two, and taking over in that
  gap presses the Enter first.
- On screen only to be watched, a key or a click reaches nobody. What xterm answers its program (cursor position,
  colours, focus) always goes.
- `start(id, box)` starts a terminal whose panel is off the canvas, fitted once out of sight at its panel's size.

**What fails silently if you change it**

- Fitting in `present`. It looks right, and signals the agent twice per visit. `hands.resize.1`.
- `disableStdin`, or `disabled` on xterm's textarea, for a watched terminal. The first also silences the answers
  above, and a program that asked waits for ever. Keys are refused in the key handler and in the registry instead.
- Setting `fontSize` on a lent terminal. A settings change waits in `pendingOptions` and is applied on the way back.
- `handle.paste` for what the person pastes. It is the door everybody else uses, so it waits while they hold it.
  Theirs is `registry.pasteByHand`.

**Found on the way, not fixed here:** the canvas's `submit` and `interrupt` lines for a terminal call
`handle.write`, which draws on the screen and never reaches the program (`palette-actions/executor.ts`, lane ZC).

Checks: `scripts/verify-one-screen.cjs` (plain), `scripts/verify-one-screen-hands.cjs` (a real program in a real
pty that prints every 4 ms and reads its keyboard: four trips, a command typed across three screens, every line kept).
