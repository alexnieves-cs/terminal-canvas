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
| `old-tmux` | tmux 2.6 is first on PATH | **held** |
| `locale` | `LANG`, `LC_ALL` and `LC_CTYPE` are `C` | **held** |
| `readonly-home` | HOME and the data folder in it are read-only | **held** (skipped when run as root) |
| `full-disk` | the data folder is on a volume with no space left | **held** (an `hdiutil` image on macOS, a tmpfs as root on Linux; skipped otherwise) |
| `no-network` | the agent cannot reach its API; walked to its first turn | **held** |
| `large-repo` | the repository holds 100,000 files; walked to the diff | passes in the Linux container (reply and diff 5.6 s after Start task); **held** on the Mac runner |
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

## Measured

Locally on the Linux cloud container (Xvfb, the built app): the whole suite runs in about 4 minutes;
`large-repo` reply-to-diff 5,570 ms. The nightly Mac runner is the figure that counts: there
`large-repo` gave no reply in eight minutes (finding 6).
