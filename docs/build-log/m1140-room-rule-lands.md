# M1140: a room's rule lands finished work by itself

A room set to *Ask if risky* or *Go ahead* now merges work that was built, tried and read, with nobody pressing anything.
Behind `labs.oneZoom`, which main checks for itself. With it off, nothing asks and nothing answers.

## How it goes

1. `one/proof/rule-accept.tsx`, always mounted, asks main about each piece at its last step: when its receipt changes, when
   the window comes back to the front, and once a minute.
2. Main (`main/accept-rules.ts`) judges it through the same way in as a written rule: one at a time, a plan, a commit of
   exactly the change that was judged, everything asked again inside the merge queue, a record before the merge.
3. The merge is written into the room as `accepted` by the rule, with the rule and the risk as they stood.

## What main reads for itself

| Fact | From |
|---|---|
| The room, its rule, where the work is | the layout main saved |
| What the agents ran | the transcripts main wrote, for every panel in the handover |
| The change | git, and it must be the one the reader read |
| The checks | runs main started, on this content, since the app opened |
| Who is in the folder | the live agents and the record of who ever was |

The window's receipt can only stop a merge. It cannot start one.

## Decisions worth knowing

- **"Not recorded" is asked about.** A terminal, a closed conversation, a sealed line that will not open, a helper agent, an edit
  nobody was seen making: under *Ask if risky* each of these is yours. *Go ahead* lands it and writes `unknown` down.
- **The room's own agents may be in the lane.** Three of them worked there. Anybody else still stops it, as for a written rule.
- **A merge commit in the lane is allowed.** For a written rule it is not, because its paths cannot be listed. A room's rule
  names no paths, and merging your branch into the lane is how the second of two pieces gets checked against the first.
- **Of two pieces accepted at once one lands.** The other is told so (`behind`) and has to be brought up to date and go round again.
- **A reason that stays becomes a block.** The room does not ask you about work its rule answers for, so a refusal would be
  silence. After 5 minutes, or 20 when the branch is behind, it is recorded as `blocked`, and that waits for you.
- **The switch on the rules page stops this too,** and so does a rules file that cannot be read.
- **The rule stays in the app's own layout.** M960 keeps written rules out of layouts because a layout can arrive from
  somebody else. A room that does is set to *Ask me* and to not looked over by `importRoom`, and main refuses both.

## For other lanes

`useRoomWaiting(itemId)` in `renderer/rules/ask-room.ts` says why a room's rule has not taken a piece. `behind: true` means only
the builder can help: merge the main branch into the lane, report `changed`, and it is tried and read again.

## What it does not do

- A push, or a pull request.
- Land a new program, a link or a nested repository. Those are yours whatever the rule.
- Check that the branch your repository has checked out is the one you meant. It lands where Accept would.

Checks: `verify-one-proof-rule.cjs` (real repositories), `verify-one-proof.cjs`.
