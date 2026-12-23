# M1123: thirty live screens in one room, measured on a Mac, and the size of a terminal that starts out of sight

Lane ZV. The brief asked for thirty screens in one room that stay smooth, and for a screen nobody looks at to cost
nothing, measured on the Mac runner.

**Measured** (`verify-full.yml`, `only=one-screen-view one-screen-hands times=3`, run 51437306135 at 0ec2a3a9, before the fixes below;
2026-12-23). Thirty-one agents are in the room and 26 of them print into it: 17 terminals and 9 chats, on a timer set to
twenty times a second. The other five are silent. Three seconds each. Milliseconds a frame, half of the frames / 95 of 100 / the worst one:

| Run | The same output, no screen drawn | Thirty screens | Thirty, scrolled out of sight |
|---|---|---|---|
| 1 | 16.7 / 32.4 / 34.5 | 16.8 / 33.5 / **81.2** | 17.8 / 33.9 / 36.9 |
| 2 | 16.7 / 33.3 / 33.5 | 16.7 / 33.0 / 34.0 | 16.7 / 32.7 / 35.1 |
| 3 | 16.7 / 33.4 / 40.7 | 17.1 / 33.3 / **129.2** | 16.8 / 33.3 / 39.9 |

By the median and the 95th, drawing them costs nothing that can be told from the output itself. Now and
then one frame is long. Two more rounds (run 51442723086, at f5a80c43) make five: with the screens drawn the worst frame was
81, 34, 129, 126 and 50 ms, and with none drawn 35, 34, 41, 42 and 56. Why is not known, and it is worth finding out. Out of sight: no picture painted and
nothing changed in the page, in every run. The frames over 30 ms are there with no screen drawn at all.

**Not measured:** the bridge is a stand-in, so no real programs and no main process; not processor time or memory; not an
idle page to compare with. The runner has no screen to speak of, so a real Mac is still worth a look.

**What the Mac showed that Linux could not**

- A terminal that starts because somebody looks at its screen is measured out of sight. Its panel draws with WebGL,
  whose cells are whole pixels; the measuring did not. On a screen of one pixel a point that was 87 columns against the
  panel's 97, so the program was resized the first time its panel came on the canvas. `gridIn` measures with WebGL, in a
  terminal of its own that gives its context up at once: a window has 16, and one more pushes out one in use.
  One terminal kept for all of them was tried first. It stays as wide as the last thing in it, so a narrow one after a
  wide one started with about 165 columns instead of 98.
- `view.quiet.1` counted paints and not paints a second, and the Mac runner's timers are slow.

**A bug in the panels, older than this run:** a terminal's box could not be narrower than the letters in it, so a panel
made narrow went from 155 columns to 153 and stood cut off at its edge, and one that starts narrower than 80 columns
was cut off too. `min-width: 0` in `panel-terminal.css`: it goes to 46 at once. This one changes the app with
`labs.oneZoom` off too: a program in such a panel hears one resize and then fits.

**Three faults in taking over, found while looking at a check that failed once on the Mac** (`view.chat.15`, one round in
two; never reproduced, and the check now waits for each step and not for a fixed time)

- Handed back and taken over again before git had answered, the second time began from nothing, and the room was not
  told what the person changed. `handBack` now forgets the start at once; `ended` has already read it.
- Taken over while the camera was still moving, the keyboard went to the Hand back button and what was typed was lost.
  Coming back to a terminal you still have, it is on Hand back as before.
- A Return held a little long after it opened a screen or pressed Take over went on to the next button, and then to the
  program. A held key now counts only where it was first pressed.

**The room is still not told** when a command goes on changing files after the hand back, when a file changes before the
first look at the folder is done, when git gives no answer at the take over or at the
hand back, or when the window was reloaded in between.

**Also:** a check that a paste into a terminal you only watch says *Take over to type here*, as a letter does (M1122).

The hands suite now draws with WebGL in software on Linux, so there too the measured grid is held against a WebGL panel's.

Checks: `view.thirty.1`, `view.thirty.2`, `view.quiet.1`, `view.hands.9`, `view.chat.17`, `view.chat.18` to `view.chat.20`, `hands.start.3` to `hands.start.5`, `hands.narrow.1`, `hands.page.1`.
