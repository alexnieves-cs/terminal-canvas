# M1002: a room can take back a task nobody started, and ask who works in its folder

Two verbs the rooms needed from the canvas, on `paletteActions`, so `OneEngine` already carries them.

- **`removeWorkItem(id)`** takes a task off the board. There was no way to do it at all. It refuses, in a sentence, for a
  task with a lane, a chat, a pull request, a merge, a card on the canvas, a cloud lane, or any state past to do:
  receipts, rooms and the task history point at a task by its id.
- **A start under way counts as started.** The lane and the chat are written on the task seconds after the start is
  asked for, so the task alone can't say. `boardVerbs.starting` is the one that knows.
- **It does not touch rooms.** A room lists its tasks by id. Whoever removes the task takes it out of the room's plan too.
- **`teammateForFolder(folder, prefer?, agent?)`** is the New task sheet's own answer to "who works here", not a second one.

Neither has a verb a plan line can name (`verb-table.ts` says why).

## Tested

`verify:remove-task` (seen red with the start check taken out), `verify:verbs`, typecheck. Not run in Electron: nothing calls either yet.
