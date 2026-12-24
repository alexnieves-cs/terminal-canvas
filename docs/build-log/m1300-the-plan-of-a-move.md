# M1300: the plan of a move: a saved canvas in, the rooms it would become and why the rest stays out

`src/shared/moving/` reads a layout and says what its rooms would be. Nothing calls it yet and there is no
screen. It writes nothing, starts nothing and reads no file.

## What to call

| You want | Call |
|---|---|
| What a workspace would become | `planMove(layout, workspaceId, changes?)` |
| The person's changes to that | `changes`: `names`, `without`, `put`. Rooms go by `key`, things by `ref`. `own:<x>` is a room they made |
| The rooms themselves | `makeRooms(plan, rooms, { id, at })`: all of them or none |
| The rooms gone again | `unmakeRooms(rooms, id)`: refuses by name where work has started since |

`plan.fates` is everything in the layout, once each: in a room, in one already, or staying, with the reason
and what opens it in the current app. `plan.unmet` is the changes that found nothing to change.

## Decisions worth knowing

- **What to count is typed by the layout.** `things.ts` has one entry for every key of `Workspace` and
  `LayoutSnapshot`. A field added to either does not compile until somebody says there what it holds.
- **No rule means it stays**, with a reason. A gap here leaves a thing where it already works.
- **What belongs together is read from facts**, in this order: a named group, agents that ran together, the
  repository. Never from where panels sit or from words in a title. An agent goes with the work it did, and
  unfinished work outweighs any amount that is finished.
- **A task marked done with no merge recorded stays.** A room would have it built again. One with a merge
  arrives accepted, from outside, which is what the room model calls work Git already has.
- **A teammate has one home and one screen in it.** Their other conversations stay, and say which room.
- **What you wrote on the canvas is not put into a room's memory.** Agents read that memory, and nobody said
  they could read your notes.
- **Every room arrives `reviewed: false`** through `importRoom`, so no rule, lead or runner acts in it.
- **Room ids start with `moved-<move id>-`.** Undo finds them by that and by nothing else.

## Proof

`scripts/verify-one-moving.cjs`, plain node, two seconds. It counts from the raw file, not by asking the
code it checks. It covers what every 6.x release saved, a year of work saved by 7.0.0's own code
(`scripts/fixtures/moving/`), the samples, broken, empty and newer files, and 1,500 random layouts with random
changes. Every plan is also made, saved, read back and undone. `moving.ties.1` asks the current app's own
`taskMembership` and compares. Ten changes to the code were each seen to turn it red.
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
- The screen.
- A room made from a group can hold two repositories. The runner then asks where to work, as it does today.
