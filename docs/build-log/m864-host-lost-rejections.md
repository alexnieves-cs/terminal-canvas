# M864: a tab that lost the host no longer reports its in-flight calls as errors

**Found by a red check.** The host smoke test (`scripts/host-smoke.cjs`, the `smoke` job of
`host.yml`) failed once on pull request #169, which changes no app code:

```
FAIL smoke.errors.1 no uncaught error while the page ran
     Error invoking remote method 'update:check': the host connection closed
```

It passed on the one re-run, and on every other run that day. That is a race, and this is its cause.

**The cause.** In the hosted version a newer tab takes the session over and the older tab's socket is
told `replaced`. `src/host-web/ipc-renderer.ts` then rejects every call still in flight. The renderer
was written for Electron, where a window that loses main is gone and its calls never settle, so it
is full of `void window.canvas.x().then(...)` with no catch: the launch read
`window.canvas.update.check()` is one, and it asks the network, so on a slow answer it is still in
flight when the smoke test opens its second tab. The rejection had no handler, the browser reported
an uncaught error, and the test (rightly) counts those.

**The fix.** The rejection stays, so a caller that awaits is still told. The bridge remembers the
exact errors it made for a lost connection and, in an `unhandledrejection` listener, drops the
report of those and only those. The person has already been told why by the "open in another tab"
dialog. An error from the host that merely reads the same, or any other unhandled error, is still
reported. Only `src/host-web` changes: the Mac app does not load this file.

**Check.** `verify:host host.lost.1` (plain tier) loads the tab's `ipcRenderer` under node with a
fake socket, puts a call in flight, delivers `replaced`, and asserts: the awaiting caller gets the
error; the listener drops the report for it and for a call made after the loss; a look-alike error,
another error and a non-error reason are all still reported.

**Watched failing.** With the listener's `preventDefault()` removed, `host.lost.1` is red.

**Checked in a real browser.** Chromium (Playwright) with two unhandled rejections, one prevented in
an `unhandledrejection` listener: `pageerror` fired for the other one only. So what the listener
drops is exactly what `smoke.errors.1` counts.

Nothing owed.
