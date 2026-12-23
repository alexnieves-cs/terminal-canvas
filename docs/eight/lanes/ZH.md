# ZH: Room and handovers (M1110–M1119)

The heart of the app: agents that pass one piece of work between them, and a person who can see it and step in.
Read `docs/build-log/m1030-room.md` and `m1031-rooms-saved.md` in full first.

**First pull request: the runner, with no screen.** `src/renderer/one/room/`: given a room, it does the next step that
`@shared/rooms` allows. It gives the work to an agent, tells it what to do, hears the end of its turn, gathers the
evidence, records it, and gives the work to the next agent.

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
  needs you on the right, space on the left for ZB's plan. **No board of cards.** Judge it against the
  prototype.
- The person can send work back in words, answer, change who does what, and stop everything at once.

**Watch for**
- `useTeamAutopilot` already runs old team plans. One task must never have two runners.
- What one agent writes for the next is text from an agent: it is quoted as that, scrubbed before it is kept, and never
  widens what the next one may do.
- An agent that dies, hangs, or says it is done having changed nothing. Each ends in a sentence a person can act on.
