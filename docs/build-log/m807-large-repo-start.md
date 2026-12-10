# M807: a large repository says so before the task starts

RL3's hostile suite found it (finding 6 in [m862](m862-hostile-setups.md)): on the Mac runner a
task in a 100,000-file repository gave no reply in eight minutes. The task's own worktree checks
out every tracked file before the agent starts, git was at 62% after eight minutes, and its
`Updating files` lines were the only word on screen. The Linux container does the same tree in
about 3 s.

## Measured first

`.github/workflows/worktree-timing.yml` (dispatch only, one macOS runner, no app build) makes
the suite's fixture tree (100,000 files in 1,000 folders, one commit) and times
`git worktree add` alone. Run 48519434232, git 2.56.1, macOS 26.7.2:

| `git worktree add` | tree in `$TMPDIR` (as the suite) | tree in `$HOME` |
|---|---|---|
| default | 59.6 s | 61.1 s |
| `-c checkout.workers=0` (one worker per core) | 34.6 s | 45.6 s |
| `-c checkout.workers=8` | 26.8 s | 36.0 s |
| `-c core.preloadIndex=false` | 16.9 s | 47.0 s |

Making the tree itself took 141 s and 101 s. `GIT_TRACE2_PERF` on a further default run put
16.77 s of its 16.85 s in `unpack_trees`, that is writing the files; reading and writing the
index cost nothing to speak of.

What that says:

- **Parallel checkout does not bring it to seconds.** At best it took a third to a half off,
  and the runs are confounded by order (each folder's first run is the cold one; the last
  run in `$TMPDIR` was the fastest whatever its flag). So the flag is not the fix, and
  `buildWorktreeAddArgs` is unchanged.
- **git alone is slow on that disk**: 17 to 61 s for one copy of the tree, against about 3 s on
  Linux. That is the runner's APFS volume, not the app.
- **The app's path was about eight times slower again** (no reply in eight minutes). Not found:
  the candidates are the app's own load on the same disk (the file watchers, the other
  terminals the walk opened) and CPU contention on a three-core runner. Left open; the
  dispatch-only workflow re-measures git alone after a git or macOS change.

## So the person is told, before Start

The plan's third option. `setup:preflight`, which the start sheet already calls for every
chosen repository, now also answers `files`: the count of `git ls-files -z`, which reads only
the index (well under a second for 100,000 files) and is counted as it streams, so a huge index
needs no buffer. Any failure, or ten seconds, is null, and null says nothing: the count decides
whether a sentence shows, never whether a task may start.

From `LARGE_REPO_FILES` (20,000) up, the sheet says, outside the folded options so it is read
before Start:

> This repository tracks about 100,000 files. The task's own copy is written before the agent
> starts, which can take several minutes on a Mac.

with **Work in the folder itself** beside it. That closes the sheet and opens New panel in the
repository, where an agent works in the checkout (the panel sheet's worktree box starts
unticked). It is offered on the typed door only, like the sheet's other switch to New panel: a
start from a card is about that card, and a raw panel would drop it.

Not done, on purpose: a sparse or no-checkout worktree. Agents need the files they read, and a
sparse cone would have to be guessed before the agent says what it needs.

## Checks

- `verify:review m807.size.1`: real git, a real index, an untracked file beside seven tracked
  ones. The preflight answers 7 with and without a saved setup; a path in no repository, a
  folder git refuses and an absent probe answer null. Watched red with the count dropped from
  the no-setup answer.
- `verify:review m807.size.2`: the sentence's threshold, its rounding, and silence for an
  unknown count.
- `verify:hostile large-repo` is off `HELD` on macOS. On every machine it now requires the
  sheet's sentence after the folder is picked and before Start; off a Mac it still walks to the
  diff (2.8 s in the Linux container), and on a Mac the reply and diff times are only measured.
