# M1401: The places that shorten a text take the keys out of it first

M1400 made a scrub that knows a text was cut. This uses it in the places that cut before they scrubbed, so that half a
key at the cut is not shown, saved or sent.

| Where | What was wrong | Now |
|---|---|---|
| The run ledger's tool titles, the decisions file | clipped, then scrubbed, and **saved to disk** | scrubbed first; the decisions file keeps its count, except for a permission's title, which is clean before it gets there |
| A handoff to another agent, by wire or to another maker's | each turn cut at 1,200 letters, a terminal's tail read from the middle | `outwardClip`, and the tail says it was cut |
| A session's page | each piece of output scrubbed alone, and pieces end anywhere | the last 80 lines scrubbed as one text where they are drawn |
| What a check printed (five readers) | the first and last parts joined, half a key on each side of the gap | `checkOutputShown` scrubs each side as a cut text |
| A diff (a receipt's and the workbench's) | line by line, and no line of a private key says what it is | `outwardLines`: each line as it is, and a private key looked for across them |
| A terminal's lines on a wire, read by a tool, in a list, in a room's check | the start was cut | the start is said to be cut |
| A page or an address fetched, the agents' browser | the end was cut | the same, for the end |
| A tool's line in a chat when it is too long for a row, the return card, the list of questions | clipped first, or never scrubbed | `outwardClip` |
| The title made from a pasted error, a first task, a step, a night's or a tournament's task; a lesson's checks | the first 80 letters, kept as the title and sent on | `outwardClip` |
| The log of a terminal with no line end in 64 KB, a diff over 512 KB | read from the middle of a word, or cut in one | the word, or the last line, goes; the lines a diff leaves out are counted |
| A secret you saved, in an answer longer than the limit | cut before the secret was looked for | looked for first |
| What a lesson's check printed | saved with no scrub at all | scrubbed |

New in `src/shared/outward.ts`: `outward(text, source, { start, end })`, `outwardClip(text, max)` and
`outwardLines(lines)`. A caller that cuts must say so. Without it `outward` is what it was.

**A line of a diff keeps its place.** The first version scrubbed a diff as one text and then looked for where its lines had
gone. It was reviewed twice, and both found the same: after a replaced key, or a key and two blank lines, every line came
back empty, and after the word `Bearer` at a line's end each showed the words of the next. A person could accept a change
they were not shown, or comment on the wrong line. Now nothing is moved, and a line that held part of a key says so.

A lock file's `sha512-` hash and an `ssh-ed25519` public key are no longer taken for a private key. Diffs are full of them.
An address such as `localhost:5173` at a cut keeps its port. It looked like half a password. So one is taken for an address: `postgres://amy.lee:12345` cut before its `@` shows up to five digits.

What it costs: in a diff, lines between a key's header and footer in strings go when a run of 40 mixed letters stands there too. Any other run of 40 mixed letters in a diff, such as an id in an address, is called a private key. On a
session's page a word like `npm_config` shows when its line ends, not while it is typed.

Still shown: the short last row of an OpenSSH key, up to 40 letters, when it stands alone at the edge of a diff or twice in a row. The handoff's count leaves out a key that only the end of a cut turn held.

Not changed: a short tool line in a chat is shown as it was asked; a terminal and a watcher show their own output as it is, on your own screen. `Authorization: Basic` still has no rule.

With it, one fix to the test harness: its stand-in for saving a teammate answered in another shape than the app does, which
made two checks in `verify:panels:product` fail every night. And lane YO gets the folder for M1303 in `ownership.json`.

Checks: `verify:scrub-places`, which slides a key over the cuts and holds every line of 4,000 made-up diffs against what it was, and `verify:redact-cut`.
