# YR: Replay (M1210–M1219)

Drag the slider on a proof and watch the change being made: each file as it stood, who had it, what broke, what fixed it.

**First pull request, in your first hours: `decide`, one door for deciding from outside the window.** The menu bar (YV) and the phone (YP) both need it: list what waits, get a short
proof, accept, send back with a sentence, allow or deny. A person's Accept lives in the window today (`decisions/useDecisionAccept.ts`), and `accept-rules.ts` handles only a room's rule. So main asks and the
window answers, the way `board:add` does. The window checks the exact change again and refuses one that moved. No window, no answer, said plainly. Files: `src/main/decide*.ts`, `src/shared/decide*.ts`.

**Then the history, with no screen.** From what is recorded already (`steps.ts`, `@shared/replay`, the transcripts, the
handover's exact change at each step), work out every file at every step. A check rebuilds a real change step by step and ends on
exactly the content git has.

**Done when**
- The slider goes from an empty change to the accepted one. At each stop: the files as they were, what was added since the last stop, who did
  it and which step of build, break, fix, read it was.
- It plays by itself at a pace you can follow, pauses, and steps with the arrow keys. With Reduce Motion it steps.
- A break is the high point: the failing check is shown where it happened, and the fix that answered it.
- **It never makes a step up.** Where the record has a hole (a person's own edit, a file changed by a command) it says so and shows the next thing
  that is known.
- It works on work accepted last week, after the lane's folder is gone.
- A long history (thousands of edits) opens in under a second and drags without a stutter.
- The proof itself reads well at a glance: what was asked, what changed, why it can be trusted, and one clear Accept.

**Watch for**
- Everything shown passes the same scrub the receipt has. A secret that was in a file for one step is still a secret.
- `Walk.tsx` already walks the steps. Build on it; do not make a second player.
- YD makes the short, medium and full form of a diff. Use its part when it lands, and tell YD what you need from it early.
