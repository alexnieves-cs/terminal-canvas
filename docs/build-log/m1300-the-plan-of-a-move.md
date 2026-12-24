# M1300: the plan of a move: a saved canvas in, the rooms it would become and why the rest stays out

`src/shared/moving/` reads a layout and says what its rooms would be. Nothing calls it yet and there is no
screen. It writes nothing, starts nothing and reads no file.

## What to call

| You want | Call |
|---|---|
| What a workspace would become | `planMove(layout, workspaceId, changes?)` |
| The person's changes to that | `changes`: `names`, `without`, `put`. Rooms go by `key`, things by `ref`. `own:<x>` is a room they made |
| The rooms themselves | `makeRooms(plan, rooms, { id, at })`: all of them or none |
| The rooms gone again | `unmakeRooms(rooms, id)`: refuses by name once anything was done or decided in one of them |

`plan.fates` is everything in the layout, once each: in a room, in one already, or staying, with the reason
and what to show for it in the current app. `plan.unmet` is what was asked and not done: something that is not
here, a room that is full or did not fit under the fifty, a second ask about one agent.

## Decisions worth knowing

- **What to count is typed by the layout.** `things.ts` has one entry for every key of `LayoutSnapshot`, of
  `Workspace` and of a panel. A field added to any of them does not compile until somebody says there what it
  holds. A list inside one of a panel's own fields is not covered.
- **No rule means it stays**, with a reason. A gap here leaves a thing where it already works.
- **What belongs together is read from facts.** A task goes by its named group, then the run it was in, then
  its repository, then where its teammate or whoever worked on it is. An agent goes with the work it did, and unfinished work outweighs any amount that is finished.
  Never from where panels sit or from words in a title.
- **Rooms are worked out before anybody's changes**, and the changes are made to those. So a key means the same
  room whatever else is left out.
- **A room's `why` is about the room**, never about one thing in it, because things get there in different ways
  and the sentence is saved. `unmet` is judged by where each thing ended, not by whether the ask was tried.
- **What the plan says is what the room will say.** Names are scrubbed before they are cut, as the room does it.
- **A task marked done with no merge recorded stays.** A room would have it built again. One with a merge
  arrives accepted, from outside, which is what the room model calls work Git already has.
- **A teammate has one home and one screen in it.** Their other conversations stay, and say which room.
- **What you wrote on the canvas is not put into a room's memory.** Agents read that memory, and nobody said
  they could read your notes.
- **Every room arrives `reviewed: false`** through `importRoom`, so no rule, lead or runner acts in it.
- **Undo asks more than closing a room does.** `closeRoom` only wants no work under way. A room somebody used
  since holds a record that is nowhere else, so undo refuses it.
- **Room ids start with `moved-<move id>-`.** Undo finds them by that and by nothing else.

## Proof

`scripts/verify-one-moving.cjs`, plain node, three seconds. It counts by its own sums and never by asking the
code it checks: over the file itself where the app keeps all of it, and over what the app reads for broken,
newer and oldest files, so **what the reader drops from a broken file is not counted**. It covers what 6.0.0 to
6.3.0 saved (there is no fixture for 6.4.0 to 6.6.1), a year of work saved by 7.0.0's own code
(`scripts/fixtures/moving/`), the samples, and 1,500 random layouts with random changes, a third of them moved
and used before. Every plan is also made, saved, read back and undone. `moving.ties.1` asks the current app's
own `taskMembership` and compares. 61 single changes to the code were each seen to turn it red.
200 panels with 200 tasks are planned and made in about 20 ms in the container.

## What a room has no place for

`node scripts/verify-one-moving.cjs --kinds`, over 17 layouts. These are our own fixtures, and the upgrade ones
hold one of every kind on purpose, so this says what can be there and not how common it is with people:
plain terminals (11 layouts), notes, reviews, pages, workflows and pictures (7 each), files, GitHub work,
toolboxes, memory, watchers, skills and flowchart shapes (6 each), kits and the agents list (1 each).

## Not done

- The move itself: keeping the layout from before, the door in main, undo from the window, the runner over a
  moved layout, and 7.0's own reader over one. Next.
- **A newer file reads as an empty canvas** (`parseLayout`, `futureVersion`). Its plan is empty too, so whoever
  offers a move has to ask `futureVersion` first.
- **A task in `working` or `review` would be built again once its room is looked over.** The runner knows only
  what a room has recorded, and an unread room can record nothing but a merge. `PlannedTask.state` says which
  ones they are; the step that looks a room over has to say what is there already before it calls `reviewRoom`.
  Nothing in the window calls that today, and this lane draws that step.
- **An unread room says it came from somewhere else** (`one/floor/index.tsx`, `floor/facts.ts`, `rooms/rule.ts`),
  which is not true of your own work. YM is changing the last one; the floor's two are asked for in the state file.
- Work added to the canvas after a move becomes another room. The plan cannot add to a room that is there.
- An `Opening` names a panel, a task or a sort of thing. Which page of the current app lists each sort is the
  screen's to say.
- The screen.
- A room made from a group can hold two repositories. The runner then asks where to work, as it does today.
