# Set up Gemini CLI

Google's Gemini CLI runs in a terminal panel, with its state on the panel's edge. A chat panel
for it is in preview (below).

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

## Chat panel (preview)

A chat panel for Gemini CLI is in preview. Turn on **Show more agents in chat (preview)** in
Settings, under Labs, and it appears when you start a chat in a folder. It has been tested
against recordings of the real CLI, and has not yet been seen through a real signed-in turn, so
it stays off until you turn it on. It asks before running a tool, the way Copilot's chat does. It
shows no cost.

If the chat says the agent is not signed in, open Gemini CLI once in a terminal panel, sign in there,
then send again.

## Known limits and fixes

- **In a terminal panel: no permission requests on the canvas, no cost.** Gemini asks in its
  own terminal, as it does anywhere else. The chat panel (preview) asks on the canvas.
- **The preset is missing.** The app looks for CLIs once, at launch. Reopen the app after
  installing.

More: [Troubleshooting](troubleshooting.md), [Supported agents](agents.md).
