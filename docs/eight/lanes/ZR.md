# ZR: Define a room (M1030–M1039)

A room is the unit of the new app: a goal, a team, a plan, the handovers between agents, what it
remembers, and its rule for asking you.

**First pull request, within the first hours: the types and pure functions** in `src/shared/rooms/`. Four wave 1 lanes build
on them.

**Done when**
- A room saves, reloads and undoes: goal, team, plan, handovers, memory, rule.
- **The handover is a pure state machine:** build, break, fix, read cold, then you or the rule. The one who
  breaks is never the one who built; the one who reads is neither. Work changed after a check goes back to
  be checked. Every step says what evidence it needs, and with no evidence it does not advance.
- The three rules (*Ask me*, *Ask if risky*, *Go ahead*) and the pause at two waiting items are functions
  with checks. "Risky" uses `approval-risk.ts`, not a second opinion.
- A lead's move (plan, hire, lend, return, reorder) is a record with who, why in one line, and an exact
  undo.
- An old layout opens with no rooms and nothing lost. A malformed room is dropped with a warning, never the
  layout.
- `verify:rooms` covers all of it in plain node. Nothing visible changes in the app.

**Decided**
- A room **refers to** what exists and does not copy it: tasks (`work-items.ts`), plan steps
  (`task-plan.ts`), teammates (`teammates.ts`), receipts (`receipt.ts`), sessions. A room is not a
  workspace: a workspace holds rooms.
- Lending an agent moves where it works, not who it is.
- `goal-team.ts` and `useTeamAutopilot` already draft and run a team. Extend their ideas; wave 1 replaces the
  autopilot with the handover.
- Text going into memory passes the same scrub as other saved text (`redact.ts`). An imported room is inert
  until a person looks at it.
