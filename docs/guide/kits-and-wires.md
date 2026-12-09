# Kits, wires and the Command page

## Kits

A kit is a folder that adds one kind of panel. Its panel draws in a sandboxed frame: it can't
reach the network, your files, other panels or your agents. It only sees the values you wire
into it.

The app ships five: **Airspace** (each agent as a craft over its folder, in 3D), **Chart**,
**Scene**, **Shader** and **Vision**.

1. Open the palette (`⌘K`) and choose **Kits…**.
2. Pick a kit and read its review: what it takes in, what it sends out, and what it asks for (for
   example a heavy GPU budget).
3. Press **Turn on**, then **Add panel**.

A kit stays off until you turn it on, and only the Kits sheet can turn one on. `tc kit on <name>`
opens that review instead of switching it on. A saved kit panel whose kit is off reads "Kit not
available" and keeps its place.

From a terminal: `tc kit list`, `tc kit add <name>`, and a kit's own commands as
`tc <space> <verb>` (for example `tc chart clear`).

To write your own, see [Kits for authors](../kits.md).

## Wires

A wire carries values from one panel's output to another panel's input. Drag from the output
port on one panel's edge to an input port on another. Outputs today:

- a **note**'s numbers,
- a **terminal**'s lines,
- the **Agents** panel's table (every agent and what it is doing).

Wire the Agents table into Airspace and each agent shows over its folder, amber when it wants
you. Wire two notes of numbers into Chart and it draws them as lines.

A wire is saved on the panel it feeds, so undo, copy and paste work on it like on anything else.
From a terminal: `tc wire list`, `tc wire add <panel.port> <panel.port>`, `tc wire rm <id>`.

![Kits on the canvas: the Agents table wired into Airspace, and two notes wired into Chart.](../assets/screens/wires.png)

## The Command page

`⌘⇧K` opens **Command**: every agent on one page, grouped by what it needs from you, with the
ones that need you first. `⌘↵` answers the ask in focus with its default choice, which starts
with the oldest.

Agents other than Claude Code can say they need you too, by sending a standard terminal
notification (OSC 9, 99 or 777). Many CLIs can be set to do this.

![The Command page: three agents under Needs you beside three under Working.](../assets/screens/command.png)
