# M802: Electron 43 to 45

**Part of RL7** (Dependabot triage, lane RL, EL lock). Dependabot's #135 bumps Electron from 43.8.7
to 45.6.1. Its Mac check failed before any suite ran: `electron-rebuild` could not find an ABI for
45 (`Could not detect abi for version 45.6.1`). This PR takes 45.7.0, the newest 45 when it was
written, pinned exactly as 43 was.

**Read first:** Electron's `docs/breaking-changes.md` for 44.0 and 45.0 (electronjs.org is not
reachable from the cloud runners; the file was read from the Electron repository). What applied
here, and what did not:

| Change | Here |
|---|---|
| 44: `clipboard` rebuilt on the W3C Clipboard API. Reads and writes return Promises; `readImage()` and the other narrow helpers are gone | **Applies, and two of the three callers broke silently.** See below. |
| 44: macOS 12 is no longer supported (13 Ventura or later) | **Applies.** The floor is written down in three places, below. |
| 44: `clipboard` removed from the renderer | No change: the renderer already uses `navigator.clipboard`. |
| 44: `openAsHidden`, Unity, ia32/armv7l, `select-client-certificate` with a null `webContents`, static ANGLE, `net.request` frame destinations | Not used. |
| 45: sandboxed preloads lose the `events`, `timers` and `url` shims and the `Buffer`, `setImmediate` and `clearImmediate` globals (`process` stays) | **Checked, not affected.** Since dev's window-sandbox change the main window's preload IS sandboxed (`verify:meta sandbox.1`). The built preload (`out/preload/index.js`, with Sentry's bundled preload) requires only `electron` and uses none of the removed names; it reads `process.platform`, which 45 keeps. `verify:canvas sandbox.run.1` loads it in a sandboxed window on the Mac runner. |
| 45: screen capture asks for `display-capture`; `window.open` children of unsandboxed windows get their own process | Not affected: the browser pane's session refuses every permission, and every `window.open` is denied. |
| 45: `contentTracing` writes Perfetto; ASAR descriptors only through `fs`; `requestStorageAccessFor` off | Not used (node-pty and `tc.js` are unpacked). |
| 45: `safeStorage`'s sync calls are deprecated, removed in 46 | **Still works in 45**, and moved to the async calls by M805 on the same branch (a data key the keychain wraps; [log](m805-safe-storage-async.md)). |

**The clipboard (the silent part).** `src/main/clipboard-read.ts` (new) holds the two reads main
makes, each awaited, over a clipboard passed in:

- **Paste from the Edit menu.** `menu.ts` sent `clipboard.readText()` straight down IPC. Under 44 that
  is a Promise, which IPC cannot clone, so the click threw inside main and nothing reached the
  canvas: Edit, Paste (and Cmd+V, which is that menu item) would have done nothing, with no error a
  person could see. The read is now awaited, and the window is taken at the click.
- **A pasted image** (into a chat, or into a terminal as a file). `readImage()` is gone; the image
  is the clipboard item with an `image/png` type, read as bytes. `agent-handlers.ts`'s two handlers
  are async now (`ipcMain.handle` already awaited them; the bridge type was already a Promise).
- Both reads return '' or null when the read fails, so a paste with nothing to paste stays `empty`.

The Electron-tier harnesses wrote the clipboard the 43 way too (`writeImage`, sync `readText`):
`verify-panels-core` (`ctx.paste.1`, `paste.image.1`), `verify-panels-flowchart`
(`flowchart.app.5`) and `panels-harness`'s clipboard file now use the 44 API, the image written as
a `ClipboardItem`.

**macOS 13.** `build/builder-config.cjs` sets `mac.minimumSystemVersion: '13.0'`, so macOS 12
refuses to open the app with its own message rather than the app failing at launch; the cask
gains `depends_on macos: ">= :ventura"`, so Homebrew refuses on 12 before downloading (cask-bump
rewrites only the version and sha256 lines, so the stanza rides through releases); the install
guide says macOS 13 or later, and that releases before 6.6 ran on 12.

**The rebuild.** `node-abi` 4.33.0 (under `@electron/rebuild`) did not know Electron 45; the lock
now has 4.43.0, which does. `@electron/rebuild` itself is unchanged.

**Checks.** `verify:file clipboard.read.1` (new): the two reads over a fake shaped like
Electron's clipboard (a PNG item among others, text, no image, a read that throws). Locally:
`npm run typecheck`, the build, `verify:file`, `verify:package`, `verify:links`. The Electron tier
(including the three clipboard checks above and node-pty rebuilt against 45) runs in the full
verify on the Mac runner before merge.

**What 46 and 47 will ask** (read ahead from the same file, so the next major has no surprise):

| Change | Here |
|---|---|
| 46: `safeStorage` sync calls removed | Done ahead by M805. |
| 46: `webContents.capturePage()` sizes in DIPs | Used for previews and the canvas PNG with `toPNG()`; the pixels are unchanged, only a `getSize()` would read differently, and none does. |
| 46: `unload` handlers no longer run on http(s) pages; `utilityProcess.kill()` returns a boolean | Neither used. |
| 47: the `console-message` event's positional arguments removed (the event object stays) | Only the harnesses read them (`scripts/shot.cjs`, `verify-panels-*`); they move to `event.message` with the 47 bump. The app does not listen. |
| 47: `document.execCommand('paste')` removed; `session.preconnect` deprecated | Neither used: paste arrives as `edit:paste` IPC. |

**For the 6.6.0 release notes** (there is no notes file for an unreleased version; the release
thread copies this line): "Terminal Canvas now needs macOS 13 (Ventura) or later. The 6.5 releases
are the last that run on macOS 12."

**Owed.** A look at the packaged app on a real Mac (`verify:packaged` is hand-run).
