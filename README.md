<p align="center">
  <img src="docs/assets/logo.png" alt="Terminal Canvas" width="112" height="112">
</p>

# Terminal Canvas

<p align="center">
  <strong>Run a team of coding agents. See who needs you. Merge only what's proven.</strong><br>
  Agents do the work in real terminals. Each finished task comes back with a receipt: what you
  asked for, what changed, which checks passed on that exact version, and what is still unproven.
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
  <a href="docs/release-notes/6.6.1.md">6.6.1 release notes</a>
</p>

<p align="center">
  <img src="docs/assets/screens/decisions.png" alt="The Decisions page: a list of what needs you on the left, and on the right the receipt for one finished task, with what was asked, the two files that changed, the check that passed on this version, and nothing left unproven, above Accept and Send back." width="920">
</p>

<p align="center"><sub>
  Captured from the current build in the dark theme, with made-up sample data. Decisions, the canvas,
  Sessions and the palette are the <a href="https://alexnieves-cs.github.io/terminal-canvas/demo/">live demo</a>;
  Command and the kits are the desktop app.
</sub></p>

> **Status: `v6.6.1`.** macOS 13 or later, Apple silicon and Intel. Free and open source under MIT. The release is
> not signed yet, so macOS objects on first launch; [Install](#install) has the fix. Want a look
> first? The [live demo](https://alexnieves-cs.github.io/terminal-canvas/demo/) runs in your browser
> with scripted agents, nothing to install.

## Why

Coding agents run for minutes or hours. The usual way to run several is a wall of terminal tabs,
and the agent that stopped to ask you something is the one you do not see. Then the work arrives,
and the agent says it is done. Terminal Canvas keeps track of who needs you, and shows you what
was actually checked before you merge.

## What it does

- **Opens on what needs you.** Decisions (`⌘⇧D`) lists the questions, the failed checks and the
  finished work, one task at a time. **Accept** merges the exact version you read, and refuses if it
  changed since. **Send back** returns it to its agent with your words.
  [Decisions](docs/guide/decisions.md).
- **Follows rules you write.** "Documentation changes may merge into main when `npm test` passes"
  is one sentence in Settings. Anything it does not cover still comes to you.
  [Rules](docs/guide/rules.md).
- **Lets the proof travel.** A pull request opened from a task carries its receipt as a small
  file, and `tc verify` or the GitHub Action compares it with the change. [Proof files](docs/proof.md).
- **Drafts a team from a goal.** Write what should be true when the work is done. The app
  drafts a plan of agents, checks and a review that you read and edit, and nothing starts until
  you press **Run this team**. Then it starts each agent when its turn comes, runs the checks,
  and pauses with the reason when a check fails or it reaches the number of agents you allowed.
  [Run a team](docs/guide/team.md).
- **Runs any agent CLI in a terminal panel.** Each panel is a real terminal, so `claude`, `codex`,
  `gemini` or your own shell work as they do anywhere else. Approvals on the canvas, overnight
  batches and cost work best with Claude Code; Codex and Copilot get chat panels too.
  [Supported agents](docs/guide/agents.md).
- **Tells you who needs you.** A waiting agent lights its panel's edge and the dock count.
  `⌘J` goes to the next one.
- **Reviews each agent's work.** You see what that one agent changed since it started, and you
  commit from the canvas. [Review](docs/guide/review.md).
- **Keeps agents apart.** Each agent can have its own git worktree and branch.
- **Hands work on.** Draw a link between two panels. When the first finishes, the second starts
  with its output.
- **Adds panels without a new build.** A kit is a folder that adds one kind of panel, drawn in a
  sandboxed frame. Builds from `main` ship five: Airspace, Chart, Scene, Shader and Vision. Turn one on
  from the palette with **Kits…**. [Kits](docs/kits.md).
- **Wires live data into kits.** Drag from a panel's output to a kit's input: a note's numbers,
  a terminal's lines or the Agents panel's table. Wire that table into Airspace and each agent
  shows as a craft over its folder, amber when it wants you.
- **Turns over.** Press `⌘⇧O` and the window turns around. Its back is a watch movement, and each
  agent is a working part of it: running, stopped, or waiting for you. You can answer and accept
  from there. [The back of the window](docs/guide/the-back.md).

  <img src="docs/assets/screens/watch.png" alt="The back of the window: a mechanical watch movement in 3D, with one small movement for each agent, driving two large brass wheels." width="760">

- **Has extras you turn on.** Tournaments, flowchart shapes, the night film and fork
  are extras: each one is off until you turn it on in Settings, or turn them all on at once.
- **Works overnight.** Give it a list of tasks, and come back to a morning queue that says which
  results passed their check and which did not.
  [Overnight](docs/guide/overnight.md).

The full list is in [docs/features.md](docs/features.md).

## Three ways to use it

**Several agents on one repository.** Start each in its own worktree and arrange them side by
side. When one asks a question, `⌘J` takes you to it.

**One task, start to merge.** Type what you want and pick a repository. The app makes a branch,
starts the agent, and gives you a receipt to accept when it is done.

**A night of work.** Queue tasks with **Run tonight**. They run one at a time, wait for you in the
morning queue, and with Claude Code pause at your usage limit and resume when it resets.

<p align="center">
  <img src="docs/assets/night-film.gif" alt="Last night as a one-minute film: tasks start, a test watcher fails and passes, an agent stops for permission, and the morning queue lists the failed task first." width="720">
</p>

<p align="center"><sub>
  <b>The night as a film (an extra).</b> The app renders a batch as a 60-second MP4. This clip is that code
  run on a sample night.
</sub></p>

## A look around

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screens/canvas.png" alt="The canvas: one task's four panels, Claude Code at work and Codex asking to edit a file, beside a test watcher and a diff."><br><b>The canvas.</b> Every agent in a real terminal, where you put it.</td>
    <td width="50%"><img src="docs/assets/screens/command.png" alt="The Command page: three agents under Needs you, Claude asking to edit a file, Codex asking to run a migration on staging and Claude asking to rebuild a search index, beside three agents under Working."><br><b>Command.</b> Every ask on one page. <code>⌘⇧K</code> opens it and <code>⌘↵</code> answers.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/assets/screens/sessions.png" alt="The Sessions page: the agents that need you in a row of cards, above a table of every session grouped by task with its agent, folder, branch and state."><br><b>Sessions.</b> Who needs you, and every agent grouped by task.</td>
    <td width="50%"><img src="docs/assets/screens/palette.png" alt="The command palette filtered by the word recipe, listing the agent panels, test watcher and diff for that folder above matching commands."><br><b>Find anything.</b> <code>⌘K</code> searches panels, tasks, files and commands.</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/assets/screens/wires.png" alt="Kits on the canvas: the Agents table wired into the Airspace kit, which shows each agent in 3D and counts three that need you; two notes of numbers wired into the Chart kit, which draws uploads and retries as lines; two agents at work on the right."><br><b>Kits and wires.</b> Drag from one panel's output to another's input. Here the Agents table feeds the 3D Airspace and two notes feed a Chart.</td>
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
| `⌘⇧D` | Decisions, and back to the canvas |
| `⌘⇧K` | Open the Command page |
| `⌘Y` | Allow the pending request |
| `⌘⇧S` | Open Sessions |
| `⌘⇧O` | Turn the window over |
| `⌘1` `⌘2` `⌘3` | Work, Plan and Map zoom levels |
| `⌘/` | Show every shortcut |

The [keyboard guide](docs/guide/keyboard.md) lists them all.

## Docs

| For | Read |
|---|---|
| Using the app | The [user guide](docs/guide/README.md): install, first task, review, overnight, agents, FAQ. |
| Choosing a tool | The [comparison](docs/guide/compare.md) with similar tools. |
| Making a panel kind | [Kits](docs/kits.md): the folder, its ports and wires, the `tc` commands it adds, and its checks. |
| What is in each release | [Release notes](docs/release-notes/). |
| What comes next | The [roadmap](docs/roadmap.md): what is planned, in progress and just shipped. |
| Working on the code | [Development](docs/development.md), [architecture](docs/architecture.md) and [milestones](docs/milestones.md). |

## Verification

`npm run verify` is the whole check: every suite, a typecheck and a build. A pull request runs
the fast part, `npm run check` (the plain-node suites and the build), on a Mac runner; the whole
harness, real-Electron suites included, runs on `dev` every night. What it cannot prove is listed at the end of [docs/load-bearing.md](docs/load-bearing.md).
[Development](docs/development.md#verification) says how the suites are organised. The pictures on
this page are captures of the current build;
[CAPTURE.md](docs/assets/CAPTURE.md) says how to re-take each one.

## Contributing

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the
[good first issues](https://github.com/alexnieves-cs/terminal-canvas/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22). Tried the
app or the demo? [Share feedback](https://github.com/alexnieves-cs/terminal-canvas/issues/new?template=feedback.yml);
it is a short form. Found a security problem? Report it privately, as [SECURITY.md](SECURITY.md)
describes.

## License

[MIT](LICENSE) © 2026 Alex Nieves
