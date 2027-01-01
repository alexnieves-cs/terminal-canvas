# M1211: every file of a change, as it stood at every step it was made in

`main/replay-git.ts` reads what git has, `renderer/one/proof/history.ts` plays the recorded edits between that. The slider on the proof is drawn from it (M1212).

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
- **The edits before a hole are in doubt.** A formatter that ran on save changed the file after the first edit, and nothing says when.
  Those stops still show what the edits make of it, and `h.doubt(path, order)` has the page say that it may have looked different.
- **A hunk goes to the line it names, by whole lines.** Looked for as text, `-out` was found inside `timeout`.
- **Open work ends on its folder, not on its last commit.** What somebody did by hand and nobody committed is a hole found "in the folder as
  it is". Nothing is said of a file written after the conversations were read, not
  even that it is as it was: they do not have it yet.
- **Git says nothing about a file it was told not to keep** (`apart`): not that it is gone, and not that it changed.
- **Only a repository the app works in is read.** The page names the lane, so its repository has to be one of the app's own.
- **A commit's time is a whole second.** An edit typed in that same second may be from before or after it, and the content decides.
- **The other branch being brought in is not a hole.** It moves what the change is counted from. A line that neither side has is one, and
  so is a line that stands more often, or in another order, than the two account for.
- **What git does when it brings the other branch in is no hole either:** both sides of a clash written down with marks around them, and the
  work carried over to a file that the other branch gave another name.
- **A hole names nobody as having done it.** A commit shows what came at any time since the one before it, and the work changes hands in
  between. Where an edit is recorded without its text (codex sends only the names), the hole says that, and not that somebody else did it.
- **A file being written at this moment is not a hole** (`writingNow`): the edit is asked for and has no answer yet.
- **The folder is read as git would commit it.** Windows line ends that git puts there itself are no change, and a folder that a link took
  the place of shows nothing from where the link leads. In a heap of more than 2,000 new files, only the ones somebody is known to have
  written are listed, with the number of the others.
- **A squashed landing has its end and not the way there.** It says so (`squashed`).
- **Nothing in here is scrubbed,** because half a scrubbed file matches no edit. Whoever shows any of it puts it through `safe`.
- **One git process for all the content.** `cat-file --batch` reads the names from its input, which is why `GitRunOptions` has `input`.

## What it does not do

- Files over 1 MB, pictures and links say what they are and are not shown.
- Show a file that a command changed and changed back between two commits. Neither record has it, so nothing can say it happened. The first
  stop says that between two hand-overs a file is shown as the recorded edits make it.
- Tell main's own files from the work's in a lane that was rebased by hand, until its next hand-over names the new place it is counted from.
- Follow an edit made through a linked folder to the file it is.
- Show what was changed in the merge that landed it: it ends on the work, and not on the merge.
- Tell a lane of several commits that somebody moved main onto by hand from one that was squashed. The app's own landing is a merge.
- Read a file kept with Git LFS, or another filter, as git would commit it: until it is committed it looks changed by hand.
- Work that was not committed when main came in under it, in a file main changed too, shows one hole at the end and ends right. The app
  commits before it takes main in, so this only comes from doing it by hand.
- Say who changed a file by hand. It says that the record does not have it.

Check: `verify-one-replay-history.cjs` makes real changes in real repositories and ends each on exactly what git has. Five thousand
edits open in about a tenth of a second.
