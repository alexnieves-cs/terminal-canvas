# YV: Voice and menu bar (M1260–M1269)

The lead, from anywhere on the Mac: a small panel under the menu bar, by typing or by talking.

**First pull request: the panel, by typing.** The menu-bar item and the system-wide keys exist (`src/main/menu-bar.ts`). They open a small window with the
lead's orb, the prompt bar and what needs you.

**Done when**
- From another app: press the keys, say or type a goal, and a room starts. Ask what is going on and hear or read the answer. See what waits, open its short
  proof, and accept it or send it back with a sentence.
- **Hold to talk.** Your words appear as you speak and nothing is sent until you let go and have seen them. **Accepting always takes a press**: a yes
  could come from anybody in the room, or from a video.
- **Speech is turned to text on the Mac.** No sound leaves it, nothing is recorded to disk, and the orb shows whenever the microphone is open.
- **It works with the main window hidden.** The rooms, the lead and Accept all run in that window, so today closing it stops them. With the new window on and rooms
  going, closing it hides it instead, and says so once. That is yours (`src/main/index.ts`), in your first pull request. It does not steal the keyboard from the app you are in after it closes.
- Where voice cannot work (no permission, no speech model on this Mac), it says why and typing still does everything.

**Watch for**
- Find out first what can do this offline from Electron on macOS 13 and later, with a free license and a sensible size. Chromium's own speech
  recognition needs a Google service, so it is out. Write down what you compared. A download is asked for, never silent.
- The app is not signed yet, so macOS may ask for the microphone again after each update. Say so where it is turned on.
- A second window is a second way in: give it a preload with only what it needs, and add it to the window checks (`docs/architecture.md`).
- What waits, its short proof and every answer go through the one door YR makes (`decide`).
- No runner here has a microphone. Done is: a recorded voice goes through the whole path on the Mac runner, and the last step by hand is written down for Alex.
- The lead's own code is YA's. Ask through its doors; do not copy it.
