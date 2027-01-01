# M1402: One control sets how much you see of what an agent did, and its room remembers it

M1220 built the control and left two lines to others. Here they are: `DepthPart` is in the list of parts that are at every
level (`one/extras.tsx`), and `OneZoom.tsx` puts a `DepthRoom` round a room, a screen and a proof, so that the control knows
which room it sets. Without the second line it never showed.

It shows only where something in view has depths: an agent's own screen, a room whose plan has two tasks or more, and a kept
answer that is open. It sets everything in the room, in view or not. The room stays mounted behind a screen of it, so the
control counts only what is at the level you are at. What gets depths later needs nothing more here.

- It stands beside the level bar, and a long room or agent name took "Everything", the way back out, under it. The bar now
  keeps clear of it on both sides, and its first word is never cut.
- In a window up to 1,000 wide it is not there: Settings moves to that corner. Each thing still has its own three marks.
- It goes when the last thing with depths does, for one on the way out of a screen just after a press on it. The keyboard
  went with it, and Escape did nothing until a click. It now hands the keyboard back to the window.
- Two agents in one room number their steps alike, so opening a step of one opened the other's. A step is now remembered by
  its agent too.

Also here, M1401's last leftover. When the last 64 KB of a terminal's log have no line end, the end that is shown starts
after the first blank, so that it does not start inside a key. A colour, a title or any other code inside the key no longer
counts as that blank. Only where there is no blank at all does a code that moves the cursor or clears a line count. A window
with neither is still shown as it is.

The practice room also answers the door that M1211 added, `lane.history`, by saying that it keeps no versions.

`one-memory.sheet.2` was red on the Mac only: it selected the old words with Ctrl+A. It now selects them in the page.

Checks: `verify:one` `one.depth.1` to `.3`, `verify:one-depth` `depth.all.3` and `.4`, `verify:one-depth-chat` `chat.whose.1`, `verify:scrub-places` `scrub-places.scrollback.1`.
