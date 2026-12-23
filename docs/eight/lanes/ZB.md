# ZB: The lead (M1130–M1139)

You type one sentence. The lead turns it into a room: a plan, a team, and work under way.

**First pull request: the lead's judgment, with no screen.** `src/renderer/one/lead/` and `src/main/lead*.ts`: a goal
and what is known about the folder go in, and moves (`makeMove`) come out, each with its reason in one line. Start from
`goal-team.ts` and `team-draft.ts`, which already ask a planner with no tools for a team as data.

**Done when**
- **One sentence becomes a planned, staffed, running room,** and you can read and change the plan before
  anything runs if the room's rule is *Ask me*.
- The lead keeps going: a piece came back broken three times, an agent is idle, one part waits on another. It replans, hires
  or lends, says why in one line, and **every move has Undo that puts things back exactly.**
- Every task in a plan names a check. A task without one cannot pass the breaking step, so the lead finds the
  repository's own, or asks you for one, and never makes one up that proves nothing.
- A team is big enough for the work to be built, broken and read by different agents (three at least), and no
  bigger than the limits in Settings.
- With no `claude` installed, or a planner that fails, there is still a sensible room and a sentence saying so.
- The prompt bar and the lead's orb are at every level and know where you are: on the floor you start a room, in a room you steer it, on
  a screen you talk to that agent. It takes a pasted picture and a dropped file.
- The plan column in the Room, in the space ZH leaves.

**Watch for**
- The planner has no tools and gets names and script lines, never file contents. Keep it so.
- The goal, the name and the rule belong to the person. The lead cannot change them, and `@shared/rooms` refuses.
- Tasks and lanes are made through the engine's existing verbs (`paletteActions`), so everything else in the app
  knows them. If one is missing, ask the lead of the run; do not write a second.
- What the lead costs is counted and shown like any agent's.
