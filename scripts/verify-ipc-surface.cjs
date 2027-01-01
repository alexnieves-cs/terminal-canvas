/* Verifies that the IPC contract and the registered handlers agree.
   Run with: npm run verify:ipc

   src/shared/ipc-contract.ts claims to be the single source of truth. The
   compiler enforces that for preload (CanvasBridge), but nothing enforces it
   for main: a channel can be added to IPC and never handled, and the only
   symptom is a renderer promise that rejects at runtime. */
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { app, ipcMain } = require('electron')

const OUT = join(__dirname, '..', 'out', 'verify', 'ipc-surface.cjs')
buildSync({
  entryPoints: [join(__dirname, 'ipc-surface-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['node-pty', 'electron'],
  // M17: main/ipc.ts now imports main/file-write.ts (for the file:write
  // handler), which imports FILE_MAX_BYTES — a real VALUE — from
  // @shared/file-panel. This bundle resolved no alias before that import
  // reached it, the same gap CLAUDE.md records for verify-panels.cjs and
  // verify-canvas.cjs: each esbuild call site needs its own alias, and this
  // one had never needed it until now.
  alias: { '@shared': join(__dirname, '..', 'src', 'shared') }
})
const { IPC, registerIpcHandlers, installTmuxAdopt, installCloudLanes, installVoicePanel } = require(OUT)

const { ok, results } = require('./lib/checks.cjs').createChecks()

/**
 * ipcMain has no public "is this channel handled" query, but handle() throws
 * on a second registration for the same channel. That throw IS the assertion.
 */
function isHandled(channel) {
  try {
    ipcMain.handle(channel, () => {})
    ipcMain.removeHandler(channel)
    return false
  } catch {
    return true
  }
}

app.on('window-all-closed', () => {})

const SCRIPT_NAME = 'verify-ipc-surface.cjs'

app.whenReady().then(() => {
  const stub = {
    create: async () => ({}),
    write: () => true,
    resize: () => {},
    kill: () => {},
    list: () => [],
    acknowledge: () => {},
    killAll: () => {}
  }
  // Minimal LayoutStore shape — this suite only needs the handlers to
  // register, not real persistence behaviour (that's verify:layout's job).
  const layoutStoreStub = {
    load: () => {},
    initial: () => ({ panels: [], camera: { x: 0, y: 0, scale: 1 }, selectedId: null, focusedId: null }),
    save: () => {},
    settings: () => ({ layout: true, camera: true, focus: true }),
    setSetting: () => {},
    reset: () => {},
    flushSync: () => {},
    renamePreset: () => false,
    deletePreset: () => false,
    setDefaultPreset: () => {},
    prompts: () => [],
    addPrompt: () => {},
    deletePrompt: () => false
  }
  const presetsStub = {
    list: () => [],
    rename: () => false,
    remove: () => false,
    setDefault: () => {},
    spawn: () => {},
    requestReset: () => {},
    listPrompts: () => [],
    savePrompt: () => {},
    removePrompt: () => false,
    setWorktree: () => false
  }
  // Never invoked here — this suite only asserts every channel is REGISTERED,
  // never drives review:panel — but registerIpcHandlers' body reaches into it
  // to build the handler closure, so it has to be a real object rather than
  // undefined.
  const reviewEngineStub = {
    resolveRepo: async () => null,
    captureBaseline: async () => null,
    review: async () => ({ kind: 'not-a-repo' }),
    reviewAt: async () => ({ kind: 'not-a-repo' }),
    fileDiff: async () => ({ hunks: [] })
  }
  // Never invoked here either, for the identical reason reviewEngineStub is
  // not: this suite only asserts REGISTRATION, never drives review:commit.
  const reviewCommitStub = async () => ({ kind: 'nothing-to-commit' })
  // Never invoked here either — registration only. A real store would be
  // just as harmless, but a stub keeps this suite from touching a file at
  // all, the same posture every other stub above takes.
  const credentialStoreStub = {
    list: () => [],
    set: () => ({ ok: false, reason: 'stub' }),
    delete: () => false,
    read: () => undefined,
    setLabel: () => {}
  }
  // Never invoked here either — this suite only asserts REGISTRATION, never
  // drives file:read/file:close — but registerIpcHandlers' body reaches into
  // it to build the handler closures.
  const fileWatchersStub = {
    watch: () => ({ kind: 'missing' }),
    close: () => {},
    closeAll: () => {},
    count: () => 0
  }
  registerIpcHandlers({
    ptyManager: stub,
    layoutStore: layoutStoreStub,
    getBackendInfo: () => ({ kind: 'direct', reason: 'verify: direct', hasSession: () => false }),
    palette: presetsStub,
    rebuildMenu: () => {},
    reviewEngine: reviewEngineStub,
    reviewCommit: reviewCommitStub,
    credentialStore: credentialStoreStub,
    fileWatchers: fileWatchersStub,
    getWindow: () => null,
    // M21's inventory cache. A stub, like every other collaborator here: this
    // check is about the DOOR existing, not about what is behind it.
    toolboxCache: { read: () => ({ kind: 'no-cwd' }), size: () => 0, clear: () => {} },
    // Backlog #75's export directory. Never invoked here either — this suite
    // only asserts REGISTRATION, never drives diagnostics:export.
    diagnosticsDir: join(tmpdir(), 'tc-verify-ipc-diagnostics'),
  })

  // M-UX. tmux:adoptable is installed by main/index.ts beside registerIpcHandlers
  // (it needs the login env), so this harness installs it the same way.
  installTmuxAdopt(() => ({}))
  // M543. Cloud lanes, the same way: a stub broker that is never called and a
  // lanes file in tmp, so registration touches neither GitHub nor userData.
  installCloudLanes({ window: null }, {
    broker: { call: async () => ({ ok: false, reason: 'stub' }) },
    originOf: async () => null,
    file: join(tmpdir(), 'tc-verify-ipc-cloud-lanes.json')
  }).stop()
  // M1260. The menu bar panel holds `quick:view`. Nothing is opened: it makes its window when it is asked for.
  installVoicePanel({ window: () => null, openHidden: () => {}, settings: { getSetting: () => undefined }, decide: { for: () => ({}), changed: () => {} }, tray: () => null, file: join(tmpdir(), 'tc-verify-ipc-voice.json') })

  const channels = Object.values(IPC)
  const missing = channels.filter((c) => !isHandled(c))
  // 42, not 43. file:changed is an IPC_EVENTS member — a main-to-renderer send,
  // handled by nobody — and this suite asserts over Object.values(IPC), the
  // invoke channels. M6d and M12 each reached this same off-by-one; CLAUDE.md
  // records both. M14 Task 5 took the surface to 35 (four credential:* channels,
  // none of which returns a secret). Four milestones then built on that 35
  // from branches that never saw each other: the file panel's three invokes
  // (file:open/file:read/file:close), the workspace extras' two
  // (workspace:merged, workspace:move-panels), M19's jira:list, and M20's
  // fs:list — one directory's entries for the file tree (numbered M13
  // throughout its own design and implementation; renumbered to M20 on
  // merge, since a different, unrelated milestone had already claimed M13).
  // 35 + 3 + 2 + 1 + 1 = 42.
  // 44 = 42 after M20, plus M21's two toolbox invokes. Deliberately NOT a
  // third: there is no `toolbox:changed` event at all — this feature is PULL,
  // because half its sources are shared by every panel on the canvas and a
  // panel-keyed watcher would arm twelve of them on the same four paths. See
  // IPC.TOOLBOX_READ's own comment. This number was 43 on the M21 branch,
  // computed against a base that predated fs:list; the merge is what makes
  // it 44, which is the arithmetic both copies of this count must agree on.
  // 45 = 44 plus M22's file:write — the editable file panel's one new invoke,
  // which carries the mtime a draft was seeded from so main can REFUSE a save
  // whose view of the file is stale rather than destroy the newer bytes.
  // M22 was built and reviewed as "M17" and renumbered on merge, since main
  // had already claimed M17 (the Jira canvas context, and a separate
  // M15 -> M17 renumber before that) by the time it landed. That makes it the
  // fourth milestone in this file's own history to be renumbered at a merge.
  // 46 = M23's machine:sample process-tree readout. It is an invoke rather
  // than an event because the renderer owns the deliberately slow polling
  // cadence; main returns one ps snapshot for every requested panel PID.
  // 48 = 46 plus backlog #75's two diagnostics channels (diagnostics:sample,
  // diagnostics:export) — main's own IPC send rate, and the atomic write of
  // the renderer's already-scrubbed bundle. Both are pull-only invokes, the
  // same shape machine:sample already established.
  // 49 = 48 plus M27's file:create. Deliberately not a flag on file:write: a
  // write is a compare-and-swap against a file that EXISTS and a create is
  // refused precisely BECAUSE one does. This count was left at 48 when M27
  // merged, so main carried a RED verify:ipc until the M24 merge below
  // recomputed it — the fifth time this file's own arithmetic has gone stale
  // at a merge, and the reason the number lives here and not only in prose.
  // 52 = 49 plus M24's three: jira:transitions (the legal next states for one
  // issue, its own channel rather than a field on jira:list — see
  // IPC.JIRA_TRANSITIONS' own comment) and the two Jira writes, jira:comment
  // and jira:transition. Both sides of that merge independently declared 48
  // from different additions (main: machine:sample + two diagnostics; M24:
  // the three Jira channels), so the literal agreed while the arithmetic
  // did not — git reported no conflict on the number itself, only on the
  // comments above it. Recompute from Object.values(IPC), never by adding
  // your own branch's delta to whatever this line last said.
  // 56 = 52 plus M37's four: preset:set-worktree (flag a user preset), and
  // worktree:list / worktree:remove / worktree:reveal. The worktree handlers
  // are an OPTIONAL trailing parameter with an inert default, which is why
  // this harness passes nothing for them and every one of the four still has
  // a handler: an install with no worktrees lists nothing and answers unknown.
  // 59 = 56 plus M39's two (scrollback:tail, scrollback:clear) plus M42's
  // scrollback:search. All three ride the same optional-trailing-parameter
  // shape the worktree handlers do; search's id list is main's own.
  // 60 = 59 plus M48's env:report, the environment report — an optional
  // trailing parameter with an inert default, like the worktree and
  // scrollback handlers before it.
  // 61 = 60 plus M51's link:open, an optional trailing parameter with an
  // inert default like env:report before it.
  // 62 = 61 plus M52's ledger:list, inert by default like link:open.
  // 67 = 65 plus M65's spawn:sheet and spawn:recent — the spawn sheet's
  // request (main resolves the template, refuses a missing directory) and
  // the recent-directories read.
  // M73 added the seven agent:* invokes (67 -> 74); M74 agent:import (75).
  // M75 agent:clipboard-image (76).
  // M76-M80 the approval, tool, run and template verbs; M81 preset:template;
  // M83 memory:list and memory:add (82). M84 the five watcher:* verbs (87) —
  // create/run/stop/dispose/list, the runtime a watcher node addresses.
  // M85 vault:read (88). M86 git:status and review:across (90).
  // M88 github:list (91).
  // M89 broker:audit (92).
  // M93 snapshot:list and snapshot:restore (94).
  // M97 agent:auto-start / agent:auto-stop (96).
  // M98 agent:grants and agent:revoke-grants (98) — session grants read and dropped.
  // M100 teammate:list / teammate:save / teammate:delete / teammate:choose-place (102).
  // M101 routine:list / routine:save / routine:delete / routine:run (106).
  // M103 browser:read (107) — the browser pane's text, read in main and passed outward.
  // M113–M115 board:lane / board:lane-status / board:open-pr /
  // board:comment-pr (111) — the dispatch into a lane and the two outward
  // halves behind the broker's spend card.
  // M123 update:check (112) — the update notice's one GET, three states, nothing installed.
  // M127 shelf:list / shelf:save (114) — the Skills pane's arrangement, a
  // TOP-LEVEL record read and written whole rather than through layout:save.
  // M128 plugin:details (115) — `claude plugin details <id>` as TEXT,
  // rendered verbatim and parsed nowhere.
  // M129 skill:write / skill:create / skill:rename / skill:delete (119) —
  // the only channels in the contract that put bytes into ~/.claude.
  // M130 skill:trail (120) — a terminal panel's live skill trail, tailed
  // from the CLI's own transcript at a byte offset.
  // M138 agent:pool-start / agent:pool-stop (122) — the pool's production
  // caller: main reads the list and drives the engine, the renderer mints
  // each worker on request (`pool:mint`, an ephemeral reply like board:add).
  // M145 attachment:clipboard-file (123) — a clipboard image as a file under
  // userData/attachments, so a terminal can be handed its path.
  // M142 ledger:usage (124) — this week's usage rows from the run ledger,
  // folded and priced in the renderer.
  // M181 image:read (125) — an image panel's bytes as a data URL, by magic
  // number under the cap; starter:prepare (126) — the starter's two files
  // under userData/starter, written once.
  // M185 preview:discover (127) — what project a panel is pointed at and
  // whether anything of it is listening; preview:capture (128) — a real
  // picture of a guest, written under userData/captures.
  // M186 asset:put (129) — bytes into the content-addressed asset store;
  // asset:choose (130) — the system's own file chooser, for Replace.
  // M188 node:fetch (131) — a fetch node's one GET, capped and gated in main.
  // M189 portable:export (132) / portable:import (133) — one portable canvas
  // file written and read by main; what to make of a parse is the renderer's.
  // M250 docx:import (134) — a .docx converted in main into a NEW note beside it.
  // (M248 export:deck-pdf and M251 deck:export-pptx were removed with decks in M724.)
  // M252 tool:generate (138) — one headless run with no tools; its answer is data.
  // M903 team:draft (231) — the goal planner, the same contract: a draft team as data, nothing started.
  // M253 pack:read / pack:add / pack:export and preset:mark-reviewed (135-138)
  // — a pack is read and held by main, added by token, and a pack preset is
  // spawned only after "I've read this".
  // M255 github:publish and pack:sample (139-140) — a publish is main's, after
  // its own dialog; the sample pack is written by main and read like any pack.
  // M262 spawn:recent-used (145) — when each recent spawn directory was last
  // used, a sibling read so spawn:recent keeps its string[] answer.
  // M286 review:identity (146) — the subject's content identity now, a pull
  // like every review:* channel, so a check can be bound to what stands.
  // M300 ledger:timeline (147) — Orchestrate's durable record for one subject,
  // newest first, merged from command rows, events and the trim's gap; a pull
  // like every read channel, and read-only by construction so event inspection
  // cannot re-run anything. ledger:event (148) — the renderer's ONE append
  // into that record, for the facts main cannot see (a person's answer, a
  // handoff's outcome, a review mark); main sets the row's `kind`, so the door
  // cannot be used to write a usage or a gap row.
  // Backlog #86 git:root (149) — the repository a file or toolbox directory is
  // inside, read-only, so its header reads `repo/src` and not two segments.
  // M306 check:output (150) — one check run's exact output record by the
  // opaque id its ledger row carries; a pull, and read-only.
  // M311–M314, the workflow kit, eight (158): combine:run (lanes applied into
  // a scratch checkout, no lane touched), setup:read / setup:save /
  // setup:prepare (the repository setup, and the install steps run in a lane
  // before its agent), editor:open (the person's own editor, at a line), and
  // recipe:list / recipe:save / recipe:delete (the person's own recipes).
  // Brief #20 session:last-exit (159) — which panels had a session when the
  // window last went away, handed out once; the reopen notice's evidence.
  // M315 lane:merge (160) — accept a task: the lane's branch merged into the
  // main tree's, with a dry-run plan first and every refusal named.
  // M316 job:list / job:recover (162) — the pool's job journal read back as an
  // account reconciled against live workers, transcripts and git, and one
  // recovery choice (reconnect, continue, retry, abandon) that never re-runs
  // a finished item.
  // M317 combine:inputs / combine:integrate / combine:receipts (165) — each
  // lane's content fingerprint now (a combined result's staleness), the
  // checked lanes landed in order with every witness re-read first, and the
  // receipts of what landed.
  // M319 agent:cancel-queued / agent:terminate (167) — the two stops that are
  // neither Interrupt nor Dispose: drop what is queued, end the process and keep the session.
  // M320 task:evidence / task:evidence-index / task:export-handoff (170) — a
  // task's deliverables as main reads them, the search index, the gated export.
  // M321 setup:preflight / recipe:history (172) — tools on PATH and the next
  // lane's ports probed with nothing run, and a recipe's stored versions.
  // M322 agent:queue-edit / agent:send-correction (174) — one waiting message
  // edited, removed or (undelivered) discarded; and Stop and send.
  // auth:login / auth:logout / auth:sessions (177) — the Terminal Canvas
  // account, signed in through GitHub via Supabase; metadata only.
  // presence:local / presence:rosters (179) — the renderer's cursor, viewport
  // and selection in, every workspace's Yjs awareness roster out.
  // team:list / team:observe (181) — the Team view: the org's rows through
  // the account, and a read-only attach to one member's workspace.
  // canvas:op / canvas:shared-view / workspace:share / workspace:shares /
  // workspace:open-share / workspace:share-member (187) — the shared canvas:
  // a gesture's write-through op, the active view, and the share doors.
  // text:open / text:close / text:update (190) — shared text: the renderer's
  // y-monaco replica of a shared doc, every update gated in main.
  // (199) once held the nine relay:* channels; M685 removed the pty relay.
  // auth:use / auth:status / workspace:share-members (202) — M336–M337: the
  // account picker's active choice, whether accounts are configured, and the
  // share's people with their roles for the owner's picker.
  // team:asks / team:ask-answer (204) — M377: the team's open permission
  // requests this person may answer, and their answer, written in their name.
  // export:flowchart / flowchart:read (206) — the flowchart's file doors: a
  // diagram's Mermaid or SVG TEXT out through the outward gate (an SVG with
  // script, a link or an embedded picture is refused), and a Mermaid file in.
  // Recomputed from Object.values(IPC), not from the 206 tally above.
  // That tally omitted world:status and world:retry, already on the
  // integration branch. dialog:confirm is main's Cancel-default confirm,
  // for Sessions End.
  // +1: tmux:adoptable (the UX pass's adopt door).
  // +1: lane:radar (M479, stream C) — sibling lanes that touch the same files,
  // and git's trial merge of each pair; read-only.
  // +3: tonight:start / tonight:stop / tonight:status (M480, stream C) — the
  // night's batch named by the renderer, run and stopped by main.
  // +4: cloud:list / cloud:dispatch / cloud:refresh / cloud:forget (M543,
  // lane H) — a task handed to a cloud agent, read back as a pull request.
  // +1: cloud:merge (M544, lane H) — merge a ready lane's PR, asked first.
  // +1: cloud:radar (M545, lane H) — a cloud PR's head against local lanes.
  // +2: film:night / export:night-film (M562–M563, lane L) — the night
  // film's record read and its save.
  // +3: tournament:start / tournament:stop / tournament:status (M547, lane I)
  // — N entrants on one task, each in its own lane, run and scored by main.
  // +2: learn:read / learn:record (M570, lane O) — the lessons a review
  // taught, and a sent comment filed as one.
  // +2: learn:propose / learn:decide (M571–M572, lane O) — a rule drafted
  // from lessons by a no-tools agent, and the person's answer to the draft.
  // +1: learn:prove (M573, lane O) — a draft's task replayed in a throwaway
  // worktree with the rule applied, judged by recurrence and the check.
  // +2: fork:turns / fork:branch (M556–M558, lane K) — a chat's turn
  // snapshots, and a worktree and conversation forked from one.
  // +2: team:flow / team:flow-write (M582, lane P) — the multiplayer canvas's
  // handoffs and shared review queue, read and written in the person's name.
  // +1: vm:lanes (M553, lane J) — the sandboxed lanes and the egress log, read
  // on load (their push, vm:lanes-changed, is an event and not counted here).
  // -4: jira:list / jira:transitions / jira:comment / jira:transition (M683) —
  // the Jira panel and its client were removed (docs/streams/cut-list.md).
  // -9: relay:spawn / attach / detach / input / resize / control / kill / list /
  // view (M685) — the pty relay was removed (docs/streams/cut-list.md).
  // +2: kits:list / kits:set (M702) — the kits the app found and their
  // on/off switches, read by the Kits sheet and written by its Turn on.
  // -2: export:deck-pdf / deck:export-pptx (M724) — decks were removed.
  // +1: git:shape (M708) — the City lens's repo shape: paths and lines
  // changed since HEAD, read-only, never a file's contents.
  // +1: practice:prepare (M836), a new practice repository in a temp folder,
  // made only when the person presses for it.
  // +1: crash:report-draft (M872), the reopen notice's crash report: a draft
  // the person reads and opens themselves; main sends nothing.
  // +1: diagnostics:preview (M874), the export's files shown before they are
  // written; diagnostics:export then writes exactly that preview.
  // +1: feedback:usage (M876), the usage log's summary shown on the feedback
  // sheet beside an unticked box; read only, nothing is sent.
  // +1: lane:publish (M858), a task's lane committed, pushed and opened as a
  // pull request with gh, with a dry-run plan first, like lane:merge.
  // +2: sealing:status / sealing:start-over (M894), the missing-key notice's
  // state word and the person's start over, whose yes is main's own dialog.
  // +6: rules:list / save / remove / pause / switch / consider (M960) — the
  // rules a person writes for accepting work. Only the Settings page writes
  // one; `consider` may merge a lane locally, and never pushes.
  // -1: git:shape (M952), read only by the World, which is gone.
  // +2: room:list / room:save (M1031) — a workspace's rooms, saved all or
  // nothing and refused when they moved on since they were read.
  // +1: lead:plan (M1131), one sentence becomes a room's plan: a run with no
  // tools, given names and script lines only.
  // +2: agent:take-over / agent:hand-back (M1122), a chat agent's folder held
  // by the person, and given back with what they changed.
  // +1: lane:update (M1111) — the main tree's branch brought into a lane, by the
  // app because the lane's agent may not merge. Writes the lane, never the main tree.
  // +1: lane:clashes (M1111), what a merge has left unsettled in a lane. Only read.
  // +1: quick:view (M1260), what the app's window tells main for the menu bar panel.
  // +1: decide:changed (M1210), the window says that what waits is not what it was. Carries nothing.
  // +1: lead:answer (M1231), a question and some cards' lines out, sentences that each name a card back: no tools.
  // +2: phone:view / phone:act (M1310), the door for a paired phone on your
  // own network. `act` is a closed list, and only the window sends it.
  // +1: practice:picture (M1290), what the practice project draws for a name: its
  // own script, run in a folder main made. No file is written.
  // +1: replay:history (M1211), every file of a change at each commit it was made in. Only read.
  // +1: practice:room (M1292), a window of its own with scripted agents. It takes
  // nothing and answers nothing.
  // +3: moving:look / moving:make / moving:undo (M1301) — a canvas into rooms: what
  // would come of it, the move, and the move taken back. Main plans; it only adds rooms.
  // `verify:meta` ipc-count.1 checks this number on every pull request.
  // +1: env:engines (M1251), what each agent CLI says about itself: models,
  // a sign-in as yes or no, plan use. No model is run and no account named.
  const EXPECTED_CHANNELS = 256
  ok(`1 every contract channel has a main-process handler (${channels.length} channels)`,
    missing.length === 0 && channels.length === EXPECTED_CHANNELS,
    missing.length ? `unhandled: ${missing.join(', ')}` : `count=${channels.length}`)

  console.log('\n' + '='.repeat(60))
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
  app.exit(failed.length ? 1 : 0)
}).catch((error) => {
  // A THROW IN A REAL-ELECTRON HARNESS HANGS WITHOUT THIS. `app.whenReady()
  // .then(async () => ...)` with no catch turns any throw into an unhandled
  // rejection: nothing calls app.exit, the hidden window stays open, and the
  // suite reads as a suite that is still running. CLAUDE.md names that shape
  // directly — "the trap manifests as a HANG, not a red suite" — and a chain
  // of ~40 suites that stops dead with no message is the most expensive
  // failure this harness can produce, because it does not even say which
  // suite stopped. Print the error, name the script, exit non-zero.
  console.log(`\n${SCRIPT_NAME} threw before it could report: ${(error && error.stack) || error}`)
  app.exit(1)
})
