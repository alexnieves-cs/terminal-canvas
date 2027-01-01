# M1401: Every place that shortens a text takes the keys out of it first

M1400 made a scrub that knows a text was cut. This uses it in the places that cut before they scrubbed, so that half a
key at the cut is not shown, saved or sent.

| Where | What was wrong | Now |
|---|---|---|
| The run ledger's tool titles, the decisions file | clipped, then scrubbed, and **saved to disk** | scrubbed first, and the decisions' count is kept |
| A handoff to another agent, by wire or to another maker's | each turn cut at 1,200 letters, a terminal's tail read from the middle | `outwardClip`, and the tail says it was cut |
| A session's page | each piece of output scrubbed alone, and pieces end anywhere | the last 80 lines scrubbed as one text where they are drawn |
| What a check printed (five readers) | the first and last parts joined, half a key on each side of the gap | `checkOutputShown` scrubs each side as a cut text |
| A diff (a receipt's and the workbench's) | line by line, and no line of a private key says what it is | `outwardLines`: all lines as one text, the same number back |
| A terminal's lines on a wire, read by a tool, in a list, in a room's check | the start was cut | the start is said to be cut |
| A page or an address fetched, the agents' browser | the end was cut | the same, for the end |
| A tool's line in a chat, the return card, the list of questions | clipped first, or never scrubbed | `outwardClip` |
| A secret you saved, in an answer longer than the limit | cut before the secret was looked for | looked for first |
| What a lesson's check printed | saved with no scrub at all | scrubbed |

New in `src/shared/outward.ts`: `outward(text, source, { start, end })`, `outwardClip(text, max)` and
`outwardLines(lines, source)`. A caller that cuts must say so. Without it `outward` is what it was.

A lock file's `sha512-` hash and an `ssh-ed25519` public key are no longer taken for a private key. Diffs are full of them.

Not changed: a terminal and a watcher show their own output as it is, on your own screen. `Authorization: Basic` still has no rule.

With it, one fix to the test harness: its stand-in for saving a teammate answered in another shape than the app does, which
made two checks in `verify:panels:product` fail every night.

Checks: `verify:scrub-places`, which slides a key over every cut, and `verify:redact-cut`.
