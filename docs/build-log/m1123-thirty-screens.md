# M1123: thirty live screens in one room, measured on a Mac, and the size of a terminal that starts out of sight

Lane ZV. The brief asked for thirty screens in one room that stay smooth, and for a screen nobody looks at to cost
nothing, measured on the Mac runner.

**Measured** (`verify-full.yml`, `only=one-screen-view times=3`, run 51437306135 at 0ec2a3a9, before the fixes below;
2026-12-23). Thirty-one agents print into one page: 17 terminals and 9 chats, on a timer set to twenty times a second,
beside the five already there. Three seconds each. Milliseconds a frame, half of the frames / 95 of 100 / the worst one:

| Run | The same output, no screen drawn | Thirty screens | Thirty, scrolled out of sight |
|---|---|---|---|
| 1 | 16.7 / 32.4 / 34.5 | 16.8 / 33.5 / **81.2** | 17.8 / 33.9 / 36.9 |
| 2 | 16.7 / 33.3 / 33.5 | 16.7 / 33.0 / 34.0 | 16.7 / 32.7 / 35.1 |
| 3 | 16.7 / 33.4 / 40.7 | 17.1 / 33.3 / **129.2** | 16.8 / 33.3 / 39.9 |

By the median and the 95th, drawing them costs nothing that can be told from the output itself. In two of three runs one
frame was long, 81 and 129 ms, and that was with the screens drawn; why is not known. Out of sight: no picture painted and
nothing changed in the page, in every run. The frames over 30 ms are there with no screen drawn at all.

**Not measured:** the bridge is a stand-in, so no real programs and no main process; not processor time or memory; not an
idle page to compare with. The runner has no screen to speak of, so a real Mac is still worth a look.

**What the Mac showed that Linux could not**

- A terminal that starts because somebody looks at its screen is measured out of sight. Its panel draws with WebGL,
  whose cells are whole pixels; the measuring did not. On a screen of one pixel a point that was 87 columns against the
  panel's 97, so the program was resized the first time its panel came on the canvas. `gridIn` measures with WebGL, in a
  terminal of its own that gives its context up at once: a window has 16, and one more pushes out one in use.
  One terminal kept for all of them was tried first. It stays as wide as the last thing in it, so a narrow one after a
  wide one started with 169 columns instead of 98.
- `view.quiet.1` counted paints and not paints a second, and the Mac runner's timers are slow.

**A bug in the panels, older than this run:** a terminal's box could not be narrower than the letters in it, so a panel
made narrow went from 155 columns to 153 and stood cut off at its edge. `min-width: 0` in `panel-terminal.css`: it goes
to 46 at once. This one changes the app with `labs.oneZoom` off too.

**Also:** a check that a paste into a terminal you only watch says *Take over to type here*, as a letter does (M1122).

The hands suite now draws with WebGL in software on Linux, so the numbers above are the same there as in a panel.

Checks: `view.thirty.1`, `view.thirty.2`, `view.quiet.1`, `view.hands.9`, `hands.start.3` to `hands.start.5`, `hands.narrow.1`, `hands.page.1`.
