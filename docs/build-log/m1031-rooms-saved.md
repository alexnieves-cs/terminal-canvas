# M1031: rooms are saved in the layout, and the window has one way to change them

A workspace holds its rooms: `Workspace.rooms` in the layout file. Nothing in the app makes one yet, so a
layout is the file it was. Nothing on screen changes.

## What to call, from the window

`createRoomsClient(window.canvas.room, workspaceId)` in `src/renderer/rooms/rooms-client.ts`:

| You want | Call |
|---|---|
| The rooms | `load()`, then `get()`; `null` means not read yet, which is not "none" |
| To hear about changes | `subscribe(fn)` |
| To change them | `change((rooms) => makeMove(rooms, act, stamp))` |

`change` takes a function, not a finished list. Agents report while a person drags, so the rooms may have moved
on by the time a change reaches the file. Then it is made again on what is stored, up to three times, and refused
in its own words if it no longer makes sense. Do not put side effects in it. `recordHandover` works on one room, so wrap it.

## Decisions worth knowing

- **Rooms are not on `CanvasState`.** The canvas saves itself whole and often. A room in there would be written
  back stale over what an agent had just reported. They have their own two channels, `room:list` and `room:save`.
- **One save is all or nothing.** A loan is one change in two rooms. Each changed room carries the `rev` it was
  read with, and one that has moved on makes the whole save `stale`: nothing is written, and the answer is what is stored.
- **What the next launch would drop or mend is refused now**, by running the save through `parseRooms`.
- **A bad room costs itself**, by name, with a warning, and never the layout.
- **Reset canvas clears that workspace's rooms**, as it does its tasks.
- **A workspace restored from a snapshot gets its rooms**, with panels under their new ids. A panel the snapshot
  does not hold becomes `closed-...`, so it can never name a live one in the first workspace.

## One fix in M1030

An edit reported by the agent that holds the work was refused as no news, and the panel it came from was lost with
it. The panel is now kept, so the same conversation cannot check the work later under another name.

## What it does not do

- An agent is lent between rooms of one workspace, not across workspaces.
- Main does not tell a second window that rooms changed. The next change from there finds out (`stale`).
- An exported canvas does not carry rooms.

## Tested

`verify:rooms` `store.*` and `client.*`, in plain node, against the real layout store and a file on disk: saved,
reopened, stale, refused, reset, switched, closed and restored. `verify:layout` still passes on old layouts.

Not tested: the two channels in a running app beyond `verify:ipc`, because no screen calls them yet.
