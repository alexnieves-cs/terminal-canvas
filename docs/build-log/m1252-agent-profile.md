# M1252: every agent has a profile, opened from its shape anywhere, where you choose what it runs on

Click an agent's shape, on the floor, in a room or in a bar, and it opens. Settings has the same agents in a list, because a shape
is a picture and no stop for a keyboard. All in `src/renderer/one/agents/`.

## What it says, and from where

| | From |
|---|---|
| What it is at, and its rooms | the same reading of the rooms as the floor's cards |
| What it is good at | counts from the rooms' own records, with both numbers. Below three judged pieces it says it is too early. With enough of them and no more than half, that nothing stands out |
| What it built, broke and read | `record.ts`. A piece "held the first time" when a cold reader kept it, or it was accepted, before anything sent it back. Your own "no" after the read counts as sent back. Work that you or another agent changed first counts for nobody, and says so |
| What it runs on, and who chose that | `Teammate.engine` (M1250) |
| Your plan | what the service reported, with the time it is from, or a sentence saying it reports none (M1251) |
| What it has cost | what its conversations reported. One that reported nothing is counted as having given no figure, never as free. One this window knows nothing of (closed, not opened yet, or in a terminal) is said to be not known |

- **A choice is for the next piece of work.** The profile says so while the agent still has something in its hands. Undo takes it
  back. "For good" keeps the lead away from it.
- A program that is not installed or not signed in can still be picked, and says what is wrong and the line that mends it.
- Every problem has "Ask again" beside it. Only Claude Code is looked for again while the app is open, so the words also say to open
  the app again.
- Models the program itself keeps back (older ones) are behind "more models".
- An agent's shape inside a button is that button's picture and does not open a profile, except on a room's card.
- A profile opened from Settings lies over the sheet and returns to it. Going to a screen from there closes both.

## Checks

`verify-one-agents-profile.cjs`: the counting and the words. `verify-one-agents-open.cjs`: the practice room with real clicks.

**Not done here:** an agent that is a plain conversation has no choice to make, because a conversation stays on what it began with.
