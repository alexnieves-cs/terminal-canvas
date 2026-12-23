# M1132: the prompt bar, the lead and the plan, on screen

Behind `labs.oneZoom`, over M1131's desk and ZM's parts.

- **What a sentence does depends on where you are**, and the bar says which: on the floor it starts a room, in a room it
  adds to that room's plan, on a screen it goes to that agent and nothing is planned.
- **The repository and the rule are asked once you write**, not before. The repository is the one most of the canvas
  is in, or the last one. A room that cannot say where it works is asked about, never guessed. A folder without git is
  refused: each agent works in its own copy, and git makes those.
- **A dropped file goes by its path.** A pasted picture has none, so the app keeps it (`asset.put`) and that path goes.
- **The plan column** (`LeadPlan`) is a draft you can change until Start: titles, what each asks for, its check, and
  whether it is there. The number on Start comes from `openRoom`, the function that starts it. Then it is one line a task.
- **The lead's sheet** lists what it did, with who came and why, each with Undo. The line above the bar is the last one,
  for ten minutes. What went wrong takes that line's place and is read whole.
- **Words are kept when something fails.** The bar empties only when they arrived, and only of what was sent. A
  picture or file that could not be taken stops the send and says which.

- **What you wrote and did not send stays with its workspace.** Attached files do not: they go when you switch.
- **The keyboard is never left on nothing**: after a task is taken out it is on the next one, after Start or Discard on
  the plan's heading, after Undo on the list's heading or the bar.

**Limits.** An agent in a terminal cannot be told anything from the bar yet: that arrives with ZV's `tellAgent`
(M1121), which replaces the one in `say.ts`. A name is not tinted while it is typed. There is no microphone.

Checked by `scripts/verify-one-lead-bar.cjs` (Electron) over `src/web/one-lead/`, and once by hand in the built app with
a real planner: one sentence, a plan in 7 seconds for $0.04, Start, three agents hired. No agent ran, because the
part that starts them is ZH's.
