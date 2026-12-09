# Use Terminal Canvas from another agent

`tc mcp` is an MCP server on stdio. Any MCP client (Claude Code, for example) can use it to see
the canvas and talk to the agents on it, while the app is running.

## Add it to Claude Code

```sh
claude mcp add terminal-canvas -- "$HOME/Library/Application Support/Terminal Canvas/bin/tc" mcp
```

**Environment…** in the palette (`⌘K`) shows where `tc` is on your Mac, and the one line that puts
it on your PATH.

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
