# M1260: the lead opens under the menu bar, and a closed window goes on working

With `labs.oneZoom` on, the menu bar item and the system-wide keys (⌃⌥Space) open a small panel from any app: the lead's
orb, a field, what needs you and what is going on. Off, the item and the keys do what they did in 7.0. By typing only.
Talking to it is the next step.

- **What it does.** A sentence starts a room in the repository the panel names, and "Somewhere else" takes the words to the
  app, where another one is picked. The plan comes to the panel, can be read there with the check of every task, and started
  there. Whatever else waits is one line that opens the app at that place. A room started here always asks before it merges.
- **It holds nothing.** The rooms and the lead stay in the app's window. An ask goes from the panel to main, to that window
  and back. When there is no window, main makes one without showing it. `docs/architecture.md` has the picture.
- **It does not take you out of your app.** On a Mac it is an NSPanel, shown without `show()` or `app.focus()`: it has the
  keyboard and the app you were in stays the one in front.
- **Closing the window hides it while work goes on**, and the panel says so the first time (`voice.json` remembers).
  "Work goes on" is a plan being written or waiting, or a task in a room that is not over and that you did not stop.
  While the page loads again, what was last known decides.
  With nothing going on, on quit, with a page that crashed for good, and with the switch off, closing is closing. The Dock brings a hidden window back.
- **What the page may ask is checked twice.** Main reads four asks and drops the rest (`parseQuickAsk`). The app's window starts
  work only in the folder it last offered, and starts a plan only when its version is the one that was read.
- **What is going on is worked out only while the panel is open**, because it reads every agent's state.
- **A hidden window would have stopped its rooms, so Chromium is not told that it is hidden.** Two things were measured. After five
  minutes hidden, a timer comes once a minute. And a page that is drawing at the moment it is hidden can stop altogether until it is
  shown again: on Linux in 10 of 19 tries, right after a plan was started. With `setBackgroundThrottling(false)` it was 0 of 18.
  The page is told by us instead (`one/voice/away.ts`): `document.hidden` is true and nothing moves, so it draws nothing. The same goes for
  a window put away by ⌘H or the yellow button.
- The menu bar item has a mark (`voice-mark.ts`, drawn in code), because a count of nothing leaves nothing to click. The old menu is
  on the other mouse button.

**Tried and dropped.** Chromium's `IntensiveWakeUpThrottling` switch: it mends the timers and not the stop. A `powerSaveBlocker` against App Nap: it would keep the Mac awake for as long as a room is open.

Checks: `verify-one-voice.cjs` (no window: the bridge, what may cross, the place, the sentences) and
`verify-one-voice-panel.cjs` (the built app, pressed from outside).

**Limits.**
- Finished work is opened in the app, not shown or accepted here. That comes with the proof lane's one door for answering.
- A question typed here starts a room. Answers come with the lead's lane.
- The number beside the mark is still the Dock's, which does not count plans that wait to be read.
- While the app is still opening its rooms, Start asks you to wait a moment. After half a minute it says that they did not
  open, and offers the app.
- `tc open` and `tc focus` bring a hidden window forward, as they always did.
- "Work goes on" is about the open workspace. A plan being written in another one does not keep a closed window.
- App Nap was not measured. By hand on a Mac: the steps are in `docs/eight/state/YV.md`.
- macOS says that a window was shown 20 to 50 ms after it was. Said of a window closed again by then, that put the note about the rooms away and
  let Chromium freeze the hidden page, with every room in it. Seen once on the Mac runner as the note going too soon; forced in `stay.11`. What sent
  it that one time was not caught: 48 closes with every event written down all went right. That it was shown or restored now counts only while it is on screen. That it was hidden always counts: macOS says it of a window another one covers, which is still on screen to Electron.
- The repository offered is the one work was last begun in, and the likely one only before that, and an agent's own copy is turned into the repository it is
  a copy of. Before, with an agent at work, the panel offered that copy, and the next sentence would have built on what the agent had not finished
  (`say.4`, `say.5`). The prompt bar's own guess can still do it; the lead's lane has been told.
