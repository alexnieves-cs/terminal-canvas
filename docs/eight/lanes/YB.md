# YB: Browser control (M1200–M1209)

An agent opens a page, looks at it, clicks, types and scrolls, and you watch it happen on its screen.

**First pull request: the engine and its limits, with no screen.** A separate browser in main, driven through Electron's own
`webContents.debugger`. **Second: the doors** an agent asks through, in `tc` and the MCP server (`src/cli/tc.ts`, `src/cli/mcp.ts`). They are new: today a page
is read only as a step of a plan. Those files have no owner, so keep the edits small.

**Done when**
- An agent finishes a real job on a page (its own dev server first): open, read, click, type, wait, take a picture of it.
- **Limits are kept by main, not by the agent.** A room has a list of sites. By default only the exact
  address and port of a server that room itself started is on it. The rest of localhost is not: databases, other tools and the phone view live there. The limit covers
  redirects, frames, pop-ups and what the page itself asks for, not only the address opened. Another site, a download, a file chosen for upload or a password field stops and
  asks you. A payment is stopped where it can be recognised, and the app does not promise more than that.
- **Its browser has none of your sign-ins:** its own partition, emptied when the room ends. No saved password ever reaches it.
- **Stop works without the agent's help**, at once, from its screen, from the room and with the room's Stop everybody.
- Its screen shows the live page with a ring where it last clicked and a line saying what it is doing. You can take it over with
  the mouse and hand it back, the same way as a terminal.
- What it did (address, action, picture) goes into the record, so the proof can show it. Text it typed is scrubbed (`redactSecrets`).
- A page's words are data. Text on a page that tells the agent to do something never widens a limit. A check proves it with a hostile page.

**Watch for**
- `src/main/browser-read.ts` and `src/shared/browser-panel.ts` already hold the rules for what may be opened and read. Extend them.
- The app's own window must never be what the debugger is attached to.
- You own the frame of an agent's screen. How a chat agent's words are drawn in it (`ChatWork.tsx`, `moments.ts`) is YD's; the picture of a
  terminal and `paint.ts` are YS's.
