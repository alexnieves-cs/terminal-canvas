# Streams run: cross-lane requests

Append a request when you need a file another lane owns. One entry each; the
owning lane answers by landing it or saying why not, and edits the status.

Format:

```
### Q-001 · <what you need>
- From: <lane> · To: <lane>
- File: <path>
- Smallest change: <one or two sentences>
- Status: open | done (<milestone, lane>): <what landed and the check that pins it>
```

### Q-001 · Accept merges the commit it checked, not the branch name
- From: D · To: C
- File: src/main/lane-merge.ts
- Smallest change: `createLaneMerger` compares `rev-parse HEAD` with `expectHead`, then runs `git merge <branch>`. A commit an agent lands between the two is merged unread. Merge the checked sha (`laneHead`), keeping the branch name in the message, or check `<merge>^2 == expectHead` after. Found by M488's critic; the MCP `accept_review` and the card's Accept share it.
- Status: done (M481, lane C): the merge and the ahead count take the checked sha; `verify:review` merge.4 lands a commit between the check and the merge and shows it stays unmerged.

### Q-002 · `tc tonight` as a short form of `tc plan tonight`
- From: C · To: D
- File: src/cli/** (the `tc` argument parser)
- Smallest change: map `tc tonight [stop]` to the existing `tc plan tonight [stop]` line (M480's verb, already bound by `buildPlan` and refused to a teammate caller in plan.ts). No new channel; the agent door already works through `tc plan`.
- Status: done (M720): `tc tonight [stop]` writes the `tonight [stop]` plan line, refused on any other argument; `verify:borrow tonight.cli.1`.

### Q-003 · Shot scenes of a hidden surface switch its lab on first
- From: E · To: B
- File: scripts/shot-scenes/** (and scripts/shot.cjs if a seed is simpler)
- Smallest change: M496 hides six surfaces behind `labs.*` settings, off by default; World stays shown (docs/streams/cut-list.md). A scene that shows a hidden one (`relay`, `share-*`, `team-ask`, `memory`, or an account menu with nobody signed in) calls `window.canvas.settings.set('labs.<id>', true)` before it frames, the way scenes already set `shell.inspectorOpen`. The World scenes need nothing.
- Status: done in #53 (B): the six account, share and relay scenes switch the two labs on, and off again after `shared-offline`

### Q-005 · Exact Claude states from claude's own hooks (ownership exception)
- From: G · To: D, E (both finished and resolved)
- File: src/main/pty-manager.ts, src/main/control-protocol.ts, src/main/control-handler.ts, src/cli/** (and the unowned agent-args.ts, agent-state.ts, control-wiring.ts, session-backend.ts, tmux-args.ts)
- Smallest change: a claude panel spawned with the control socket gets a per-spawn secret in `TC_HOOK_SECRET` and `--settings` carrying Notification (questions only), Stop and UserPromptSubmit hooks that run `tc hook waiting|done|busy`. A socket-only `hook` verb applies the matching detector event when panel and secret match (constant-time); `done` is a new event that ends a busy turn at once and leaves wants-you sticky. Under tmux the two values ride `new-session -e` (tmux 3.2+; older tmux gets no hooks), because a tmux pane inherits the server's env, not its client's; the secret is kept per panel so a Cmd+R reattach still matches. Taken by G because D and E are finished, the way lane A took Q-004.
- Status: done (M534, lane G): `verify:borrow hooks.*`.

### Q-006 · `tc view <file|url>` (ownership exception)
- From: G · To: D (finished and resolved)
- File: src/cli/** (and the unowned verb-table.ts, plan.ts, palette-actions/objects.ts and executor.ts, palette/commands.ts)
- Smallest change: `tc view` writes a plan line from verbs that already have four doors: a page is `create-browser`, a picture `image-add`, anything else a new `file-open <absolute path>` verb whose doors are the drop on the canvas, the Open file… row, the agent line and a workflow node. `file-open` joins the teammate's refused verbs (it reads a path the caller names, like `import-docx`).
- Status: done (M535, lane G): `verify:borrow view.*`.

### Q-004 · `relay.bp.2` sizes its stall in fixed megabytes, which Linux's socket buffers swallow
- From: A · To: D
- File: scripts/verify-relay.cjs
- Smallest change: the backpressure block pumps a fixed 5 MB (`n = 320` chunks of 16 KB) past a paused viewer. The relay only marks a viewer lagging once the kernel stops taking its bytes and its queue passes HIGH, then the viewer must fall a ring (1 MB) further for a resync. A Linux loopback absorbed about 3.7 MB, so the viewer never lagged far enough: bp.2 fails 5 of 5 there and flaked once on the Mac gate (PR #54). Measure what the loopback absorbs first and size the stream at twice that plus HIGH plus twice the ring (never under 5 MB), with the two waits scaled to the stream. The check's condition is unchanged. A ready patch, 5 of 5 green on Linux: /mnt/project-files/notes/stream-a/relay-bp2-fix.patch.
- Status: done in #38 (A, with Alex's go-ahead since D is finished): the stream is sized from what the loopback absorbs.

### Q-007 · The lit orchestration connector's reduced-motion stand-down loses on source order
- From: A · To: F (or whichever lane owns orchestration CSS)
- File: src/renderer/styles.css
- Smallest change: the reduced-motion block near `.canvas--behind-orch` sets `.orch__connector--lit { animation: none; }`, but the base rule `.orch__connector--lit { … animation: edge-current … }` comes later at the same specificity, so it wins and the lit connector still animates under reduced motion (only the global block's `.01ms` keeps it invisible). Re-state `@media (prefers-reduced-motion: reduce) { .orch__connector--lit { animation: none; } }` from inside your `st:` block. Found by `verify:panels:orchestrate` orch-parity.app.3, which now counts only animations with a visible duration (M458).
- Status: done (M720): restated after the base rule; `verify:styles motion.order.1`.

### Q-008 · Handoffs and reviews on the collab compliance trail
- From: P · To: D (finished — any lane may take it with Alex's go-ahead)
- File: server/collab/server.ts (`auditEntryOf`), server/collab/persistence.ts (`AUDIT_ACTIONS`), a new supabase migration widening `collab.audit`'s action CHECK
- Smallest change: M581 adds seven ops (`handoff-open`, `handoff-reply`, `handoff-withdraw`, `review-open`, `review-claim`, `review-verdict`, `review-close`). The server already judges every one of them, but `auditEntryOf` returns null for them, so the trail does not record them. Add the seven words to the CHECK in a migration, to `AUDIT_ACTIONS`, and a row each in `auditEntryOf` (target the object id; detail `accept`/`decline`, the verdict or the outcome — never the note, title or summary).

### Q-009 · The morning queue should say a task ran sandboxed
- From: J · To: C (owner of `src/renderer/shell/task-queue.ts`)
- File: src/renderer/shell/task-queue.ts
- Smallest change: a task whose last auto run was sandboxed (lane J, M553) reads `sandboxed` beside its verdict in the queue's row — "checked · sandboxed". Main already knows: the Tonight status row carries `sandboxed: true`, and `vm:lanes` lists the lane while it runs; what is missing is a field the queue keeps after the lane has left (e.g. `auto.sandboxed` on the panel's resolved run). Until then the chat header shows `sandboxed` only while the run is live.
- Status: done (M720): `AutoStatus.sandboxed` rides main's status, the chat store and both queues; the task queue reads "(sandboxed)" and the morning queue " · sandboxed". `verify:ux sandboxed.1`.

### Q-010 · Take `fr8.name.3` off HELD
- From: FR (M832, PR #196) · To: the run's lead (no lane), since `scripts/verify-a11y.cjs` is still listed under the finished lane W
- File: scripts/verify-a11y.cjs
- Smallest change: M832 names each setup row's button for its agent ("Copy the Gemini CLI install line", "Check Codex CLI again"), so `fr8.name.3 HELD` now reports "it passes now, take it off HELD". Turn it into a plain check that no two buttons on the agents step share a name (`pass: dupes.length === 0`), and drop the fault from the FR8 ledger row's list. Until then `verify:a11y` is red on PR #196, which is a held draft.
- Status: done (M832, lane FR, after #202 moved the file to shared_writable): `verify:a11y fr8.name.3` is a plain check; the FR8 ledger row says the Copy fault is fixed.

### Q-011 · The guide's "No sign-in found" entry can name the Sign in button
- From: FR (M832, PR #196) · To: GD (finished; the lead or any lane with the go-ahead)
- File: docs/guide/troubleshooting.md
- Smallest change: the entry says to paste the line into Terminal. Since M832 the row's **Sign in** opens that line in a terminal panel on the canvas, and **Back to setup** checks again. The sentence the entry quotes is unchanged, so `guide.truth.1` stays green either way.
- Status: done after #196 merged: the entry names **Sign in** and **Back to setup**, and keeps the paste-it-yourself route.

### Q-012 · The zoom bar's update link can go
- From: IN (M883, PR #196) · To: E (finished; the lead or any lane with the go-ahead)
- File: src/renderer/canvas/CanvasHud.tsx
- Smallest change: M883 makes one update notice (`session/UpdateNotice.tsx`) and passes `updateNewer={null}` to the HUD, so its `updateNewer` prop and the `canvas-hud__notice` span are dead. Remove both (and the prop in `HostOverlays`).
- Status: done as M838, landed by the lead with FR's patch: the prop, the span, the `HostOverlays` pass-through and the `.canvas-hud__notice` rule are gone; `verify:onboarding` `hud.update.1` pins it.

### Q-013 · A guide page for a repository's own setup (WF4, M854)
- From: WF · To: GD (owner of `docs/guide/**`)
- File: a new `docs/guide/repo-setup.md` (build-site lists it without a row)
- Smallest change: a short page, after #204 merges. `tc init` (from any folder in a repository; needs no running app) writes the detected install, services and checks to `.terminal-canvas/setup.json`; edit it and commit it. A clone OFFERS it: New task's Setup line reads "the repository carries a setup …, not in use until you read and save it", and **Read the repository's setup…** opens the sheet naming the file. Nothing in it runs until Save. Presets travel as `.terminal-canvas/pack.json` (Export pack…), opened from the same sheet through the pack preview, which adds each preset unreviewed. A symlinked or oversized file is not offered, and the sheet says why. Source of truth: `docs/build-log/m854-repo-carries-setup.md`.
- Status: done: `docs/guide/repo-setup.md`, written by WF after #204 merged, linked from the guide's index.

### Q-014 · FR6's `?` key needs a row in the frozen shortcut registry
- From: FR (M837, PR #203) · To: the lead (`src/shared/shortcuts.ts` is frozen at rd-foundations)
- File: src/shared/shortcuts.ts, then src/renderer/canvas/useShellTail.ts
- Smallest change: one row `{ id: 'help', chord: '?', scope: 'canvas', group: 'navigate', label: 'Help for this view' }` beside `shortcuts` (⌘/). The handler goes beside ⌘/'s in useShellTail.ts: ignored in an input, an editor or `.xterm` (a terminal must keep its `?`), then `window.canvas.links.open({ panelId: '', target: helpFor(view).url })` with `helpFor` from `src/shared/guide-help.ts`, which M837 already pins against docs/guide. Until then the same page is the palette's "Help for this view".
- Status: declined as a bare key, by the lead (10 Dec). Every canvas chord needs ⌘: a bare key belongs to the terminal a person is typing in (D4, `useViewport`'s first line, and `shortcut-overrides.ts` refuses a canvas chord without it), and an agent's own TUI uses `?` for its help. The palette row stays the door. A ⌘ chord for it (⌘⇧/, which is ⌘? on a Mac) is open, but macOS gives that chord to the Help menu's search field, so it needs a look on a real Mac before it is bound.

### Q-015 · The flaky panels checks, taken by RL (ownership exception)
- From: RL · To: A (finished)
- File: scripts/verify-panels-product.cjs, scripts/verify-panels-agents.cjs
- Smallest change: `task.show.1`, `workflow.lib.1`, `onboarding.start.1` and `composer.2` fail about one full run in three on the Mac runner. Each now waits for the condition it measures (the painted camera, the flow's refit, the runner's spawn, a forced frame). Test code only; no check is skipped or loosened.
- Status: done (M866, lane RL, on the user-ready run's brief since A is finished).

### Q-016 · The review panel's Accept should name where it lands
- From: RU (M960) · To: DC (owner of `src/renderer/review/**`)
- File: src/renderer/review/useLaneAccept.ts
- Smallest change: in `onConfirm`, pass `expectInto: armed.into` and, when set, `expectIntoHead: armed.intoHead` beside `expectHead`, as `decisions/useDecisionAccept.ts` does. Without them a branch switched in the main tree after the plan is still merged into.
- Status: done in M960, by RU, with the lead's yes.

### Q-017 · A guide page for rules
- From: RU (M960) · To: FD (owner of `docs/guide/**`)
- File: a new page under docs/guide
- Smallest change: how to write a rule (Settings, Rules), what always leaves a task to the person, how to pause one or turn all off. The facts are in `docs/build-log/m960-accept-rules.md`.
- Status: done (M950, `docs/guide/rules.md`)

### Q-018 · What the back of the window still needs when the World goes (M952)
- From: MV (M920–M922) · To: FD
- File: src/renderer/world/agent-world-store.ts, world-replay.ts, world-perf.ts, world-select.ts
- Smallest change: keep the store and its journal (the beat and winding back read them), and move `prefersReducedMotion`, `FIELD_SELECTOR` and `OVERLAY_SELECTOR` somewhere that stays. `src/renderer/movement/` imports nothing else from `world/`.
- Status: open
