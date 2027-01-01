# M1253: near the end of a plan a room slows down, changes model where it may, or waits and goes on by itself

The room's runner asks `ready` before it gives an agent work, and `full` when a turn of it failed. Both are given in
`one/room/hands.ts` and answered by `one/agents/keep-ready.ts`; the judgment itself is pure (`ready.ts`).

## What the room does

- **Nothing reported, nothing done.** A figure nobody gave slows nobody down.
- **Near the end** (the `near` of M1251) the agents on that plan go one at a time, in every room. Work that is blocked, that
  waits for its own plan, or that is in a room you stopped holds nobody up. An agent that waits for your permission still counts.
- **At the end** the agent is moved, once and with the reason in its profile: to another model where only one model's share
  is used up, else to another program that is surely ready. Never one you chose for or put back with Undo, nor where the task names its program, nor one
  that has a side of the work already: its conversation stays on what it began with. A window that opens within ten minutes is
  waited for.
- **Otherwise it waits** until a minute past the time the service gave. Where it gave none, the room says so and goes on as soon
  as the service takes work again.
- **A turn that met the limit half way** used to stop the work with an error. Now it waits, and is told once to go on. Once in a
  go: a second time it stops, as before, and is yours. Both are read from
  the conversation or kept for the window, so a restart and another workspace on the screen change nothing.
- **A program that is missing, signed out or switched off** is said before work is given to it, with the line that mends it. Each time
  that comes up the programs are asked again, so signing in and pressing Try again is enough.

The room lists what waits, why and until when, above what the agents say to each other.

## What is easy to get wrong

- The first answer takes seconds after the window opens. Until then the room gives no work, for a minute at most. Given at once,
  the first piece would go to an agent whose plan is used up.
- What was known before a turn failed may be a few minutes old, and it is those minutes that count. So the services are asked
  afresh, and nothing is decided until they have answered. Main answers other askers from memory, so a later answer is not
  always a newer one: only a fresh ask counts.
- Every room asks in the same moment, before any has written down whom it gave work. One who was just told to start counts as
  at work for ten seconds. In a repository so slow that giving work takes longer, two can still start.
- An agent may have several conversations. Work it has a side of is judged by the one in that work's folder.
- Claude Code writes "you have hit your limit" as a turn of its own, under the model name `<synthetic>`. After a restart that
  read as the agent's answer, and half a change went on to the next agent as if it were finished.
- A wait is never stored. The runner asks every few seconds, and what it no longer asks about is over.

## Checked

`verify-one-agents-ready` (the judgment, and how it is held to the window), `one-agents.limit.1` (the room is really given both) and `verify-one-agents-limit` (a real room and real
git: waiting for hours, going on once, a restart half way, and a room you stopped, work you dropped or gave away, an agent you
took over). **Known:** a limit met while nobody looked (the Mac asleep, another
workspace open until the plan was open again) still stops the work with its error, because no service says what was so before;
Try again is one press. **Not seen live:** a signed-in plan that really runs out.
