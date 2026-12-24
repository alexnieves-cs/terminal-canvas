# M1301: the move itself: a saved canvas becomes rooms, the canvas from before is kept, and it can all be undone

`src/main/moving.ts`, over the plan of M1300. No screen yet, so nobody can do it from the app. Three channels:

| The window asks | Main answers |
|---|---|
| `moving.look(workspaceId, changes?)` | The plan as it is now, and a `seal` that stands for exactly that plan |
| `moving.make(workspaceId, changes, seal)` | `moved`; or `changed`, with the plan as it is now and nothing made; or why not |
| `moving.undo(workspaceId, moveId)` | `undone`, or which room has been used since |

The rooms change behind the window's copy, so call `rooms.load()` after a move or an undo.

## Decisions worth knowing

- **Main plans.** Only main holds the whole layout: the other workspaces, the teammates, the lanes. The window
  sends what the person changed, never a plan, because a plan could name what is not here.
- **You get what you saw.** The canvas goes on while somebody reads the plan. If what the move would do has
  changed by the time they say yes, nothing is made and they are shown the new one.
- **A move only adds rooms.** It writes to no panel, task, conversation or teammate. So what is going keeps
  going, nothing is cut, and taking the rooms away is the whole undo.
- **The canvas from before is written first**, to `before-rooms/<move id>.json` in the app's own data folder,
  readable by this person only. With no copy there is no move. Nothing trims these: the snapshots of saves are
  twenty, and a day of work would push this one out. It is a safety net for a person or for support: undo does
  not need it, and nothing in the app opens it.
- **A newer app's canvas is refused by name.** This app opens such a file as an empty canvas, and "nothing to
  bring" would be wrong of it.

## Proof

`scripts/verify-one-moving-door.cjs`, plain node, over the app's own layout store and a real file:

- After a move the file differs from the one before in its rooms and nothing else, and after an undo in nothing.
- Unfinished work in unread rooms goes through the room's own runner, and it touches nothing. Once somebody has
  looked the rooms over, the same runner starts it, so the first half is not an empty check.
- 7.0.0's own reader (`scripts/fixtures/moving/v7.0.0.reader.cjs`, built from the tag by `cut.cjs`) opens the
  moved canvas with nothing missing. What 7.0.0 then saves opens here whole, without the rooms: it does not know
  them, so it drops them. The canvas is what matters there, and it can be moved again.
- 200 panels and 200 tasks are looked at and moved in under a second.

## Also

- A chat goes with its tasks once all of them are in one room, whichever was put there first.
- `plan.unmet` no longer lists a thing the person left out that stays for a reason of its own.
- A room of loose work says "It has no one folder", which is true of none, one and several.

## Not done

- The screen, and the step that looks a room over. Until then nothing calls these.
- Not tried in the packaged app or on a Mac.
- A canvas changed in the last moment before the yes is moved as main last heard of it. What is missing is on the
  canvas still, and a second move brings it in as another room.
