# YV: the lead from the menu bar, and by voice

**Pick up here**
- M1262 (pull request 379, merged 2027-01-01) is hold to talk. With it the lane's brief is done, except for the steps by hand below.

**Done**
- M1260: the panel, by typing: `src/main/voice-panel.ts`, `src/renderer/one/voice/`, `src/quick/preload.ts`. Closing the window hides it while work goes on.
- M1261: a question is answered in the panel (`sayToLead`), and what waits is read and answered in it (`state.decide`): `src/renderer/one/voice/panel/Look.tsx`.
- M1262: hold to talk. `src/main/voice-ear.ts` (the process and the permission), `voice-model.ts` (the download), `voice-worker.ts` (sound to text), `panel/use-talk.ts` and `mic.ts` (the page), `voice/Settings.tsx`.
  Files nobody owns that it touches: `build/builder-config.cjs`, `electron.vite.config.ts`, `src/host/electron-shim.ts`. Lent by YL: `src/renderer/eight/PromptBar.tsx` (a microphone that is held). And one entry in `src/shared/settings-schema.ts`.

**Next**
- The microphone in the app's own prompt bar, if it is wanted there. Other languages.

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
10. Hold to talk: open the panel and hold Space. Download the model. Hold again: macOS asks for the microphone, and the panel is still there after you allow it. Hold, say what you want, let go, read it, press Enter. The orange dot in the menu bar goes when you let go.
11. Say no in System Settings, Privacy, Microphone, and hold: the panel says so and its button opens that page.
12. Install an update, and see whether macOS asks for the microphone again.
13. Turn on "Read the lead's answers aloud" in Settings, Voice, ask something, and press Escape while it speaks.
14. With VoiceOver on and no headphones, press the microphone once, talk, press again. What VoiceOver says itself should not be in the sentence, and it should read the sentence to you afterwards.

**For the others**
- The app's window can be hidden for hours with work going on. `document.hidden` is true then, though Chromium does not know it: use it to stop drawing, never to stop work, and do not wait for a paint before work goes on.
- A question or a stopped agent opens from the panel by `go({ level: … })`, the same as from the floor.
