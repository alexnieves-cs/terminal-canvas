# M923: the back, second pass

Lane MV of the [finish run](../finish/RUN.md).

- **Dark in both themes.** The back is a dark scene whatever the front wears. `.mv` carries its own
  `data-theme="dark"`, and `tokens.css` binds the colours there as well as on the root. Without the second
  binding the light theme's aliases win and buttons come out cyan.
- **No bar.** The title and the controls each stand on the scene, and the card and list float over it, so the
  whole case shows between the top bar's height and the wind-back control.
- **Twins are told apart.** Two agents in one folder share a name, so the tool is engraved under it, and a
  number too when the tool is shared as well (`plateTexts`, `verify:movement` `movement.name.2`).
- **A button.** `data-turn-over` in the top bar, beside View. It has the same action as ⌘⇧O.
- **Names read at a glance.** The name plates were lit past the bloom's threshold, so they glowed over their
  own lettering. They have no highlight now and stay under the threshold.
- **A task page that never stopped redrawing.** Older than the back, and found by it: the review bench hands
  `FocusTask` a new array of checks on every render, and storing it caused the next render. The page looked
  normal and kept the window's thread busy 99% of the time, so the first turn took 50 seconds. The array is
  kept while it says the same thing. `verify:first-run:walk` `fr-walk.quiet.1` is red without that line.

## Checked by hand in the built app

On Linux, with a scripted agent and software drawing:

- A Bash permission allowed from the card reached the agent, the task was accepted from the card, and the
  change landed in the main tree.
- Twenty-four agents stood on one plate (224 draw calls), and the terminals had the same size before, during
  and after the turn.

Not checked: the frame rate on a real Mac, and the sound by ear.
