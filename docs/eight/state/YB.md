# YB state

Lane YB, a browser of its own for each agent. Only this lane writes here.

**Done**
- M1200: the browser and its limits, with no screen. One helper tried to break it and one
  read it cold; what they found is fixed and most of it has a check of its own.
- M1201: the doors, `tc browser` and the MCP tool, joined to the running app. One real Claude Code agent has used it on
  Linux, through `scripts/one-browser-live.cjs`.

**Next**
- PAUSED on 2026-12-24 at the person's word. Nothing starts or merges until they say to go on. Then, in this order:
  1. M1201, pull request #341. Its source is finished at a8049177 (engine suite 58 of 58, rules 12, doors 16, meta 84).
     The breaker said no to e004f52c for a late yes that covered changed words; 4d9dcd9e answers that. The reader said yes
     to dd1f15cb and has not read 565bb260 or 4d9dcd9e. Both were stopped before a verdict on a8049177. Get both, write
     the `Broke it:` and `Read it:` lines, merge, and tell lane YR, who waits to show the browser's record in the proof.
     The Mac run was green at dd1f15cb and has not been repeated since.
  2. M1202, the live page on the agent's screen, is built and not on GitHub. It is the bundle `yb-screen2.bundle` in the
     project's files, folder `2026-12-24-browser-lane` (`git fetch <bundle> yb-screen2`, on top of a8049177), with the
     same work as a patch beside it. No reviewer has seen it.
     Lane YR lent `src/renderer/one/proof/decide-list.ts` and `scripts/verify-one-decide.cjs` for it.
  3. In M1202, watching a real agent's page works in the built app. Taking it over there has not been seen to work:
     twice the live look (`TC_LIVE_LOOK=<folder>` with `scripts/one-browser-live.cjs`) found no page once it had pressed
     Take over. Not yet known whether the agent had simply finished and closed its browser. The look also never got into
     the room by the Room tab. The checks with a pretend page pass.
  4. The question's words on the agent's screen now read "May I do this in the browser?". `room/Between.tsx` (lane YM)
     still says "May I use Browser asks (request 1)?".

**Blocked**
- Nothing.

**By hand, on a real Mac**
- None yet. What needs one: that no system window opens for a passkey, a certificate or a print, and that
  `lsof` and `ps` find a dev server an agent started, and how long that look takes.

**Without a check**
- The certificate handler and the pretend passkey device.

**Not tried live**
- A Codex, Gemini or OpenCode agent using it. Only Claude Code is told
  that it has a browser; for the others the command works and nothing says so.
- A site on the internet. The container this was built in lets no program out directly, so the name lookup and the
  tunnel for `https` are checked with made-up names on this machine only.
- A network that needs its own proxy. The browser's proxy dials straight out, so there an outside site will not open.
