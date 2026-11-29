<p align="center">
  <img src="docs/assets/logo.png" alt="Terminal Canvas" width="112" height="112">
</p>

# Terminal Canvas

<p align="center">
  <strong>Run coding agents side by side. Review every change.</strong><br>
  Claude Code, Codex and plain shells each get a real terminal on one canvas.
  See which one needs you, review what each one changed, and wake up to finished work.
</p>

<p align="center">
  <a href="https://github.com/alexnieves-cs/terminal-canvas/actions/workflows/verify.yml"><img alt="verify" src="https://github.com/alexnieves-cs/terminal-canvas/actions/workflows/verify.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-blue.svg"></a>
  <a href="docs/guide/install.md"><img alt="Platform: macOS" src="https://img.shields.io/badge/platform-macOS-lightgrey.svg"></a>
  <a href="https://github.com/alexnieves-cs/terminal-canvas/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/alexnieves-cs/terminal-canvas?color=5edce6"></a>
</p>

<p align="center">
  <a href="https://alexnieves-cs.github.io/terminal-canvas/demo/"><strong>Live demo</strong></a> ·
  <a href="https://github.com/alexnieves-cs/terminal-canvas/releases/latest"><strong>Download</strong></a> ·
  <a href="https://alexnieves-cs.github.io/terminal-canvas/docs/"><strong>Docs</strong></a> ·
  <a href="https://alexnieves-cs.github.io/terminal-canvas/">Website</a> ·
  <a href="docs/release-notes/6.2.0.md">6.2 release notes</a>
</p>

<p align="center">
  <img src="verify/visual/goldens/wide.png" alt="The Terminal Canvas window: a workflow of four blocks on the canvas, the list of agents on the left with one marked needs you, and the activity feed on the right." width="920">
</p>

<p align="center"><sub>
  The real app. Every still on this page is one of the reference screenshots the visual check
  compares against, painted on a Mac from sample data.
</sub></p>

> **Status: `v6.2.0`.** macOS, Apple silicon and Intel. Free and open source under MIT. The release is
> not signed yet, so macOS objects on first launch; [Install](#install) has the fix. Want a look
> first? The [live demo](https://alexnieves-cs.github.io/terminal-canvas/demo/) runs in your browser
> with scripted agents, nothing to install. Kits, wires and the Command page are in `main` but not
> in a release yet; [build from source](#install) to try them.

## Why

Coding agents run for minutes or hours. The usual way to run several is a wall of terminal tabs,
and the agent that stopped to ask you something is the one you do not see. Terminal Canvas puts
each agent in a real terminal on a canvas you arrange, and keeps track for you.

## What it does

- **Runs any agent CLI.** Every panel is a real terminal, so `claude`, `codex`, `gemini` or
  your own shell work as they do anywhere else. [Supported agents](docs/guide/agents.md).
- **Tells you who needs you.** A waiting agent lights its panel's edge and the dock count.
  `⌘J` goes to the next one.
- **Puts every ask on one page.** The Command page (`⌘⇧K`) lists what needs you, what is ready
  for review, what is working and what is queued, and `⌘↵` answers the ask in focus. Codex and
  other CLIs can ask too, with a standard terminal notification, when tmux is not in use.
- **Reviews each agent's work.** You see what that one agent changed since it started, and you
  commit from the canvas. [Review](docs/guide/review.md).
- **Keeps agents apart.** Each agent can have its own git worktree and branch.
- **Hands work on.** Draw a link between two panels. When the first finishes, the second starts
  with its output.
- **Adds panels without a new build.** A kit is a folder that adds one kind of panel, drawn in a
  sandboxed frame. The app ships five: Airspace, Chart, Scene, Shader and Vision. Turn one on
  from the palette with **Kits…**. [Kits](docs/kits.md).
- **Wires live data into kits.** Drag from a panel's output to a kit's input: a note's numbers,
  a terminal's lines or the Agents panel's table. Wire that table into Airspace and each agent
  shows as a craft over its folder, amber when it wants you.
- **Works overnight.** Give it a list of tasks, and come back to a queue of checked results.
  [Overnight](docs/guide/overnight.md).

The full list is in [docs/features.md](docs/features.md).

## Three ways to use it

**Several agents on one repository.** Start each in its own worktree and arrange them side by
side. When one asks a question, `⌘J` takes you to it.

**One task, start to merge.** Type what you want and pick a repository. The app makes a branch,
starts the agent, and shows you the diff when it is done.

**A night of work.** Queue tasks with **Run tonight**. They run one at a time, pause at your
usage limit, and wait for you in the morning queue.

<p align="center">
  <img src="docs/assets/night-film.gif" alt="Last night as a one-minute film: tasks start, a test watcher fails and passes, an agent stops for permission, and the morning queue lists the failed task first." width="720">
</p>

<p align="center"><sub>
  <b>The night as a film.</b> The app renders a batch as a 60-second MP4. This clip is that code
  run on a sample night.
</sub></p>

## A look around

<table>
  <tr>
    <td width="50%"><img src="verify/visual/goldens/rd-sessions.png" alt="The Sessions page: three agents that need you, above a table of every session grouped by task."><br><b>Sessions.</b> Who needs you, and every agent grouped by task.</td>
    <td width="50%"><img src="verify/visual/goldens/approval.png" alt="A review panel with a diff of one file, beside the list of what needs you and the request it is waiting on."><br><b>Review.</b> One agent's diff, and the request it is waiting on.</td>
  </tr>
  <tr>
    <td width="50%"><img src="verify/visual/goldens/rd-plan-palette.png" alt="The command palette filtered by the word plaid, listing two panels and matching commands."><br><b>Find anything.</b> <code>⌘K</code> searches panels, tasks, files and commands.</td>
    <td width="50%"><img src="verify/visual/goldens/rd-workspace.png" alt="The canvas with one task's panels, the panel list on the left and the inspector on the right."><br><b>The canvas.</b> One task's panels, with the inspector beside them.</td>
  </tr>
  <tr>
    <td width="50%"><img src="verify/visual/goldens/rd-world-overview.png" alt="The World view: agents standing in task rooms with name tags, and a While you were away summary."><br><b>The World.</b> The same layout in 3D, with a catch-up when you return.</td>
    <td width="50%"><img src="verify/visual/goldens/rd-world-focus.png" alt="The World view focused on an agent asking permission to edit a file, with Allow once and Deny in a side sheet."><br><b>Focus and act.</b> Answer an agent's request from a side sheet.</td>
  </tr>
</table>

## Install

1. Download the `.dmg` for your Mac from the [latest release](https://github.com/alexnieves-cs/terminal-canvas/releases/latest):
   `arm64` for Apple silicon, `x64` for Intel. Drag **Terminal Canvas** to Applications.
2. The release is not signed, so macOS blocks the first launch. Open **System Settings → Privacy
   & Security** and choose **Open Anyway**, or run:

   ```sh
   xattr -dr com.apple.quarantine /Applications/Terminal\ Canvas.app
   ```

   Only do this because you have read the source or trust its author. The app runs whatever
   commands you give it.
3. Install an agent CLI such as `claude` or `codex` and sign in to it once in a terminal.
4. Optional: `brew install tmux`, so agents keep running through a reload, and through a quit if
   you turn on *Keep agents running after quit* in Settings.

Or install with Homebrew. The repository is its own tap, so the tap needs its URL:

```sh
brew tap alexnieves-cs/terminal-canvas https://github.com/alexnieves-cs/terminal-canvas
brew install --cask terminal-canvas
```

To build from source instead (macOS, Node 20 or later, Xcode Command Line Tools):

```sh
git clone https://github.com/alexnieves-cs/terminal-canvas.git
cd terminal-canvas
npm install
npm run dev
```

More in the [install guide](docs/guide/install.md). Then follow [your first task](docs/guide/first-task.md).

## Keyboard

Every canvas shortcut uses `⌘`, because an agent's terminal uses every plain key.

| Keys | What it does |
|---|---|
| `⌘N` | Start a new task |
| `⌘K` | Find or run anything |
| `⌘J` | Go to the next agent that needs you |
| `⌘⇧K` | Open the Command page |
| `⌘Y` | Allow the pending request |
| `⌘⇧S` | Open Sessions |
| `⌘/` | Show every shortcut |

The [keyboard guide](docs/guide/keyboard.md) lists them all.

## Docs

| For | Read |
|---|---|
| Using the app | The [user guide](docs/guide/README.md): install, first task, review, overnight, agents, FAQ. |
| Choosing a tool | The [comparison](docs/guide/compare.md) with similar tools. |
| Making a panel kind | [Kits](docs/kits.md): the folder, its ports and wires, the `tc` commands it adds, and its checks. |
| What is in each release | [Release notes](docs/release-notes/). |
| Working on the code | [Development](docs/development.md), [architecture](docs/architecture.md) and [milestones](docs/milestones.md). |

## Verification

`npm run verify` is the whole check: every suite, a typecheck and a build, on a Mac runner for
every pull request. The screenshot check, `npm run verify:visual`, is run by hand on a Mac. What
it cannot prove is listed at the end of [docs/load-bearing.md](docs/load-bearing.md).
[Development](docs/development.md#verification) says how the suites are organised.

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Tried the
app or the demo? [Share feedback](https://github.com/alexnieves-cs/terminal-canvas/issues/new?template=feedback.yml);
it is a short form. Found a security problem? Report it privately, as [SECURITY.md](SECURITY.md)
describes.

## License

[MIT](LICENSE) © 2026 Alex Nieves
