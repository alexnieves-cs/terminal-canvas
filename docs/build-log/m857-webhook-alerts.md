# M857: alerts where people already look (WF7)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane WF, the OUT lock). Held as a
draft until the 15 Dec launch has passed, because it adds a door that sends words off the Mac.

The plan's test: a needs-you alert reaches a test endpoint, scrubbed and counted.

## Why

Phone alerts (M489) need the ntfy app and a topic anyone who guesses it can read. Most people
already sit in Slack, Discord or a tool of their own all day. An incoming webhook is the plainest
way to reach those: one address, one JSON post, no app to install.

## What changed

- **`main/webhook-alerts.ts`**, the phone alert's twin. On the same call the Mac's own
  notification and the phone ride (an item enters needs-you while the window is not in front),
  and when the Mac has been idle for the phone's idle setting, it posts one JSON body to the
  person's address: `{ text, content, event, app, redacted }`. `text` is for Slack, Mattermost and
  Google Chat; `content` is the same sentence for Discord. A waiting spell the entry missed gets one
  count when the Mac goes idle, as on the phone.
- **Through the outward gate.** The label and the question go through `phoneText` (now told its
  source, so the gate's note says `webhook alert`): `outward`, every path cut to its last name,
  `outward` again, clipped. The count of replaced secrets rides in the message (`redacted`) and in
  main's log line, which names the host only (the path of a Slack or Discord address is its
  secret). A terminal's label is its command line, so only the program's name goes.
- **The address is the person's.** A new setting, `remote.alertWebhook`, empty by default (off),
  not plan-writable. `https://`, or `http://` to this Mac itself (a local relay, or a test
  endpoint); no user, password or fragment; at most 2048 characters. A redirect is refused, so a
  30x cannot resend the body elsewhere.
- **No verb can set it.** `OUTWARD_DESTINATIONS` in `shared/verb-table.ts` lists the setting, and
  the verb executor's `set-setting` refuses it by name, whoever the caller is: an agent line, a
  workflow node, or an imported canvas's workflow once it was read. `plan.ts` already refused it,
  because it is not plan-writable. A canvas file, a pack and a kit carry no settings at all.
- **Throttled like the phone**: once per panel in ten minutes, twelve an hour, its own count.
- **`tc webhook-test`** sends a fixed sentence through the socket, at most once a minute.
- The overnight guide has a section; the privacy page and the FAQ name the new door.

## Boundary

What leaves: one JSON post per alert to the address the person pasted, holding a panel's label
(a basename) and the agent's one-line question, after `outward`, with the count. Nothing else:
no panel id, command, output or path. **No new `redactSecrets` caller** (`verify:verbs gate.2`
unchanged): the scrub is `outward`, through `phone-alerts.ts`'s `phoneText`, which every outward
text door already uses. The new setting is on no list an agent, workflow, kit or canvas can write.

## Checks

`verify:mcp hook.1`–`.4`, watched red (the module missing from the bundle) before the code went in:

1. the payload: a token replaced and counted, a path cut to its basename, a command line cut to
   its program, the sentence under both keys;
2. **the plan's test**: a real http server on this machine receives one JSON POST through node's
   own `fetch`, with no token in the bytes that arrived and `redacted` counted; a 307 is refused
   and nothing reaches the address it points to; `tc webhook-test` reaches the same endpoint;
3. the address rule, off when empty, the throttle and the idle rule;
4. no default, not plan-writable, the executor's refusal, and no canvas, pack or kit door to
   settings.

## The critic

A fresh-context critic read FB7 and WF7 together. On WF7 it found, and this change fixes:

1. **A secret in a query string or a `key=value` survived** (`items?access=…`, `token=…`),
   because the path cut keeps a URL's last segment. `phoneText` now keeps only the key. This
   reaches phone alerts too, which had the same gap.
2. **A host survived a `user@host`, and dotted host names and IP addresses rode** (`acme-corp.com`,
   `db-07.acme.internal`, `10.0.0.5`). Those words now go whole. A file's or a folder's last name
   still rides, by design.
3. **An agent could use up the hourly budget with `tc webhook-test`** (the socket is in every
   panel's environment), silencing the real alerts. A test no longer counts toward the budget;
   its one-a-minute gap is its only limit. Phone tests have the same hole and are left as they
   were: their counting is M489's stated choice, and changing it belongs to that door. Held as a
   follow-up.
4. **A mistyped address failed silently.** It is now said once in main's log (without the address).
5. `tick` now prunes its record like `entered`.
6. The phone's two settings joined `OUTWARD_DESTINATIONS`, as the rule says.

`hook.1` and `hook.3` gained the critic's strings and the budget case, watched red before the fix.
What the critic confirmed holds: no agent, workflow, import, pack or kit can set the address; the
loopback rule fails closed (`localhost.`, `127.0.0.2`, `127.0.0.1.nip.io` are refused); redirects
are refused; the URL is never logged; the wiring is right.
