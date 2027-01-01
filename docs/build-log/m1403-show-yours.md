# M1403: A notification about a terminal you keep in a room opens it there

- What points at a panel from outside the window, such as a notification or the control line, looked for it among the room's
  agents only. For a terminal the person keeps in a room (M1303) it said that the agent is not in a room. It now opens it.
- A screen opened that way no longer takes the keyboard. Your own terminal would have: the camera lets go of the field you
  were typing in, and the rest of the line, with its Return, ran in your shell. On an agent's screen the Return would have
  pressed Take over. Opened by a press in the window, or once you press or type in your terminal, it is as before.
- `one-first-practice` failed once on the Mac with a folder of `.git` missing in the middle of a copy. Nothing in the run
  says why. Git 2.47 and later starts its own tidying after a commit, and the Mac runner has 2.56, so that is off now in the
  project the suite copies.
- `scripts/one-first-live.cjs` waits until the button that confirms can be pressed, and says it pressed only when it did.

Checks: `verify:one` `one.show.1`, `verify:one-yours` `yours.outside.1` and `.2`, `verify:one-first-practice`.
