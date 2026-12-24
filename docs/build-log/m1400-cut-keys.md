# M1400: the scrubber can be told that a text was cut, so half a key is not shown

A rule knows a key by its whole shape. A text that is cut first and scrubbed after shows the half the cut left. The
line on an agent's card did that (`worldText` reads 2,000 characters), and the phone lane found it.

`redactCut(text, { start, end })` in `src/shared/redact.ts` is `redactSecrets` for a part of a text. The caller says
which ends were cut.

- **At the end**, a key that began and did not finish goes, from its first letters on. So does a password whose `@` is
  gone.
- **At the start**, nothing says that the end of a key is one, so the word goes that the cut fell in.
- **A private key** is known by the rows of its body when its header or footer is gone: plain, indented, in a diff,
  numbered or inside JSON. A header or footer alone takes nothing with it, because people write about them. The first
  version did, and lost 300 lines of test output to one `grep`.
- Other words at a cut stay: `task-runner`, a path, a rule of `=====`, a long line with no spaces.

What goes at a cut has no placeholder, except a private key, because nobody can say what it was. Two half rows of a
private key with nothing else beside them are not recognised.

`redactClip(text, max)` scrubs and then clips, for a short line from a long text.

Two more, found on the way: a fetched address with a name and password in it lost its `://` before the scrubber saw it,
and showed on the card (also with a `#` or `/` in the password). And a PGP private key was not known at all.

The other places that cut before they scrub are M1401.

Checks: `verify:redact-cut`, every place a cut can fall in every kind of key, and `verify:feed` `world.feed.window.1`.
