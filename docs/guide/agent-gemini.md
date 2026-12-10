# Set up Gemini CLI

Google's Gemini CLI runs in a terminal panel, with its state on the panel's edge. It has no
chat panel in the app yet.

Checked on 9 December 2026 against the Gemini CLI install page.

## Install

With npm (Node 20 or newer), which is the line the app's first-run setup copies:

```sh
npm install -g @google/gemini-cli
```

Or with Homebrew:

```sh
brew install gemini-cli
```

## Sign in

Run `gemini` in a normal terminal and choose **Sign in with Google**. It finishes in your
browser and remembers you. A `GEMINI_API_KEY` in your login shell works too. The app looks for
`~/.gemini/oauth_creds.json` or that key's name, and never reads either.

## Check that it works

```sh
gemini --version
```

Then run `gemini` once and ask it a question.

## What the app gives Gemini CLI

- The **Gemini CLI** preset, once `gemini` is on your PATH. It is hidden in the palette until
  then.
- A terminal panel whose edge shows working, idle or waiting.
- Its own worktree for each panel, if you turn on **Spawn Gemini CLI in a fresh worktree** in the
  palette.
- Review of what it changed since it started, and a place in the Needs you list.

## Known limits and fixes

- **No chat panel, no permission requests on the canvas, no cost.** Gemini asks in its own
  terminal, as it does anywhere else.
- **The preset is missing.** The app looks for CLIs once, at launch. Reopen the app after
  installing.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
