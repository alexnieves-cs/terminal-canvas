# M1123: thirty live screens in one room, measured on a Mac, and the size of a terminal that starts out of sight

Lane ZV. The brief asked for thirty screens in one room that stay smooth, and for a screen nobody looks at to cost
nothing, measured on the Mac runner.

**Measured** (`verify-full.yml` with `only=one-screen-view times=3`, 2026-12-23). Twenty-six terminals and chats printing
twenty times a second beside the four already there, for three seconds each. Milliseconds a frame, half of the frames / 95 of 100:

| Run | The same output, no screen drawn | Thirty screens | Thirty, scrolled out of sight |
|---|---|---|---|
| 1 | 16.7 / 32.4 | 16.8 / 33.5 | 17.8 / 33.9 |
| 2 | 16.7 / 33.3 | 16.7 / 33.0 | 16.7 / 32.7 |
| 3 | 16.7 / 33.4 | 17.1 / 33.3 | 16.8 / 33.3 |

Drawing them adds nothing that can be told from the output itself. Out of sight: no picture painted and nothing changed
in the page, in every run. The frames over 30 ms are there with no screen drawn at all: that is xterm reading thirty
terminals' output on the runner's machine. The runner has no screen to speak of, so a real Mac is still worth a look.

**What the Mac showed that Linux could not**

- A terminal that starts because somebody looks at its screen is measured out of sight. Its panel draws with WebGL,
  whose cells are whole pixels; the measuring did not. On a screen of one pixel a point that was 87 columns against the
  panel's 97, so the program was resized the first time its panel came on the canvas. `gaugeIn` measures with WebGL, in
  one terminal of its own for all of them: a context each would push out the ones in use (a window has 16).
- `view.quiet.1` counted paints and not paints a second, and the Mac runner's timers are slow.

**Also:** a paste into a terminal you only watch says *Take over to type here*, as a letter does.

Checks: `view.thirty.1`, `view.thirty.2`, `view.quiet.1`, `view.hands.9`, and `hands.start.3`, which only means something on a Mac.
