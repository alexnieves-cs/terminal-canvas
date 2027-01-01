# M1400: the scrubber can be told that a text was cut, so half a key is not shown

A rule knows a key by its whole shape. A text that is cut first and scrubbed after shows the half the cut left. The
line on an agent's card did that (`worldText` reads 2,000 characters), and the phone lane found it.

`redactCut(text, { start, end })` in `src/shared/redact.ts` is `redactSecrets` for a part of a text. The caller says
which ends were cut.

- **At the end**, a key that began and did not finish goes, from its first letters on. So does a password whose `@` is
  gone.
- **At the start**, nothing says that the end of a key is one, so the word goes that the cut fell in.
- **A private key** is known by the rows of its body when its header or footer is gone: any run of 40 or more key
  letters with upper case, lower case and a digit, wherever in a line it stands. So a log's name, a time, a diff mark,
  a box, a line of code, JSON or a key all on one line does not hide it. The short rows beside it go too. A folder
  path is made of the same letters, and stays when plain words make up most of it. A header or footer with no such rows takes
  nothing with it. The first version did, and lost 300 lines of test output to one `grep`.
- Other words at a cut stay: `task-runner`, a path, a rule of `=====` or `---`, a long line with no spaces. A word that
  begins the way a key does is the exception: `npm_config_registry` at a cut goes.

What goes at a cut has no placeholder, except a private key, because nobody can say what it was.

What it still gets wrong. Shown: half rows of a private key with no header, footer or full row beside them; half a key
glued to a word (`saidsk-`); the second half of a password that has a raw `@` in it. Lost, and called a private key: an
`ssh-ed25519` public key, the hash in a `sha512-` line, any other run of 40 letters or more in mixed case with a digit
(a code name, an id in an address, a path of mostly odd names such as `/var/folders/7X/zz9pQ2hdKx0Tn3`, a row of a picture written as text), and one short word with a digit or a capital in
it between a header or footer and the cut.

`redactClip(text, max)` scrubs and then clips, for a short line from a long text.

Two more, found on the way: a fetched address with a name and password in it lost its `://` before the scrubber saw it,
and showed on the card (also with a `#` or `/` in the password). And a PGP private key was not known at all.

The other places that cut before they scrub are M1401.

Checks: `verify:redact-cut`, every place a cut can fall in every kind of key, and `verify:feed` `world.feed.window.1`.
