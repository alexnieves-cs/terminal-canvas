# M1303: your own terminals stand in a room beside its agents, moved in or opened there, and nothing in them restarts

Lane YO. Behind `labs.oneZoom`. It uses `Room.yours` and the moves `bring` and `take-out` from lane YM (M1243).

**What it does**
- After the agents' screens a room shows the terminals the person keeps in it: smaller, with no letter shape and no
  ring, because those say who an agent is and what it does (`src/renderer/one/yours/`).
- "New terminal" opens one in the room's folder, home when the room has not said one, and goes to it. "Bring one in"
  lists the plain terminals on the canvas that are in no room. "Take out" leaves it on the canvas only, with Undo.
- Opened, it is the panel's real terminal, lent the way an agent's is (M1121). The keyboard is in it at once and every
  key is the program's. ⌘ esc goes back to the room.
- Bringing a canvas into rooms takes these along: with their named frame, else with their folder, into a room that is
  made anyway. They never make a room by themselves. Undo lets go of them with the room.
- A task that was sent to a cloud agent counts as begun when its room is looked over. Its card still says "to do".
- No agent reads it, types in it, or starts or stops it through the app (`canvas/yours-guard.ts`): the plan line, MCP's `read_panel`, a workflow step
  and a wire an agent asks for are refused with a sentence. The person's own palette still reads it. Handing it over is
  taking it out of the room.

**Why it is like this**
- The rule reads the rooms of every workspace, because one plan can switch the workspace and then name a panel of the one it
  left. It reads them again each time and refuses when they cannot be read. It does not look at the switch, because an
  agent can set a setting, and could turn the rule off before it reads.
- A tile hears when a session starts or ends and never what it prints. Its picture listens to that one panel and only
  while it is seen. So a terminal that prints for hours draws nothing else (`yours.quiet.1`; it also asks its own counter,
  which React never calls in a production build).
- Main answers "New terminal" before the panel exists and without its id. The new one is known by not having been there,
  by being a plain terminal and by the title it was given.
- A room keeps the id of a panel that was closed. Only a full room (24) drops those, as its own move, when it needs the place.
  So the counter for new panels starts above every id a room names, or a new terminal would stand in the room unasked.
- In a room nobody has looked over, a terminal that was not running is not started by being seen.
- With two rows of agents in a low window there is no height for a picture too, so yours are names there.

**What is not so**
- An agent with a shell of its own can read what is on the disk, the saved output of terminals too. The rule is about
  what the app hands over.
- A wire, or a link that hands work on, goes on when the terminal is brought in, both out of it and into it. The screen then
  says that what it prints goes on along a link, and no longer that no agent is shown it.
- One that is moved to another workspace stays kept from agents until it is moved back and taken out: an agent must not get at it
  by way of a move.
- Notes, files, pages and pictures stay on the canvas. This frame works because a terminal can be lent and drawn from its
  buffer. None of those can, so each would be a case of its own.
- A card the person put back to "to do" is taken at its word, whatever was done on it before.

**Checked** by `scripts/verify-one-yours.cjs` (real shells, the real room and screen), `scripts/verify-one-yours-door.cjs` (an MCP client over the real socket), and `moving.yours.1` to `.4` and
`moving.cloud.1` in `verify-one-moving.cjs`, whose count of every thing in 1,500 random layouts now covers these too.
Not tested: a Mac, the packaged app, a screen reader, a real cloud lane.
