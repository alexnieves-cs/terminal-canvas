# YR: replay

**Paused 2026-12-24 because Alex paused the project. Do nothing here until Alex says to resume.**
M1210 is on `dev` (#333). M1211, M1212 and M1213 are finished on `claude/project-thread-gorkie` and have no pull request yet. To pick up:
1. Merge the latest `dev` into the branch and build.
2. Two window suites failed at 7473c3e and nobody has checked whether plain `dev` fails them too: `verify-one-settings` (`one.settings.4`, the button's rect is all 0) and `verify-one-floor-page` (`one.gone.1` once, then a timeout at 55 s). Fix them if they are this lane's.
3. Run `npm run check`, `verify:rail`, `verify:eight:material`, `verify:proof`, `verify-one-decide` and the panels product part. The container alone fails `panels-split.2`, `verify:toolbox` 38 and skill.1c, and `verify:rd-l-f`.
4. Get two reviews of the final commit. Bram and Cleo both said "not yet" at 7473c3e. Their findings are fixed in d83deb2, which neither has seen. Left open on purpose: Tab order in low windows, a rebased lane before its next hand-over, edits through a symlinked folder, and a change made and undone by a command.
5. Open the pull request into `dev`, and merge it when green.

**Done**
- M1210: `state.decide`, the one door for accept, send back, allow and deny from outside the window (`main/decide.ts`, `one/proof/decide-door.tsx`). See its build log for how to use it.
- M1211: `lane.history` and `one/proof/history.ts`, every file of a change at every step, ending on exactly what git has.
- M1212: the slider and player on the proof (`Walk.tsx`, `use-history.ts`, `stops.ts`, `FileSheet.tsx`). Look at it at `/one-proof/` in `npm run dev:web`.
- M1213: the proof at a glance, the next waiting work after Accept, and going out by itself when nothing waits.

**Next**
- Browser rows from YB's #341 in the walk, once that is on `dev`.
- `<Depth>` from YD for the files on the receipt, when it lands. The slider draws whole files and does not need it.

**Blocked**
- Nothing.

**By hand**
- Nothing yet has pressed the door in the packaged app.
