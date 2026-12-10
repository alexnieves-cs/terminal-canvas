# M891: the main window runs sandboxed

Top-10 item 10 (audit #18, refactor audit finding 12). `src/main/bootstrap/window.ts` set
`sandbox: false`, with a comment saying the preload needed `require('electron')`. That reason
doesn't hold: a sandboxed preload can still require `electron`. What actually blocked the
sandbox was the preload's two other imports.

- `os` (for `homedir()`). A sandbox has no `os`. Main now stamps `--tc-home=<home>` on the
  window's `additionalArguments` (from `app.getPath('home')`), the same way it already stamps
  `--tc-version` and `--tc-telemetry`. The hosted tab (`src/host-web/install.ts`) stamps the
  same flag from its host info.
- `@sentry/electron/preload-namespaced`. electron-vite's `externalizeDepsPlugin` left it as a
  `require`. The preload build now excludes `@sentry/electron` from that plugin, so the module
  is bundled in. It imports only `electron` itself. The built `out/preload/index.js` requires
  `electron` and nothing else (checked after `electron-vite build`).

The harness windows (`panels-harness.cjs`, `verify-canvas.cjs`, `shot.cjs`) also run sandboxed
now, with the same argv flag, so every Electron-tier suite loads the real preload under the
real sandbox.

## Checks

- `verify:meta sandbox.1`: window.ts says `sandbox: true` and never `false`. Every value import
  in the preload is `electron`, the bundled Sentry entry or a local module, and there's no
  `require(`. The preload build excludes `@sentry/electron`.
- `verify:canvas sandbox.run.1`: in a sandboxed window the built preload loads, `window.canvas`
  exists, and its `home` is the folder main passed.
- `verify:host host.preload.1` now expects two bare imports, not three, because `os` is gone.

## Owed

The first real launch of a signed or unsigned DMG with the sandbox on. The Electron tier proves
the preload loads, but nothing in it exercises a drag-and-drop file path (`webUtils`) inside a
real Finder drag. That stays on the manual list with the other drag checks.
