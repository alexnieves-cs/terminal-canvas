# ZF: Camera and Floor (M1100–M1109)

One zoom from the whole floor to a single receipt, with no page change anywhere. You also own the frame the other
four parts sit in: `src/renderer/one/OneZoom.tsx`.

**First pull request, today: make the covered canvas deaf.** The 7.x canvas listens for keys on `window` in capture and
gets edit commands from the menu (`edit:undo`, `edit:paste`, `canvas:reset`, `attention:jump`), and `inert`
stops neither. With the new window open, Delete can remove a panel nobody sees. One gate, not a line in each of the
forty-odd listeners, and a check that no 7.x shortcut or menu command changes anything while the window is open. It must not silence
everything: copy, paste and undo in a field or a terminal of the new window arrive through the canvas's own `edit:*` listeners
(`useCanvasClipboard.ts`, `useHistoryVerbs.ts`), so those still have to reach what has focus. The canvas's files are ZC's until it
finishes: agree any edit there with ZC. The existing `installLinuxKeys` in `main.tsx` shows where a page-wide gate can sit.

**Done when**
- Wheel, pinch, drag and keyboard move through Floor, Room, Screen and Proof as one camera. Zooming in on a
  thing goes to that thing. Any flight can be interrupted, and comes back exactly.
- The Floor shows every room: who is in it, what each agent is doing, what waits for you, and an agent
  moving between rooms when the lead lends it. Every fact is one the app recorded.
- Zooming in never shows a blank: the next level is drawn before it is reached.
- The whole of it works from the keyboard, with a plain list of rooms for a screen reader. Reduce Motion gets a fade.
- Frame time is measured on the Mac runner with thirty agents, before and after, and written down.

**Build on:** ZC's camera store (one instance for this window; the canvas has its own), ZM's ground and agent
shape. ZC is still working when you start: do the key gate and the Floor's contents first.

**Keep** `RoomRunner`, `LeadKeeper` and `RuleAccept` mounted at every level. They do the work.

**Watch for:** a camera that scales a live terminal blurs it and can resize it. Screens at rest are drawn at true
size; agree with ZV how the switch happens. The traffic lights and the window's drag area need room.
