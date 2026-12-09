# Set up Amp

Amp runs in a terminal panel, with its state on the panel's edge.

Checked on 9 December 2026 against Amp's install notes.

## Install

The install script, which Amp recommends and which keeps it up to date:

```sh
curl -fsSL https://ampcode.com/install.sh | bash
```

Or with npm:

```sh
npm install -g @ampcode/cli
```

The old package name, `@sourcegraph/amp`, is retired. If you installed that, uninstall it first.

## Sign in

```sh
amp login
```

It finishes on ampcode.com. An `AMP_API_KEY` in your login shell works too.

## Check that it works

```sh
amp --version
```

## What the app gives Amp

- The **Amp** preset, once `amp` is on your PATH.
- A terminal panel whose edge shows working, idle or waiting.
- Its own worktree for each panel, if you turn on **Spawn Amp in a fresh worktree** in the
  palette.
- Review of what it changed since it started, and a place in the Needs you list.

## Known limits and fixes

- **No chat panel, no permission requests on the canvas, no cost.**
- **The preset is missing.** Check `which amp` in a new terminal, put that folder on the PATH in
  `~/.zprofile`, and reopen the app.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
