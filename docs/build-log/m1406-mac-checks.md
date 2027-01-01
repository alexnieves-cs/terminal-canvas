# M1406: three checks that failed on the Mac

Two of them failed every time there, eight of eight, and not for the reason the first look gave (a busy machine). Both are the
check's mistake, and both can be seen on Linux with `--force-device-scale-factor=1.5`.

- `depth.place.1` was 4.3 pixels off. In a narrow card the short form folds a long line into two rows and the whole output
  does not. What is held is the same part of the line, and the check wanted the same pixels from its top. It asks for the
  same part now.
- `one-memory.sheet.7` pressed Escape once. The second half of the double click just before it lands on what came up under the
  pointer: on the Mac the field, with words in it, where the first Escape leaves the field and the second closes the sheet. The
  check puts the keyboard on the sheet first, and says where it had been.
- `depth.hand.3` read a card of a room that the camera had just left, and `depth.hand.1` once had a frame as long as the
  pause between two pushes. The first keeps the last answer it had; the second pushes again. `depth.all.2`
  looked for a card on its way after 60 ms, when a slow machine had it there already; it goes on as soon as the card moves.

Also here

- A word on the line after a long password behind its header (`X-Request-ID:`) is not taken with it any more. What it costs: the
  last line of a folded password that is not readable text stays when a full stop or a colon follows it directly.
- `sherpa-onnx` 2.0.4 is a dependency (Apache-2.0, no install script, nothing under it). Nothing uses it yet: it is for hold to
  talk (M1262), which hears on this computer and sends nothing.

Checks: those above, and `verify:one-redact` 14.
