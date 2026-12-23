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
| What the agents ran | the transcripts main wrote, for every panel in the handover |
| The change | git, and it must be the one the reader read |
| The checks | runs main started, on this content, since the app opened |
| Who is in the folder | the live agents and the record of who ever was |

The window's receipt can only stop a merge. It cannot start one.

**What it takes the window's word for:** the room, its rule and the handover. They are in the layout, and the window saves it.
So "tried" and "read" are as good as the window that recorded them. It gives the window no new power: Accept merges at its word
too.

## Decisions worth knowing

- **"Not recorded" is asked about.** A terminal, a closed conversation, a sealed line that will not open, a helper agent, an edit
  nobody was seen making, a line a crash cut off, a call that sent a title in place of its command: under *Ask if risky* each of these is yours. *Go ahead* lands it and writes `unknown` down.
- **Only Claude Code's record counts as whole.** The parsers for the other agents leave out calls they have no row for, a helper
  or a file change among them. So under *Ask if risky* work one of those touched is yours.
- **The room's own agents may be in the lane.** Three of them worked there. Anybody else still stops it, as for a written rule.
- **A merge commit in the lane is allowed.** For a written rule it is not, because its paths cannot be listed. A room's rule
  names no paths, and merging your branch into the lane is how the second of two pieces gets checked against the first.
- **Of two pieces accepted at once one lands.** The other is told so (`behind`) and has to be brought up to date and go round again.
- **A reason that stays becomes a block.** The room does not ask you about work its rule answers for, so a refusal would be
  silence. After 5 minutes, or 20 when the branch is behind or a check is running, it is recorded as `blocked`, and that waits for you. That covers
  what could not be asked too: rules switched off, a rules file that will not open, no folder, changes or checks not read.
  Risky work is not blocked: it is marked `yours`, and the room has to show it to you.
- **A new file that came and went in the lane's commits stops it.** It is not in the change anybody read, and it lands in history.
  Going round again does not clear it: rewrite the lane's history, or accept it yourself. A file renamed with nothing else changed in it, and an edit to a file
  your branch has that was put back, do not count.
- **The app's own commit is not an edit.** When it commits a new file and the merge is then refused, git counts the change
  differently though no byte moved. The app remembers its own commit, for as long as it is open.
- **The switch on the rules page stops this too,** and so does a rules file that cannot be read.
- **The rule stays in the app's own layout.** M960 keeps written rules out of layouts because a layout can arrive from
  somebody else. A room that does is set to *Ask me* and to not looked over by `importRoom`, and main refuses both.

## For other lanes

`useRoomWaiting(itemId)` in `renderer/rules/ask-room.ts` says why a room's rule has not taken a piece. `behind: true` means only
the builder can help: merge the main branch into the lane, report `changed`, and it is tried and read again. `yours: true` means
the room leaves it to the person and no block will follow, so the room has to show it. Take it from here and do not judge it
again: main counts more as "not recorded" than the window can see.

## What it does not do

- A push, or a pull request.
- Land a new program, a link or a nested repository. Those are yours whatever the rule.
- Look at the plan's order. A piece that names another it comes after lands when it is ready: the order is about who starts,
  and the check on both together is what the branch rule above is for.
- Write down a merge of a piece you had already dropped. The room's record takes nothing after `dropped`.
- Notice a line that came and went inside a file that stayed. Only whole new files are looked for, and such a line is in the
  history that lands.
- Credit the rule for a merge when, in the moment between the merge and its record, the piece was blocked or changed. The room
  then has it as merged outside. The app's own list of what rules did still names the rule.
- Notice a builder that weakened the check it is judged by. The reader is the one who can see that.
- Notice an agent started from inside a script. One started from a shell by name (`codex exec`, `claude -p`, `npx`, `timeout`,
  `xargs`) makes the work "not recorded"; a script that starts one is a command like any other.
- Prove how Codex reports a helper agent. The event's name has not been checked against a real session.
- Check that the branch your repository has checked out is the one you meant. It lands where Accept would.

Checks: `verify-one-proof-rule.cjs` (real repositories), `verify-one-proof.cjs`.
