# Set up OpenCode

OpenCode runs in a terminal panel, with its state on the panel's edge. It works with many model
providers.

Checked on 9 December 2026 against OpenCode's install page.

## Install

The install script:

```sh
curl -fsSL https://opencode.ai/install | bash
```

Or with Homebrew, from OpenCode's own tap:

```sh
brew install anomalyco/tap/opencode
```

Or with npm:

```sh
npm install -g opencode-ai
```

Homebrew's own `opencode` formula exists too, and is updated less often.

## Sign in

Run `opencode` in a normal terminal, type `/connect`, and choose a provider. Follow its sign-in
or paste the provider's API key. `opencode auth login` does the same without opening the
interface.

## Check that it works

```sh
opencode --version
```

Then run `opencode` in a folder and ask it a question.

## What the app gives OpenCode

- The **OpenCode** preset, once `opencode` is on your PATH.
- A terminal panel whose edge shows working, idle or waiting.
- Its own worktree for each panel, if you turn on **Spawn OpenCode in a fresh worktree** in the
  palette.
- Review of what it changed since it started, and a place in the Needs you list.

## Known limits and fixes

- **No chat panel, no permission requests on the canvas, no cost.**
- **The preset is missing.** The install script puts `opencode` in a folder in your home
  folder. Make sure that folder is on the PATH in `~/.zprofile`, then reopen the app.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
