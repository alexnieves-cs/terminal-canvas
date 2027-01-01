# M1246: a clash where only git's middle line is left is still a clash

Somebody who settles a clash by hand can take out the first and the last of git's marks and leave `=======` in the file. A
room on "Go ahead" could accept that. Now a file that clashed is looked at for that line as well.

- Only files that clashed in that merge are looked at, and not one that had such a line on either side before.
- Prose (`.md`, `.mdx`, `.markdown`, `.rst`, `.adoc`, `.txt`) is passed over: seven equals signs under a word are a heading there.
- Not seen: the line in a clashed file that was then renamed.

Check: `one-room.clash.5` in `scripts/verify-one-room-clashes.cjs`, in real repositories.
