# M1235: the lead chooses what each agent runs on as it joins, and says why

M1251 (`shared/agent-choice.ts`) holds the judgment. Nobody called it yet. Now the lead does, when a plan starts and when it
brings somebody in later (`shared/lead/staffed.ts`).

- **Another maker checks.** With two programs ready, the last of three or more runs on the other one.
- **A lighter model for small work only**, where the planner said that a task is small.
- **When the usual program is not there**, whoever joins runs on one that is.
- **Only for those who join.** Whoever is in the room already, or is there on loan, stays on what they are on, and whoever you
  chose for is left alone. Nothing else in a profile is touched. When the room refuses them after all, the choice goes too.
- **It says why in two places:** on the agent's own page, and on the move that brought it in, when one line has room for both.
- The programs are asked when you ask for a plan, so they have mostly answered by Start. They are waited for five seconds
  at the most, and with no answer everybody runs on what they always did. After that wait the lead looks at the rooms again before
  it does anything: a room you stopped or told to ask in the meantime does not start.

Also: the lead's answers read the floor through `floorSource`, so an agent's state has one reader and not two.

Checks: `desk.staff.1` to `desk.staff.11`.
Not tried: two real programs with plans on a real Mac.
