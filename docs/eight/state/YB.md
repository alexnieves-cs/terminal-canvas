# YB state

Lane YB, a browser of its own for each agent. Only this lane writes here.

**Done**
- M1200: the browser and its limits, with no screen and nothing calling it yet. One helper tried to break it and one
  read it cold; what they found is fixed and most of it has a check of its own.

**Next**
- The doors an agent asks through, in `tc` and the MCP server.
- Its live picture on the agent's screen, with the ring, the line, take over and Stop.
- What it did, in the record.

**Blocked**
- Nothing.

**By hand, on a real Mac**
- None yet. What needs one: that no system window opens for a passkey, a certificate or a print, and that
  `lsof` and `ps` find a dev server an agent started, and how long that look takes.

**Without a check**
- The certificate handler and the pretend passkey device.

**Not tried live**
- A site on the internet. The container this was built in lets no program out directly, so the name lookup and the
  tunnel for `https` are checked with made-up names on this machine only.
- A network that needs its own proxy. The browser's proxy dials straight out, so there an outside site will not open.
