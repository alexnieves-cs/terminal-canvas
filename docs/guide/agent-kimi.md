# Set up Kimi Code

Moonshot's Kimi Code CLI runs in a terminal panel as `kimi`, with its state on the panel's edge.

Checked on 9 December 2026 against Kimi Code's getting-started page.

## Install

The install script, which needs no Node:

```sh
curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash
```

Or with npm:

```sh
npm install -g @moonshot-ai/kimi-code
```

## Sign in

Run `kimi` in a folder, then type `/login`. You can sign in to Kimi Code or use a Moonshot API
key.

## Check that it works

```sh
kimi --version
```

A 2.x version is Kimi Code. A 1.x version is the older Python Kimi CLI
(`uv tool install --python 3.13 kimi-cli`), which still starts with the same name and still
works in a panel, but Moonshot now points new users to Kimi Code.

## What the app gives Kimi

- The **Kimi CLI** preset, once `kimi` is on your PATH.
- A terminal panel whose edge shows working, idle or waiting.
- Its own worktree for each panel, if you turn on **Spawn Kimi CLI in a fresh worktree** in the
  palette.
- Review of what it changed since it started, and a place in the Needs you list.

## Known limits and fixes

- **No chat panel, no permission requests on the canvas, no cost.**
- **The preset is missing.** Put the folder `which kimi` prints on the PATH in `~/.zprofile`,
  and reopen the app.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
