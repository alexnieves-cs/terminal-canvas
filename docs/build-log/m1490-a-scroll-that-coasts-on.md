# M1490: a room you press while the floor still coasts is opened, and stays open

A floor with more rooms than fit scrolls under the wheel. A trackpad goes on sending wheel events for a while after the
fingers have left it. So: scroll a long floor, press a room at once, and the last of that scroll arrived in the room, where
a plain wheel means zoom. It took you straight back to the floor. The same with a flicked list that coasted on after Escape.

Now what began as a scroll in one place neither zooms nor slides in another, until the wheel has paused for 170 ms. In the
place where it began nothing is held back, so a swipe sideways straight after scrolling a talk still goes to the next room.
A pinch, and a wheel with Command held, is asked for and is never dropped. A push that began as a zoom is left alone, as
before. The rule is `wheelRun` in `src/renderer/one/camera/gestures.ts`, and `ZoomStage.tsx` asks it at every wheel event.

**How it is checked.** In `verify:one-floor-zoom`, `zoom.coast.1` scrolls a floor taller than its window, presses a room and lets
the wheel go on; it fails on the code before this. `zoom.coast.2` sees that a wheel after a pause zooms, `zoom.coast.3` that one
straight after a scroll in the same place does, and `zoom.keys.coast` that a list flicked before Escape leaves you on the
floor, also when it coasts on after the landing. `one-floor.hands.run` and `.run.2` in `verify:one-floor` hold the rule itself.

**What was tried first.** Holding every push to its first meaning, wherever it was. It swallowed a sideways swipe that came
within 170 ms of a scroll, for as long as the swipe lasted.

**What can go wrong.**

- After a move, a new push made while the old one still coasts is ignored until the wheel pauses.
- Going back to the place where the scroll began, while it still coasts, ends the holding back: the rest zooms, as before.
- Not covered, and as before: in the middle of scrolling a list, one event that leans sideways counts as a slide, and every later
  event of that scroll then zooms. Seen here with made-up events. Waiting for two or three that agree would stop it.
- If the events of a coast lie more than 170 ms apart, the rest counts as a new push and zooms, as before. A page frozen for
  400 ms did not do that here. A very busy Mac has not been tried.
- The events in the checks are made by a script. How long a real trackpad coasts needs a hand on a real Mac.
