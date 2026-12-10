# M866: the flaky full-verify checks wait for what they measure

**Why.** The held drafts of the user-ready run each need a green `verify-full` (the Electron
tier on the Mac runner) before they merge after the launch. The same few checks failed once and
passed on a re-run, so a red run said nothing about the branch. Each was traced to its cause from
the run logs; none is fixed by a longer sleep, and none is skipped or quarantined.

This milestone changes test code only. The two failures whose cause is in the app are M867.

| Check | Seen red | Cause | Now |
|---|---|---|---|
| `verify:panels:product task.show.1` | 6.4.0 run 48391514670; 48475482069 attempt 2 | The camera's NUMBER landed before the paint did: the viewport read the target scale 0.41 in both red runs (the same figures as every green one), yet the card read `partial` and the member at y 1600 `outside`, though at that scale both sit inside the window. | The framing is read only once the world layer's computed transform IS the landed viewport and two reads a frame apart agree, each read forcing a frame (`wc.invalidate`), since the hidden CI window makes none of its own. A framing that settles wrong still fails; one that never settles reports the world layer it saw. |
| `verify:panels:product workflow.lib.1` | 48475482069 attempt 1 | The drawer narrows the flow and WorkflowFlow's ResizeObserver refits it. `blocksSettled` saw three equal reads all BEFORE that refit: n1 was still 316 px wide (168 after a refit), so the drop point fell past the narrowed flow and nothing was added. | The flow's own camera (`.react-flow__viewport`'s transform) is read before the drawer opens, and the check waits for it to move before waiting for the blocks to hold. `refit` is in the detail. |
| `verify:panels:product onboarding.start.1` | 48475482069 attempt 1 | One flat 5 s covered a whole chain: the click, main spawning the runner, the runner reading the line, the reply streaming back. On the loaded runner Send was clicked and no runner had spawned yet when the 5 s ran out. | Each link is waited for in turn: the runner holding the typed line (20 s), then the reply on screen (10 s). The composer's state after Send is in the detail, so a click that never landed says so. |
| `verify:panels:agents composer.2` | 48476477380 attempt 1 | The chat's "holds still" was judged on a window that makes no frames: the camera's flight to the new chat is frame-driven, so it can pause between reads, two reads agree, and the flight resumes before the drop, which hit-tests against the camera of that moment (dropped `opened`, onto bare canvas). | Each read forces a frame and waits two, as `blocksSettled` does, and the camera itself must agree between reads, not only the panel's box. The centre used is in the detail. |

## The panels:product watchdog

`verify-full` runs with `TC_WATCHDOG_SCALE=2`, so the part's budget on the runner is 570 s and
`headroom.1` skips itself there, by design (a contended clock measures the machine, not the part).
The part's CI runs on 9 and 10 Dec took 240 s to 316 s: at most 55% of that budget. The 281.5 s
run was not near its watchdog. `WATCHDOG_MS` stays at 285000: `docs/verify-suites.md` re-pins a
part when `headroom.1` goes red on an unscaled run, and none has. The new waits cost nothing on a
run where the condition already holds.

## Proof

Three `verify-full` dispatches on the branch, run one after another (the workflow's concurrency
group cancels a second run on the same ref), links in the pull request.
