# ZB: The lead (M1130–M1139)

You type one sentence. The lead turns it into a room: a plan, a team, and work under way.

**First pull request: the lead's judgment, with no screen.** `src/renderer/one/lead/` and `src/main/lead*.ts`: a goal
and what is known about the folder go in, and moves (`makeMove`) come out, each with its reason in one line. Start from
`goal-team.ts` and `team-draft.ts`, which already ask a planner with no tools for a team as data.

**You decide; ZH starts the agents.** You add tasks (`paletteActions.addWorkItem`) and make moves. You start no agent and make no
lane, so nothing is ever started twice. A `hire` names a teammate, which is an identity and not a running agent: pick from `engine.teammates`, or
make one (`window.canvas.teammate.save`, then `await engine.reloadTeammates()`), and ZH opens its conversation when there is work for it. What must go on between looks lives in `lead/keeper.tsx`, always mounted.

**Done when**
- **One sentence becomes a planned, staffed, running room,** and you can read and change the plan before
  anything runs if the room's rule is *Ask me*.
- The lead keeps going: a piece came back broken three times, an agent is idle, one part waits on another. It replans, hires
  or lends, says why in one line, and **every move has Undo that puts the room back exactly.** There is no verb that removes a task
  today: a task the lead added and nobody has started should go when its move is undone. Ask the lead of the run for that verb.
- Every task in a plan names a check. A task without one cannot pass the breaking step, so the lead finds the
  repository's own, or asks you for one, and never makes one up that proves nothing.
- A team is big enough for the work to be built, broken and read by different agents (three at least), and no
  bigger than the limits in Settings.
- With no `claude` installed, or a planner that fails, there is still a sensible room and a sentence saying so.
- The prompt bar and the lead's orb are at every level and know where you are: on the floor you start a room, in a room you steer it, on
  a screen you talk to that agent. It takes a pasted picture and a dropped file.
  ZM makes the bar and the orb as parts; you put them to work. Build on theirs, not beside them.
- The plan column in the Room: `LeadPlan` in `lead/plan.tsx`, which the Room already draws on its left.

**Watch for**
- The planner has no tools and gets names and script lines, never file contents. Keep it so.
- The goal, the name and the rule belong to the person. The lead cannot change them, and `@shared/rooms` refuses.
- Tasks are made through the engine's existing verb, so everything else in the app knows them. If one is missing, ask the lead of the run; do not write a second.
- What the lead costs is counted and shown like any agent's.
