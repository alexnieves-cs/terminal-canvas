# M1030: a room: a team, a plan, handovers nobody can check for themselves, three rules, and an undo for every move

`src/shared/rooms/` is the unit of the new app as plain data and pure functions. Four wave 1 lanes build on
it. Nothing in the app reads it yet. Import from `@shared/rooms` and nothing deeper.

## What to call

| You want | Call |
|---|---|
| A new room | `newRoom` |
| Change a room: plan, hire, lend, reorder, remember, goal, rule | `makeMove(rooms, act, { id, at, by, why })` |
| Take a move back, however old | `undoMove(rooms, moveId, { at, by })` |
| Say what happened to a piece of work | `recordHandover(room, itemId, event, waiting)` |
| Where a piece stands, who has it, what it needs | `handoverState`, `STAGE_NEEDS`, `whoCouldTake` |
| What waits for the person, and whether that pauses the room | `waitingFor`, `roomPaused`, `startProblem` |
| Whether the rule answers an agent's request | `answerRequest` |
| Whether the rule accepts finished work, **before** merging it | `ruleAccepts`, then record `accepted` with its answer |
| An agent's id | `agentIdOf({ teammateId, panelId })`, never by hand |

Everything returns `{ ok, value }` or `{ ok, reason }`, and the reason is a sentence to show.

## Decisions worth knowing

- **A stage is never stored.** A handover is its events, and where the work stands is worked out from them.
  Reading one back replays it through the same function, so a hand-edited file cannot claim a stage.
- **One piece of work is one task.** A handover is about one change in one lane, and so is a task. A task is in
  one room's plan, once, and keeps its handover when it leaves, so coming back does not start it clean.
- **An agent takes its side when it is given the work**, not when it reports, and keeps it for the life of the
  piece. Builders, breakers and readers never overlap. Taking the step back does not give the side back.
  An agent seen editing the work becomes a builder. A teammate is one agent in every panel, and one
  conversation under two names is caught by its panel.
- **Work that comes back is nobody's until it is given again.** `builder` says who to ask first.
- **"It holds" needs every check the task declares, started after the breaker took it, passing on exactly that
  change.** The builder's own green run does not count.
- **Three rounds, then you.** `blocked` waits for you too: no agent left, no check to run, a merge that failed.
- **Go ahead does not answer a high-risk request.** This app asks about those every time (M670), and a room's
  rule is a standing grant. *Go ahead* differs from *Ask if risky* on finished work: it accepts work that had
  something risky in it, which you were asked about when it happened.
- **`ruleAccepts` is not a licence to merge.** It says the room would not ask. Whoever lands the change still
  holds the facts `accept-rules.ts` demands.
- **A move records the difference, not its own undo.** The rooms before and after are compared, so a new kind
  of move cannot forget half of one. Undo refuses, in words, when a later move touched the same thing.
- **The goal, the name and the rule are the person's.** A lead that could set its own rule would have none.
  It cannot remove what you wrote in the room's memory either, or write in your name.

## What it does not do

- It cannot see who typed in a lane. Whoever runs the agents reports `changed` with the agent they saw. A
  breaker that edits and says nothing is caught only because the change is no longer the one it was given.
- Undo is exact newest first. Out of order, a thing goes back beside the neighbour it had.
- A breaker may leave its own failing test behind (`found.on`). To say it holds it must leave the work as it was.
- A task with no check cannot pass the breaking step. Report `blocked`; you can accept it early, and the
  record says which steps never happened.

## Tested

`verify:rooms`, in plain node: 4,000 random handovers judged from the raw events, 1,500 random runs of moves
undone to the exact start, 800 undone in random order, and every field of a saved room spoilt twelve ways. Two
agents with no part in writing it tried to break the first version and found about thirty problems; each has a
check now. Every guard was then switched off in turn to see that a check fails, except where another guard
catches the same thing.

Not tested: anything in the running app, because nothing in the app uses a room yet.
