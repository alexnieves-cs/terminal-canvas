# YB state

Lane YB, a browser of its own for each agent. Only this lane writes here.

**Done**
- M1200: the browser and its limits, with no screen. One helper tried to break it and one
  read it cold; what they found is fixed and most of it has a check of its own.
- M1201: the doors, `tc browser` and the MCP tool, joined to the running app. One real Claude Code agent has used it on
  Linux, through `scripts/one-browser-live.cjs`.

**Next**
- M1202: its live picture on the agent's screen, with the ring, the line, take over and Stop. Built, in a pull request
  of its own after this one.
- Taking a page over from a real agent, seen working in the built app.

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
