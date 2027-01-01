# M1406: three checks that failed on a busy Mac

- `one-memory.sheet.7` looked 150 ms after Escape. It waits for the keyboard to be back now, for up to three seconds.
- `depth.hand.3` kept on pinching after the camera had reached the floor and the room was gone. It now pinches only while the
  camera moves, and says how often it did.
- `depth.place.1` was 4.3 pixels off once, on one or more frames, and did not say which. It says it now: the frame, the form
  and where the list stood. What it allows is the same.
- A word on the line after a long password behind its header (`X-Request-ID:`) is not taken with it any more.

Checks: the three above, and `verify:one-redact` 14.
