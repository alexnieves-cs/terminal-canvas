# Verify suite table

> Split out of CLAUDE.md: what each `npm run verify:*` script covers. The
> per-suite blow-by-blow and the five silent-failure rules are in
> [verify-suites.md](verify-suites.md).

## Commands

```sh
npm run dev            # electron-vite dev (unsets ELECTRON_RUN_AS_NODE first)
npm run build          # typecheck + electron-vite build
npm run package         # electron-builder: the unsigned .app and .dmg, into release/
npm run typecheck      # both projects; or typecheck:node / typecheck:web individually
npm run verify         # the plain tier concurrently, then the build, then the Electron tier
npm run affected       # only the suites this branch's changes reach — for iterating, NEVER the gate
npm run lb -- <module> # the load-bearing entries naming a module, as whole entries with file:line
```

`npm run affected` derives each suite's sources from its script, the `*-entry.cjs` files and
`src`'s import graph (no table to go stale); a changed file no suite reads is printed as
UNMAPPED rather than skipped, and `--list` shows the selection without running it. Pinned by
`verify:meta affected.1`/`.2`.

There is no unit-test runner and no linter. `npm run verify` is the whole verification
story — `scripts/verify-all.cjs`, deriving its suite list from package.json and the
`scripts/verify-*.cjs` files rather than enumerating one — and it must be green before claiming work is done.
**A note on check numbering.** Check ids are not sequential across history —
independent branches each appended "the next global integer" and collided on merge.
New checks take a scoped string id (`kind-tail.1`), never the next integer; see
`## Conventions`.

| Script | Runtime | Covers |
|---|---|---|
| `verify:meta` | plain node | 38 checks against the repo's own release hygiene, read as values off disk: LICENSE, `package.json`'s engine floor/repository/`private`, no tracked `.c |
| `verify:viewport` | plain node | ~137 checks over pure canvas/panel geometry: `viewport.ts` (pan/zoom/clamp), `lod.ts` (tiering), `panel-interaction.ts`/`panels.ts` (drag/z math), `poi |
| `verify:groups` | plain node | Checks against `renderer/groups/groups.ts` — a group is pure MEMBERSHIP plus derived geometry, and both of its failure modes look fine until a drag — and, from M203/M204 (D08), `renderer/canvas/task-members.ts`: a task's membership derived from facts (`task.members.*`), `show-task`'s decision (`task.show.target.1`) and Arrange's plan (`arrange.1–.3`) |
| `verify:merged` | plain node | 12 checks against two pure modules — `merged-layout.ts`'s lane placement and `marquee.ts`'s arithmetic — because every workspace lays its panels out i |
| `verify:registry` | plain node | 38 assertions against `session-registry.ts`'s lifecycle (create/attach/detach/dispose, dormant attach/wake, closing a never-spawned panel, restart-in- |
| `verify:rooms` | plain node | M1030. A room (`shared/rooms/`): `handover.*` the build, break, fix, read, decide machine and a random walk that judges every stage from the raw events; `rule.*` and `pause.*` when a room asks you; `move.*` every move, its exact undo and random walks undone in order and out of it; `saved.*` and `import.*` what comes back off disk, with every field spoilt in turn, and what a stranger's room may bring; `store.*` rooms through the real layout store, a restored snapshot and the window's client. No `package.json` line (M1051): run it with `npm run affected -- scripts/verify-rooms.cjs` |
| `verify:layout` | plain node | 234 checks (several lettered sub-checks) against `shared/layout-schema.ts`'s on-disk format and `layout-store.ts`'s coalescing/atomic-write/settings |
| `verify:first-run:walk` | Electron (nightly) | FR1 (M830). The first run walked on the real built app: a clean profile and HOME, a fake `claude` (`scripts/fixtures/first-run/bin`) behind a plain login shell, a fresh repository. Presses the setup card until it hands off, picks the folder (main's inspector answers the system dialog), types a sentence, starts the task, waits for the first reply and the diff, marks it reviewed. Steps are pinned with no headroom and the wait has a budget; both print as MEASURE lines. Its fixture is checked on every PR by `verify:first-run` `fr-walk-fixture.*` |
| `verify:a11y:first-run` | Electron (nightly) | FR8 (M831). The first run walked with the keyboard alone on the real built app (the FR1 walk's clean machine and fake CLI): DevTools key events only, no click and no `focus()`. Where focus starts, Tabs to the card, the focus trap, the card, the new-task sheet, and Mark reviewed after the reply, each counted as MEASURE lines. Faults found are HELD and go red when fixed. Pinned on every PR by `verify:a11y` `fr8.kbd-suite.1` |
| `verify:hostile` | Electron (nightly) | RL3 (M862). The first run on a badly set-up machine: one launch of the real app per setup (slow login shell, no git, no tmux, old tmux, C locale, read-only home, full disk, no network, a 100,000-file repository, odd paths), each asking whether the person reads a sentence naming the fix. Cases the app fails today are in its `HELD` list and report HELD; a held case that starts passing is red. Shares the walk's parts with `verify:first-run:walk` (`scripts/lib/first-run-walk.cjs`); its fixture is checked on every PR by `verify:first-run` `hostile-fixture.*` |
| `verify:slow-mac` | Electron (nightly) | RL8 (M863). The renderer slowed 4x (DevTools CPU throttle, checked to have taken): the first run to the diff, pan and pinch-zoom p95 with twenty terminals, and a typed line to its echo. Figures with wide budgets, printed to the night's run page by `scripts/night-figures.cjs` |
| `verify:night-figures` | plain node | RL8 (M863). Pins `verify:slow-mac` in the Electron tier with its 4x throttle, every figure the night's printer reads to a MEASURE id some suite prints, the printer's table, and its `verify-full.yml` step |
| `verify:upgrade` | plain node | A `layout.json` written by each 6.x release (fixtures cut from the tags by `scripts/upgrade-fixtures.cjs`) loads in the current build with nothing lost: no warning, every value kept, every changed setting read back, a stable second save. Retired settings are listed by milestone (M861) |
| `verify:credentials` | plain node | 18 checks against `shared/credential-schema.ts` and `main/credential-store.ts`, driven with a FAKE crypto and a temp file (the store takes crypto and |
| `verify:github` | plain node | 7 checks against `main/github-client.ts` over a fake broker with recorded GitHub bodies: the no-credential arm in the credential rows' words, two GET calls through the broker, the `owner/repo#N` mapping with a PR deduped across both lists, the four failure arms, the description cap and the half-answer note |
| `verify:palette` | plain node | 140 checks (lettered sub-checks) against `fuzzy.ts`'s matching, `palette-model.ts`'s section-first filter/sort/tie-stability, and `commands.ts`'s list |
| `verify:rail` | plain node | ~183 checks (lettered sub-checks) against `renderer/shell/rail-rows.ts`, `inspector-fields.ts`, `rail-sections.ts`, `review-node-model.ts`, `file-node |
| `verify:review` | plain node | ~98 checks: `git-args.ts` argv/parsing, `review-engine.ts`'s `resolveRepo`/`captureBaseline` against a fake `GitRunner`, the engine's eight result arm |
| `verify:subagent` | plain node | 27 checks (one lettered sub-check) against `subagent-scan.ts`'s pure functions and `subagent-watch.ts`'s state machine driven with a fake filesystem — |
| `verify:file` | plain node | 83 checks (several lettered sub-checks) against `main/file-read.ts`'s five-arm read and `main/file-watch.ts`'s directory watcher, in a fixture directory wi |
| `verify:notes` | plain node | M250. `shared/md-blocks.ts` (byte-identical round trip over `scripts/fixtures/md-corpus/` and its CRLF/mixed/no-final-newline variants, blocks tile the file, one edit changes one block's bytes, raw blocks named, refusals by read-back), `shared/html-to-md.ts`, the imported-note gate through layout/adapters/portable, and `main/docx-import.ts` over the committed `scripts/fixtures/sample.docx` (expected Markdown, the asset, the loss report as numbers, the docx byte-identical after, no overwrite). → `## M250` in verify-suites.md. |
| `verify:deck` | plain node | M248: the deck's split (fences by length, front matter, `***`/`- - -` not breaks, byte-exact CRLF round trip, notes), the LCS per-slide diff (insert 2 of 5 is ONE added item), `applyKept`'s partial keep / Buffer-identical no-op / named conflict, the GENERIC `draft-review.ts` on non-slide items (`draft.generic.1` fails it for naming a slide or importing anything), the view record through every copy site and the portable strip, the `{ slides: true }` Markdown option beside md.1's unchanged grammar, the PDF core over fake deps, and the session over a REAL spaced file (a person writes; a door stages; keep writes only the kept slide). The real page count is `verify:canvas deck.pdf.1`. |
| `verify:toolbox` | plain node | 101 checks (many lettered sub-checks) against `main/toolbox-scan.ts`'s pure parsers and `main/toolbox-read.ts`'s real-filesystem reader, in a fixture tree that is spaced AND synt |
| `verify:usage` | plain node | ~26 checks: `usage-parse.ts`'s JSONL parser, `pricing.ts`'s four-class price table, and `usage-accumulator.ts`'s per-panel accumulator |
| `verify:machine-cost` | plain node | 7 checks against `main/machine-cost.ts`'s `ps` parsing and process-tree aggregation, driven with a FAKE process lister and a hand-written table — so n |
| `verify:tmux` | plain node | 35 checks (one lettered sub-check): `tmux-args.ts` argv/config/version/list parsing, `tmux-probe.ts`'s backend selection, the quoting of the `pane-die |
| `verify:pill` | plain node | M249's command pill, pure half (`renderer/canvas/command-pill.ts`): `pill.rest.1–.4` one per priority of the rest state (attention › running › selected › a glyph alone), `pill.rest.zero.1` never a "0 …" and a bad count is none, `pill.orch.1` the orchestrator target (a supervisor chat, then an orchestrator chat, else none), `pill.running.1` a busy SHELL is never a running agent. The Electron half is `verify:panels:product pill.*` |
| `verify:control` | plain node | 15 checks against M54's control surface: `control-protocol.ts`'s shared parser (both doors, `command` refused), `resolveOpen`, a REAL Unix socket under `control-server.ts` (stale file replaced, 0600, a bad line answered and survived), the CLI's exit codes over an injected connect, the one handler behind both doors, and the launcher script |
| `verify:agent-state` | plain node | 27 checks (one lettered sub-check): `scanChunk`'s escape-sequence scanner (bells and OSC 133 marks in one pass) and `nextState`'s state machine |
| `verify:agent-bench` | plain node | AG7 (M843): whole sessions replayed through the detector at their real timing and scored against labels (`scripts/agent-bench.cjs`, fixtures in `scripts/fixtures/agent-bench/`): `bench.2` every labelled moment reads right at the shipped idle default under every tick phase, `bench.3` the known misses are still misses, `bench.4` a scanner that rings on every BEL is red, `bench.5` an idle default under the longest measured gap is red, `bench.6` the replay still matches `pty-manager`'s order |
| `verify:agent-session` | plain node | ~134 checks (M71, M73–M76, M81, M82, M90, M132): `shared/transcript.ts`'s line parser and stdin encoders against four streams recorded from `claude` 2.1.259, `agent-session-args.ts`'s headless argv, and `AgentSessionManager` over a FAKE process runner — spawn on first send, the 16ms delta batch, the queue, a truncated stream, a non-zero exit, `--resume`, an interrupt answered and one that times out, a permission request answered and one dropped by its process's exit, usage summed per turn against cost taken cumulative, and the M61 identity rule on both process doors; plus `quit.ts`'s optional `agents` arm; M90's codex adapter over three recorded codex streams and the manager's one-process-per-turn arm (the lingering-process queue, the adopted thread id, the budget kill, the image refusal) |
| `verify:agents-acp` | plain node | M847 (AG4): Gemini CLI, OpenCode and a custom ACP command on the ACP door. The codec over sessions recorded from the real Gemini CLI 0.73.0 and OpenCode 1.19.6 against a scripted model (handshake, a permission, a load replay, a signed-out refusal); the permission answer chosen by option KIND; the manager's spawn per row; and the opt-in (`labs.agents`, `backendAvailable`, the spawn sheet, the guide's support table) |
| `verify:codex-usage` | plain node | M848 (AG5): a codex chat's tokens per model read from codex's own session file (`shared/codex-session-file.ts`, `main/codex-session-reader.ts`) over rollouts recorded from the real codex 0.175.0 with a scripted model; why the stream's figure is not used (a resumed `exec --json` turn reports the thread total); the gpt-5.5 price filling the cost column; and the app-server codec over two 0.175.0 recordings (a turn, an approval) |
| `verify:teammates` | plain node | 25 checks (M100, M114, M120, M131) against `shared/places.ts` and `main/places.ts` over a FAKE realpath: `..` walking out of a typed prefix, a symlink inside a place pointing out, a relative/`~`/`./` path refused outright, no places = nothing, a missing path outside, and the gate's named refusal with the fix (and an unknown teammate refused, a request with no teammate untouched); `carryTeammate`/`emptyTeammate` |
| `verify:electron` | plain node | 4 checks (M112): Electronegativity over `src/` with the installed Electron version pinned (`eneg.1` — without `-e` the tool assumes v0.1.0 defaults, silently), a closed `ACCEPTED` list of seven deliberate findings where a NEW finding fails (`eneg.2`) and a row that stopped firing fails too (`eneg.3` — the sentence beside it now describes nothing), and the webview guest's hardening pinned as text because the tool cannot see the tag (`eneg.4`) |
| `verify:verbs` | plain node | 14 checks (M96–M97, M103, M149): the verb table's closure over `PaletteActions` (read as text), the destructive flag as data with no `kill`, `buildPlan`'s named refusals and the confirmation step, `runPlan` refusing an unacknowledged destructive step, C0 stripped from `type` with `submit` separate, typing gated by panel KIND, the `planWritable` list refusing both ceilings and the vault root, a token planted in a REAL scrollback log never returning through `outward`, and the auto modes validating as plans with the chip's words |
| `verify:agent-links` | plain node | M247: the tool-call → link mapping (Write/Edit wrote, Read/Grep/unknown read, a proposer's draft outranking both, relative paths against the cwd, the `/private` spelling, a path with no object ignored, one link per agent and object, deterministic order), the per-agent store (only the agent's own subscriber notified, an unchanged publish keeping its snapshot, forgetting an object from every agent, an agent, and everything), a source scan that every panel-removing site forgets as often as it clears agent state and that the store never touches the version counter, and `agentLinkPlan` at each card tier |
| `verify:draft` | plain node | M246: `draft-review.ts`'s generic item draft exercised on SLIDE ids (structural diff, re-staging, keep/discard, the four states, rebase, the content hash), the sheet adapter (applying items by A1 id, the contextual count, who-asked routing, keep refused to an agent), the view parser dropping a malformed draft by name, and the session's draft life through real files — a proposal writes nothing, a partial keep writes only the kept cells, discard is byte-identical, a change underneath is named by file and cell, rebase, a restart, and the export strip |
| `verify:styles` | plain node | Checks against the stylesheet (every file `src/renderer/styles.css` imports, through `scripts/lib/styles.cjs`), read as TEXT rather than parsed (a CSS library would be the heaviest dependency in the cheapest tier this |
| `verify:package` | plain node | 13 checks against `build/builder-config.cjs`'s returned value (a *function*, not a static JSON blob, which is what lets a check assert properties of a |
| `shot` (`npm run shot`) | real Electron, **not in `npm run verify`**, asserts nothing | M61. 23 PNGs of the real renderer plus a `manifest.json` of intents, from a seeded fixture canvas — the visual loop. Read the images; hand them to a fresh-context critic. See `docs/build-log/m61-visual-loop.md` |
| `verify:packaged` | real Electron, **not in `npm run verify`** | 12 checks: packages with `electron-builder --dir` and launches the produced binary with a stripped PATH, a throwaway `--user-data-dir`, and a scratch |
| `verify:pty` | Electron as node | 10 checks: `node-pty` behaviour end to end |
| `verify:pty-manager` | Electron as node | 63 checks (several lettered sub-checks) against the real `PtyManager` on both the direct backend and a real `TmuxBackend` on a throwaway socket: sessi |
| `verify:window` | real Electron | 4 checks: renderer teardown reaches the PTY layer |
| `verify:ipc` | real Electron | 1 check: every INVOKE channel in `Object.values(IPC)` has a main-process handler — 120 channels as of M133 — re-derive `EXPECTED_CHANNELS` in the suite when a milestone adds one (the pin is deliberate: a channel added to the contract without a handler reads as a hang, not an error) |
| `verify:canvas` | real Electron | Real input into the built renderer, plus M248's `deck.pdf.1` (a 4-slide deck printed by the real hidden window is a 4-page PDF) |
| `verify:xterm` | real Electron | 11 checks: an xterm `Terminal` survives its host being detached and reattached — this is a spike proving the M3 eviction design's core assumption (a te |
| `verify:panels` | real Electron | M135: parts over one harness (`scripts/panels-harness.cjs`), each `verify:panels:<part>` its own script with a watchdog pinned at 1.25× its own measured green run — `core` (tiering, input, undo, presets, palette, settings, attention), `shell` (workspaces, merged, rail, inspector, dock, groups, links), `kinds` (usage, file, review, toolbox, jira, link drawing, worktrees, scrollback, broadcast), `agents` (handoff, search, keyboard, theme, the M46–M52 shell, composer, templates, runs, graph, tools, approvals, budget, memory, the M61–M74 surfaces), `product` (chat, watchers, vault, github, integrations, verbs, browser, header, board, engines, sandbox, skills, workflow), `orchestrate` (M288: the Orchestrate page — Phase A's `orch-task.*`, Phase B's `orch-bench.*`, Phase C's `orch-islands.app.*`, `orch-dep.app.*`, `orch-limits.app.*` — split out of `agents` so the page's checks own their watchdog), `flowchart` (M388–M393 by real input: `flowchart.app.*` — the building keys, one-entry undo, Delete, ⌘D, the in-app copy's content-free marker, an inert Mermaid paste, the agent door and its teammate refusal, port drags that make connectors not links, quick-connect placement under a panned camera, reload persistence, the far tier, the living chip — and `flowchart.perf.*`, the 200-shape / 260-connector fixture, whose frame times are printed as `MEASURE` lines, not asserted). Every check id the un-split file held is still here (`verify:meta panels-split.2` compares the set against `pre-v7-run`); `npm run verify:panels` is the chain of the parts |

None need a display; the real-Electron ones open a window with `show: false`. Each runs
everything and exits non-zero on any failure. `TC_ONLY`, `TC_VERIFY_ELECTRON_JOBS` and the
panels parts' `headroom.1` are described once, in [verify-suites.md](verify-suites.md).
To add a check, append an `ok(...)` assertion in the IIFE.

**Before adding or debugging a check, read [docs/verify-suites.md](docs/verify-suites.md).**
It carries the per-suite blow-by-blow (which individual checks teach something a future
engineer could get wrong, and why) plus five rules that fail silently if unknown: a check
that THROWS aborts the run so every check below it never executes and its RED is not
evidence; why the Electron binary and not `node`; why `verify:pty` duplicates production
code on purpose; why `verify:canvas`/`verify:panels` consume the build; and the
`@shared`/`@renderer` esbuild path-alias trap that manifests as a HANG rather than a red
suite.

whether a given bundle needs an alias is to delete it and build** — reading the imports and
reasoning about which are `import type` has been wrong repeatedly, because a re-export chain or
a value imported three hops down a bundle is easy to miss by eye.

## Redesign seams (M435)

`verify:rd-f1`, `verify:rd-f2`, `verify:rd-f3`, `verify:rd-l-a`, `verify:rd-l-b`,
`verify:rd-l-c`, `verify:rd-l-d`, `verify:rd-l-e`, `verify:rd-l-f` are plain-node stubs. Each asserts its CSS markers, the contracts
file and its ownership entry (`rd-<lane>.0`). They are in the derived `npm run verify`
chain because they are `verify:*` scripts. The lane replaces the body. `verify:meta`
`rd-own.1` pins that every lane has a script, markers, and no same-wave file collision
except `styles.css`.


## The UX pass (after 6.0)

`verify:ux` is plain node. It pins the first-run doors (onboarding reads the env report and
saves its answers; the blank card's buttons are wired), the words the UI uses for one thing,
and the loop after an agent runs. Wiring that lives in `Canvas.tsx` is read as text, because a
callback that was never passed renders a button that does nothing and no other suite notices.
The proposals it implements are in the project's `notes/ux-proposals.md`.

## The streams run (M457–M509)

`verify:auto` is plain node (stream C, M475). It drives `AgentSessionManager` through the
fake process runner with an injected `runCheck`, so every branch of check-gated done is
reached without a real test runner: a marker with no check is `claimed`, a failed check goes
back as the next turn, a check past its retries is `stuck: check`, and a check's late pass on
a stopped run decides nothing. Its last check runs the production runner
(`auto-check-runner.ts`) against `/bin/sh`, because a runner that read a timeout as a pass
would be green with a fake and wrong on a Mac.
Its `tonight.*` checks (M477) drive the Tonight runner over the same real manager with a
rate limit set by hand, a power blocker that counts, and timers fired by hand: a night is
minutes of fake clock. `tonight.2` is the roadmap's done check (three tasks, one retried on
its check's output, one paused by a limit and resumed), and `tonight.3` walks every way a
batch ends to show the blocker is released exactly once on each.

`verify:review` `radar.*` (stream C, M479) runs the collision radar against REAL git: a
temp repository with three worktrees, two editing the same line of one file (a conflict by
git's own `merge-tree --write-tree`), one of those and a third touching the same file in
different places (an overlap that merges clean, the third's edit left uncommitted). It needs
git 2.38 or later for `--write-tree`; an older git is an `error`, never read as clean.
`tonight.batch.1` (M480) pins what the door hands main — which board tasks a Run tonight takes,
which it names as left out, and that the batch it builds passes main's own parse.

## Agent supervision (M670–M671)

`verify:agent-run` is plain node. `risk.*` pins `shared/approval-risk.ts`: a destroying,
publishing or pipe-to-shell command is high wherever it sits in the line, a read-only tool is
low, and anything unknown is medium, never low. `risk.grant.*` drives main's real grant
tracker (no grant minted from a high-risk request, none pre-answering one) and reads the
manager's `preAnswer` call sites as text, because a call site that drops the input judges the
name alone. `run.*` folds hand-built transcripts through `shared/agent-run.ts` (a step per
delivered prompt, results by tool_use id, `no-result` for an unfinished call, an open request
making its step wait, unknown events ignored). `adopt.*` reads the components for their
Creance attribution and the MIT notice, the session verb behind `offersSessionGrant` in all
three doors, and the task view's Run side.

## Proof files (M930–M931)

`verify:proof` is plain node against real git repositories in a temp folder and the real `tc` bundle.
`proof.*` pins the format, the scrub, the refusals and the judgement; `proof.tree.*` that the tree read
from uncommitted files is the one the commit then has; `cli.*` the words and all five exit codes;
`app.*` the receipt that goes along with a pull request. `action.*` and `hostile.*` run the COMMITTED
Action bundle as GitHub would, one temp repository per attack.

## The agent feed (M952)

`verify:feed` is plain node: the event contract, the store's reducer, the real feed folded from the
runtime, the simulator, the journal the crown winds back through, and the main process wiring. Its
ids still start with `world.` because `docs/load-bearing.md` and older logs cite them.

## The movement (M920–M922)

`verify:eight:material` is plain node. The One zoom switch, tokens, palette and faces: nothing leaks out of
`[data-eight]`, WebGL and the stylesheet agree, and `eight.contrast.*` measures every allowed text and paper pair, on the moving ground at its worst.
`eight.css.*` is the color, size and token rule for every stylesheet of the new design, wherever it lives.

`verify:eight:gallery` is real Electron: the parts driven by key, paste and drop, the ground counted to a
stop, and the frame time of thirty panes, printed and judged on a Mac only.

`verify:movement` is plain node. `movement.layout.*` and `seat.*` prove every solved plate clear of
collisions and who sits where; `part.*`, `hold.*`, `past.*` that a part with no recorded fact is not
drawn; `turn.*` runs the real camera matrix; `face.*`, `size.1` and `inert.1` read the source for the
styles written on the live window, and `door.*` keeps three.js out of the first chunk.
