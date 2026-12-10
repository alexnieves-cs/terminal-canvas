# Linux (preview)

Terminal Canvas is built for macOS. A Linux build exists as a **preview**: it installs, opens,
and takes a new person from the setup card to a reviewed task, and every change to the app is
checked doing exactly that on Ubuntu. It is not a release yet, so it is not on the releases page
and it has rough edges, listed below.

## Get it

The preview is built on every change to the `dev` branch, for x64 only.

1. Open the [linux-preview runs](https://github.com/alexnieves-cs/terminal-canvas/actions/workflows/linux-preview.yml)
   and pick the newest green one. You need to be signed in to GitHub to download from there.
2. Under **Artifacts**, download `terminal-canvas-linux-preview`. It is a zip holding two files:
   a `.deb` and an `.AppImage`. Use one of them.

Each run keeps its files for 14 days.

## Install the .deb (Ubuntu, Debian and their relatives)

```sh
sudo apt install ./Terminal-Canvas-*-linux-amd64.deb
```

The app is then in your applications menu as **Terminal Canvas**, and `terminal-canvas` starts it
from a terminal. `apt` also offers `tmux` and `git`: say yes. tmux keeps your sessions running when
the app quits, and git is how every review is drawn.

To remove it: `sudo apt remove terminal-canvas`. Your canvas and settings stay in
`~/.config/Terminal Canvas` until you delete that folder.

## Run the .AppImage (any distribution)

```sh
chmod +x Terminal-Canvas-*-linux-x86_64.AppImage
./Terminal-Canvas-*-linux-x86_64.AppImage
```

An AppImage needs FUSE 2. If it says it cannot mount, either install it (`sudo apt install libfuse2`
on Ubuntu 22.04, `libfuse2t64` on 24.04) or run it without mounting:
`./Terminal-Canvas-*.AppImage --appimage-extract-and-run`.

If the window never opens and the terminal mentions the sandbox, your distribution blocks the
sandbox Chromium uses (Ubuntu 24.04 does this for AppImages). Start it with `--no-sandbox`, or use
the `.deb`.

## The keys

Every shortcut in this guide is written with ⌘, the Mac's Command key. On Linux:

- **Ctrl does what ⌘ does.** ⌘K is Ctrl+K, ⌘⇧N is Ctrl+Shift+N.
- **In a terminal or a text field, use Ctrl+Shift instead.** Ctrl there belongs to the shell or the
  field: Ctrl+C stops the running command, Ctrl+R searches its history, Ctrl+A selects the field's
  text. So in a terminal, Find or run anything is Ctrl+Shift+K. A shortcut that already has Shift in
  it (Ctrl+Shift+N) works once the terminal is not focused: click the canvas first.
- **Copy and paste are Ctrl+Shift+C and Ctrl+Shift+V**, everywhere, as in every Linux terminal.
- The Super key (the Windows key) is never used: your desktop keeps it.

Settings, Keyboard lists every shortcut in its Linux form.

## What is not there yet

- **Only x64.** No ARM build yet.
- **Not signed and not in a package repository.** There is no `apt` repository and no automatic
  update: install a newer preview the same way.
- **Labels in the app still say ⌘** in a few places outside Settings, Keyboard (button hints, the
  first-canvas guide). Read ⌘ as Ctrl.
- **A click with a key held** (⌘-click to add to a selection) still listens for ⌘, which on Linux is
  the Super key your desktop usually keeps. Use a drag to select several panels.
- **A shortcut you changed** in Settings, Keyboard for Undo, Redo, New panel or Flip keeps its
  default on Linux.
- **"This Mac"** is what the setup card calls your computer.

If something else is wrong, [tell us](https://github.com/alexnieves-cs/terminal-canvas/issues/new/choose)
and say it is the Linux preview.
