# M1131: the lead's decisions are carried out

M1130 decides and touches nothing. This is what does it: a channel to the planner, and one desk in the window that
saves the teammates, adds the tasks and makes the moves.

- **`lead:plan`** carries only strings: the goal, the folder, what is planned already, a check you named. The answer
  is a plan or a sentence. Main finds the checks itself, so the window cannot hand it one as proven.
- **The desk** (`src/renderer/one/lead/desk.ts`, no React) does one thing at a time. Two at once would hire a second
  team between the first one's teammates and its moves.
- **In a room that asks, nothing is made until Start.** The plan waits on the desk as a draft, and the room's own plan
  stays empty, so no runner can begin it. The rule is read when the plan's turn to start has come, not when it was asked for. A plan
  with a task that names no check waits in every rule.
- **Order: teammates, tasks, moves.** Every id comes from the draft, so whatever stopped halfway is finished by doing
  it again. When the room cannot be saved, it is read again first: the answer may be all that
  was lost. Only when the moves are truly not there are its tasks taken off the board. The board
  is written a moment after the rooms, so a plan just started is remembered (`begun`) and its tasks put back if the window
  or the workspace went in between. While it starts, a plan cannot be changed or discarded.
- **Drafts are kept in the window's storage**, by workspace, and so is what the lead's own runs cost. A plan that was
  still being thought about when the window closed says so, and can be asked for again.
- **Undo of a plan takes its tasks with it**, through `removeWorkItem`. One that somebody has started stays, and says so.
- **A room keeps the repository it was given** (`folders`, beside the drafts). Where that is not known it is told from its
  agents, and only when they share exactly one: the first of several was a guess that put work in another repository.
- **Nothing is added, hired or undone while another workspace is open** (`here`). The board is whichever workspace is
  open, and a plan takes long enough to switch. Main is asked too: during a switch it knows before this window does. One that comes back meanwhile waits and starts when you return.
- **What you add to a room later reaches its agents in your words**, beside the room's own goal.
- **The keeper** (`lead/keeper.tsx`) looks again when rooms, tasks, teammates or an agent's turn change. It has no
  clock: a room where nothing changes needs nothing.
- The check reader now follows only what a script runner is asked for. `npm run lint -- fix` was refused where a script
  is called `fix`; `isort`, `go fmt` and `run-p lint:*` are known. Names with stars are
  matched without a regular expression: eleven stars in a stranger's package.json held the main process for a minute.

**Limits.** The lead does not count requests an agent has open when it looks (`factsFor`), so it may bring somebody in a
moment early. Stop drops the plan, but the planner's own run goes on to its end and is paid for. What the lead costs is not in the app's usage ledger yet, only on its own surfaces.

Checked by `verify:one-lead-desk`, in plain node over the rooms' real client.
