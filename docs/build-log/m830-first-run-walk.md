# M830: the first run as a test (FR1)

The user-ready run's lane FR, item FR1. `verify:first-run` already proved what the first-run
surfaces say, from the model and static markup. Nothing proved that a new person gets from opening
the app to a reviewed result, or how long it takes. `verify:first-run:walk` does, on the real built
app through `scripts/lib/real-app.cjs`.

## The walk

- **A clean machine.** A throwaway userData, an empty HOME, a repository with one commit at
  `HOME/code/app`.
- **A fake CLI.** `scripts/fixtures/first-run/bin/claude` answers `--version` and the headless
  stream-json door with the recorded turn in `scripts/fixtures/agent-session/turn.jsonl` (its session
  id swapped for the one the app pinned), and appends a line to `README.md` so the review has a change.
  No network and no account.
- **A plain login shell.** `scripts/fixtures/first-run/shell/login`. The app asks `$SHELL -ilc` for
  the PATH once at start, and a runner's `/etc/profile` would otherwise put a real `claude` ahead of
  the fake one (it did in the cloud container this was written in). `TC_FAKE_SHELL_DELAY` makes it
  slow, for RL3.
- **The acts.** Press the setup card's primary button until it hands off (the walk does not know
  how many steps the card has, so a new step shows up in the count), Choose… for the folder, the
  folder dialog's pick, type the sentence, Start task, wait for the reply and the diff, Mark reviewed.
- **The dialog.** Choose… opens the system folder dialog, which no page script can press. The walk
  launches main with `--inspect=0` (a new `args` option in `launchApp`) and answers the dialog there
  with the repository, which is what a person's pick returns. `real-app.cjs` gained `attachMain`.
  It is counted as a step, because a person makes it.

## What is counted, and the budgets

A step is one act of the person. A second is time the person waits on the app: the walk acts the
moment the next control is there, so its wall clock is that wait. Both print as `MEASURE` lines.

| Measure | First figure (cloud container, Linux, software paint) | Budget |
|---|---|---|
| Steps, launch to reviewed | 9 | 9, no headroom: a longer path is red |
| Wait, launch to reviewed | 2.2 s (boot 1.0 s, reply 0.5 s after Start task) | 30 s |

The nine: Continue, Continue, Continue, Start a task, Choose…, the dialog's pick, the sentence,
Start task, Mark reviewed. A shorter path is good news that re-pins the number down. The wait budget
is wide until the Mac runner's own nightly figure is in; re-pin it from that the way
`docs/reliability.md` says.

Watched failing first: with the budget at 8 the run was red at `fr-walk.steps.1` (9 steps), and a
reply probe that read the wrong element was red at `fr-walk.reply.1` until it read the page.

## Where it runs

The walk needs Electron, so it is in the nightly Electron tier (`verify-full.yml`), filed there by
the `ELECTRON_RUN_AS_NODE=1` in its package.json command. What it stands on is plain node and runs on
every PR in `verify:first-run`: `fr-walk-fixture.1` (the fake answers `--version` like the real CLI),
`.2` (a user line gets the recorded turn back under the pinned session id, and an edit is left), `.3`
(the walk is in the Electron tier, the steps are pinned with no headroom, and it launches on a clean
HOME with the fake first on PATH).

## Found on the first walk (not fixed: the launch freeze holds app changes until 15 Dec)

- **The setup card says "version unknown" for every CLI it finds**, even one that answers
  `--version`. `buildEnvReport` (`src/main/env-report.ts`) never carries a version, and
  `discoverBinary` in the same file, which would, has no caller. Seen with the real Claude Code too.
  **Fixed** (Alex lifted the freeze for this one, 9 Dec): main's reporter asks each CLI it finds for
  `--version` through `discoverBinary` (no shell, 4 s, once per binary until Check again), the report
  carries the first line, and the card's row shows it. `verify:first-run fr1-card.version.1/.2` and
  the walk's `fr-walk.setup.3` (the fake's `2.1.259 (Claude Code)` on the card) pin it.
- **Step 4 of the card shows the raw id `start-work`** under its sentence (`Onboarding.tsx`, the
  `data-handoff` line). A person reads it as stray text. **Fixed** (the same freeze exception): the
  handoff's `data-handoff`/`data-spawns` ride the sentence itself and the id line is gone.
  `verify:first-run fr1-card.words.1` renders every step and fails on any code id in its text.

Neither turned the walk red. Both were fixed before the launch, by Alex's exception to the freeze.

## First nights on the Mac runner

The walk, the keyboard walk and the hostile suite all stalled on the Mac runner right after Start
task: the page stopped answering and so did main. The cause was a **Keychain prompt**. Each walk runs
on a scratch HOME, so the first use of `safeStorage` (sealing the agent's transcript) asked macOS for a
login keychain that does not exist there, and the dialog nobody can see held main. `launchApp` now
passes Chromium's `--use-mock-keychain` when a suite gives the app a HOME of its own on macOS. A
person never meets this: their HOME has its keychain. The fake `claude` also answers `plugin list`
with an empty list and exits on any call that is not a headless turn, so no fake lingers after a run.
A watchdog in each suite now prints the app's last lines, and the walk prints the page, main's windows
and the processes left when the reply never comes.
