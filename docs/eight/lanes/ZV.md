# ZV: Live screens (M1120–M1129)

What an agent is doing, really, at every size, and a way to put your own hands on it.

**Done when**
- `AgentScreen` (`src/renderer/one/screen/`) shows any agent: a terminal's own output, or a chat agent's work as it happens
  (what it said, the command it ran, the file it changed). At tile size it is readable at a glance; at full size it is all there.
- **Take over a running terminal, type, and hand it back with nothing lost**: no line of output, no scrollback,
  no part of a command. The process never sees a resize it did not need. A check proves it with a program that prints and reads continuously.
- For a chat agent, taking over means it stops at a safe point, you work in its folder, and on handing back it is told
  what you changed. The room is told too: `changed`, `by: 'you'`.
- While you have it, everyone can see that you do, and nothing else types into it.
- You can also just tell an agent something without taking over.
- Thirty screens in one room stay smooth, and one nobody is looking at costs nothing. Measured on the Mac runner.

**Watch for**
- A terminal has one element, and the covered canvas may hold it. Moving it is the hard part: read
  `session-registry.ts`, and `npm run lb -- session-registry`, before you design. Never a second xterm on one process.
- Context for an agent in a terminal is pasted, never written raw (`CLAUDE.md`, Gotchas).
- `inert` and `display: none` have each signaled running agents before (`orch-page.2`).
- A small tile can be a still picture of the text. It must say how old it is if it is not live.
