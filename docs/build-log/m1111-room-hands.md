# M1111: a person stops, hands over and sends back work in a room, and work that falls behind is brought up to date

The runner (M1110) moves work on by itself. This is what a person can do about it, and what the app does when the
branch the work goes into moves while agents are on it.

## What a person can do

`src/renderer/one/room/acts.ts`. Each answers null when it was done, or the sentence that says why not.

- **Stop everybody.** `Room.stopped` holds the time. It is written down before any turn is ended, so a turn that ends
  a moment later starts nothing. While it is set nothing starts, moves on, is answered or is accepted by the rule. It
  is kept in the layout, and a mark that cannot be read counts as stopped.
  Everybody means Codex and Copilot too, which have no way to be asked and are ended, an agent that is only starting,
  which the runner stops the moment it has started, and one with a message waiting. `still.ts` waits until each has
  really ended. One that will not is named, still shows as working, and can be stopped again.
- **Go on.** Whoever had work is given it again, on your word: a message is what starts the turn that was cut short.
- **Give it to somebody else.** Every conversation in the work's folder stops first, so two agents
  never write in one folder. By folder and not by seat: an agent that went quiet may have been given other work since. A refusal is given before anybody is stopped. Those who may
  not have it are listed with the reason: whoever built it cannot check it.
- **Send it back**, with your words, which the builder gets as yours and not as a quote.
- **Drop it.**
- **Try again**, on finished work that could not land. Finished work is nobody's, so there is no agent to give it to:
  the block is taken back and the app tries its own step again.

## What agents are told

`room.memory` goes with every order but the first, which the canvas's own verb sends with the task alone: your notes as yours, everybody else's quoted. The one who reads cold gets only
yours, because the lead writes down what went wrong before.

## Work that falls behind

M1140 lands work only when what was checked is what would land. When it says a lane is behind, the runner has main
bring the other branch into it (`lane:update`, `createLaneUpdater` in `src/main/lane-merge.ts`) and records `updated`.
The app does it because a room's agents are denied `git merge`.

- Nothing clashed: it goes back to the same breaker and the same reader. Nobody wrote anything, so nobody loses a side.
- Both changed the same lines: git's two versions are committed on the lane's own branch between their marks, and the
  builder is told which files to settle. An ordinary commit ends it, and so does keeping its own version.
- The repository will not have that commit, or something else is in the way, such as a file git ignores where one comes
  in: the lane is as it was and the room says why.
- The other branch already does all of it: the room says so, and nobody checks an empty change.

The commit brought in is the change's new `base`. Counted from the old one, the work would hold everything that
landed since, and nobody could read it.

## Decided here

- **A commit with marks in it stays in the lane's history** when a clash had to be settled. The other way is a merge
  left half done, which every later step of the runner would have to know about.
- **What main leaves to you waits for you.** Main counts more as "not recorded" than the window can see, so `roomFacts`
  takes its word (`roomWaitingOf`), and the card carries its reason.

## Not done

- It is brought up to date only when a rule would land it. When the room asks you, your own Accept merges as before.
- If the app closes in the instant between that merge and its record, the merge is found again and recorded, but not
  which files clashed: it then goes to the breaker first, who is told that a mark left in a file is a fault.
- A terminal you have taken over is left alone. A chat agent follows with M1122.
- Only the open workspace moves on, and only while the switch is on.

Checks: `verify:one-room-runner` (`stop.*`, `give.1`, `notes.1`, `behind.*`) over real repositories, `verify:one-room-acts`, and
`verify:rooms`.

## The last look

- Handing a piece over looks at it again after the wait. If it was finished and passed on meanwhile, the hand-over is refused, so two agents are never in one folder. If the app cannot list the folders, it refuses too.
- The other branch is merged in a checkout of its own, with the repository's hooks (copied there when git ignores them, as with Husky), and the lane goes on to the result in one step. Merging in the lane needed a way back when a hook refused, and every way back could lose a file saved meanwhile: git's abort, a hard reset, and putting the paths back one by one. Now a refusal leaves the lane alone, and git itself refuses to write over a saved or an ignored file. A hook that needs files git ignores, such as `node_modules`, does not find them there and says no: bring the branch in yourself in the lane, and the room goes on from it.
- A clash is not handed on while git's marks are still in the files, whatever the agent says.
- Work sent back after the other branch had already done all of it is counted from the new base.
- Sent back and nothing done is no fix, even when the main folder is on another branch by then.
- The merge is then compared with what git alone makes of the two sides. A hook may tidy a file. One that put back an
  old version of it, because it works on another folder than the one it was called in, is refused and the file named. So is
  a formatter that takes back spacing that was all the other branch changed there. Merging by hand is offered.
- Which files clashed is asked of git, for every merge on the lane's branch, and not read out of a difference. So it holds
  after the app closed in between, for a merge you made by hand, and for a file git calls binary.
- A merge you began there and did not finish is never committed for you.
- Known: a file that already had lines like git's marks before the merge, or one that one side changed and the other
  removed, is only seen by the agent that checks the work. The same goes for a clashed file that was then renamed with
  its marks, for a rebase made by hand with the marks left in, and for a file where only the middle line, `=======`, is left.
