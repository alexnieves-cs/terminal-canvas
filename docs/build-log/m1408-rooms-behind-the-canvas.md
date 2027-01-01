# M1408: your rooms go on while the canvas is in front

Going to the canvas used to stop the rooms: what hands work from one agent to the next, the lead and the rule that accepts
were mounted by the window, and went with it. They go on now. `one/behind.tsx` mounts the same four parts with nothing drawn,
and `OneZoomHost` shows either the window or that, never both. Somebody with no room loads none of it.

Everything that asked "is the window showing?" to mean "are the rooms at work?" asks the second now: a rule may accept, the
phone may look and answer, and a closed window hides while a room is at work, whichever of the two was in front. On
the canvas the menu bar item has the canvas's own menu, and once the window is closed with work going on it opens the rooms'
panel: nothing else of the app is on the screen then. What is pressed there opens the rooms at that place.

**What the canvas says of them.** An agent's question or permission shows on its own panel there, as always. Finished work, a
task that is stuck and a plan that is ready are said once, with the way to them. Several at once are one message.
What already waited when you left the rooms is not said again. On the way out it says that work goes on only where there is a
room, and not with every workspace open at once.

**What fails quietly**

- A room's agent arrived the way a panel you open does: it took the selection, and it was an edit. The next ⌘Z, meant for a
  drag, took the agent away in the middle of its work. Nobody saw it while the canvas was covered. A room's agents now arrive
  `quiet`, and join every state of the undo stack (`joinHistory`) instead of being pushed on it.
- Opening an agent waits for git, an install and a process. Switch workspace in that time, which is ordinary on the canvas, and
  the agent turned up in the other one while its task was given to a second agent. Whoever waits asks after each wait whether
  it is still the same workspace (`same-workspace.ts`); if not, what it opened is closed, and the room starts the task again
  when you are back, in the folder it had begun.
- A card now names its conversation before its folder is made. Ids for new panels were counted from panels alone, so after a
  relaunch a chat of your own could get that name, and the room's task was sent to it. What tasks name is counted too, in
  every workspace, and Focus and Decisions do not take such a card for one whose conversation was closed.
- An arrangement and a template open several agents in turn, and had the same fault: they land where they were started, or nowhere.
- A starter caption's undo knows its moment by the state itself, and joining makes every state a new one. They are moved along
  (`joinedState`), or ⌘Z would skip the caption and take back an older edit.
- The switch is off until the settings are read, which looks the same as "the canvas is in front". Mounting on that would start a
  runner at every launch and replace it a moment later. `useLabsKnown` tells the two apart.
- With no room, with every workspace open at once, or after a failure, nobody would answer the phone, and it would say for ever that the Mac may
  be starting. `NobodyAnswers` says what is so.
- If one of the four parts fails, the canvas must say so and the closed window must close again, or it would stay hidden for
  work that is not going on.

**Checked by** `verify-one-behind` (the built app: a task begun in the rooms is built, broken and read with the canvas in front,
by stand-in agents) and `verify-one-behind-news`.

**Also here.** Opening the settings in the practice room broke the window: M1262's line about the speech model read an answer
that the page's stand-in did not give. It has one now. Two window suites were red for it since (`one-settings`,
`one-agents-open`), which the pull request check does not run.

**Not done**

- A closed window hides for work that only waits for your decision too, as it did from the rooms.
- What waits is said once and then goes. Nothing on the canvas keeps showing that a room waits for you.
- With every workspace open at once the rooms wait, because no agent can be opened there.
- A room of another workspace than the open one waits, as it does in the window.
- Leave for another workspace while the first message is being sent, and the card says it was not sent until you start it again. After
  a relaunch that start sends it once more.
