# The World view

The World view shows the same work as the canvas, as a 3D room. Each live agent is a robot at
its own desk, and each task is a floor that the task's agents stand on. Use it to see the whole
team at once: who is working, who is waiting on you, and who has stopped.

The canvas stays open underneath. Going to the World and back doesn't stop or restart anything.

## Turn it on

The World is part of Full mode. Open Settings, find **Simple or Full**, and pick **Full**. Then:

- press `⌘⇧W`, or
- press **World** on the **2D | World** switch at the top left of the canvas.

Press `⌘⇧W` again, or **2D**, to go back. The canvas comes back where you left it.

## Read the room

- **The name pill** over a robot shows its name, and its dot shows its state in the canvas's
  colours. When two pills would sit on top of each other, the one further back shrinks to its dot.
  Move the camera closer to bring its name back.
- **A request** sits above the pill of any agent that is waiting on you, with an amber bar on its
  left edge. The count of waiting requests is shown over the room.
- **A task's floor** carries the task's name on a small sign.
- **Pick a robot** (click it, or use the keys below) to open its close-up on the left: what it is
  asking, what it is doing, and Approve, Deny and Reply. The camera moves so the robot stays in
  view beside the close-up.

## Move around

| Do this | To |
|---|---|
| Drag | Orbit around the room |
| Shift-drag | Pan |
| Scroll or pinch | Zoom toward the pointer |
| `⌘0` | Fit the room: frame every robot |
| `⌘1`, `⌘2`, `⌘3` | Work, Plan or Map distance |
| `]` and `[` | Pick the next or previous robot |
| `L` and `Shift+L` | Next or previous lens |
| `F` | Follow the picked robot |
| `⌘J` | Go to the next agent that needs you |
| `Enter` | Move in on the picked robot |
| `⌘↵` | Open the picked robot's panel on the canvas |
| `Esc` | Close the close-up, or leave the World |

The **Camera** button at the bottom left opens the same list, with buttons for each one.

## Lenses

The bar under **2D | World** shows the same agents five ways. Each lens answers one question:

| Lens | Question |
|---|---|
| **Studio** | What is each agent doing right now? The robots at their desks, with what they are working on floating over each desk. |
| **Web** | Who is working with whom, and on what? Agents are lights, files are small blocks, and lines run the way the work went. |
| **City** | Where in the code is the work happening? Folders are districts, and a file is a building as tall as its change. |
| **River** | What happened, in what order? Each agent is a lane that runs back through the last hour. An amber gate is a time it waited for you. |
| **Hall** | What got finished? Each finished task is a crystal, with the newest at the front. |

**Show as a list** gives the same facts as rows of text.

**Click anything** in a lens to see what it is. A card on the right gives its facts, with links
to the files or agents it connects to. Whatever it is connected to stays lit and the rest dims.
This works in every lens, so you can pick a file in the City and switch to the Web to see who
worked on it. `Esc` closes the card. The **Find** field does the same for a name, a path or a
task title. **Key** explains what each lens's shapes and colours mean.

In the City, a building's lit windows show how recently that file was written. The low blocks
around them are files nobody has touched this hour.

**Director** moves the camera to whatever matters most at the moment, with a caption at the
bottom. **TV** hides the buttons so the room can run on a second screen (`Esc` to leave).
**Replay hour** plays the last hour at 60 times speed. **Sound** is off until you turn it on.

## Accessibility

- When you pick a robot with `]` or `[`, a screen reader says its name, its state, and where it
  is in the list (for example, "Codex, needs you. 2 of 6.").
- With reduced motion turned on in macOS, the move between the canvas and the World is a short
  fade, and robots appear without growing in.
- On a Mac without WebGL, the World shows a flat list of the same agents, with the same words and
  the same buttons.
