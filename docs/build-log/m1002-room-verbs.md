# M1002: a room can take back a task nobody started, and ask who works in its folder

Two verbs the rooms needed from the canvas, on `paletteActions`, so `OneEngine` already carries them.

- **`removeWorkItem(id)`** takes a task off the board. There was no way to do it at all. It refuses, in a sentence, for a
  task with a lane, a chat, a pull request, a merge, a card on the canvas, a cloud lane, a started plan, or any state past to do:
  receipts, rooms and the task history point at a task by its id.
- **A start under way counts as started.** The lane and the chat are written on the task seconds after the start is
  asked for, so the task alone can't say. `boardVerbs.starting` is the one that knows.
- **A plan under way counts too.** A team started from a task's plan is written on the plan's steps; the task itself stays
  "to do" with no lane. The first version removed such a task with its agents running. The reviewer found it.
- **It can't tell who made a task.** A caller removes only what it made itself.
- **It does not touch rooms.** A room lists its tasks by id. Whoever removes the task takes it out of the room's plan too.
- **`teammateForFolder(folder, prefer?, agent?)`** is the New task sheet's own answer to "who works here", not a second one.

Neither has a verb a plan line can name (`verb-table.ts` says why).

## What it can still get wrong

All three need a task a person was already working with, which a caller of this verb must not touch:
a cloud lane is unknown until the list of lanes has loaded; a plan a person deleted while its agents were working no longer
says so; and a step started by hand is written on the plan a moment after its chat opens. The chats survive in each case.

## Tested

`verify:remove-task` (seen red with the start check taken out), `verify:verbs`, typecheck. No check covers the cloud lane's wiring or
where `starting` gets its answer. Not run in Electron: nothing calls either yet.
