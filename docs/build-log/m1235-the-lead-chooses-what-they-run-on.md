# M1235: the lead chooses what each agent runs on as it joins, and says why

M1251 (`shared/agent-choice.ts`) holds the judgment. Nobody called it yet. Now the lead does, when a plan starts and when it
brings somebody in later (`shared/lead/staffed.ts`).

- **Another maker checks.** With two programs ready, the last of three or more runs on the other one.
- **A lighter model for small work only**, where the planner said that a task is small.
- **When the usual program is not there**, everybody nobody chose for runs on one that is.
- **Whoever you chose for is left alone.** So is every other line of a profile: it is read again after the programs answered, so
  a change you made meanwhile stays.
- **It says why in two places:** on the agent's own page, and on the move that brought it in, when one line has room for both.
- The programs are asked when you ask for a plan, so they have answered by Start. They are waited for five seconds at the most.
  With no answer everybody runs on what they always did.

Also: the lead's answers read the floor through `floorSource`, so an agent's state has one reader and not two.

Checks: `desk.staff.1` to `desk.staff.5`.
Not tried: two real programs with plans on a real Mac.
