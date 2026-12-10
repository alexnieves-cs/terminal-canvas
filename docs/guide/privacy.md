# Privacy and security

What Terminal Canvas keeps on your Mac, what leaves it, and what an agent can reach. The short
answers are in the [FAQ](faq.md); this is the long form.

## What an agent can reach

An agent runs as you. It can read and change anything your user account can: your home folder,
your keychain (if it asks), your network, and the other agents' folders. Terminal Canvas does not
put agents in a sandbox.

What the app adds on top:

- **A worktree per task.** Each task's agent works in its own checkout on its own branch, so its
  file changes stay apart from yours and from other agents'. That separates work; it is not a
  security boundary.
- **Permission requests on the canvas.** For [Claude Code](agent-claude-code.md), Copilot in ACP
  mode and the Codex app server, the agent's request to run a command or edit a file waits for
  your Allow or Deny. Other CLIs ask in their own terminal, as they do in Terminal.
- **A safe default.** The built-in Claude Code preset starts in plan mode, which cannot edit.
- **Refusals by name.** Start work refuses your home folder and the filesystem root, because the
  agent would be granted everything in it.
- **Imports start nothing.** A canvas you import starts no process, and its action nodes are
  refused until you have read them.

## What is stored, and where

Everything is in `~/Library/Application Support/Terminal Canvas/` and nothing syncs:

- your workspaces and their layout,
- settings, presets, prompts and templates,
- the scrollback of your terminals,
- `crash-log.jsonl`: the newest 100 errors, with secrets, your home folder and the data folder
  replaced before they are written. After a crash, *report this* turns the newest three into a
  GitHub issue draft you read and submit yourself; the app sends nothing.
- `event-log/`: the usage log, only if you turn on *Keep a usage log on this Mac*. It keeps
  counts and times (when an agent needed you, when you answered, focus, panel kinds), never
  commands, output, prompts, paths or titles, and deletes days older than 30.

Notes are Markdown files wherever you put them. Agent CLIs keep their own sign-ins and
conversation files in their own folders (for example `~/.claude` or `~/.codex`), not in the app.

## Credentials

The app needs no account and asks for no password. To tell you whether a CLI is signed in, it
checks only that a credentials file, a keychain item or a variable name exists. It never opens
the file or reads the value.

Credentials you store in the app itself, such as a token for a phone alert, live in the main
process only. There is no way for the window to ask for them in plain text, by design.

## What leaves your Mac

- **Your agent's own traffic.** Each CLI talks to its own provider, exactly as it does in
  Terminal. The app does not see or proxy it.
- **Update check.** Off unless you turn on *Check for updates at launch*. Otherwise only
  **Check for updates…** in the palette asks GitHub's releases list, when you choose it.
- **Crash reports.** Off by default. A *Sentry DSN* in Settings sends them to your own Sentry
  project and nowhere else. *Send crash reports to the maintainers* exists, but the maintainers'
  address is not set up yet, so it sends nothing. Every report passes an allowlist and the
  secret scrubber.
- **Things you send on purpose.** Exports, **Prepare feedback…** (a draft you read and send
  yourself), phone alerts, webhook alerts (to an address you set) and the `tc mcp` server. **Prepare feedback…** can add a summary of
  your usage log, but only if you tick its box, and it shows you every line first. The lines
  are counts and times, with no names, paths, commands or dates.

## The secret scrubber

Everything the app sends out as text passes one scrubber first: a panel's output, an exported
canvas, a feedback draft, a phone alert, a webhook alert, an MCP answer and a crash report. It replaces anything
shaped like a token or key and reports how many it replaced.

A picture is different. **Export canvas as PNG…** is a screenshot of the canvas, and no scrubber
can read pixels. Look at a picture before you share it.

## MCP clients

`tc mcp` lets another agent read the canvas and send messages to chat panels. Answering
permission requests and merging work are **off** until you turn on
**Let MCP clients answer approvals and accept work** (`remote.mcpWrites`). While it is on, any
program on this Mac can do those things, including an agent in a panel. See
[Use it from another agent](mcp.md).

## Why the app is not signed

The release is not yet signed with an Apple Developer ID, so macOS warns you on first launch.
Signing needs a paid Apple account, which the project does not have yet. The app is built in
public from this repository by GitHub Actions, and [Install](install.md) shows how to open it
and how to build it yourself.

## Reporting a security problem

Please do not open a public issue. The [security policy](../../SECURITY.md) says how to report
one privately.
