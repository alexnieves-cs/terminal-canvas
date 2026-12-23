# ZH: Room and handovers (M1110–M1119)

The heart of the app: agents that pass one piece of work between them, and a person who can see it and step in.
Read `docs/build-log/m1030-room.md` and `m1031-rooms-saved.md` in full first.

**First pull request: the runner, with no screen.** `src/renderer/one/room/runner.tsx`, always mounted: given a room, it does the next step that
`@shared/rooms` allows. It gives the work to an agent, tells it what to do, hears the end of its turn, gathers the
evidence, records it, and gives the work to the next agent.

**You start every agent.** ZB decides the plan and the team and writes them as moves; you see a task that may start and start it.
`paletteActions.startWork` makes the lane, the chat and the first message in one go, so it fits the first builder. Breaker and reader join the
lane it made, with `beginNewChat({ cwd, teammateId })`: always pass the hired teammate, or the chat is a stranger to the room. `startWork` needs a teammate for
the folder, and the code that finds one (`teammateFor`, in the canvas's `useCreationVerbs.ts`) is not lent yet: ask the lead of the run.

**Done when**
- **Real agents build, break, fix and read one task between them with nobody pressing a button,** in a real
  repository. Run it with `claude` where you can; where you cannot, with a scripted agent through the same doors, and say
  which.
- Every step is recorded from evidence: a report is never taken as proof. Commit before `built`. Report `changed`
  with who did it. Run each check on its own. Call `seatPanel` when a conversation moves to another panel.
- The room's rule answers what it may and nothing more. The room pauses at two waiting items. The spend and
  agent limits in Settings hold here too.
- Quit in the middle and open again: the work goes on from where it was, and nothing is done twice.
- The Room surface: each agent's screen in the middle (ZV's component), what they say to each other and what
  needs you on the right, ZB's `LeadPlan` on the left. **No board of cards.** Judge it against the
  prototype.
- When ZP records `sent-back`, the builder gets the person's words. The person can answer, change who does what, and stop everything at once.

**Watch for**
- `useTeamAutopilot` already runs old team plans. One task must never have two runners.
- What one agent writes for the next is text from an agent: it is quoted as that, scrubbed before it is kept, and never
  widens what the next one may do.
- An agent that dies, hangs, or says it is done having changed nothing. Each ends in a sentence a person can act on.
