# YV: the lead from the menu bar, and by voice

**Pick up here**
- M1261 is the second pull request: the lead's answers and the door for decisions, in the panel. After it, hold to talk.
- Voice, looked into and not decided: `sherpa-onnx` 2.0.4 (Apache-2.0, WASM, 16.8 MB, nothing native to sign) in a process of its own, with a streaming English model of about 72 MB that is asked for before it is fetched. The dependency needs the lead's yes.

**Done**
- M1260: the panel, by typing: `src/main/voice-panel.ts`, `src/renderer/one/voice/`, `src/quick/preload.ts`. Closing the window hides it while work goes on.
- M1261: a question is answered in the panel (`sayToLead`), and what waits is read and answered in it (`state.decide`): `src/renderer/one/voice/panel/Look.tsx`.

**Next**
- Hold to talk, with speech turned to text on the Mac.

**Blocked**
- Nothing.

**By hand, on a real Mac**
1. Settings, turn on the One zoom window. Write in another app, press ⌃⌥Space. The panel is under the menu bar item, you can type at once, and the other app's menu bar stays.
2. Press Escape and type: the letters land in the other app.
3. The same over an app in full screen, and with a second display.
4. Start something, close the window. The panel says once that the rooms go on. Leave it ten minutes: the room has moved on. The same with the window left open behind an app in full screen.
5. Click the menu bar item twice: the panel opens and goes. Open it and click in another app: it goes.
6. Click the Dock icon: the window is back. ⌘Q quits with the window hidden.
7. The mark in the menu bar reads well in light, dark and over a busy wallpaper. The other mouse button opens the menu.
8. Turn notifications on, close the window with work going on, and click the one that comes: the window is back.
9. With work that waits: read it in the panel, send one back with a sentence, accept one. Do it while another app is in front, and again with the window closed.

**For the others**
- The app's window can be hidden for hours with work going on. `document.hidden` is true then, though Chromium does not know it: use it to stop drawing, never to stop work, and do not wait for a paint before work goes on.
- A question or a stopped agent opens from the panel by `go({ level: … })`, the same as from the floor.
