# M1402: One control sets how much you see of everything in a room

M1220 built the control and left two lines to the lead. Here they are: `DepthPart` is in the list of parts that are at
every level (`one/extras.tsx`), and `OneZoom.tsx` puts a `DepthRoom` round a room, a screen and a proof, so that the control
knows which room it sets. Without the second line it never showed.

In a window up to 1,000 wide it is hidden: Settings moves to that corner there, and the two lay on each other. Each thing
still has its own three marks.

Also here: in the log of a terminal with no line end in 64 KB, a colour inside a key at the cut no longer counts as the end
of a word (M1401's last leftover).

Checks: `verify:one` `one.depth.1`.
