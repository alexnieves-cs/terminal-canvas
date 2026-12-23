# M1122: a chat agent can be taken over at a safe point, and is told what you changed when you hand it back

Lane ZV. A chat has no keyboard to take. Taking it over means it stops, you work in its folder, and then it goes on
knowing what is different.

**What it does**

- *Take over* stops it where stopping breaks nothing: between steps, while it writes, or while it waits for a yes.
  In the middle of a command it says which one it is finishing, with *Stop it now* and *Never mind* beside it.
- It is yours once it is still AND its folder has been read, or its own last change would be told as yours. Then
  your own terminal opens beside its work, in that folder. It stays running when you hand back, and ends with the
  conversation.
- While you have it, everything anybody sends it waits: the prompt bar, a workflow, a routine, another agent. The
  answer lives in main (`agent-session.ts`), because half of those never pass this window.
- *Hand back* compares the folder (`folder-changes.ts`: git's own content tree, or size and time for a folder without
  git) and sends one message first, before what waited: which files are different, and to look at them before
  building on them. Edits inside a submodule count, and files git ignores (`.env`). If nothing changed and it was not
  stopped, it hears nothing. If the folder could not be read, it is told that. Over the budget it is told when it next
  runs, still before anything newer.
- The room is told too (`tell-room.ts`): work that was being broken, read or decided on gets `changed, by: you`, and
  goes back to be checked. The same for a terminal agent, if you typed anything while you had it.

**What fails silently if you change it**

- Reading the folder for the room after `handBack`. The agent has it again by then, and its own next edit is
  recorded as yours. `handBackChat` reads first.
- Keeping what the folder held in the full screen's state. Stepping out unmounts it while you still have the agent.
- A file name in the message as it is. It is somebody else's text, and a line break in it writes a sentence of its
  own to the agent. `handBackNote` quotes every name.
- Forgetting what the room was looking at before main has answered. A hand back that failed can be pressed again, and
  the second one must still tell the room.
- Your own terminal as a panel. It would be in the layout, on the canvas and in every list of agents.

**Limits**

- What changed is by file, not by whoever changed it. A second agent in the same folder, or a server the agent left
  running, is told as you.
- What is inside a folder git ignores (`node_modules`, `dist`) is not compared. The message says so when it says that
  nothing is different.
- With terminals kept running over a quit, your own terminal at an agent's side goes on too, and nothing shows it until
  you take that agent over again.
- An edit made in the moment before the folder was first read is told to the agent and not to the room.
- Handing back does not wait for a free place when `agents.maxConcurrent` is reached: the agent goes on at once.
- A window that reloads while you have an agent has forgotten what its folder held, so the agent is told and the room
  is not.
- A file edited in the same go as the ignore rule that covers it (`.env`) is not named: only `.gitignore` is.
- What waited for an agent that was at rest stays waiting if the budget was crossed meanwhile, and a newer message can go
  before it once the budget is raised.
- Before anyone turns `labs.oneZoom` on, the room's runner must ask `handsOn` (`room/hands.ts`, `held`, lane ZH). Until it
  does, taking over a room's builder blocks its task, and half-finished edits can be committed.
- Tried with stand-ins for the agents, not yet with a real Claude or Codex.

Checks: `scripts/verify-one-screen-chat.cjs` (main's half, with real folders) and `view.chat.*` in
`scripts/verify-one-screen-view.cjs`.
