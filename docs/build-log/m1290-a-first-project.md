# M1290: a practice project a first room can work on, whose change can be seen

*Lane YF, 2026-12-24.*

A first room needs a project that is small, real and slightly interesting, and whose first change a person can
look at. The one from M836 (a slug function with a failing test) is right for one agent and one check. It gives a
room nothing to see. It stays as it is, for the new-task sheet.

**What was made.** `skyline`: forty lines of `sh` and `awk` that draw a name as a city at dusk, one building a
letter. The goal that comes with it is "Write the name under the skyline". It is one line of drawing with honest
ways to be wrong (`Smith & Sons` breaks the SVG, a long name runs off the side), so the agent that tries to break
it has something true to find. `make test` is its check, in a Makefile, because that is where the lead looks.

- It lives in the app's data folder and not in the temp folder. A room lasts longer than macOS keeps temp files.
- It gets a git name of its own when the machine has none. A new Mac has none, and then no agent could commit and
  no change could be accepted.
- The person's hooks and signing are left out of the one commit the app makes. They stay on for everything after.
- `practice:picture` runs the project's script for a name and gives back the picture. It runs only in a folder the
  app made, for five seconds, up to half a megabyte, and without the login shell's variables. The window may only
  show it as an `<img>`, where nothing in it can run.

Nothing shows any of this yet. The first card (M1291) does.

**Checked:** `verify:one-first-practice` runs the real git and the real script, on a home folder with no git name
and somebody else's hooks.
