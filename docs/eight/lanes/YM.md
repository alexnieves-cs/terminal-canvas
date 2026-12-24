# YM: Room memory (M1240–M1249)

Send work back once, and the room learns from it. You also keep the room: the runner, the screen and its record are yours this wave.

**First pull request: the loop, with no screen.** You send a change back with a sentence. The room keeps the moment, drafts one rule from it,
and shows you. You approve it, change it or drop it. From then on every order to a builder, a breaker and a reader in that room carries it.

**Done when**
- **A real task shows the difference:** the same mistake is not made again in the next task, and the breaker names the rule when it checks for it.
- Every rule shows the moment that taught it, who it has been given to, and when it last mattered. One nobody has needed for a long time is offered for removal.
- **Nothing becomes a rule without your yes.** An agent can suggest one, from a broken build or a finding that came up twice. It cannot approve one.
- A rule belongs to its room. You can lend one to every room.
- The memory is a small sheet in the room you can read in one look and edit in place: plain sentences, not settings.
- Rules reach real agents: a check on the order that is sent, and one live run with Claude.
- The room keeps working: the follow-ups in [ZH's state](../state/ZH.md) are yours, the first ones first. Drive the room in the built app with real agents
  early, and show with a check that Settings' limits on spend and agents hold for a room.

**Watch for**
- Lessons and proposals exist (`src/main/learn.ts`, `lesson-proposal.ts`, `lesson-proof.ts`). A room's memory uses them; it is not a second learner.
- A rule is text that goes into an agent. One that came from outside (an imported room) is inert until you have looked at it.
- Many lanes ask you for a place in the room. Give each one a slot it fills from its own folder, not a copy in yours.
- ZH left you a list in `docs/eight/state/ZH.md`. One is worth doing early: a clashed file renamed with git's marks still in it is not seen as a clash (`createClashReader`), so a room on Go ahead might accept it.
