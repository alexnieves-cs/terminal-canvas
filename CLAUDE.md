# CLAUDE.md

An index. Every rule in this repository exists because the obvious version fails
**silently**; the reasoning lives in the docs below, and this file says when to open them.

| Doc | Open it when |
|---|---|
| [README.md](README.md) | New here. It is a front page and stays short (`verify:meta` `readme.1`): user how-to goes in [docs/guide/](docs/guide/README.md), which the Pages site publishes; the long feature list is [docs/features.md](docs/features.md). |
| [docs/milestones.md](docs/milestones.md) | The roadmap contract — modules are shaped for milestones that have not landed; don't "simplify" those away. From M1000 on its rows are built from the build logs' first lines: write the log, never the row (`docs/build-log/m1052-built-tables.md`). |
| [docs/load-bearing.md](docs/load-bearing.md) (+ [-recovered](docs/load-bearing-recovered.md)) | Before changing any module. Both files are far too large to read whole; **search them, never scroll** — `npm run lb -- <module>` lists every entry naming it, as whole entries with a file:line. Entries are written from the CAUSE, so searching a symptom fails. |
| [docs/architecture-map.md](docs/architecture-map.md) | You need to know what a seam is and who owns it. Module-by-module. |
| [docs/product-rules.md](docs/product-rules.md) | You are touching UI, copy or tokens. The face/rest/path/metrics rules and what a restyle may not touch. |
| [docs/verify-suites.md](docs/verify-suites.md) + [table](docs/verify-suite-table.md) | Adding or debugging a check. Five rules that fail silently if unknown live in the first. |
| [docs/reliability.md](docs/reliability.md) | You are touching crash handling, the reopen notice, telemetry, a perf budget or the soak. What breaks, what the app does, and how a budget is re-pinned. |
| [docs/milestone-history.md](docs/milestone-history.md) | You need the run-by-run story. |
| `docs/build-log/*-ledger.md` | You need a run's state — the ledger, not memory, is the state. **Each run had its own ledger, and they number apart:** v10 (D01–D20 → M193–M224, by the [product guide](docs/product-development-guide-2026-09-08.md)), ledger [m193-m224](docs/build-log/m193-m224-ledger.md); and v11 visual (M225–M243, by its [run prompt](docs/superpowers/specs/2026-09-09-v11-visual-run-prompt.md)), ledger [m225-m243](docs/build-log/m225-m243-ledger.md); and the M248–M250 integration (deck, command pill, rich notes and .docx import), ledger [m248-m250](docs/build-log/m248-m250-ledger.md); and CoS Waves 1–4 (M270–M273), ledger [m270-m273](docs/build-log/m270-m273-ledger.md); and the canvas remade + flowcharts (M388–M396, by its [run prompt](docs/superpowers/specs/2026-09-29-canvas-revamp-flowchart-prompt-opus55.md)), ledger [m388-m396](docs/build-log/m388-m396-ledger.md); and the daily-loop run (M397–M410, by its [run prompt](docs/superpowers/specs/2026-09-30-ux-critique-run-prompt-gpt61-sol.md)), ledger [m397-m410](docs/build-log/m397-m410-ledger.md). Work numbered past a ledger's range is logged per milestone beside them in `docs/build-log/` (`ls` it; [milestone-history](docs/milestone-history.md) has the story). The redesign (M435–M456) is its own run, ledger [m435-m456](docs/build-log/m435-m456-ledger.md). The streams run (M457–M509, five parallel streams by its [run book](docs/streams/RUN.md), ledger [m457-m509](docs/build-log/m457-m509-ledger.md)) is finished. Each milestone from M600 on has its own log in `docs/build-log/` and a row in [milestones.md](docs/milestones.md). **The user-ready run (M800–M889, eight lanes by its [run book](docs/user-ready/RUN.md), ledger [m800-m889](docs/build-log/m800-m889-ledger.md)) is FINISHED: every row reads `done`, and all of it shipped in 6.5.0.** Work past it is logged per milestone like the rest. `verify:meta ledger.1` goes red when a newer ledger lands without a link here. |
| [docs/finish/RUN.md](docs/finish/RUN.md) | **The finish run (M910–M969): Terminal Canvas 7, shipped as 7.0.0.** What the finished app is and its lanes. Pull requests target `dev` again. State: ledger [m910-m969](docs/build-log/m910-m969-ledger.md). |
| [docs/eight/RUN.md](docs/eight/RUN.md) | **The live run (M1000 and up): One zoom, Terminal Canvas 8.** Lanes, waves, the design and who owns which file. Its lanes ignore the older runs' ownership files. New work sits behind `labs.oneZoom`, on by default since M1407; the checks of the canvas launch with `TC_ONE_ZOOM=0`. State: `docs/eight/state/`. |
| [docs/ideas-backlog.md](docs/ideas-backlog.md) | Picking unscheduled work. Entries marked DONE or declined live in [-closed](docs/ideas-backlog-closed.md) under the same number. |
| [docs/streams/RUN.md](docs/streams/RUN.md) | The streams run (M457–M509, finished): five lanes, their files, and the rules for the shared ones. Its [requests](docs/streams/requests.md) list is still where cross-area asks are written down. |
| [docs/user-ready/RUN.md](docs/user-ready/RUN.md) | The user-ready run (M800–M889, finished at 6.5.0): eight lanes that made the app ready for real users, their files and locks, and the [plan](docs/user-ready/PLAN.md). Its lane rules apply only to a lane id GD–IN; pull requests still target `dev`. |
| [docs/redesign/RUN.md](docs/redesign/RUN.md) | The redesign run (M435–M456): decisions, lane briefs, ownership. Open it before any redesign edit. |

## What this is

An Electron app for macOS: an infinite canvas of authored objects — agents, terminals, files,
previews, workflows, pictures and notes — each of which a person arranges, edits and keeps.
A terminal is ONE thing a panel can be. **This is 7.x (`package.json` has the exact version). 7.0 is the finish run (M910–M969); 6.0 was the redesign (M435–M456); 5.0 was M192.** The app opens in **Simple** mode; **Full** (`labs.full`) adds tournaments, flowchart shapes, the night film and fork, and every harness runs in Full (`TC_FULL`).

The core job: move a meaningful task from intention to reviewed result while the person keeps
control and understanding. *A workspace holds your work; tasks connect agents, tools and
evidence; the canvas is where you see and act on those connections.*

Four rules the whole product rests on — the long form of each is in
[docs/product-rules.md](docs/product-rules.md):

- **An object is authored, not only started.** A note, picture, workflow or region takes the
  same selection, drag, marks, undo, tiering and export rules as everything else, and joins
  `isTerminalPanel`'s exclusion list rather than getting a partition of its own.
- **Four doors, and the fourth is real.** Every verb reaches a canvas gesture, a palette row,
  an agent line AND a workflow node (`V9_DOORS`, `verify:verbs closure.v9.1`). A door that is
  only declared is not a door.
- **What arrives from outside is inert until a person looks.** An imported canvas starts no
  process; imported action nodes are refused by name until read (`reviewed: false`).
- **Nothing leaves without passing the gate.** `outward` and `redactSecrets` have a named,
  checked caller list; an export scrubs field by field and reports its count. The rule is
  about TEXT: the canvas PNG is the one door with no gate, because a scrubber matches token
  shapes in a string and a screenshot is pixels (`docs/load-bearing.md`). It is a decision,
  and it does not generalise to a second binary export.

**Project, workspace and task do not merge** (there is still no project record in
`LayoutSnapshot`), and **a teammate is an identity, a chat is its conversation, a session is
its execution**. **A `note` is a Markdown FILE and nothing else is** — M187's sticky, text and
frame are *canvas objects*, never notes; nothing is renamed in code.

**The frame rule (M236).** A kind is **chromeless** — no header, content to the edge, controls
on hover over a scrim — when the object IS its content: a `terminal`, a `note` in its text
and frame forms, and a flowchart `shape` (M388). Every other kind **keeps its header**, because each header carries a fact the
body does not repeat (a state word, a count, a path, an address). The test is not how much
chrome there is, it is *does removing this hide information*. The full list lives beside the
rules in `src/renderer/styles/panel-rim.css`; a rule that is silently per-kind is how the frame drifted before M47.
**A chromeless frame's chrome is ABSOLUTELY POSITIONED over the body, never a box that
collapses** — a collapsing box refits xterm and fires a SIGWINCH into the running agent on
every mouse-over, measured at 458→422→458px in M234, with no error and no red suite.

**Four density layers** decide WHERE a fact goes: *rest* (name, kind, one meaningful state —
never a zero-value statement), *contextual* (next action, blocker; opacity 0 → 1),
*inspector* (configuration, provenance, outcomes), *deep detail* (logs, metrics, history).

## Commands

`package.json` lists the scripts; what it cannot tell you: **`npm run verify` is the whole
verification story** — there is no unit-test runner and no linter. It's useful signal to run
before merging, not a hard gate. It is `scripts/verify-all.cjs`, which **DERIVES** its suite
list from package.json's `verify:*` keys rather than enumerating one, plus every
`scripts/verify-*.cjs` no key names (M1051), so **a new suite runs by being written: do not add
it to `package.json`** (an Electron one has the line `// suite: electron`; run one alone with `npm run affected -- scripts/verify-<name>.cjs`);
`verify:packaged` is the only exclusion and it is
named in the runner's `HAND_RUN` (`verify:meta` 19 pins all of that, and that `verify` still
points at the runner). Three waves: the plain-node tier **concurrently**, then `npm run build`,
then the Electron tier **serially** — the build is early so a type error costs seconds
instead of minutes, but still ahead of `verify:canvas`/`xterm`/`panels`, the only suites that
read `out/renderer`. No suite needs a display, and each exits non-zero on any failure; to add
a check, append an `ok(...)` in the IIFE; a new `verify:meta` check goes in a file of its own under `scripts/meta/`. `TC_ONLY=<id>` narrows what a suite *reports*, never
what it runs (checks share state in-process; a filter matching nothing is red).
`TC_VERIFY_ELECTRON_JOBS=N` runs the Electron tier N-wide — measured NOT yet reliable (fixed
`settle()` windows overrun under contention), so never the gate. A panels part's `headroom.1` goes red at 90% of its watchdog — re-pin it then, not after a
hang. All three in [docs/verify-suites.md](docs/verify-suites.md). **Never add a suite
to the `verify` script** — there is no list there to add it to. `npm run dev` unsets
`ELECTRON_RUN_AS_NODE` first. **Between gates, `npm run affected`** runs only the suites the
branch's changes reach — derived from each suite's script, entries and `src`'s import graph, a
changed file no suite reads printed as UNMAPPED — and says on every run that it is not the
gate; `--list` shows the selection without running it.

Outside the chain, all real Electron: `npm run soak` (the built app with terminals printing for hours, red on growth; weekly on the Mac runner, `.github/workflows/soak.yml`), `npm run shot` (a PNG per scene of the real renderer for a
fresh-context critic), `verify:packaged` (a pre-release gate). There are no screenshot goldens
since M727.

**Branches (M761).** `dev` takes every pull request; `main` is what ships and moves only when
`dev` is merged into it (releases, the cask and Pages build from `main`). Open PRs against `dev`.

**CI (M727).** A pull request runs `npm run check` (`TC_VERIFY_FAST=1`: the plain tier and the
build, `.github/workflows/verify.yml`; on a Linux runner since M806, about two minutes, and the same job
runs on macOS for every push to `dev` and `main`). The whole harness, Electron tier
included, runs nightly on `dev` and on demand (`verify-full.yml`); a red night is fixed like any
red build. A red night opens an issue labelled `nightly-red`, a red Mac check on a push to `dev` one
labelled `dev-red` (M801), a red scheduled soak one labelled `soak-red` (M900); each closes itself on the next green run. `verify:meta` 16 pins both.

**Whether a bundle needs a `@shared`/`@renderer` esbuild alias is settled by deleting it and
building** — reading the imports and reasoning about which are `import type` has been wrong
repeatedly, because a value imported three hops down a re-export chain is easy to miss by eye.
The trap manifests as a HANG, not a red suite.

## Architecture

Three processes, one shared contract. In the current design the main process owns every PTY
and the renderer doesn't spawn processes directly, and `src/shared/ipc-contract.ts` is where
channels and the `window.canvas` bridge type are declared — but this is a description of the
existing shape, not a hard prerequisite for new work. Add a channel wherever makes sense for
the change; update the contract file, then `npm run ipc:list` rewrites the list below from it
(`verify:meta` `ipc-list.1` goes red when the two disagree), but don't let contract bookkeeping
block writing the feature itself. The diagram in [docs/architecture.md](docs/architecture.md) is pinned by `verify:meta` 14.

<!-- ipc:channels (generated by `npm run ipc:list` from src/shared/ipc-contract.ts; do not edit by hand) -->
```
pty:create pty:write pty:resize pty:kill pty:list machine:sample layout:load layout:save
session:backend session:last-exit crash:report-draft feedback:usage job:list job:recover
task:evidence task:evidence-index task:export-handoff preset:list preset:rename preset:delete
preset:set-default preset:spawn-by-id preset:template preset:save-panel preset:set-worktree
worktree:list worktree:remove worktree:reveal scrollback:tail scrollback:clear
scrollback:search canvas:request-reset dialog:confirm prompt:list prompt:save prompt:delete
template:list template:save template:delete vault:read snapshot:list snapshot:restore
memory:list memory:add watcher:create watcher:run watcher:stop watcher:dispose watcher:list
settings:list settings:set agent:acknowledge workspace:list workspace:activate workspace:create
workspace:rename workspace:delete workspace:merged workspace:move-panels review:panel
review:baseline review:at review:diff git:status git:root review:across review:identity
review:commit review:discard credential:list credential:set credential:delete credential:verify
auth:login auth:logout auth:sessions auth:use auth:status presence:local presence:rosters
team:list team:observe team:asks team:ask-answer team:flow team:flow-write canvas:op
canvas:shared-view workspace:share workspace:shares workspace:open-share workspace:share-member
workspace:share-members text:open text:close text:update github:list broker:audit file:open
file:read file:close fs:list toolbox:read toolbox:permissions file:write file:create
diagnostics:sample diagnostics:export diagnostics:preview export:panel-text export:canvas-png
export:flowchart film:night export:night-film tool:generate team:draft lead:plan quick:view
voice:model lead:answer env:report env:engines tmux:adoptable link:open ledger:list
ledger:usage ledger:timeline ledger:event check:output combine:run combine:inputs
combine:integrate combine:receipts lane:merge lane:update lane:clashes replay:history
lane:publish lane:radar learn:read learn:record learn:propose learn:decide learn:prove
sealing:status sealing:start-over setup:read setup:save setup:prepare setup:preflight
editor:open recipe:list recipe:save recipe:delete recipe:history rules:list rules:save
rules:remove rules:pause rules:switch rules:consider decide:changed phone:view phone:act
spawn:sheet spawn:recent spawn:recent-used agent:create agent:send agent:interrupt
agent:dispose agent:cancel-queued agent:terminate agent:take-over agent:hand-back
agent:queue-edit agent:send-correction agent:answer agent:list agent:transcript agent:import
agent:clipboard-image attachment:clipboard-file agent:auto-start agent:auto-stop tonight:start
tonight:stop tonight:status vm:lanes fork:turns fork:branch tournament:start tournament:stop
tournament:status cloud:list cloud:dispatch cloud:refresh cloud:forget cloud:merge cloud:radar
agent:grants agent:revoke-grants agent:pool-start agent:pool-stop teammate:list teammate:save
teammate:delete teammate:choose-place room:list room:save moving:look moving:make moving:undo
routine:list routine:save routine:delete routine:run shelf:list shelf:save plugin:details
skill:write skill:create skill:rename skill:delete skill:trail browser:read preview:discover
preview:capture asset:put asset:choose node:fetch portable:export portable:import pack:read
pack:add pack:export preset:mark-reviewed github:publish pack:sample board:lane
board:lane-status board:open-pr board:comment-pr board:repositories update:check image:read
starter:prepare practice:prepare practice:picture practice:room docx:import flowchart:read
world:status world:retry kits:list kits:set pty:data pty:exit edit:copy edit:paste edit:undo
edit:redo canvas:counts canvas:model canvas:reset preset:spawn preset:default preset:capture
agent:state attention:jump settings:changed spawn:open-sheet agent:event presence:remote
team:observed team:asks-changed team:flow-changed canvas:shared auth:changed text:remote
world:events world:connection vm:lanes-changed watcher:state vault:changed session:live
session:host session:recover subagent:state file:changed usage:panel routine:fire canvas:tidy
canvas:feedback canvas:flip board:add canvas:plan pool:mint pool:event boot:progress
cloud:changed rules:changed phone:changed kits:changed kit:add kit:verb kit:review wire:ask
one:command quick:ask decide:ask
```
<!-- /ipc:channels -->

Direction is meaning, not convention. `preset:*` are main → renderer because the *menu* is
main's, while the palette is the renderer's, so its mutations are invokes. `preset:spawn-by-id`
and `canvas:request-reset` exist so the palette runs MAIN's code rather than a second copy —
only main resolves an absent `command` into the login shell, and only main owns the
confirmation dialog; a renderer-side reconstruction would drift silently. **There is no
`credential:get`, and the absence is the design**: plaintext exists in one process and crosses
the bridge in neither direction. `canvas:counts`, `canvas:model`, `board:add` and `pool:mint`
reverse direction — main asks, the renderer replies on an ephemeral channel declared nowhere,
because the renderer owns the workspace it renders; `verify:ipc` does not and should not cover
those.
The canvas is layered so the math is testable without a browser — the import-direction and
hook-ordering rules live in `src/renderer/canvas/CLAUDE.md`, which loads when you work there.

**`main/index.ts` is a COMPOSITION ROOT, and `main/bootstrap/` is the wiring it composes.** Its
three silent-failure rules (mutable `MainState` read at use, `createStores` order, the named
`registerIpcHandlers` deps) and the three checks that read main's window file as text live in
`src/main/CLAUDE.md`, which loads when you work there.

### The library layer (M276–M277, Rounds 1–8)

Every third-party library here is **confined to a named module set and reached through it**,
never imported ambiently. The per-library door table (monaco, zod, sonner, recharts, Radix,
xyflow/zustand, three/R3F, motion, postprocessing) lives in `src/renderer/CLAUDE.md`.
`dependencies`/`devDependencies` split currently carries no rule — don't read one into it.

## Notes on patterns used so far (not gates)

These describe patterns the existing code happens to follow, kept here for orientation, not as
requirements a change must satisfy before it can land: a panel's xterm/PTY session has
historically been managed outside React's mount/unmount lifecycle; parsers have tended to
distinguish an absent key from a malformed one; `registry.version()` has stayed low-frequency;
the renderer doesn't have a real `process.env` (electron-vite compiles it to `{}`). Deviate from
any of these when the change calls for it — just do so knowingly rather than by accident.

- **Known manual-only verifications.** A green `npm run verify` is silent on roughly a dozen
  facts confirmed once by hand against a real machine, CLI or signed build — listed at the end
  of [docs/load-bearing.md](docs/load-bearing.md). Treat green as green, not as proof of those.

## Gotchas

- **`Cannot read properties of undefined (reading 'whenReady')`** — your shell exports
  `ELECTRON_RUN_AS_NODE=1` (VS Code's extension host does). `dev`/`start` unset it; you only
  hit this invoking `electron-vite` directly. **`Error: Electron uninstall`** — run
  `node node_modules/electron/install.js`.
- **`src/renderer/styles.css` holds no rules.** It is an ordered list of `@import`s, and the order is
  the cascade (M1010). A rule goes in `src/renderer/styles/<surface>.css`, or beside its component
  when it is new. No style file passes 1,500 lines, and a script that reads the CSS as text calls
  `readStyles()` in `scripts/lib/styles.cjs`: opening the list alone passes every check vacuously.
- The renderer's CSP is `default-src 'self'`: no CDN scripts, no remote assets, and an
  iframe is refused — a browser pane is a `<webview>` guest for that reason. The one exception
  (M702) is `frame-src tc-kit:`: a kit panel's frame, always `sandbox="allow-scripts"` (an opaque
  origin, so it can't reach the app, its storage or the bridge), its files served by main only
  for a kit the person turned on (`src/main/kit-protocol.ts`), and kept from navigating anywhere
  else by the window's frame guard. A kit draws inside a panel; a web page still needs a webview.
- A trackpad pinch arrives as a wheel event with **`ctrlKey: true`** and no key held — the only
  signal separating pinch from scroll. `deltaMode` is not always pixels: trackpads report `0`,
  mouse wheels report lines (`1`) and need roughly a 16x multiplier.
- **A drag delta is `screenToWorld(p₂) − screenToWorld(p₁)`, never `screenToWorld(p₂ − p₁)`** —
  the latter subtracts a translation that should have cancelled, so the panel drifts off the
  cursor whenever the viewport isn't at the origin (`verify:viewport` 27).
- **`applyDrag` recomputes from the gesture's ORIGIN rect every frame, never from the previous
  frame's result.** Accumulating deltas drifts and breaks outright on a mid-drag zoom; both
  bugs are caller-side. `verify:panels` check 10 is the discriminator, and its header records
  the limit — don't rediscover it by tightening the check.
- **A dispatched event on `.panel__slot` never reaches xterm's listeners** — xterm binds on
  `.xterm`, one level below the slot, and capture does not visit a target's descendants.
  Dispatch on `.xterm-screen`, the node a real cursor would be over.
- **Context handed to an agent in a terminal is `paste()`, never `write()`.** Raw writes submit
  every newline separately, firing fragments at the agent before the description arrives (found
  with Jira tickets, which were removed in M683; the rule outlived them).
- **`Cmd+V`/`Cmd+C`/`Cmd+Z` arrive as `edit:*` IPC, never as native clipboard events.** Any
  focused input, textarea or contenteditable outside `.xterm` now takes them itself
  (`canvas/draft-focus.ts`), so they no longer reach the terminal or canvas history. A surface
  that serves its own edit events marks `data-edit-owner`, or the paste lands twice.

## Working on this repo

Use judgment on how much process a change needs — a one-line fix doesn't need a spec, and a
multi-milestone run benefits from one; scale up or down as the work actually calls for, rather
than a fixed tier gate. `npm run lb -- <module>` and `docs/superpowers/specs/` are there when
they help you move faster, not as a checklist to clear first. `npm run affected` and
`npm run verify` are useful signal for whether a change is safe — run them when they'll tell
you something — but treat them as feedback, not a hard precondition for merging to main.

A **fresh-context critic** is worth getting for a visible surface that changed (hand it
`npm run shot`'s pictures) or a boundary — `outward`, `redactSecrets`, import inertness, credentials — since those
are easy to get subtly wrong in ways that are hard to self-review.

- Commits: conventional format scoped by milestone — `feat(m3): …`, `fix(m3): …`.
- Comments explain *why*. Match that density; a non-obvious line without a reason attached
  will be "fixed" by someone later.
- **A new verify check takes a SCOPED id, never the next global integer.** Write
  `ok('kind-tail.1 …')`, not `ok('186 …')` — nothing parses the string, and it ends the
  seven-plus `renumber` commits two branches appending from their own view of the last number
  have forced. Existing numeric ids stay; `verify:meta` 22 fails a collision.
- **Don't restate a count in prose in more than one place.** Record the rule, not the tally
  (`verify:meta` 23). Where a count must be written down, `verify:meta` is where it gets
  pinned so it cannot drift silently.
- **A restyle towards a reference is judged against the reference** — the fresh-context
  critic is handed `<scene>.vs-reference.png` and the brief in
  [docs/product-rules.md](docs/product-rules.md) ("The critic and the reference"), which also
  lists the reference features deliberately not copied.

## The redesign run (M435–M456)

*Finished at 6.0.0. Its lane rules below apply only to a redesign lane id; a streams-run lane (A–E) follows [docs/streams/RUN.md](docs/streams/RUN.md).*

Spec: [docs/redesign/CONCEPT.md](docs/redesign/CONCEPT.md) and [docs/redesign/mockups/](docs/redesign/mockups/).
Run book: [docs/redesign/RUN.md](docs/redesign/RUN.md).
Decisions (binding): [docs/redesign/DECISIONS.md](docs/redesign/DECISIONS.md).
Ledger: [docs/build-log/m435-m456-ledger.md](docs/build-log/m435-m456-ledger.md).

- You are in ONE lane. Your lane id is `$RD_LANE`; your brief is `docs/redesign/lanes/$RD_LANE.md`; the files you may edit are `docs/redesign/ownership.json` for that lane. A hook enforces this.
- Foundations are frozen at tag `rd-foundations`: `src/shared/state-palette.ts`, `attention-queue.ts`, `world-space.ts`, `shortcuts.ts`, `redesign-contracts.ts`, `canvas/zoom-tier.ts`, `canvas/task-regions.ts`. The list moves into `ownership.json`'s `frozen` array when that tag is cut. Need a change? Append to `docs/redesign/requests.md` and stop; do not edit them.
- State colour comes ONLY from the Tone in `panels/panel-state.ts`, drawn through `[data-tone]` and `state-palette.ts`. Never write a state hex or a state word anywhere else (`verify:rail` `state.2`, `rd-tone.*`).
- Write CSS inside your pre-cut seam only: `styles.css` `/* ── rd:<lane> ── */` blocks. F1 also owns the token blocks. Shot scenes live in `scripts/shot-scenes/rd-<lane>.cjs`. Checks live in `scripts/verify-rd-<lane>.cjs` (the npm key is the lane id lowercased).
- Run Electron-tier verification through `scripts/redesign/with-electron-lock.sh`: two worktrees running Electron suites at once corrupt each other's results.
- Before editing a module: `npm run lb -- <module>` (or ask the lb-scout subagent).
