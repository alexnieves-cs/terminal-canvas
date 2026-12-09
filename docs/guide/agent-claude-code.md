# Set up Claude Code

Claude Code is the agent Terminal Canvas knows best. It gets every feature: chat panels,
permission requests on the canvas, tokens and cost, subagent nodes, overnight batches and fork.

Checked on 9 December 2026 against Claude Code 2.1.341.

## Install

Anthropic's own installer is the recommended way:

```sh
curl -fsSL https://claude.ai/install.sh | bash
```

It puts `claude` in `~/.local/bin` and keeps it up to date. If you already use npm, this works
too, and it is the line the app's first-run setup copies for you:

```sh
npm install -g @anthropic-ai/claude-code
```

## Sign in

Run `claude` once in a normal terminal and follow its sign-in. You can sign in with a Claude
account or use an API key. To sign in without starting a session:

```sh
claude auth login
```

The app never asks for a password. Its setup step only looks for the signs of a sign-in (the
keychain item, `~/.claude/.credentials.json`, or an `ANTHROPIC_API_KEY` in your login shell)
and never reads them.

## Check that it works

```sh
claude --version
claude auth status
claude -p "Reply with exactly: ready"
```

The first prints a version, the second says who is signed in, and the last answers `ready`.
If all three work in Terminal, they work in the app.

Then in the app: open the palette (`⌘K`), choose **Environment…**, and check that the
`claude` row says found. Press **Start work** (`⌘N`), type a sentence and choose a repository.

## What the app gives Claude Code

- **Start work** opens a chat panel on its own branch and worktree.
- Permission requests appear on the canvas with Allow and Deny. `⌘Y` allows the next one.
- Tokens and cost per panel in the inspector, and a budget ceiling (`agents.budgetUsd`).
- A small node beside the panel for each subagent it starts.
- **Open terminal session** on a chat continues it as `claude --resume` in a terminal panel.
- A supervisor, routines and overnight batches, which need an appended prompt.
- Fork from any earlier turn carries the conversation, not only the files.

The **Claude Code** preset starts in plan mode, so it reads and plans but cannot edit until you
change the mode in the inspector. **Claude in a fresh worktree** gives a second agent its own
checkout.

## Known limits and fixes

- **The app says `claude` was not found.** The app reads your PATH from your login shell, once
  at launch. Open a new terminal, run `which claude`, make sure that folder is on the PATH in
  `~/.zprofile`, then quit and reopen the app.
- **"No sign-in found."** The setup step found no sign of a sign-in. Run `claude` once in
  Terminal and sign in, then choose **Check again**. This is advice, not a block: the first
  message is the real test.
- **A panel shows a login prompt.** The CLI is signed out. Sign in in that panel, or in
  Terminal, and start again.
- **Costs are missing.** They are read from Claude Code's own session files. A panel that ran
  before its first turn finished has nothing to read yet.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
