# M876: an opt-in usage summary on a feedback draft (FB7)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane FB, the OUT lock). Held as a
draft until the 15 Dec launch has passed, because it changes what the app shows.

The plan's test: nothing is attached unless the box is ticked.

## Why

A feedback draft says what happened. The usage log (M701, *Keep a usage log on this Mac*)
says how the person works: how often an agent needed them, how long it waited, how often they
left the app. Those numbers make a report about "it keeps interrupting me" or "I never see when it
is done" something we can act on, and the log already keeps them, on the Mac, for the person.
The only way to share them was `npm run event-report` from a checkout, which no user has.

## What changed

- **Prepare feedback opens a sheet** when a person asks for it: the palette row and Help ▸
  Prepare feedback…. It holds a box for what happened, one checkbox, **Add a summary of my usage
  log**, and **Open the draft** / **Cancel**. The draft still opens in the person's browser
  through `link:open`, and nothing is posted.
- **The summary is shown in full before the box can be ticked**, and the box starts unticked
  every time the sheet opens. When the log is off, or holds nothing from the last 30 days, the box
  is disabled and the sheet says why. The draft carries the lines the person saw, not a fresh read.
- **`shared/feedback.ts`** gained `usageSummaryLines`: days and sessions, time in the app and in
  front, switches away, asks and how long they waited (in the app and away), the turn-to-next-
  message time, asks by tool class and the most panels open at once. Counts and times only. A
  panel id, a date, a time of day and an MCP server's name never appear; keys are checked again
  here, though the log's reader already checks them. `buildFeedback` takes an optional `usage`
  and adds a "Usage summary" section, inside the body that is scrubbed and counted as before.
- **`main/usage-summary.ts`** reads the last 30 days of the log for the sheet, only while the log
  is on (files left from before it was turned off count for nothing). A new channel,
  `feedback:usage`, on `window.canvas.session.usageSummary()`; the inert default answers `off`.
- **No verb door can attach it.** The `feedback` verb (an agent line, a workflow node, `tc`) still
  drafts straight away with `says` only, and has no argument that names the summary. The sheet's
  door, `openFeedback`, is on `EXCLUDED_ACTIONS`, so no verb opens the sheet for the person either.
- **The setting's description** now says the log leaves the Mac only as a summary the person
  ticks onto a draft they submit themselves. The privacy page says the same, and lists the log.

## Boundary

What leaves: nothing, still. A ticked summary becomes part of a GitHub issue draft in the
person's own browser, which they read and submit themselves. The summary passes the same
`redactSecrets` pass as the rest of the body (`shared/feedback.ts` was already on the caller
list), and the count shown after opening includes it. No new `outward` or `redactSecrets`
caller was added.

## Checks

`verify:file usage-summary.1`–`.4`, watched red (no export) before the code went in:

1. the lines are counts and times only (a path as a panel id, an MCP server name and the dates
   never appear);
2. a draft has no usage section without the tick, has every line with it, and a token in a line
   is still scrubbed and counted;
3. main reads the summary only while the log is on, says empty for no records, and reads 30 days;
4. only the sheet can attach it (the verb's arguments, the executor's call, the row and the menu,
   the unticked start).

`verify:verbs closure.1` holds `openFeedback` on the excluded list.
`verify:event-log setting.1` still pins the setting's wording.

## The critic

A fresh-context critic read FB7 and WF7 together. On FB7 it confirmed: nothing is attached
without the tick, the box starts unticked and resets on each opening, the draft carries exactly
the lines shown, no verb door reaches the summary or the sheet, and main answers `off` while the
log is off. It found one gap, fixed here: the log's reader keeps any tool string, and the summary
checked only its shape, so an older or hand-edited file could put a name like `mcp-acmecorp` in
"Asks by tool". Each key now goes through `toolClass` again (`usage-summary.1` plants one, watched
red). It also noted that the typed text is kept across openings; that is on purpose (closing by
mistake loses nothing), and the comment now says so.
