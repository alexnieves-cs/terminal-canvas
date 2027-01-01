# M1490: a room you press while the floor still coasts is opened, and stays open

A floor with more rooms than fit scrolls under the wheel. A trackpad goes on sending wheel events for a while after the
fingers have left it. So: scroll a long floor, press a room at once, and the last of that scroll arrived in the room, where
a plain wheel means zoom. It took you straight back to the floor. The same with a flicked list that coasted on after Escape.

Now one push of the wheel keeps the meaning it began with. What began as a scroll neither zooms nor slides until the wheel
has paused. A pinch, and a wheel with Command held, is asked for and is never dropped. The rule is `wheelRun` in
`src/renderer/one/camera/gestures.ts`, and `ZoomStage.tsx` asks it at every wheel event.

**How it is checked.** `zoom.coast.1` and `zoom.coast.2` in `verify:one-floor-zoom` scroll a floor taller than its window,
press a room and let the wheel go on. Both fail on the code before this. `one-floor.hands.run` in `verify:one-floor` holds the rule itself.

**What can go wrong.** The events in the checks are made by a script. How long a real trackpad coasts, and whether its last
events ever lie further apart than the pause that ends a push, has not been tried: that needs a hand on a real Mac.
