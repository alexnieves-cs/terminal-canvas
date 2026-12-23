# M1111: a person stops, hands over and sends back work in a room, and work that falls behind is brought up to date

The runner (M1110) moves work on by itself. This is what a person can do about it, and what the app does when the
branch the work goes into moves while agents are on it.

## What a person can do

`src/renderer/one/room/acts.ts`. Each answers null when it was done, or the sentence that says why not.

- **Stop everybody.** `Room.stopped` holds the time. It is written down before any turn is ended, so a turn that ends
  a moment later starts nothing. While it is set nothing starts, moves on, is answered or is accepted by the rule. It
  is kept in the layout, and a mark that cannot be read counts as stopped.
- **Go on.** Whoever had work is given it again, on your word: a message is what starts the turn that was cut short.
- **Give it to somebody else.** The one who had it stops first, so two agents never write in one folder. Those who may
  not have it are listed with the reason: whoever built it cannot check it.
- **Send it back**, with your words, which the builder gets as yours and not as a quote.
- **Drop it.**

## Work that falls behind

M1140 lands work only when what was checked is what would land. When it says a lane is behind, the runner has main
bring the other branch into it (`lane:update`, `createLaneUpdater` in `src/main/lane-merge.ts`) and records `updated`.
The app does it because a room's agents are denied `git merge`.

- Nothing clashed: it goes back to the same breaker and the same reader. Nobody wrote anything, so nobody loses a side.
- Both changed the same lines: git's two versions are committed on the lane's own branch between their marks, and the
  builder is told which files to settle. An ordinary commit ends it.
- The repository will not have that commit, or something else is in the way: the lane is put back as it was and the
  room says why.

The commit brought in is the change's new `base`. Counted from the old one, the work would hold everything that
landed since, and nobody could read it.

## Decided here

- **A commit with marks in it stays in the lane's history** when a clash had to be settled. The other way is a merge
  left half done, which every later step of the runner would have to know about.
- **What main leaves to you waits for you.** Main counts more as "not recorded" than the window can see, so `roomFacts`
  takes its word (`roomWaitingOf`), and the card carries its reason.

## Not done

- It is brought up to date only when a rule would land it. When the room asks you, your own Accept merges as before.
- A person cannot take an agent's keyboard yet; that comes with the screens (M1120).
- Only the open workspace moves on, and only while the switch is on.

Checks: `verify:one-room-runner` (`stop.1`, `behind.1` to `.3`) over real repositories, `verify:one-room-acts`, and
`verify:rooms`.
