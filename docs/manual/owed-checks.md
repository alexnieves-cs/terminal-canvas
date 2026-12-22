# Owed checks a person runs

<!-- Rendered from scripts/handcheck-steps.cjs by `npm run handcheck -- --write-page`. Edit the steps there, not here. -->

A green `npm run verify` is silent on these: each needs a person at a Mac, and most need a real
agent CLI. The `runner` and `cli` groups in the same file run on the weekly handcheck workflow
(`.github/workflows/handcheck.yml`); these are what is left. Run the ones a release touches before
cutting it, tick the box, and write the date and the machine beside it.

## 1. The trail against a real agent (M130)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Open the app and spawn a terminal panel from the Claude preset in a repository that has at least two skills (`ls ~/.claude/skills` or `.claude/skills`).
2. In the running claude, invoke two skills by name in two prompts (e.g. `/commit` then a second one); wait for each to finish.
3. Select the panel; in the Skills pane (dock → Skills) the trail lane under the panel lists BOTH skills, in the order invoked, each with its time.
4. Expected: two cards in order. A lane that stays empty means the CLI changed how it writes the `Skill` tool_use record — the parser reads it as an empty trail, not an error.

## 3. A pool of N against a real budget, and a real AgentSessionManager (M132)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Settings → agents.budgetUsd = 0.05 (deliberately low); agents.maxConcurrent = 2.
2. Save a template holding a `pool` block of width 4 over a list file with 6 short items; open it as a workflow panel and press Run.
3. Expected: two workers start, four items read `queued (concurrency)` in the Runs tab; as workers finish, the next items start; when the CLI's cumulative cost passes $0.05 every worker in flight is INTERRUPTED (its turn ends, its process is not killed) and the run reads `stopped — budget`; raising the budget clears the latch.
4. This spends real money by design — the fake runner in `verify:agent-session pool.1/pool.2` cannot.

## 4. A saved SKILL.md still loading in the CLI (M129)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Open a user skill in the skill panel (Skills pane → a card → Open); change its description and one body line; Save.
2. In a terminal panel running claude, type `/` and confirm the skill is still listed with the NEW description; invoke it and confirm the new body line is what the agent follows.
3. Expected: the CLI accepts the spliced file. `verify:toolbox edit.1` proves the bytes round-trip; only the CLI can prove it still loads them.

## 6. The >40-skill truncation notice (M130)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. In a terminal panel running claude, invoke more than 40 skills across the session (a loop prompt such as "run /a, then /b, …" over a folder of 41 stub skills is the fastest way).
2. Select the panel; in the Skills pane the trail lane shows the newest 40 cards and a `… and N more` capsule at its head.
3. Expected: the capsule names the true excess. No run before the M130 fix wave ever produced one (the scanner pre-sliced at the cap), so the sentence has been seen only in `verify:file trail.more`'s fixture.

## 9. `--append-system-prompt` surviving an orchestrator RESUME (M132)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Run a workflow holding an `orchestrator` block; in its chat, send one turn and confirm the reply follows the block's prompt (ask it what its instructions are).
2. Quit the app; relaunch; open the same chat and send a second turn asking the same question.
3. Expected: the resumed orchestrator still answers with the block's prompt. The CLI keeps no record of `--append-system-prompt`, so a resumed spawn that dropped it would stop being an orchestrator with no error (M81's supervisor rule for this block kind).

## 10. A `collect` join against real workers (M132)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Run a workflow with a `pool` of 3 feeding a `collect` block whose target is a file path under the repository.
2. Expected: the collect chat starts ONCE, after the last worker's turn ends, with the three payloads in panel order in its first message; the target file holds the joined text. `verify:agent-session pool.2` drives this over the recorded shape only.

## 11. A workflow watcher ARMED for real (M133)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Open a workflow panel; Triggers → every 1 minute; leave the app running for three minutes.
2. Expected: the workflow instantiates once per minute (three new runs in the Runs tab), and the run ledger (`tc ledger` or the inspector's Ledger) shows a row per fire naming `/usr/bin/true` with exit 0 beside it — the recorded cost of a trigger being a watcher whose command is a no-op.

## 12. A sealed transcript on a packaged, signed build (M382)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. On a packaged, signed build that has never run on this Mac, open a chat and send one message; then quit and relaunch, and open the same chat.
2. Expected: no keychain prompt at the first message or at the relaunch; the chat renders its earlier turns; and `userData/agent-transcripts/<id>.jsonl` holds only `enc2:` lines (M805: sealed under the data key in `userData/data-key.json`). A prompt that says the app wants its Safe Storage key means every chat now asks the keychain — the credential store has used the same item since M14, so a prompt here is a signing change, not this milestone.
3. M805, the upgrade: on a Mac running 6.5 with a stored GitHub token and a chat with a few turns, install this build and launch it once. Expected: one `[sealing]` line in the log naming the counts moved (and nothing kept), Verify on the GitHub credential still succeeds, the chat renders every earlier turn with no unreadable count, `data-key.json` exists with mode 0600, and no `enc1:` line is left in `agent-transcripts/`. A second launch logs nothing moved.

## 20. Sandboxed lanes on a real Mac with Apple container (M555)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. On Apple silicon with macOS 26 and Apple's `container` installed, work through docs/streams/vm-lane/MAC-CHECK.md sections 1 to 5 (and 6 if Docker or OrbStack is there), ticking each box in that file.
2. Expected: every box ticked. Until then the sandboxed-lane feature stays in Full, and the argv, the network lock and the bind-mount ownership are facts only a fake has seen (load-bearing.md's VM-lane entry).

## 21. The back of the window measured live (M920)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Run with 6, then 12, then 24 agents (`SIMULATE_AGENTS=true`), press ⌘⇧O to turn the window over, and after 5 s at rest record the frame rate (DevTools, Rendering, Frame Rendering Stats) for each count in docs/build-log/m910-m969-ledger.md.
2. Answer a waiting agent and accept a finished task from the back, take the watch apart and put it back, then press ⌘⇧O again.
3. Expected: the turn never stalls, 12 agents hold 60 fps, the answer reaches the agent, and the front comes back where you left it with its terminals still running.

## 22. Airspace's 3D view seen running (M702)

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. In Full, open the Kits sheet, turn on Airspace and add its panel; switch it to its 3D view.
2. Expected: the 3D view draws and moves (the cloud machines have no WebGL 2, so only its flat map has been seen). Note the Mac and macOS version in docs/build-log/m702-m704-stage1-app.md.

## 23. Multiplayer across two Macs (M583) — after the launch

- [ ] Done on: ____ (date) · ____ (Mac, macOS)

1. Only once multiplayer is turned on (held until after the launch, 2026-12-09): a collab server deployed, two Macs signed in to two accounts in one workspace.
2. On Mac A hand a panel to B; on Mac B the handoff appears in ⌘J and the bell; answer a team ask from B and see A's agent continue; send a review to the shared queue and approve it from the other Mac.
3. Expected: each arrives within a few seconds with the right names, and nothing reaches a Mac that is not in the workspace.
