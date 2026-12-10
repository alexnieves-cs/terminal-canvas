# M851: MCP setup for more clients in the Environment report (WF8, the app half)

Lane WF of the user-ready run, item WF8. The guide half landed as M816 (#147); this is the half that
changes what the app shows, so it is held for the launch freeze.

**The check first.** `verify:mcp-clients` (plain tier) was written before the module and watched
red (`src/shared/mcp-clients.ts does not exist`, 0/5), then green.

- **`src/shared/mcp-clients.ts`**: copy-ready setup for Claude Code, Codex, Cursor, VS Code and
  Gemini CLI, the five clients the plan names, built from the REAL path of this install's `tc`
  (`report.control.cliPath`). The guide must say "replace YOU with your user name" because config
  files do not expand `$HOME`; the app knows the path, so its copy needs no editing. The command
  lines quote the path for sh (a space or a quote survives a paste); the JSON uses each client's own
  key: `mcpServers` for Cursor and Gemini CLI, `servers` with `"type": "stdio"` for VS Code. The
  shapes are M816's, which were checked against each client's docs on 9 December 2026.
- **The Environment scope** (`palette/commands/environment-rows.ts`) gains one row per client,
  "Set up MCP in Cursor" and so on, whose Enter copies that client's setup. The subtitle says where
  it goes. These are the scope's only rows with a verb besides the door, on purpose: a JSON file in a
  subtitle would be unreadable, and copying is the answer to "how do I add this". With no `tc` in
  this instance (another instance owns the socket) there are no rows, since a snippet would point a
  client at the wrong app.
- **The guide** (`docs/guide/mcp.md`) says to use those rows first, then gives the same setup by hand.

Checks: `mcp-clients.1` (the five clients and where each goes), `.2` (sh quoting of a path with a
space and a quote), `.3` (each JSON parses, the right key per client, the real path, no `YOU`), `.4`
(the guide still shows the same commands and keys, so the two cannot drift apart silently),
`.rows.1` (a row per client in the Environment scope that copies exactly its snippet, none without
a `tc`). `verify:palette` stays 199/199.
