# M1030: a room: a team, a plan, handovers nobody can check for themselves, three rules, and an undo for every move

`src/shared/rooms/` is the unit of the new app as plain data and pure functions. Four wave 1 lanes build on
it. Nothing in the app reads it yet. Import from `@shared/rooms` and nothing deeper.

## What to call

| You want | Call |
|---|---|
| A new room | `newRoom` |
| Change a room: plan, hire, lend, reorder, remember, goal, rule | `makeMove(rooms, act, { id, at, by, why })` |
| Take back any of a room's last 200 moves | `undoMove(rooms, moveId, { at, by })` |
| Delete a room, and send its loans home | `closeRoom(rooms, roomId)`, never by leaving it out of the list |
| Say what happened to a piece of work | `recordHandover(room, itemId, event, waiting)`: `waiting` is `waitingFor`'s answer, and has no default |
| A run this app watched, as evidence | `handoverCheckOf(record, { change, here })`, never by hand |
| Where a piece stands, who has it, what it needs | `handoverState`, `STAGE_NEEDS`, `whoCouldTake` |
| What waits for the person, and whether that pauses the room | `waitingFor`, `roomPaused`, `startProblem` |
| Whether the rule answers an agent's request | `answerRequest` |
| Whether the rule accepts finished work, **before** merging it | `ruleAccepts`, then record `accepted` with its answer |
| An agent's conversation moved to another panel | `seatPanel`, as it happens: one conversation under two names is caught by its panel |
| A room from a file, or from somebody else | `parseRooms`; `importRoom`, then `reviewRoom` once you have looked |
| An agent's id | `agentIdOf({ teammateId, panelId })`, never by hand |

Everything returns `{ ok, value }` or `{ ok, reason }`, and the reason is a sentence to show.

## Decisions worth knowing

- **A stage is never stored.** A handover is its events, and where the work stands is worked out from them.
  Reading one back replays it through the same function, so a hand-edited file cannot claim a stage.
- **One piece of work is one task.** A handover is about one change in one lane, and so is a task. A task is in
  one room's plan, once, and keeps its handover when it leaves, so coming back does not start it clean.
- **An agent takes its side when it is given the work**, not when it reports, and keeps it for the life of the
  piece. Builders, breakers and readers never overlap. Taking the step back does not give the side back.
  An agent seen editing the work becomes a builder, and when nobody was seen, everybody who has had it does. A teammate is one agent in every panel, and one
  conversation under two names is caught by its panel.
- **Work that comes back is nobody's until it is given again.** `builder` says who to ask first.
- **"It holds" needs every check the task declares, started after the breaker took it, passing on exactly that
  change.** The builder's own green run does not count.
- **A run and a change are measured from different commits.** The app stamps a run against the folder's HEAD, and
  a change from where the lane began, so once an agent commits they never match. `handoverCheckOf` takes the
  folder read again at the run's own commit (`here`): when that has not moved, the run is about `change`.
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

- It cannot see who typed in a lane, or that anybody did. Whoever runs the agents reports `changed`: with the
  agent they saw, or `by: 'you'`, whenever they know. With neither, no agent that has had the work can check it
  again, which soon uses up a small team. While a builder has the work, every edit is taken for the builder's.
- A drop is not watched. If the folder changed while the work was dropped, report `changed` after undoing the drop.
- **Run each of a task's checks on its own.** *Run checks* joins them with `&&`, and a joined run is taken apart
  only when it is plain words. With a quote or a `$` in it nobody can say which part passed, so it is refused.
- **Commit before you report `built`.** Committing a new file changes the change's identity though its bytes are
  the same, and the work goes back to be checked. Record `accepted` with the change `ruleAccepts` answered.
- Closing a room forgets who built what was dropped there. Start such work again as a new task. A move whose other
  half was made in the closed room can no longer be taken back.
- An agent's run is known by the panels it reported from and the one it is in, not one it only passed through.
- If the clock was set back between a rule's yes and the merge and you changed the rule in between, the merge is
  refused as the rule's. Record it as `outside`.
- Lending is between the rooms of one list, which will be one workspace.
- `rev` is there for saving, and nothing counts it yet (M1031).
- Undo is exact newest first. Out of order, a thing goes back beside the neighbour it had.
- A breaker may leave its own failing test behind: that is `found` with `on`, not `changed`. To say it holds it must leave the work as it was.
- A task that names no check cannot pass the breaking step. Report `blocked`; you can accept it early, and the
  record says which steps never happened.

## Tested

`verify:rooms`, in plain node: 4,000 random handovers judged from the raw events, 1,500 random runs of moves
undone to the exact start, 800 undone in random order, and every field of a saved room spoilt twelve ways. Agents
with no part in writing it tried to break it or read it cold, four times over, and found about fifty-five
problems; each that was fixed has a check now. Every guard of the second version was switched off in turn to see that a check fails, except where another guard
catches the same thing.

Not tested: anything in the running app, because nothing in the app uses a room yet.

## One fix outside the room

`runCovers` (`accept-rules.ts`), which the room shares with the accept rules, took a joined run apart across a
line break. A shell answers for its last line only, so `npm test && npm run lint` with `true` on the next line
counted as passed checks when they had failed. A line break is now one of the marks it stops at (`accept-rules.judge.5`).
