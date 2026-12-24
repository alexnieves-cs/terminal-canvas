# M1400: the scrubber can be told that a text was cut, so half a key is not shown

A rule knows a key by its whole shape. A text that is cut first and scrubbed after shows the half the cut left. The
line on an agent's card did that (`worldText` reads 2,000 characters), and the phone lane found it.

`redactCut(text, { start, end })` in `src/shared/redact.ts` is `redactSecrets` for a part of a text. The caller says
which ends were cut.

- **At the end**, a key that began and did not finish goes, from its first letters on. So does a password whose `@` is
  gone, and everything after the header of a private key with no footer.
- **At the start**, nothing says that the end of a key is one, so the cut word goes. Where the cut fell between two
  lines, only a private key can be in two, and only that is looked for.
- Ordinary words at a cut stay, also in a long line with no spaces.

`redactClip(text, max)` scrubs and then clips, for a short line from a long text.

Two more, found on the way: a fetched address with a name and password in it lost its `://` before the scrubber saw it,
and showed on the card. And a PGP private key was not known at all.

The other places that cut before they scrub are M1401.

Checks: `verify:redact-cut`, every place a cut can fall in every kind of key, and `verify:feed` `world.feed.window.1`.
