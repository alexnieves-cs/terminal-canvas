# M1405: a password sent as Basic, and a key with a saved cursor in it

- `Authorization: Basic …` is a name and a password in base64, which anybody can read, and no rule knew it. It goes now,
  with the header before it or without, also when a cut took a part of it. Without the header it has to read as printed
  letters with a colon, so "Basic authentication is off" stays.
- `stripAnsi` left `ESC 7` and `ESC 8` (save the cursor, put it back), keypad modes and character sets. Two bytes inside a
  key were enough to hide it from every rule in an export. It takes them now, and the scrubber looks past the ones that
  move nothing when it reads raw text. The wires had their own copy of that list, which is gone.

Not done: about one cut in a thousand through a private key leaves five to eight letters of its last row, when they look
like a word. That was so before. A password in base64 with letters beyond ASCII goes only behind its header. `curl -u
name:password` has no rule.

Checks: `verify:one-redact` 13 to 15, `verify:redact-cut`, `verify:usage` `ansi.1`.
