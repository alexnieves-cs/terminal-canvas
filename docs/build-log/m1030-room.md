# M1030: a room

`src/shared/rooms/` is the unit of the new app as plain data and pure functions. Four wave 1 lanes build on
it. Nothing in the app reads it yet. Import from `@shared/rooms` and nothing deeper.

## What to call

| You want | Call |
|---|---|
| A new room | `newRoom` |
| Change a room: plan, hire, lend, reorder, remember, goal, rule | `makeMove(rooms, act, { id, at, by, why })` |
| Take a move back, however old | `undoMove(rooms, moveId, { at, by })` |
| Say what happened to a piece of work | `recordHandover(room, workId, event, waiting)` |
| Where a piece stands, who has it, what it needs | `handoverState`, `STAGE_NEEDS`, `whoCouldTake` |
| What waits for the person, and whether that pauses the room | `waitingFor`, `roomPaused`, `startProblem` |
| Whether the rule answers an agent's request | `answerRequest` |
| Whether the rule accepts finished work, **before** merging it | `ruleAccepts`, then record `accepted` with its answer |
| An agent's id | `agentIdOf({ teammateId, panelId })`, never by hand |

Everything returns `{ ok, value }` or `{ ok, reason }`, and the reason is a sentence to show.

## Decisions worth knowing

- **A stage is never stored.** A handover is its events, and where the work stands is worked out from them.
  Reading one back replays it through the same function, so a hand-edited file cannot claim a stage.
- **Independence is by who, for the whole life of the piece.** Builders, breakers and readers never overlap.
  An agent that edits the work while checking it becomes a builder. A teammate is one agent in every panel.
- **"It holds" needs a check that ran after the breaker took it.** The builder's own green run does not count.
- **Three rounds, then you.** Work that comes back broken three times waits for the person.
- **Go ahead does not answer a high-risk request.** This app asks about those every time (M670), and a room's
  rule is a standing grant. *Go ahead* differs from *Ask if risky* on finished work: it accepts work that had
  something risky in it, which the person was asked about when it happened.
- **A move records the difference, not its own undo.** The rooms before and after are compared, so a new kind
  of move cannot forget half of one. Undo refuses, in words, when what it touched has changed since.
- **The goal, the name and the rule are the person's.** A lead that could set its own rule would have none.

## Tested

`verify:rooms`, in plain node, including 4,000 random handovers judged from the raw events and 1,500 random
runs of moves each saved, read back and undone to the exact start.
