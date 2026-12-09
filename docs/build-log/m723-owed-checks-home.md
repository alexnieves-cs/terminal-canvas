# M723: one home for every owed check, and a weekly job for the ones a machine can pay

Finding 1 of the unfinished-features audit (2026-12-08), with the parts of findings 2, 5, 8 and 9
that are checks. Owed checks lived in five places (`docs/load-bearing.md`'s manual-only list,
`scripts/handcheck-steps.cjs`, the VM lane's MAC-CHECK, and two build logs' "Owed" sections), and
the fork, the VM lanes, kits and multiplayer were in none of the ones a script walks.

## What was built

- **`scripts/handcheck-steps.cjs` holds every owed check**, each with a group:
  - `runner`: any Mac, no login. The real Trash, a fenced first-ever skill, the shelf rename, and
    new: the kits' frame times and memory with 30 live panels (`perf:stage1`).
  - `cli`: a signed-in agent CLI. `claude plugin list --json`, and new: the flags the app really
    builds (`headlessArgs`, `codexArgs`) against `claude --help`, `codex --help` and
    `codex exec --help`; `--session-id` naming claude's transcript under the folder the fork
    writes to; a forked turn resumed in claude through the app's own cut; one real turn through
    `codex app-server`, recorded to `out/handcheck/codex-app-turn.log`; and the output gaps of a
    working claude, for `agent.idleAfterMs`. Each skips, never fails, when its CLI is absent,
    not signed in, or (codex) cannot reach its model.
  - `person`: the eight M136 hand checks plus the VM lanes' Mac check, the World's tiers, Airspace's
    3D view and the two-Mac multiplayer run (held until after the launch).
- **`docs/manual/owed-checks.md`**, the person group as one page with a box, a date and a machine
  per check, rendered from the steps file (`npm run handcheck -- --write-page`).
- **`npm run handcheck -- --group runner,cli`**, and a line per arm in the job summary.
- **`.github/workflows/handcheck.yml`**: Mondays and on dispatch, `macos-latest`, the newest
  claude and codex from npm, the two machine groups. It needs `CLAUDE_CODE_OAUTH_TOKEN` (and
  `OPENAI_API_KEY` for codex's turn) as repository secrets; without them the cli arms skip and the
  job stays green.

## What it found on its first run

Run in the cloud container on 2026-12-09, where claude 2.1.340 happened to be signed in and
codex-cli 0.174.0 was installed but could not reach its model:

- **A live bug, fixed here:** `--ask-for-approval` is a global codex option. codex 0.174.0 answers
  `codex exec --ask-for-approval never` with "unexpected argument" and exits, so a codex chat with
  an approval policy set never started. `codexArgs` now puts it in front of `exec` (and of
  `exec resume`); `verify:agent-session codex.1.f` pins the order.
- **The fork resumes** (finding 2's open question): two turns, the app's cut after the first, a
  resume of the cut under a new id. The fork remembered the first turn's word and not the
  second's. `--session-id` names the transcript under exactly the folder `claudeProjectSlug` gives.
  This was Linux, so `labs.fork` stays in Full until the Mac job passes once.
- **The idle gap's first half:** 231 gaps inside three turns of claude's headless stream, p50 21 ms,
  p99 835 ms, max 1226 ms. The setting's comment now records them; 1500 stays (it sits above every
  within-turn gap seen) and stays marked PROVISIONAL until someone decides the turn-boundary half.

## Checks

`verify:meta handcheck.1` pins the twenty-three steps, numbered in order, each in a group, every
hand step a person's and every hand title in load-bearing's manual-only block. `handcheck.2` pins
that the page is exactly the rendered person group and that the workflow runs the runner and cli
groups on a schedule and on dispatch, never the person group. `verify:agent-session codex.1.f`
pins the codex argv fix.

## Owed

The secrets, from Alex: `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`) and, for codex's turn,
`OPENAI_API_KEY`. Then one dispatch of the handcheck workflow.
