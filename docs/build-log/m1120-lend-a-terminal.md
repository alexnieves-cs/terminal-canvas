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
  that were typed and not sent asks first, because the next message would land on the same line. What was typed is
  counted for every terminal, held or not, so letting go and taking over again still asks.
- `tell` pastes a message into that one terminal, broadcast or not, and presses Enter 120 ms later. A key typed in
  that gap presses the Enter first. The message waits while a person has the terminal, while it is starting, while
  its agent is asking something (the Enter would answer it), and behind words that are not sent yet. A person can
  say *Send now* instead.
- A program that ends gives the controls up by itself. What was waiting for it is kept (`undelivered`) and shown
  with a Copy button until somebody has seen it.
- On screen only to be watched, a key or a click reaches nobody. What xterm answers its program (cursor position,
  colours, focus) always goes.
- `start(id, box)` starts a terminal whose panel is off the canvas, fitted once out of sight inside the panel's own
  frame, borders included. One column too many is a resize the moment its panel is seen (`hands.start.3`).

**What fails silently if you change it**

- Believing `wants-you` about a question. Main ends it at the first byte written, an arrow in the menu or the
  terminal reporting its cursor, and at a glance from the canvas. `asking` stays true until Return, Escape, ^C, or a
  number with nothing typed after it. One closed any other way stays open here, and *Send now* sends what waits. A
  busy agent is no proof: some redraw while they ask. `screen.ask.3`, `.11`.
- Sending right behind a key. Escape and a letter arrive as Option and that letter. Half a second passes first, and
  the Enter is not pressed if a question opened after the words went in. `screen.key.1`, `.3`.
- Telling an agent something at its first output. It prints before it sets up its line, and reads a message of two
  lines as two. It is `ready` when it has turned bracketed paste on and is quiet, or after five seconds. Several
  lines wait for bracketed paste however long that takes. `screen.start.6`, `.8`, `.9`.
- Clearing the count of typed words on Escape. Some programs keep them. `screen.ask.10`.
- Telling listeners before a key is written. One of them hands back, and the message overtakes the key. `screen.line.4`.
- Fitting in `present`. It looks right, and signals the agent twice per visit. `hands.resize.1`.
- `disableStdin`, or `disabled` on xterm's textarea, for a watched terminal. The first also silences the answers
  above, and a program that asked waits for ever. Keys are refused in the key handler and in the registry instead.
- Setting `fontSize` on a lent terminal. A settings change waits in `pendingOptions` and is applied on the way back.
- `handle.paste` for what the person pastes. It is the door everybody else uses, so it waits while they hold it.
  Theirs is `registry.pasteByHand`.

**Found on the way, not fixed here:** the canvas's `submit` and `interrupt` lines for a terminal call
`handle.write`, which draws on the screen and never reaches the program (`palette-actions/executor.ts`, lane ZC).

**A limit:** what is on a line is an estimate. A program edits its own line, and the app only sees the keys. It
leans towards asking: a line brought back from history counts as typed, and so does `q` in a pager, until Return,
^C or ^U. In a menu, an arrow and then
Escape is asked about though nothing was typed, and an arrow and then a number leaves the message waiting behind
*Send anyway*: the keys are the same as at a line, where they bring old words back. At a bell alone, Return is taken to have sent the line, since a bell does not say that it asks.
The canvas's paste calls `pasteByHand` (M1022); the window's own is wired in `covered-edit.ts` (lane ZF).

**Another:** a question is only known when main sees one (a hook, a bell, or the words `SCREEN_ASK` looks for in
`src/main/agent-state.ts`). An agent that opens with "trust this folder?" and rings no bell can be told something
there, and the Enter picks its first answer. To be tried with real agents before the lab is on for anyone.

Checks: `scripts/verify-one-screen.cjs` (plain), `scripts/verify-one-screen-hands.cjs` (a real program in a real
pty that prints every 4 ms and reads its keyboard: four trips, a command typed across three screens, every line kept).
