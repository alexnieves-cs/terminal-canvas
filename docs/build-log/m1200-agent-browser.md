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
looks like it pays. The element the agent named and the one under the pointer are both judged, in a script world the
page cannot reach. They are judged again after the pointer has moved there, and again after any question, because a
person may take a minute and a page can put another button in the same spot. A field is judged again once it has the
keyboard. Enter goes down first, and its second half, the part that presses a button, follows only if the
keyboard is still where it was. One yes is for one thing, once: that button and not its twin, those bytes and not what the file holds later. No is
remembered by what the person read, so opening the page again does not bring the question back. A command waits 90 seconds, then goes back to the
agent; the question stays, and the same command again joins it. What a page does by itself is refused
and never put to the person, so a page cannot nag; only what a press or an address led to is.

**How much it may take.** Eight browsers at once. A page that does not answer within 20 seconds is given up on, so a
page in an endless loop cannot hold an agent for ever. Closing a browser with a question open takes the question back;
after two of those the same question is not put again.

**Decisions, and what is not promised.**

- The limit is on the browser. An agent that can run `curl` can reach the same port with it.
- A payment is stopped where it can be recognised: by the words on the button, in English, and by a card field in the
  form. A page that hides both gets through.
- "Continue to payment" is a step to a page and does not ask. The press on that page does.
- A clickable box with no role and more than 120 letters of its own, in a group that takes the keyboard and holds a
  long text, is pressed without a question even when it says "Pay now". Found by the breaker, left for a later part.
- A no to a payment is remembered with the words the person read. A page that changes the words before the button can
  bring the question back. Each one still needs the person's yes.
- A PDF is not shown. Its page reads as empty.
- A button whose words count down ("Pay (9)") cannot be allowed until it has stopped.
- Pictures are pixels. A token on a page is scrubbed from its text and not from a picture of it, the same as the
  canvas PNG.
- A frame from another site is not readable, even when both sites are allowed. Enter and Space are not pressed in one.
- A page of the agent's can still be drawn to fool the person who reads the question. The question carries the words
  around the button, and always the site, which main knows by itself.
- On a Mac `lsof` does not show the sockets of other users. A program of the system on `127.0.0.1` beside a server of
  the room on every address, on the same port, would be taken for the room's. When only that program listens, the answer is that none does.
- The person's own proxy settings are not used, so on a network that needs one an outside site will not open.

**What was learned**

- An element of a frame can carry another frame's classes. `instanceof HTMLInputElement` said no to an input in a
  frame, and it was judged to be nothing. `browser-page.ts` asks by name instead.
- `DOM.getNodeForLocation` counts from the top of the page, and every other question from the top of the screen.
- When Tab has gone round the page and back into a frame with a process of its own, the page says that nothing has the
  keyboard. With such a frame on the page, that answer stops Enter and Space.
- A small download is on the disk before it can be paused. A no takes it away again.
- `Target.setAutoAttach` reaches one level. A frame two processes down was not attached, and its `print()` opened the
  system's window over the app. Each frame is now told the same.
- `writeHead` throws for a status such as 099, and in a response callback that is a fault of the whole app.
- A secret cut in half before scrubbing is not recognised. Scrub first, then cut.
- Electron hands over the first certificate in the keychain when a site asks and nobody listens. This listens.

**Checks.** `verify-one-browser-rules.cjs` (no browser, runs on every pull request), `verify-one-browser.cjs` (Electron:
a real job on a real server, then a hostile page that tries every way out while the site it wants writes down what
reaches it), and `yb-browser.*` in `verify:meta`.
