# The lead's place, 2026-12-24 04:08Z

Alex paused the project at 04:06Z. Nothing starts or merges until Alex says to resume.

## First, on resuming

1. **#342 (M1400), branch `claude/project-thread-fslmh0`.** The code is finished and its plain suites pass (redact-cut,
   one-redact, feed, verbs, proof, usage, mcp, meta, eight-line, typecheck), with `dev` merged in at ba444447. What is left:
   both reviewers look at the head once more. At 25b7b8b9 the breaker said "nothing blocks #342" and asked for two slow
   patterns and the path rule to be fixed. The cold reader said "not yet, but close": the path rule, the last row over a
   footer, and part of a row beside other rows. 5116a2e0 answers all of it, and nobody has checked that commit. Then write
   the description again (it is out of date and its review lines still say pending), and merge into `dev`.
2. **M1401: the places that cut a text before they scrub it.** Move each to `redactCut` or `redactClip`. Tell the lane that
   owns the file. Scrub before adding "…". First the two that save to disk and the two handoffs:
   - saved: `src/renderer/orchestration/orch-record.ts:163`, `src/shared/decision-audit.ts:42`
   - handoffs: `src/shared/backend-fit.ts:342`, `useHandoff.ts:217`
   - a key split over two chunks or lines, so join first: `SessionDetail.tsx:39,47`, `ReceiptView.tsx:235`, `OrchWorkbench.tsx:995`
   - then `chat-model.ts:418`, `node-run.ts:62`, `check-output.ts:98,107`, `wire-sources.ts:67,83`, `orch-view-hooks.ts:160`,
     `executor.ts:243`, `OrchWorkbench.tsx:430,433`, `browser-page.ts:22,34,40,87`, `browser-read.ts:35,59`, `broker.ts:265`,
     `ReturnBriefing.tsx:81`, `watch-trigger.ts:40`
   - never scrubbed at all: `lesson-proof-runner.ts:209`, `task-queue.ts:247`. `Authorization: Basic` has no rule.
3. **A full Mac run on `dev`.** The last one that finished was green (51498898194 at 4ce8c9cb). 51505701016 at 8e19b3b2 was
   stopped by the pause.
4. **Open pull requests of the lanes at the pause:** #338 YV, #341 YB, #343 YD, #344 YG, #345 YO, #348 YL, #349 YP. Tell YA when #343
   and #344 are on `dev`: it has one last pull request that waits for them.
5. **Build the practice page again** once those have merged.

## After that

Finish wave 2 with full Mac runs and live runs, turn `labs.oneZoom` on near its end, then wave 3. Anything to `main`, and the
8.0.0 release, needs Alex's own yes. The phone's Accept, Allow and Send back with words wait for the wave 3 review.
