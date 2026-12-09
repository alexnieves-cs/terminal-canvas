# M816 — MCP setup for more clients (WF8)

**Lane:** GD, for the WF lane's item WF8 (the guide half). **Status:** finished 2026-12-09.

## What landed

`docs/guide/mcp.md` gains "Add it to another client": copy-ready config for Codex (`codex mcp
add` and the `~/.codex/config.toml` table), Cursor (`mcpServers` in `~/.cursor/mcp.json`, with
`${userHome}`), VS Code (`servers` with `"type": "stdio"` in `.vscode/mcp.json`) and Gemini CLI
(`mcpServers` in `~/.gemini/settings.json`), beside the existing Claude Code line. Each was
checked by web search against the client's own docs on 2026-12-09. Config files do not expand
`$HOME`, so the page says to put the user name in where the client has no home variable.

## Held

The plan also asks for the snippets in the app's **Environment…** report. That changes what the
app shows, so it waits for the launch freeze to lift (WF8's ledger row says so).
