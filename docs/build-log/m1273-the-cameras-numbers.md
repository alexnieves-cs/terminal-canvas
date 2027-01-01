# M1273: a frame of the camera restyles only what reads it

The camera writes three numbers on a level for every frame of a movement (how much paper, how far shrunk, how far open).
Custom properties are inherited, so each write restyled everything in the room. They are registered now as not inherited
(`camera.css`), and the few rules that read them ask for them by name with `inherit`.

A pinch no longer asks what is scrollable under the pointer: it read styles in the middle of a frame, and a pinch never scrolls.

**What can go wrong.** A new rule that reads `--z-one-paper`, `--z-one-shrunk` or `--z-one-open` deeper in the page gets nothing,
silently. Every element between the level and it has to say `inherit`.
