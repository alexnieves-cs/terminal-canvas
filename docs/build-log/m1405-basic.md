# M1405: a password sent as Basic, and a key with a saved cursor in it

- `Authorization: Basic …` is a name and a password in base64, which anybody can read, and no rule knew it. It goes now, as
  curl, JSON, code, YAML and a log write it, with the header before it or without, over up to thirteen lines when they are as
  long as wrapped ones are, and when a cut
  took a part of it. What docker and npm keep under `auth` is the same and goes too. Without the header it has to read as
  letters with a colon, and behind the header it must not be a plain word, so "Basic authentication is required" stays.
  It is read letter by letter and given up at the first that no text has: decoding it again with each line took many seconds.
- `stripAnsi` left `ESC 7` and `ESC 8` (save the cursor, put it back), keypad modes and character sets. Two bytes inside a
  key were enough to hide it from every rule in an export. It takes them now, and the scrubber looks past the ones that
  move nothing when it reads raw text, also when a cut fell inside one. The wires had their own copy of that list, which is gone.

Not done:

- Any key that a line break parts, other than Basic and a private key, still shows, and so does a Basic one in a diff, where
  every line is read on its own (`redactLines`),
  or with a mark such as `>` before its second line, a backslash at the end of its first, or a break within its first letters.
- More than twenty spaces after the word, and the second line in `curl --trace-ascii`, which has its offset before it.
- A colour code printed as text (`^[[1m`) and a link code inside a password hide it.
- `ESC 8` and a cursor move inside a key hide it in raw text. Where `stripAnsi` runs first, as in an export, they do not.
- A password that is not UTF-8 goes only behind its whole header, over more lines only when they have forty letters or more, and one under eight letters with no `=` at its
  end too. `curl -u name:password` has no rule.
- About one cut in a thousand through a private key leaves five to eight letters of its last row, when they look like a word.

Checks: `verify:one-redact` 13 to 15, `verify:redact-cut` with `start.2`, `verify:usage` `ansi.1`.
