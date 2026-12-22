# M901–M905 — one sharp product, and a team from a goal

Two of the ten directions on the 2026-12-20 list: **cut to one sharp product** and
**say the goal, the canvas staffs it**. Built on a branch off `dev` and kept off `main`
at the owner's ask.

## M901 — extras, not a second product

Before: the app opened in Simple, and Full was a second product. A `full` lab (World,
tournaments, flowchart shapes, the night film, fork) showed only when Full was on AND its
own switch was on, and its own switch defaulted to on, so in practice Full was the only
switch that mattered and the per-lab switches were hidden in Simple.

Now each of those is an **extra**: off by default, on when its own switch is on OR Full
is on (`labsOff` in `shared/labs.ts`). Full is relabelled *Turn on every extra (Full
mode)*; its id stays `labs.full`, so a saved choice and `TC_FULL` keep working and every
harness still sees every extra. The settings page shows the extras' switches in Simple,
in their own **Extras** section right after Mode, and leaves them out in Full, where they
would read Off over a surface that shows (`sectionsFor`, `verify:palette extras.1`).

Why OR and not a fourth state: the settings list returns defaults, so "the person set
this to false" and "this is the default" cannot be told apart. With every extra off by
default, OR is the reading where the default means off and an explicit on means on.

Checks moved: `labs.4` (with Full on only the hidden non-extra labs are off), `full.2`
(the OR rule, and every extra off by its own default), `voice.1` (the new description
stays one lower-case sentence).

## M902 — one promise

"Run a team of coding agents. See who needs you. Merge only what's proven." In the
README's header and a new first bullet, the site's hero, description and social card
text, `package.json`'s description, and the guide (the Full mode page is now *Extras*,
and concepts.md's *Simple and Full* is now *Extras*). The README stays under
`readme.1`'s ceiling. Signing is still owed by the owner's Apple account (M630), so the
"not signed" notes stay.

## M903 — say the goal, the canvas drafts a team

`shared/goal-team.ts` is pure: the planner's contract (`TEAM_SCHEMA`,
`TEAM_SYSTEM_PROMPT`, `teamPrompt`, `parseTeamReply`) and `normalizeTeam`, which is
what makes a model's reply safe to show:

- owner and start fields are dropped (a draft never claims a running chat);
- at most `TEAM_AGENTS_MAX` (4) agents;
- a check command is one line, at most 200 characters, and refused when
  `approvalRisk('Bash')` calls it high; a refused one falls back to the task's own check;
- the task's check is added when the reply left it out;
- exactly one review step, last, depending on every sink.

`main/team-draft.ts` runs it the way M252's tool generator does: `claude -p
--output-format json --tools "" --json-schema … --append-system-prompt … -- <prompt>`,
stdin closed, 120 s timeout. Context is the lane's `package.json` scripts (at most 12)
and top-level names (at most 30, no dotfiles, no `node_modules`). An empty or too-long
goal is refused before anything spawns. The channel is `team:draft`; the bridge name is
`goalTeam` because `team` is the teammates' namespace.

When the planner is missing, fails or times out, `heuristicTeam` drafts one from the
goal's own parts (a build agent per part, a test agent, the check, the review) and the
plan says it did.

**Tried with a real planner** (Claude Code 2.1.353, signed in, this repository as the
lane, check `npm run verify:cli`), the goal *Add a --json flag to the tc list command so
scripts can read the panel list, with tests* drafted in 16.6 s on one run and 20.4 s on
another. The second run's team: three agents (implement, tests, docs), two checks
(`npm run verify:cli`; `npm run build && npm run verify:meta`) and a review depending on
both checks. Nothing was dropped by the normaliser.

The UI: on a task with no plan, the Plan side opens with a goal box above the old empty
state. A plan with a goal draws as columns (`teamColumns`), and a draft carries a bar —
*This team is a draft* — with **Run this team** and a caption naming how many agents it
may start.

## M904 — a team the person runs moves on its own

`TaskPlan.run` (`TeamRun`: armedAt, maxStarts, starts, repairs, pausedAt, pause, doneAt)
persists with the plan; `parseTaskPlan` keeps `draft` only while there is no run.
`autopilotMoves(plan, views, {canRunChecks})` is pure and decides one step at a time:

- a failed check, a stopped agent or a cancelled step pauses the run and names it;
- a ready agent with no owner starts, until `starts` reaches `maxStarts` (agents + 2),
  then it pauses;
- a ready check runs unless it is already in flight (`startedAt`); with no command or no
  lane to run in, it pauses;
- when only the review is left, the run is done.

`renderer/focus/useTeamAutopilot.ts`, mounted once in `CenterPages` (always mounted),
carries the moves out: a start opens a chat with `beginNewChat` and then SENDS the brief
plus `runBriefSuffix()` through `agentSession.send` (a new chat's message is only inserted,
and an inserted brief would wait for a person who is not there). A refused send or a
refused check run pauses the run. One action per task at a time: a `busy` map holds each
action until the rendered record shows it landed, or 30 s pass, because the work-items
ref updates only on render and a second tick would start the same agent twice.

**Add a fix step and continue** is `repairPlan`: a `fix-<check>` agent goes before the
failed check, briefed to make that check's command exit 0 and explain the cause, the check depends on it and runs again; at most
`TEAM_REPAIRS_MAX` (3) per run. **Resume** at the cap allows two more starts.

## M905 — a goal door in the palette

**Draft a team for a goal…** (`goal.team`; `team.*` ids are the team-ask rows) asks for
the goal in the palette's text mode, makes a typed task whose title is the goal's first
line, marks it with `requestGoalDraft`, and opens it on its plan, where the goal box
drafts once on mount. `beginGoalTeam` is excluded in `verb-table.ts` with its reason
(it is a door into a plan, not a verb on an object). `palette.rest.1` is re-pinned at 101.

## Checks

`verify:goal-team` (27 checks): `gt.parse.*`, `gt.norm.*`, `gt.heur.1`, `gt.run.*`,
`gt.persist.*`, `gt.cols.1`, `gt.main.*` (the drafter's args, refusals and context
reader with a fake runner), `gt.door.*` and `gt.ui.1`. `verify:palette extras.1`,
`labs.4`, `full.2`; `verify:guide-help` knows the new guide page.

Not run here: the Electron tier (no Electron binary in the cloud container) and
`verify:meta panels-split.2`, which needs a commit a shallow clone does not have.

## Owed

- A real run end to end on a Mac: arm a drafted team on a small repository and watch it
  start, check, pause and repair. The pure moves are checked; the hook's timing is not.
- Signing (M630) still waits on the owner's Apple account.
