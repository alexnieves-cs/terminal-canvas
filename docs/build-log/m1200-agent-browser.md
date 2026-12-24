# M1200: an agent can have a browser of its own, and main keeps its limits

Lane YB, first part. No screen, no command and no caller yet: with `labs.oneZoom` on or off the app is as it was.
`src/main/browser-engine.ts` makes one hidden page for each agent and drives it through that page's own debugger.

**What it does.** Open, read, click, type, press, scroll, wait, go back, take a picture, give a file. A page is read
as lines from its accessibility tree, and each thing that can be used gets a name such as `e7`. The page's own words
are always inside quotes, so text on a page cannot make a name or a line.

**Which addresses.** A room's browsers may open the exact address and port of a server that room started, and sites
the person allowed for that room. Two walls keep it:

- The session's request hook sees every request with its kind, and stops links, redirects, frames and pictures.
- Every browser sends everything through its own proxy in main, which dials the address main chose. In the first
  trial a web socket opened by a service worker never reached the hook. The proxy stopped it. It is also what a name
  on the internet that leads back to this computer runs into.

`<-loopback>` in the proxy rules matters: without it Chromium goes to this machine's own addresses directly, and the
proxy looks as if it works.

**Whose server.** `browser-servers.ts` asks `lsof` and `ps`: a socket is the room's when its process is below one of
the room's agents, or still carries that agent's secret in its environment (a server started with `&` has lost its
parent). `localhost` means the room's own socket and never the other program on the other loopback address. When a
server ends and something else takes its port, the address asks again.

**What stops and asks.** Another site, a download, a file to give, a password, code or card field, and a press that
looks like it pays. It is judged from the element under the pointer at the moment of the press, in a script world the
page cannot reach. One yes is for one thing, once. No is remembered. A command waits 90 seconds, then goes back to the
agent; the question stays, and the same command again joins it. What a page does with no command running is refused
and never put to the person, so a page cannot nag.

**Decisions, and what is not promised.**

- The limit is on the browser. An agent that can run `curl` can reach the same port with it.
- A payment is stopped where it can be recognised: by the words on the button, in English, and by a card field in the
  form. A page that hides both gets through.
- Pictures are pixels. A token on a page is scrubbed from its text and not from a picture of it, the same as the
  canvas PNG.
- A frame from another site is not readable, even when both sites are allowed.
- The person's own proxy settings are not used, so on a network that needs one an outside site will not open.

**What was learned**

- An element of a frame can carry another frame's classes. `instanceof HTMLInputElement` said no to an input in a
  frame, and it was judged to be nothing. `browser-page.ts` asks by name instead.
- `DOM.getNodeForLocation` counts from the top of the page, and every other question from the top of the screen.
- A small download is on the disk before it can be paused. A no takes it away again.
- Electron hands over the first certificate in the keychain when a site asks and nobody listens. This listens.

**Checks.** `verify-one-browser-rules.cjs` (no browser, runs on every pull request), `verify-one-browser.cjs` (Electron:
a real job on a real server, then a hostile page that tries every way out while the site it wants writes down what
reaches it), and `yb-browser.*` in `verify:meta`.
