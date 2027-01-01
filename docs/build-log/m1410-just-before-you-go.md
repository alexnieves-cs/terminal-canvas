# M1410: What was added just before a switch of workspace is kept, and a scroll that leans goes on

- **A switch saved the canvas as it was last drawn.** A note that a workflow's step or a plan's line had added a moment before was
  not drawn yet: it was in neither workspace, and the answer said that it was there. The switch waits now until what was set
  before it is drawn, and then saves (`useWorkspaceVerbs.ts`). That is one drawing, a few milliseconds.
  The canvas's own save of that change goes out first, too: it came behind the switch, and wrote the one workspace's panels into
  the other until the switch was over.
- **Fingers that scroll a list do not go straight down.** One event that leaned sideways in the middle was taken for a slide to the
  next room, or for a zoom when it leaned only a little. Either keeps the wheel once it has begun, and so the rest of the scroll zoomed you out to the floor. In the middle
  of a scroll a lean is a swipe when three events in a row say so (`wheelLeans` in `gestures.ts`), and nothing is a zoom while
  the pointer is over the list. After a pause the first is a swipe. The events held back are added to the swipe.

**How it is checked.** `one-behind.flow.3`, `.4` and `zoom.lean.1` in the built app, `one-floor.hands.lean` for the rule.

**Not done**

- What changes while main is switching, a few milliseconds more, is still lost, and its save goes to the workspace you went to
  until the switch is over.
- The selection saved with a note added just before a switch is the one from before the note.
- A push that has become a swipe and then turns downward zooms, as before. So does one that began as a pinch.
- The events are made by a script. What a real trackpad sends, and whether three is the right number, needs a hand on a Mac.
