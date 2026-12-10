# Install

Terminal Canvas runs on macOS 13 (Ventura) or later, on Apple Silicon (M1 and later) and on Intel
Macs. Releases before 6.6 also ran on macOS 12.

## Homebrew

```sh
brew tap alexnieves-cs/terminal-canvas https://github.com/alexnieves-cs/terminal-canvas
brew install --cask terminal-canvas
```

Homebrew picks the right build for your Mac. `brew upgrade --cask terminal-canvas` gets a newer
release later.

## Download

1. Get the `.dmg` for your Mac from the [latest release](https://github.com/alexnieves-cs/terminal-canvas/releases/latest):
   the one ending in `-arm64.dmg` for Apple Silicon, or `-x64.dmg` for Intel. Not sure? Apple
   menu → **About This Mac**: *Chip: Apple M…* is Apple Silicon, *Processor: Intel* is Intel.
2. Open it and drag **Terminal Canvas** to Applications.
3. Open the app.

Releases before 6.1.1 had an Apple Silicon download only.

### Check the download

Each release lists a `SHA256SUMS.txt`. In the folder with the `.dmg`, `shasum -a 256 -c SHA256SUMS.txt
--ignore-missing` says whether your file matches.

Releases after 6.4.0 also give each `.dmg` a signed record of where it was built. With the
[GitHub CLI](https://cli.github.com) you can check it came from this repository's release workflow:

```sh
gh attestation verify Terminal-Canvas-arm64.dmg --repo alexnieves-cs/terminal-canvas
```

Use the name of the file you downloaded. It prints *Verification succeeded!* when the file is the
one the workflow built. This is not an Apple signature, so the step below is still needed.

Before a release is published, each `.dmg` is opened and the app copied out and started on a fresh
Mac of its chip, and installed and started again with Homebrew.

## If macOS refuses to open it

Releases are not signed with an Apple Developer ID yet, so macOS blocks the first launch. It says
either *"Terminal Canvas is damaged"* or
*"cannot be opened because the developer cannot be verified"*.
Either of these gets past it:

- Open **System Settings → Privacy & Security**, scroll to the notice about the blocked app and
  choose **Open Anyway**. On macOS 14 and earlier you can right-click the app and choose **Open**.
- Or clear the quarantine flag in a terminal, with the command below.

```sh
xattr -dr com.apple.quarantine /Applications/Terminal\ Canvas.app
```

Only do this because you have read the source or trust its author. The app runs whatever commands
you give it, by design.

## Install an agent

The app runs agent CLIs that are already on your Mac. Install at least one, and sign in to it
once in a normal terminal:

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) (`claude`)
- [Codex](https://github.com/openai/codex) (`codex`)

Others work too. See [Supported agents](agents.md).

The app asks your login shell which CLIs it can find. **Environment…** in the palette (`⌘K`)
shows what it found.

## Optional: tmux

```sh
brew install tmux
```

With `tmux` 3.0 or later, agents keep running through a window reload, and through a quit if you
turn on *Keep agents running after quit* in Settings. Without it the app works the same, and
sessions end with the window.

## Build from source

You need macOS, Node 20 or later and the Xcode Command Line Tools.

```sh
git clone https://github.com/alexnieves-cs/terminal-canvas.git
cd terminal-canvas
npm install
npm run dev
```

`npm run package` writes the `.app` and `.dmg` into `release/`.
[Developing Terminal Canvas](../development.md) has the details.

## Updates

The app checks GitHub for a newer release and tells you when there is one. It does not replace
itself. Download the new `.dmg` and drag it over the old app, or run
`brew upgrade --cask terminal-canvas` if you installed with Homebrew.

## Uninstall

`brew uninstall --zap --cask terminal-canvas` removes the app and its data. [Uninstall](uninstall.md)
has the steps for a download, and every place the app keeps something.

Next: [your first task](first-task.md).
