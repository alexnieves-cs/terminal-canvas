# M1292: with no agent installed, one press opens a practice room with scripted agents

*Lane YF, 2026-12-24. Behind `labs.oneZoom`.*

The first card (M1291) sends somebody with no Claude Code to Terminal and back. That is one clear way to a real agent, and
until then there was nothing to see. Now the card's picture has a button, **See a practice room**, on those two steps
(not installed, not signed in) and nowhere else.

It opens a second window: the app's own new window over the played bridge of M1004 (`src/web/try`), with two rooms
at work, a sentence to try, and "Practice copy: the agents follow a script, and nothing runs on your computer".

- **It is a window of its own** because the app has to stay as it is behind it. `window.canvas` is one object in a page,
  and a page that swapped it for a played one would have to be trusted to swap it back.
- **It can reach nothing real**, by what it is not given (`main/practice-window.ts`): no preload, a session of its own
  that is not kept, no permission, no address but the app's own page files. A page on disk counts every file as
  `'self'`, so the last one is enforced on the session and not by the page's policy.
- **It has no menu keys.** The menu acts on the app's window, and ⌘N pressed in the practice room would open a terminal
  there. ⌘W closes the practice room.
- **A crash in it is its own.** The window closes and the card opens another. The app's crash guard does not count it, or
  a few practice crashes would use up the reloads the app's own window has.
- **The page is built with the app** (`src/renderer/practice.html`), so it is always the same version and
  needs no network. It adds one file of about 0.2 MB; the rest is shared. `practice.ts` says why it imports the app
  after the bridge and never beside it: built together, the static order is lost and the window stays empty.
- The page that is published separately is not republished here. When it next is, its note sits at the bottom left, and
  "Back to the current app", which led nowhere there, is gone.
- `one-first-live.cjs` says yes to fewer commands: nothing with `..` as a folder, and no quoted text joined to a word.

**Limits.** On a Mac, keys that belong to the menu bar do nothing in the practice room: copy and paste, and also hide,
minimise and quit. A menu row that is clicked still acts on the app's own window. On Linux the window has no menu bar.
The window was looked at on Linux, not on a Mac.
A call between pages (WebRTC) goes round the session's filter: direct UDP is turned off, a TCP relay is not. Only the app's own
code runs there. With a bare `%` in the path the app is installed at, the room stays empty.

**Two older checks had gone blind.** `chart.lazy.1` and `orch-zoom.3` read the first script the app's page names. With a
second page in the build there are two, and the first is only what the pages share, so both would have passed with the
charts or three.js back in the first load. They read every script now.

**Checks.** `scripts/verify-one-first-room.cjs` opens it in the built app from the card: what it can reach, one
window at a time, its crash and its closing. Not checked: menu keys, ⌘W, the missing menu bar, and calls between pages (WebRTC), whose
direct UDP is turned off by a policy.
`verify-one-first-way` 16 says when it is offered.
