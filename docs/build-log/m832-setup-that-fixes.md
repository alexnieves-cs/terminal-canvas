# M832: setup that fixes (FR2)

Lane FR of the user-ready run (`docs/user-ready/PLAN.md`). **Held until after the 15 Dec launch**:
it changes the setup card.

**Before.** The setup card's agents step (the doctor, M643) said what was wrong with a row and
showed the line to paste, with a button named only "Copy". A signed-out CLI meant leaving the app,
opening Terminal, running the line there, and coming back to press Check again, which sat below
the list. A screen reader heard "Copy, Copy" (FR8 found it, `fr8.name.3`).

**Now.** Each row that needs something has its next step as a button, and one Check again sits under the list:

- **Not installed**: `Copy install line` copies the line. An install stays the person's to run.
- **No sign-in found**: `Sign in` opens a terminal panel on the canvas running the CLI's own sign-in
  (`claude`, `codex login`, `gemini`), in the home folder, through the canvas's one spawn door. The
  line is split into a binary and its words, never handed to a shell. The card steps aside to a
  slim bar ("Signing in to Codex CLI in the panel on the canvas") without a scrim and without
  trapping focus, so the panel can be typed into; `Back to setup` brings the card back, with its
  step, name and toggles intact, and checks again.
- Every row's button is named for its agent for a screen reader ("Copy the Gemini CLI install
  line", "Sign in to Claude Code in a terminal panel").

**After the critic.** A fresh-context critic judged screenshots of the card in every state. Real
findings, applied: a Check again on every row read as noise (one under the list now); with nothing
installed, Continue was greyed out under a sentence telling the person to continue with a plain
shell (it now works and says "Continue with the plain shell"); install lines ended in an ellipsis
(they wrap); the away bar's button looked native (it takes the card's button style); the step
column overflowed the card on a long line (`min-width: 0`). Kept as taste: the preview pane and
the subtitle wording.

The card still spawns nothing itself: `HostOverlays` passes `onSignIn`, which calls `onSpawn`.

**The walk starts signed out.** `verify:first-run:walk` (nightly, real app) already ran on a clean
HOME, so its Claude Code row read "no sign-in found". It now presses Sign in, waits for the fake
CLI's sign-in (run bare, the fake writes the credentials file the doctor looks for), presses Back
to setup, and checks the row turns signed in (`fr-walk.signin.1`). That is two more acts of the
person, so the pinned step count moves from 9 to 11. `fr-walk-fixture.4` (plain tier) checks the
fake's bare run on every PR.

**Checks.** `verify:onboarding fix.1` (the model: button words, names, argv), `fix.2` (the card:
each row's button, one Check again, no two buttons share a name), `fix.3` (the wiring: spawn
through `onSpawn`, focus not trapped while away, Back checks again, nothing spawned in the card).
All three were watched failing first. `verify:first-run fr-walk-fixture.4` was watched failing
before the fixture changed.

**Owed.** `verify:a11y fr8.name.3` is HELD for exactly this fault and now goes red with "take it
off HELD". The file belongs to the finished lane W, so the FR lane cannot edit it: request Q-010 in
`docs/streams/requests.md` asks the lead to make it a plain check. The walk's new steps need the
real app; this session's container cannot build node-pty for Electron, so they are proved by a
`verify-full.yml` run on the branch.

The sign-in sentence is unchanged on purpose: the guide's troubleshooting page quotes it
(`guide.truth.1`). Request Q-011 asks for that page to name the new button.
