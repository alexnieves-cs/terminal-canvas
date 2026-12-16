# M898 and M899: the two red nightly checks on Electron 45

The nightly full run went red three nights of four after 6.6.0 (issue #248), on two checks that
both passed on the 6.6.0 and 6.6.1 candidates.

## M898: a browser pane could stay without its webContents id for good

**Seen.** `verify:panels:product browser.1`, 13 Dec (run 49174924334) and 16 Dec (run
49705749768), the same shape both times: the guest was attached, had navigated, and showed the
right url (`data-browser-live` yes), but `data-browser-wc` was never set after 20 s, so
`browser:read` was never asked.

**Cause (app).** `BrowserNode.tsx` read the guest's webContents id in its `did-attach` handler
only, and a throw from `getWebContentsId()` there was swallowed with nothing trying again. The
url came from the later navigation events, which kept working. A pane in that state refuses
Read page and Capture for its whole life, for a person as much as for the check.

**Fix.** The read is idempotent and tried again on `dom-ready` and on every later guest event
(navigation, load start and stop) until it lands once. A non-positive id counts as not landed.

## M899: paste.image.1 read the screen before the terminal had drawn the paste

**Seen.** `verify:panels:core paste.image.1`, 15 Dec (run 49456344110): the .png was written and
its path arrived at the PTY inside both bracket markers (`echoedPath` true, read from the real
PTY echo), but `bracketed` was false.

**Cause (check).** `bracketed` is a lookup of `200~` on the focused terminal's SCREEN, read once
straight after the echo check. The echo is in the scrollback log the moment main reads it; the
screen gets the same bytes a hop later, over IPC and through xterm's async parser. Since M802
the clipboard read in main is async too, so the path lands later and the single read could come
first. The app did the right thing: the bytes were bracketed.

**Fix (test only).** The screen read waits up to 4 s, and the detail names the focused panel at
the read.
