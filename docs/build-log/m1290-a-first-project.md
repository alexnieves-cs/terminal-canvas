# M1290: a practice project a first room can work on, whose change can be seen

*Lane YF, 2026-12-24.*

A first room needs a project that is small, real and slightly interesting, and whose first change a person can
look at. The one from M836 (a slug function with a failing test) is right for one agent and one check. It gives a
room nothing to see. It stays as it is, for the new-task sheet.

**What was made.** `skyline`: forty lines of `sh` and `awk` that draw a name as a city at dusk, one building a
letter. The goal that comes with it is "Write the name under the skyline". It is one line of drawing with honest
ways to be wrong (`Smith & Sons` breaks the SVG, large letters run past a short city), so the agent that tries to break
it has something true to find. `make test` is its check, in a Makefile, because that is where the lead looks.

- It lives in the app's data folder and not in the temp folder. A room lasts longer than macOS keeps temp files.
- It gets a git name of its own when the machine has none. A new Mac has none, and then no agent could commit and
  no change could be accepted.
- The person's hooks and signing are left out of the one commit the app makes. A hook or a signature set for every project works as usual after that.
- `practice:picture` runs the project's script for a name and gives back the picture. It runs only in a folder the
  app made, for five seconds, up to half a megabyte, and without the login shell's variables. The window may only
  show it as an `<img>`, where nothing in it can run.

**Limits.** The script an agent edited runs with the person's own access to files, as the project's own check does; main
cannot tell a press from any other call by the window. Old practice projects are not cleared away.

**Claude Code installed while the app is open can be started.** "Check again" found it and said so, and every start still
failed until the app was reopened, because the planner and the agents kept the path and the variables read at launch.
They are now refreshed when Check again gets an answer. And Claude Code's own installer puts it in `~/.local/bin` without
adding that folder to PATH, so the app looks there too. The other agents still need the app
reopened, and so does a variable somebody took out of their shell: agents keep the old value until then.

Nothing shows any of this yet. The first card (M1291) does.

**Checked:** `verify:one-first-practice` runs the real git and the real script, on a home folder with no git name
and somebody else's hooks.
