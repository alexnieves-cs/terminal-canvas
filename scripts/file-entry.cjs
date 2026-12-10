/* esbuild entry for verify:file. Spreads the shared type module directly —
   file-panel.ts is pure data (FileResult, the caps) with no reason to be
   re-exported through file-read.ts just so the fixture can reach it, the
   same shape layout-entry.cjs uses for shared/layout-schema and
   review-entry.cjs uses for main/git-args, main/review-engine and
   main/git-runner. Mirrors scripts/rail-entry.cjs for the two main-side
   modules the suite actually drives. */
module.exports = {
  /* M83. The project memory store: node:fs against an injected directory,
     the scrollback log's own shape, with the M39 scrubber on every write. */
  ...require('../src/main/memory-store'),
  /* M617. The one atomic write and ring trim every store and exporter uses. */
  ...require('../src/main/atomic-file'),
  /* M660. HEAD's commit for a watcher's "when the branch moves". */
  ...require('../src/main/git-head-watch'),
  /* M101. The routine runner over injected timers, and the record's own rules. */
  ...require('../src/main/routine-runner'),
  /* M107. The environment report: pure over injected facts. */
  ...require('../src/main/env-report'),
  ...require('../src/shared/routines'),
  ...require('../src/shared/file-panel'),
  ...require('../src/main/file-read.ts'),
  ...require('../src/main/file-watch.ts'),
  /* M22: the write verb, in this same plain-node tier for file-read.ts's own
     reason — node:fs is not what moves a module out of it. */
  ...require('../src/main/file-write.ts'),
  /* M27: the note's creation verb, same tier and same reason. */
  ...require('../src/main/file-create.ts'),
  /* M39: the per-panel append log, same tier and same reason. */
  ...require('../src/main/scrollback-log.ts'),
  /* M52: the run ledger, an append stream beside layout.json, same tier. */
  ...require('../src/main/run-ledger.ts'),
  ...require('../src/main/export.ts'),
  /* M84: the watcher's pure trigger vocabulary and its runner over an
     injected spawn — the agent runner's seam, one tier down. */
  /* M85. The vault: the link syntax and the index are pure; the read is a
     node:fs walk, the tier file-read.ts already sits in. */
  ...require('../src/shared/vault.ts'),
  ...require('../src/main/vault-read.ts'),
  ...require('../src/shared/watch-trigger.ts'),
  ...require('../src/main/watch-runner.ts'),
  /* M306. A check run's exact output: the pure capture and record rules, and
     the one-file-per-run store — node:fs, the same tier as the ledger. */
  ...require('../src/shared/check-output.ts'),
  ...require('../src/main/check-output-store.ts'),
  ...require('../src/shared/run-ledger.ts'),
  ...require('../src/shared/redact.ts'),
  /* M103. The browser pane's read, over injected getUrl/evaluate: the scheme
     check and the cap and the outward gate, with no webview in earshot. */
  ...require('../src/shared/browser-panel.ts'),
  ...require('../src/main/browser-read.ts'),
  /* M112. Telemetry's decision and its scrubber: pure over injected paths. */
  ...require('../src/main/telemetry.ts'),
  // M650. The crash guard: pure over an injected process, log and clock.
  ...require('../src/main/crash-guard.ts'),
  SETTINGS_FOR_TELEMETRY: require('../src/shared/settings-schema.ts').SETTINGS,
  /* M114. The lane: pure over injected origin/subdir readers, a fake gate and a fake worktree manager. */
  ...require('../src/main/board-repo.ts'),
  ...require('../src/main/board-lane.ts'),
  /* M126. The enabled plugins, over an injected one-shot runner. */
  ...require('../src/main/plugin-list.ts'),
  /* M130. The live skill trail: the pure scan/cap, and main's tail-from-a-
     byte-offset read over injected pinnedSession/resolveTranscript/readDelta. */
  ...require('../src/shared/skill-trail.ts'),
  ...require('../src/main/skill-trail-read.ts'),
  /* M120. The sandbox cwd, pure over injected mkdir/rm. */
  ...require('../src/main/sandbox.ts'),
  /* M122. Find in panels: pure over the two logs' readers; the transcript log is bundled for the fixture. */
  ...require('../src/main/panel-search.ts'),
  ...require('../src/main/agent-transcript-log.ts'),
  /* M123. The update check, pure over an injected fetcher — no https here;
     the real fetcher lives in main/index.ts, which no suite bundles. */
  ...require('../src/main/update-check.ts'),
  /* M145. The clipboard-image file: pure over an injected directory and clock; the real
     clipboard read lives in main/index.ts, which no suite bundles. Absent until it lands. */
  ...((() => { try { return require('../src/main/clipboard-file.ts') } catch { return {} } })()),
  /* M802. The async clipboard reads (Electron 44+), over a clipboard passed in. */
  ...require('../src/main/clipboard-read.ts'),
  /* M181. The image read (magic number, cap, three named arms) and the
     starter's two files, both node:fs against a path passed in — the tier
     file-read.ts sits in. Absent until they land, the clipboard-file shape. */
  ...((() => { try { return require('../src/main/image-read.ts') } catch { return {} } })()),
  ...((() => { try { return require('../src/main/starter-prepare.ts') } catch { return {} } })()),
  /* M196. The scope policy's pure half — preview.ts delegates its two path
     helpers to it, so this must be present for those to resolve. */
  ...((() => { try { return require('../src/shared/work-scope.ts') } catch { return {} } })()),
  /* M196. The scope resolver and the memory door built on it, so the store's
     KEY can be driven end to end against the real JSONL beside it. */
  ...((() => { try { return require('../src/main/work-scope.ts') } catch { return {} } })()),
  // M185. The preview's pure rules and main's discoverer, which executes nothing.
  ...((() => { try { return require('../src/shared/preview.ts') } catch { return {} } })()),
  ...((() => { try { return require('../src/main/preview-discover.ts') } catch { return {} } })()),
  ...((() => { try { return require('../src/main/preview-capture.ts') } catch { return {} } })()),
  // M186. The asset store's pure rules and the store itself.
  ...((() => { try { return require('../src/shared/assets.ts') } catch { return {} } })()),
  ...((() => { try { return require('../src/main/asset-store.ts') } catch { return {} } })()),
  // M188. The http node's one request, over an injected fetcher.
  ...((() => { try { return require('../src/main/node-run.ts') } catch { return {} } })()),
  // M189. The portable file: both halves, pure.
  ...((() => { try { return require('../src/shared/portable.ts') } catch { return {} } })()),
  // M190. The feedback draft this app never submits.
  ...((() => { try { return require('../src/shared/feedback.ts') } catch { return {} } })()),
  // M872 (FB1). The crash records a report is drafted from.
  ...((() => { try { return require('../src/main/crash-report.ts') } catch { return {} } })()),
  ...((() => { try { return require('../src/main/last-exit.ts') } catch { return {} } })()),
  // M876 (FB7). The usage summary a feedback draft can carry, and the log's arithmetic.
  ...((() => { try { return require('../src/main/usage-summary.ts') } catch { return {} } })()),
  ...((() => { try { return require('../src/shared/event-log.ts') } catch { return {} } })()),
  // M874 (FB3). The diagnostics export's preview and its write.
  ...((() => { try { return require('../src/main/diagnostics-export.ts') } catch { return {} } })()),
  // M253. The pack file: a discipline's library objects, read before added.
  ...((() => { try { return require('../src/shared/pack.ts') } catch { return {} } })()),
  // M255. The sample dev-relations pack, built from its one source.
  ...((() => { try { return require('../src/shared/devrel-pack.ts') } catch { return {} } })())
}
