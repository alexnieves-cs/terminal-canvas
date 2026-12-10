# M771: the small leftover copies

Refactor audit finding 10. Of the five small copies the audit listed, two are folded and three
are left on purpose.

**Folded**

- **Plugin readers.** `main/plugin-list.ts` and `main/plugin-details.ts` each raced the CLI
  against a timer in the same 14 lines. Both call `runWithin(run, timeoutMs)` in `plugin-list.ts`
  now. The timer is still not unref'd, and the comment explaining why (a plain-node suite exits
  green with its tally unprinted) moved with it. `verify:file` 124/124.
- **App-server codecs.** `shared/acp-transcript.ts` and `shared/codex-app-transcript.ts` each
  carried the same text-stream half: open a block on a turn's first chunk, append the rest, and
  close it into one stored assistant turn. It is `shared/text-stream.ts` (`appendText`,
  `flushText`), generic over each codec's state. Each codec still mints its own message ids
  (`acp-m-…`, `cxa-m-…`). `verify:agent-session` 199/199.

**Left as they are**

- `canvas/zoom-tier.ts` and `world-camera.ts` share tier math, but `zoom-tier.ts` is a frozen
  redesign foundation (`rd-foundations`); a change goes through `docs/redesign/requests.md`.
- `WorldCard` and `WorldFlat` share a 21-line block. `WorldFlat` must stay free of every scene
  file (`world.flat.1`), so a shared module would need its own place outside both import
  closures, which is more structure than 21 lines earn.
- `WorldOffice`'s `MeetingTable` keeps its `drawTable = false` branch because two world checks
  read it. It is dead on purpose.
