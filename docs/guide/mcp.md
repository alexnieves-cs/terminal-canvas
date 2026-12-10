# Use Terminal Canvas from another agent

`tc mcp` is an MCP server on stdio. Any MCP client (Claude Code, for example) can use it to see
the canvas and talk to the agents on it, while the app is running.

## Add it to Claude Code

```sh
claude mcp add terminal-canvas -- "$HOME/Library/Application Support/Terminal Canvas/bin/tc" mcp
```

**Environment…** in the palette (`⌘K`) shows where `tc` is on your Mac. To use `tc` in any
terminal, choose **Put tc on the PATH…** in the Terminal Canvas menu: it shows the one line it adds to your
shell profile, and adds it when you say yes. Then a new terminal window runs `tc status`, and
`tc .` proposes a task for the folder you are in.

## Add it to another client

The quickest way: open **Environment…** in the palette (`⌘K`) and choose **Set up MCP in** your
client. It copies that client's setup with the real path on your Mac already in it, so there is
nothing to edit. The sections below are the same setup by hand.

Every client below starts the same program: `tc mcp`, from the app's data folder. Config files
do not expand `$HOME`, so in the JSON and TOML examples replace `YOU` with your macOS user
name (`whoami` prints it), unless the client has its own home variable. Restart the client or
reload its servers after editing. The app must be running for the tools to answer.

### Codex

```sh
codex mcp add terminal-canvas -- "$HOME/Library/Application Support/Terminal Canvas/bin/tc" mcp
```

That writes this table into `~/.codex/config.toml`, which you can also write by hand:

```toml
[mcp_servers.terminal-canvas]
command = "/Users/YOU/Library/Application Support/Terminal Canvas/bin/tc"
args = ["mcp"]
```

`codex mcp list` shows it.

### Cursor

In `~/.cursor/mcp.json` (every project) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "terminal-canvas": {
      "command": "${userHome}/Library/Application Support/Terminal Canvas/bin/tc",
      "args": ["mcp"]
    }
  }
}
```

### VS Code

In `.vscode/mcp.json` in your project, or with **MCP: Open User Configuration** from the command
palette. VS Code uses `servers`, not `mcpServers`:

```json
{
  "servers": {
    "terminal-canvas": {
      "type": "stdio",
      "command": "${userHome}/Library/Application Support/Terminal Canvas/bin/tc",
      "args": ["mcp"]
    }
  }
}
```

### Gemini CLI

In `~/.gemini/settings.json` (every project) or `.gemini/settings.json` (one project):

```json
{
  "mcpServers": {
    "terminal-canvas": {
      "command": "/Users/YOU/Library/Application Support/Terminal Canvas/bin/tc",
      "args": ["mcp"]
    }
  }
}
```

Type `/mcp` inside Gemini CLI to see its tools.

### Any other client

A stdio server with the command `/Users/YOU/Library/Application Support/Terminal Canvas/bin/tc`
and the one argument `mcp`. These snippets were checked against each client's own docs on
9 December 2026.

## What it can do

Reading, always on:

- `canvas_status`, `list_sessions`, `attention_queue`: what is on the canvas, and who needs you.
- `read_panel`: a panel's recent output, secrets redacted.
- `list_approvals`, `decision_audit`: the open permission requests, and what a person decided.

Acting, always on:

- `focus_panel`, `open_review`: fly the canvas to a panel, or open a task's review for you to read.
- `send_to_agent`: send a message to a chat panel (never a terminal, where Enter could answer a
  permission menu).
- `propose_task`: open the Start work sheet filled in. Nothing starts until you press Start.

Answering and merging, **off by default**:

- `answer_approval`: allow or deny a chat's permission request.
- `accept_review`: merge a task's lane. Without the head it would merge, it is a dry run that only says what would merge.

Turn these on with **Let MCP clients answer approvals and accept work** (`remote.mcpWrites`) in
Settings. While it is on, any program you run on this Mac can do this, including an agent in a
panel. Every answer goes on the decision record.

Every answer the server sends passes the same secret scrubber as an export.

## Phone alerts

See [Overnight](overnight.md#phone-alerts).
