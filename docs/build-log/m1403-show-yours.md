# M1403: A notification about a terminal you keep in a room opens it there

- What points at a panel from outside the window, such as a notification or the control line, looked for it among the room's
  agents only. For a terminal the person keeps in a room (M1303) it said that the agent is not in a room. It now opens it.
- `one-first-practice` failed once on the Mac with a folder of `.git` missing in the middle of a copy. Nothing in the run
  says why. Git 2.47 and later starts its own tidying after a commit and takes a lock in that folder, and the Mac runner has
  2.56, so the copy now leaves lock files out.
- `scripts/one-first-live.cjs` waits until the button that confirms can be pressed.

Checks: `verify:one` `one.show.1`, `verify:one-first-practice`.
