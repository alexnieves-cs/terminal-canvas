# M1130: the lead's judgment: a sentence becomes a plan and a team, and what the lead does as the work goes on

`src/shared/lead/` decides and `src/main/lead-planner.ts` asks. Nothing in the app calls either yet, and nothing on
screen changes. Import from `@shared/lead` and nothing deeper.

## What to call

| You want | Call |
|---|---|
| A plan for a goal | main's `createLeadPlanner(deps).plan({ goal, cwd, check? })`: always a plan or a sentence |
| The person's own check on every task | `withTypedCheck(plan, command)` |
| The teammates to save, the tasks to add and the moves to make | `openRoom(rooms, plan, { roomId, draftId, folder, roster, limit })` |
| Those moves, all or none | `makeLeadMoves(rooms, moves, at)`, inside `RoomsClient.change` |
| What to do next in rooms at work | `look(rooms, facts)`: at most one move, perhaps a teammate to save first, and what only the person can put right |

## Decisions worth knowing

- **A task here is one change in one lane**, not one step of a shared one as in M903. So the planner is asked for tasks
  that can be merged alone and never for a tester or a reviewer: every task is broken and read anyway.
- **A check is the repository's or yours, never the planner's.** Saved checks win, then what its own files name. One
  that always passes, always fails or never ends is not used (`npm init` writes such a `test`), nor one that pushes,
  publishes or edits the files it judges, and package.json's scripts are followed to find out, up to 50 of them and
  4,000 characters each. Past that it is not used either, and says it was too long to read. It says a check
  proves nothing only when it can read all of it: shell that decides for itself (an `if`, braces, a `cd`), and another package's script,
  pass for real checks, because a check wrongly refused leaves somebody without their own tests. A saved or declared check that is left out is said in the notes.
  `detectSetup`'s guesses, `pytest` and `make test`, count only when the repository has such tests. With none, the
  room does not open until you name one.
- **In a room that asks, the plan is a draft and the room's own plan is empty until you press Start.** Nothing can
  start early because there is nothing in the room to start. `openRoom` does not hold to this: whoever calls it must
  (M1131).
- **A move's id is the situation it answers**, so it is made once, in any window, before or after a restart.
- **A move you took back stays taken back.** Take back somebody the lead hired and it hires nobody for that room until
  you have; take back a loan and it lends and hires nobody else for that task. It says what is missing instead. It knows this
  from the room's record, which keeps the last 200 moves, so after 200 more it may offer the same thing again.
- **A task behind a dropped one waits for what the dropped one waited for**, because they may be in the same files.
- **The lead takes back only its own.** An agent you lent stays where you put it.
- **A piece that came back broken three times is yours to restart** (`@shared/rooms` holds to that). The lead writes
  down what went wrong, in the checkers' words and as theirs, and brings in somebody who has not built it.
- **Loan before hire.** An agent with nothing to do in one room goes where it is needed, once for a task, and comes
  home when the work there is over or its own room is short.
- **Every id in an opening comes from the draft's**, so carrying it out twice makes the same tasks and
  refuses the moves, and one that stopped halfway is finished by doing it again.
- **The planner runs in the home folder, not in the repository.** There it would read `CLAUDE.md` and run the hooks in
  `.claude/settings.json`, which may be a stranger's. M903's team draft does the same since M1003.
- **With no planner, only a list you wrote as a list is split**, and its parts go one after another, because nobody
  has looked at which files they touch.

## What it does not do yet

- No channel, no prompt bar, no plan column and no keeper: that is M1131 on.
- It does not ask the planner again when a piece is stuck. It could offer to split it.
- `Agents working at once` below three still gives a room of three: they take turns. A room that needs more than its
  limit says so and waits for you.
- What the planner's run cost is returned (`costUsd`), and counted nowhere yet.

## Tested

`verify:one-lead`, in plain node. Rooms of one to five tasks run to the end with random luck through the rooms' own
door, 2,000 of them by hand and fewer in the suite: all end accepted, every move of the lead's is undone to the exact
rooms before it, and none is made again after that. The walk pauses no room and drops no task, and hires as you when
a room is full. The walk found that a room at its limit counted agents it had lent
out, and that a fixed ceiling could strand a room with no limit set.

One run with a real planner (`claude` in the cloud container, this repository, a goal with two parts): two tasks that
may go at once, each with the repository's checks, in 11 seconds and for $0.33.
