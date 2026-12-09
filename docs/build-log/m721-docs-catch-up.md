# M721: the guide and the index catch up with the app

Batch A of the 2026-12-08 unfinished-features sweep (findings 15 and 16). Docs only: no code,
no goldens.

## Three guide pages

The guide had no page for kits, wires, the Command page, Full mode or `tc mcp`, though the README
and the launch posts sell them.

- `docs/guide/kits-and-wires.md`: turning a kit on through its review, the five built-in kits,
  `tc kit`, wires and their sources, `tc wire`, and the Command page (`⌘⇧K`, `⌘↵`, OSC 9/99/777).
- `docs/guide/full-mode.md`: Simple and Full, and the five Full surfaces (World, tournaments,
  flowcharts, the night film, fork from a turn). Fork says plainly that its resume is not yet
  confirmed on a real Mac.
- `docs/guide/mcp.md`: adding `tc mcp` to Claude Code, every tool by what it does, and the
  `remote.mcpWrites` gate on the two that answer and merge.

Each page is in the guide's index and in `scripts/build-site.cjs`'s page list (a guide file the
site does not name fails the Pages build, `verify:demo demo.docs.1`). Every tool and setting named
was read off `src/cli/mcp.ts`, `src/shared/settings-schema.ts` and the palette rows.

## The index and the backlog

- `CLAUDE.md` said "This is 6.0" and called the streams run "the live one". It now says 6.x with
  `package.json` as the source, names Simple and Full and the harness's `TC_FULL`, and says that
  since the streams run each milestone has its own log. The Jira gotcha is restated as the rule
  it taught (`paste()`, never `write()`), since Jira was removed in M683.
- `docs/ideas-backlog.md`: #12 (Jira, removed), #87 (done in M720) and #90 (the `done` tone,
  already on `main`) moved to `-closed` with a note saying how each closed.
