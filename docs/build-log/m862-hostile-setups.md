# M862: the first run on a badly set-up machine (RL3)

The user-ready run's lane RL, item RL3. `verify:first-run:walk` (M830) walks the first run on a clean,
well-kept machine. People's machines are not that. `verify:hostile` launches the real built app once
per hostile setup, on a clean profile with the fake Claude Code from M830, and asks one question of
each: does the person end up reading a sentence that names the fix, or a blank window?

## The suite (Electron tier, nightly in `verify-full.yml`)

`scripts/verify-hostile.cjs`, one case per setup, each printing a MEASURE line with what the person
was told:

| Case | The setup | Today |
|---|---|---|
| `slow-shell` | the login shell takes 9 s to answer (the probe gives up at 5) | passes: the agents step says to move PATH edits into `~/.zprofile`, then Try again |
| `no-git` | git is not on PATH; walked as far as Start task | passes: "git was not found on this machine … install git, or Ask without a folder" |
| `no-tmux` | tmux is not on PATH | passes: "Install tmux (for example, brew install tmux), then relaunch." |
| `old-tmux` | tmux 2.6 is first on PATH | passes since the fix below: "Your tmux is 2.6, older than the 3.0 this app needs …" |
| `locale` | `LANG`, `LC_ALL` and `LC_CTYPE` are `C` | passes since the fix below: the setup block names `LANG=en_US.UTF-8` in `~/.zprofile` |
| `readonly-home` | HOME and the data folder in it are read-only | stops at boot, and since the fix below the box names the permission to give (skipped when run as root) |
| `full-disk` | the data folder is on a volume with no space left | on Linux it stops at boot and the box says the disk is full; on a Mac the app OPENS, and since the second fix below the launcher says the disk is full (an `hdiutil` image on macOS, a tmpfs as root on Linux; skipped otherwise) |
| `no-network` | the agent cannot reach its API; walked to its first turn | passes since the fix below: the status line names the connection, with the agent's own words |
| `large-repo` | the repository holds 100,000 files; walked to the diff | passes in the Linux container (reply and diff 5.6 s after Start task); on the Mac runner the copy takes minutes, said on the start sheet since M807 |
| `odd-paths` | the repository is at `My Projects/Café Ünïcode app`; walked to the diff | passes |

The walk's parts (the clean machine, the env, the folder dialog's answer through main's inspector, the
walker that counts steps and waits) moved to `scripts/lib/first-run-walk.cjs`, so the FR1 walk and this
suite walk one path. The fake CLI gained `TC_FAKE_OFFLINE=1`: the turn ends in the result a real CLI
prints when it cannot reach its API (`API Error: Connection error.`, `is_error: true`).

Two plain-tier checks run on every pull request, in `verify:first-run`: `hostile-fixture.1` (the fake's
offline turn) and `hostile-fixture.2` (the suite is in the Electron tier, and every held case is a case
it runs). `.2` was watched red before the npm key existed.

**HELD.** A case the app fails today is listed in the suite's `HELD` with what it does instead, and
reports HELD rather than red: finding these is the job, and app fixes wait for the launch freeze to
lift. A held case that starts passing is RED, so the list cannot outlive the bug. Take the case off
`HELD` in the change that fixes it.

## Found, and held (the launch freeze holds app changes until 15 Dec)

1. **Old tmux reads as missing tmux.** With tmux 2.6 first on PATH the notice says to install tmux.
   Main's log knows better ("tmux 2.6 is older than the required 3.0"), but the person is told the
   wrong thing and would reinstall what they have. Fix: carry the version reason to the notice and say
   "your tmux is 2.6; 3.0 or newer is needed (brew upgrade tmux)".
2. **A non-UTF-8 locale is never mentioned.** With `LANG=C` the agents run under it and accented
   output and paths are at risk, and nothing on screen says so. Fix: a setup-card line when the login
   shell's locale is not UTF-8, naming `export LANG=en_US.UTF-8` in `~/.zprofile`.
3. **A read-only data folder stops the app at boot.** `EACCES: permission denied, mkdir
   '<userData>/tmux-exits'` is a boot failure, and the error box says the app "could not start" with
   details in `crash-log.jsonl`, which cannot be written either. Fix: name the folder and the
   permission in the box.
4. **A full disk stops the app at boot.** `ENOSPC` is the same boot failure with the same box. Fix:
   say the disk is full and how much the app needs.
5. **No network is silent.** The fake agent's `API Error: Connection error.` result is not shown;
   the task sits idle and nothing is said. Fix: show a turn's error result as the task's blocker, with
   "check your connection, then Retry".

6. **A large repository takes minutes to start a task on a Mac.** Found on the Mac runner after
   this suite merged: the task's worktree checks out all 100,000 files before the agent starts, and
   git was at 48% after two minutes and 62% after eight, with its `Updating files` lines as the only
   word on screen. The Linux container checks the same tree out in seconds. The cause is not found
   yet; worth ruling out first is how the sheet takes git's progress output, which it shows as one
   growing line. Fix candidates: a sparse or no-checkout worktree, or say how long it will take and
   offer to work in the folder itself. Held on macOS only (`HELD` adds it when `process.platform`
   is `darwin`).

Found by the FR1 walk (M830), recorded there: the setup card says "version unknown" for every CLI it
finds, and step 4 shows the raw id `start-work`.

## Fixed after the launch (one draft pull request, held until after 15 Dec)

Each fix was written with its check watched red first, and the case came off `HELD` in the same
commit. The plain-tier halves run on every pull request in `verify:first-run` (`rl3.*`).

1. **Old tmux.** `tmuxNoticeText` (`canvas/hints.ts`) reads main's reason; "tmux X is older than the
   required 3.0" becomes "Your tmux is X, older than the 3.0 this app needs … brew upgrade tmux".
   Check `rl3.tmux.1`.
2. **Locale.** The env report carries `locale` as a WORD (`utf8`, `other`, `unset`; never the value),
   read as POSIX does (`LC_ALL`, then `LC_CTYPE`, then `LANG`); `other` adds a line to the setup block
   naming `LANG=en_US.UTF-8` in `~/.zprofile`. `unset` says nothing: a GUI app's login shell on a Mac
   often has no `LANG`, and that is not a fault. Check `rl3.locale.1`.
3. and 4. **Read-only data folder, full disk.** Still a boot failure (there is no data folder to run
   on), but `bootFixSentence` (`main/crash-guard.ts`) leads the fatal box with the fix, chosen from the
   node error code alone (`EACCES`/`EPERM`/`EROFS`, `ENOSPC`) so no path reaches a box people
   screenshot. The same sentence goes to stdout as `[crash] fix:`, which is what the suite reads.
   Check `rl3.boot.1`.
5. **No network.** Two faults. The composer's status line never said a turn had failed; it now has a
   `failed` state worded by `turnFailedSentence` (a reach failure names the connection, proxy or VPN;
   anything else is quoted). And `seedChat` dropped `lastTurn`: the fake agent's failed first turn
   ended before `agent:create` answered, and the seed erased it, so even the "Stopped, last turn
   failed" word never showed. Check `rl3.net.1`.
7. **Full disk, on a Mac (found after the fixes merged).** The first full Mac run with the boot fix in
   it (verify-full 48507052927) read `told: null` for `full-disk`: no boot failure, a window, and
   nothing on it for 10 s. So it was a real miss, not the harness's timing. On the runner's 8 MB
   HFS+ image the app's first writes did not stop the boot (they fit, or failed where nothing reads
   the error), so the boot box never showed, and every later save would have been lost without a
   word. Linux's tmpfs throws `ENOSPC` at boot, which is why the container passed. The env report
   now carries `disk` as a word (`ok`, `full`; never a size or a path), read with `statfs` on the
   data folder on every report, so Check again sees freed space. `full` is under 20 MB free
   (`DATA_DISK_FLOOR`). It adds the boot box's own sentence to the launcher's status block
   (`data-launcher-disk`). Check `rl3.disk.1` (watched red with the statfs read taken out).

**6, the 100,000-file repository on a Mac: said, not sped up, in [M807](m807-large-repo-start.md).** Measured on a Mac runner, `git worktree add` alone took 17 to 61 s, all in writing the files, and parallel checkout did not bring it to seconds; so the start sheet counts the tracked files and, from 20,000, says the copy takes minutes, with Work in the folder itself beside it. The case is off HELD. The options as first written down: The cause is
still not measured; the Linux container checks the same tree out in about 3 s. In the order to try:

- **Measure first, on the Mac runner**: `git worktree add` alone on the fixture tree, timed, with
  and without `-c checkout.workers=0` (parallel checkout, git 2.32+). If parallel checkout brings it
  to seconds, that one flag in `buildWorktreeAddArgs` is the whole fix, and the case comes off HELD.
- **If git itself is slow there**, the runner's disk is the likely cause (a hosted runner's APFS
  volume, Spotlight indexing a fresh tree). Then the fix is what the person is told, not the speed:
  count the tracked files first (`git ls-files | wc -l` is fast) and, past a threshold, say "this
  repository has N files; its own copy will take a while" on the sheet, with "Work in the folder
  itself" as the other button (the no-worktree path the sheet already has for Ask).
- **A sparse or no-checkout worktree** is the last resort: agents need the files they read, and a
  sparse cone has to be guessed before the agent says what it needs.

## Measured

Locally on the Linux cloud container (Xvfb, the built app): the whole suite runs in about 4 minutes;
`large-repo` reply-to-diff 5,570 ms. The nightly Mac runner is the figure that counts: there
`large-repo` gave no reply in eight minutes (finding 6).
