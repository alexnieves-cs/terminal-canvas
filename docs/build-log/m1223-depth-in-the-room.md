# M1223: what agents say to each other opens to all of it, and short forms tell a heading, a zero and a far change right

**In the room.** A line between agents was cut at 220 letters, only the first thing found was told, and code was dropped
without a word. Where something is left out the line now has two marks beside the name, and opens to all of it: every
finding in its own words, with its code, and what somebody added to "I could not break it" or "I would keep it". The record
keeps 2,000 letters of each, so words that long say that there may have been more. A line that is all there is looks as it did, with no marks. "Breaks a rule you
made" is outside what folds, so it is there either way.

- `Line.whole` (`one/room/view.ts`) is there only when the line leaves something out. What the machine reads (the verdict)
  is taken off it by `reportOf`, as in an agent's own screen.
- What a person wrote when they sent it back is always whole, as before.
- The feed follows its newest line. Opening something above pushes that line out of sight without a scroll, so no scroll
  event said you were reading: the next line pulled you away. A `ResizeObserver` looks again when something is open, and not when it was the room that became smaller.

**What the last reviewers left.**

- An answer that starts with a heading lost it: "Not done" over "The login." was told as "The login.". The nearest heading
  is told now, unless it names nothing ("Summary", "Result", "What I did").
- A change far into a very long line was outside what the short form shows, because lines that share little are not
  marked. Where the two begin to differ is enough to know where to look.
- `FAILED: 0, PASSED: 12` in a run that ended well was told as its failure. `All arguments passed to merge must be
  objects` in one that did not was taken for a good end.
- Forty lines of 900 letters were taller short than whole. With more than three long lines, each gets less room.
- Two agents may give a step the same number, and then shared one depth. `MomentView` takes `panel`, whose it is.
- A command an agent waits to be allowed was told as "Ran git log" and "no result". It says "Wants to run git log" and
  "Waits for you" until the answer. The line under a name tells what waits before what came last: of several calls made
  at once, the one that is asked about need not be the last.
- A card whose forms changed while it folded let go of the keyboard, and Escape reached nobody. It goes to the marks, as at
  the end of a movement.

Checks: `scripts/verify-one-depth-room.cjs` (new, in a window), `verify-one-depth-forms.cjs`, `verify-one-depth-chat.cjs`.
