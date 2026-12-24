# M1211: every file of a change, as it stood at every step it was made in

`main/replay-git.ts` reads what git has, `renderer/one/proof/history.ts` plays the recorded edits between that. No screen uses it yet; the slider is the next one.

```ts
const git = await window.canvas.lane.history({ base, lane, merged, edited })   // the files at each commit, or { kind: 'gone', reason }
const h = historyOf(git, typed, (path) => underFolder(path, git.folders))
h.stood('src/pay.ts', order)   // { text }, { not: why } or null when there was no such file
h.base('src/pay.ts', order)    // what the change is counted from at that moment
h.holes                        // where the record does not say how a file changed
```

## Decisions worth knowing

- **Two records, and each knows what the other does not.** A room commits the work at every hand-over, so git has every file
  whole, and only there. The conversations have every edit, and never what a command or a person did. The commits are the fixed
  points, and the edits are played from each to the next.
- **Git has the last word.** Where the edits do not lead to what the next commit holds, that is a hole: the file is unknown from
  the edit that stopped fitting, the hole is named with its files, and the walk goes on from what git has. Nothing is guessed.
- **It works after the lane is gone.** The merge that accepted the work holds its commits, so they outlive the folder and the
  branch. The folder's name is then found by the edits: the one under which most of them are files of this change.
- **A commit's time is a whole second.** An edit typed in that same second may be from before or after it, and the content decides.
- **The other branch being brought in is not a hole.** It moves what the change is counted from.
- **A squashed landing has its end and not the way there.** It says so (`squashed`).
- **Nothing in here is scrubbed,** because half a scrubbed file matches no edit. Whoever shows any of it puts it through `safe`.
- **One git process for all the content.** `cat-file --batch` reads the names from its input, which is why `GitRunOptions` has `input`.

## What it does not do

- Files over 1 MB, pictures and links say what they are and are not shown.
- Say who changed a file by hand. It says that the record does not have it.

Check: `verify-one-replay-history.cjs` makes real changes in real repositories and ends each on exactly what git has. Five thousand
edits open in about a tenth of a second.
