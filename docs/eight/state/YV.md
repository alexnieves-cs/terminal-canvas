# YV: the lead from the menu bar, and by voice

**PAUSED by Alex on 2026-12-24, 04:06Z. Pick up here**
- M1260 is pull request #338, not merged. Its source is as reviewed at `fb298bb`: Mako and Wren found nothing that must be fixed there, and three Mac rounds passed 30 of 30. The pull request still names them at `0135ec7`, so `line` is red.
- One thing is open. On one Mac round of `0135ec7`, `stay.1` failed: the note "your rooms go on working" was gone too soon after the window closed. Not explained yet. Two guesses, neither proven: the panel's `blur` hides it, or a late `show` of the app's window does (Electron's `show` on a Mac follows whether the window is covered). Both are in `src/main/voice-panel.ts`.
- `scripts/verify-one-voice-probe.cjs` writes down those events on a Mac. Its first run (51504858428) was cancelled by the pause. Run it: `verify-full.yml`, `only=one-voice-probe`, `times=3`. Then delete it: it must not reach `dev`.
- `stay.7` is explained: with the window visible the runner takes 1.7 to 4.0 s for the same loop, so hiding is not what slows it. One earlier round took 5,989 ms, close to the 6 s limit.
- Small, from Wren: `dead.3` can go red on a slow Mac when the crash guard's 60 s have passed. Crash again until `isCrashed()` stays true, up to four times.
- Then: merge `dev` in, a last look by both, new commit names in the pull request, merge, tell the lead thread.
- After that, the second pull request. `sayToLead(engine, { text, roomId? })` is on `dev` (#336, `src/renderer/one/answers/say.ts`), and so is `state.decide.for('the menu bar', …)` (#333).
- Voice, looked into and not decided: `sherpa-onnx` 2.0.4 (Apache-2.0, WASM, 16.8 MB, nothing native to sign) in a process of its own, with a streaming English model of about 72 MB that is asked for before it is fetched. The dependency needs the lead's yes.

**Done**
- M1260: the panel, by typing: `src/main/voice-panel.ts`, `src/renderer/one/voice/`, `src/quick/preload.ts`. Closing the window hides it while work goes on.

**Next**
- What waits, its short proof, accept and send back in the panel, through the proof lane's `decide`.
- The lead's answers in the panel, through the lead lane's `sayToLead`.
- Hold to talk, with speech turned to text on the Mac.

**Blocked**
- Nothing.

**By hand, on a real Mac**
1. Settings, turn on the One zoom window. Write in another app, press ⌃⌥Space. The panel is under the menu bar item, you can type at once, and the other app's menu bar stays.
2. Press Escape and type: the letters land in the other app.
3. The same over an app in full screen, and with a second display.
4. Start something, close the window. The panel says once that the rooms go on. Leave it ten minutes: the room has moved on.
5. Click the menu bar item twice: the panel opens and goes.
6. Click the Dock icon: the window is back. ⌘Q quits with the window hidden.
7. The mark in the menu bar reads well in light, dark and over a busy wallpaper. The other mouse button opens the menu.
8. Turn notifications on, close the window with work going on, and click the one that comes: the window is back.

**For the others**
- The app's window can be hidden for hours with work going on. `document.hidden` is true then, though Chromium does not know it: use it to stop drawing, never to stop work, and do not wait for a paint before work goes on.
- A question or a stopped agent opens from the panel by `go({ level: … })`, the same as from the floor.
