/* M851 (WF8, the app half). Copy-ready MCP setup for the clients the guide
   covers (docs/guide/mcp.md, M816), built from the REAL path of this
   install's `tc`. The guide has to say "replace YOU with your user name",
   because config files do not expand $HOME; the app knows the path, so its
   copy needs no editing. The shapes are the guide's, checked against each
   client's own docs on 9 December 2026: verify:mcp-clients pins that the
   guide still shows the same keys. */

export type McpClientId = 'claude' | 'codex' | 'cursor' | 'vscode' | 'gemini'

export interface McpClientSnippet {
  id: McpClientId
  client: string
  /** Where the text goes: a terminal, or which config file. */
  where: string
  /** What is copied. A command line, or a whole JSON file's worth. */
  text: string
}

const NAME = 'terminal-canvas'

/** Double quotes for sh: a path with a space or a quote survives a paste. */
function shQuote(s: string): string {
  return `"${s.replace(/(["\\$`])/g, '\\$1')}"`
}

function json(key: 'mcpServers' | 'servers', entry: Record<string, unknown>): string {
  return JSON.stringify({ [key]: { [NAME]: entry } }, null, 2)
}

export function mcpClientSnippets(tcPath: string): McpClientSnippet[] {
  const stdio = { command: tcPath, args: ['mcp'] }
  return [
    { id: 'claude', client: 'Claude Code', where: 'run it in a terminal', text: `claude mcp add ${NAME} -- ${shQuote(tcPath)} mcp` },
    { id: 'codex', client: 'Codex', where: 'run it in a terminal; it writes ~/.codex/config.toml', text: `codex mcp add ${NAME} -- ${shQuote(tcPath)} mcp` },
    { id: 'cursor', client: 'Cursor', where: 'paste into ~/.cursor/mcp.json', text: json('mcpServers', stdio) },
    // VS Code's file says `servers`, not `mcpServers`, and wants the type.
    { id: 'vscode', client: 'VS Code', where: 'paste into .vscode/mcp.json, or MCP: Open User Configuration', text: json('servers', { type: 'stdio', ...stdio }) },
    { id: 'gemini', client: 'Gemini CLI', where: 'paste into ~/.gemini/settings.json', text: json('mcpServers', stdio) }
  ]
}
