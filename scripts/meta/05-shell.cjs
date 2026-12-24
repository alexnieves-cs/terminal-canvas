/* verify:meta, part: the window, telemetry, the sandbox and the update check.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { join } = require('node:path')

module.exports = ({ ROOT, read, stripComments, ok }) => {
// M103 — browser.1. THE GUEST'S FIVE PROPERTIES, AS TEXT. `webviewTag: true`
// is the one setting Electron's own docs discourage, and the argument for it
// is that every property the docs warn about is closed by name in
// main/bootstrap/window.ts: the tag itself; `will-attach-webview` stripping any
// `preload` a page could set and forcing nodeIntegration OFF and
// contextIsolation ON; the browser partition's permission handler answering
// `false` (camera, mic, geolocation, notifications — every ask); the guest's
// own `setWindowOpenHandler` denying every new window; and the http(s) gate
// on the guest's `src`. None of these has a runtime symptom when removed —
// a page that reaches node prints nothing — so the source text is the check.
{
  const src = stripComments(read('src/main/bootstrap/window.ts') ?? '')
  const at = src.indexOf("'will-attach-webview'")
  const attach = at < 0 ? '' : src.slice(at, at + 900)
  const webviewTag = /webviewTag:\s*true/.test(src)
  const stripsPreload = /delete\s+webPreferences\.preload/.test(attach)
  const noNode = /webPreferences\.nodeIntegration\s*=\s*false/.test(attach) && /webPreferences\.contextIsolation\s*=\s*true/.test(attach)
  const srcGate = /\^https\?:/.test(attach) && /event\.preventDefault\(\)/.test(attach)
  const permission = /fromPartition\(\s*'persist:tc-browser'\s*\)[\s\S]{0,80}setPermissionRequestHandler\(\s*\([^)]*\)\s*=>\s*\w+\(false\)\s*\)/.test(src)
  const da = src.indexOf("'did-attach-webview'")
  const guestDeny = da >= 0 && /setWindowOpenHandler\(\s*\(\)\s*=>\s*\(\{\s*action:\s*'deny'\s*\}\)\s*\)/.test(src.slice(da, da + 600))
  ok('browser.1 main/bootstrap/window.ts turns the webview tag on and closes every property the docs warn about by name: will-attach-webview strips preload and forces nodeIntegration false / contextIsolation true, the guest src is gated to http(s), the persist:tc-browser partition denies every permission ask, and the attached guest denies every new window',
    webviewTag && stripsPreload && noNode && srcGate && permission && guestDeny,
    JSON.stringify({ webviewTag, stripsPreload, noNode, srcGate, permission, guestDeny }))
}

// browser.2 (the 2026-11-09 audit). THE SHELL WINDOW'S OWN NEW-WINDOW DOOR.
// `shell.openExternal` hands any scheme to the OS, and this handler is the one
// caller that does not pass through link-open.ts's http(s) rule. Removing the
// gate has no symptom (a web link still opens), so the source text is the check:
// the handler tests the url for http(s) before the open, and always denies.
{
  const src = stripComments(read('src/main/bootstrap/window.ts') ?? '')
  const at = src.indexOf('window.webContents.setWindowOpenHandler(')
  const body = at < 0 ? '' : src.slice(at, at + 400)
  const gated = body.replace(/\s+/g, ' ').includes('if (/^https?:/i.test(url)) void shell.openExternal(url)')
  const denies = /return\s*\{\s*action:\s*'deny'\s*\}/.test(body)
  const opens = (body.match(/shell\.openExternal\(/g) ?? []).length
  ok('browser.2 the shell window hands a new-window url to the OS only when it is http(s), and denies the window either way',
    gated && denies && opens === 1, JSON.stringify({ gated, denies, opens }))
}

// M112 — telemetry.3. THE MODULES THAT HOLD BYTES NEVER MEET THE SDK. A
// Sentry import in the env builder, the PTY manager, the credential store or
// the scrollback log is a second exit for exactly the data the scrubber
// exists to withhold; the boundary is the import graph, pinned as text, the
// shape check 21 uses. And the credential store's reader list (readers.1)
// stays exactly three — telemetry.ts is not one of them.
//
// Same honest limit as 20/21's own disclaimer, restated for this offender
// list: this greps each offender file's OWN source for the literal
// `@sentry/`, so a module that reaches the SDK through a one-hop wrapper
// (say `./telemetry-sink.ts`, which itself imports `@sentry/electron`)
// evades this check completely — the wrapper's name contains none of the
// strings this regex looks for. The five-file offender list is a HARDCODED
// SNAPSHOT of "the modules that hold raw bytes" as of M112, not a derived
// fact: a sixth such module added later is UNCHECKED by construction until
// someone adds it here. `telemetryReadsStore` has the identical limit —
// a bare substring match against `telemetry.ts`'s own source, so a
// destructured or aliased read routed through an intermediate module is
// invisible to it too. A green telemetry.3 is a guard on a rule, not a
// proof that no module can reach the SDK.
{
  const offenders = ['src/main/shell-env.ts', 'src/main/pty-manager.ts', 'src/main/credential-store.ts', 'src/main/scrollback-log.ts', 'src/main/telemetry.ts']
    .filter((f) => /@sentry\//.test(stripComments(read(f) ?? '')))
  const telemetryReadsStore = /credential-(store|verify|crypto)/.test(stripComments(read('src/main/telemetry.ts') ?? ''))
  ok('telemetry.3 no byte-holding module and not telemetry.ts itself imports @sentry; telemetry.ts never imports the credential store',
    offenders.length === 0 && !telemetryReadsStore,
    offenders.join(', ') || 'clean')
}

// M112 — telemetry.5 (fix round 1, CRITICAL). THE TRANSPORT'S WIRING, PINNED
// AS TEXT. The end-to-end hand check is owed (no DSN at hand — see the
// owed item in docs/load-bearing.md), so nothing in this repo's suites
// drives a real Sentry envelope across the IPC boundary. What IS cheaply
// and honestly reachable from plain node is the SHAPE that boundary
// depends on, so a later edit cannot silently reintroduce the exact
// failure fix round 1 found: Classic IPC mode with nothing exposing
// `window.__SENTRY_IPC__` in the main world, which sends the renderer's
// SDK fetching `sentry-ipc://…` instead — refused by the CSP with no
// error at all.
//
// Three textual facts, each one a thing that was WRONG before fix round 1
// and is checked here so it cannot quietly become wrong again:
//   1. `src/preload/index.ts` imports `hookupIpc` from the NON-side-effecting
//      `@sentry/electron/preload-namespaced` entry (never the plain
//      `/preload`, which runs it unconditionally at module load and cannot
//      be gated) and calls it INSIDE the `if (telemetryEnabled)` gate.
//   2. That file never re-imports `@sentry/electron/renderer` — the dead
//      `sentryRendererInit()` path fix round 1 removed, which ran in an
//      isolated world, captured nothing, and used the same doomed fetch.
//   3. `src/renderer/main.tsx` passes an explicit `integrations` array
//      naming `globalHandlersIntegration` to its own `init()` — with
//      `defaultIntegrations: false` and no explicit list, that init call
//      would install nothing at all, and the owed hand check would have
//      failed even if the transport worked.
//
// This is a guard on a SHAPE, not a proof the transport works: it cannot
// see whether `hookupIpc()` actually resolves before the renderer's own
// `init()` runs, or whether main's real `ipcMain` listeners receive a
// real envelope. That residual is recorded explicitly in the owed hand
// check (docs/load-bearing.md).
{
  const preloadSrc = stripComments(read('src/preload/index.ts') ?? '')
  const rendererSrc = stripComments(read('src/renderer/main.tsx') ?? '')
  const importsNamespacedHookup = /from ['"]@sentry\/electron\/preload-namespaced['"]/.test(preloadSrc) && /\bhookupIpc\b/.test(preloadSrc)
  const hookupInsideGate = /if\s*\(telemetryEnabled\)\s*\{\s*hookupIpc\(\)\s*\}/.test(preloadSrc)
  const noDeadRendererImport = !/@sentry\/electron\/renderer/.test(preloadSrc)
  const rendererHasGlobalHandlers = /@sentry\/electron\/renderer/.test(rendererSrc) && /globalHandlersIntegration/.test(rendererSrc)
  ok('telemetry.5 the preload exposes window.__SENTRY_IPC__ via the non-side-effecting hookupIpc(), gated and never paired with the dead renderer-SDK import; the renderer\'s own init() names globalHandlersIntegration rather than relying on defaultIntegrations',
    importsNamespacedHookup && hookupInsideGate && noDeadRendererImport && rendererHasGlobalHandlers,
    JSON.stringify({ importsNamespacedHookup, hookupInsideGate, noDeadRendererImport, rendererHasGlobalHandlers }))
}

// M804 — telemetry.collect.1. NOTHING IS COLLECTED BY DEFAULT, ACROSS SDK
// UPGRADES. `@sentry/electron` 8 removed `sendDefaultPii` and replaced it
// with `dataCollection`, whose every category defaults to ON. So (a) both
// init() calls pass `dataCollection: NO_DATA_COLLECTION` and neither passes
// the old option, and (b) the constant names every key of the INSTALLED
// SDK's `DataCollection` interface, each set off: a later SDK that adds a
// category (default on) turns this red instead of widening a crash report
// with no symptom. Read as text, the shape of telemetry.5; it cannot prove
// the SDK honours the object, only that nothing is left at a default.
{
  const mainSrc = stripComments(read('src/main/bootstrap/telemetry-init.ts') ?? '')
  const rendererSrc = stripComments(read('src/renderer/main.tsx') ?? '')
  const passes = (s) => /dataCollection:\s*NO_DATA_COLLECTION/.test(s) && !/sendDefaultPii/.test(s)
  const typeSrc = read('node_modules/@sentry/core/build/types/types/datacollection.d.ts') ?? ''
  const body = (typeSrc.match(/export interface DataCollection \{([\s\S]*?)\n\}/) ?? [])[1] ?? ''
  const sdkKeys = [...stripComments(body).matchAll(/^\s{4}(\w+)\?:/gm)].map((m) => m[1])
  const ours = stripComments(read('src/shared/telemetry-collection.ts') ?? '')
  const missing = sdkKeys.filter((k) => !new RegExp(`\\b${k}:`).test(ours))
  const onValues = /:\s*true\b/.test(ours) || /frameContextLines:\s*[1-9]/.test(ours) || /httpBodies:\s*\[\s*'/.test(ours)
  ok('telemetry.collect.1 main and renderer init() both pass dataCollection: NO_DATA_COLLECTION and never sendDefaultPii; the constant names every key of the installed SDK\'s DataCollection type and switches each one off',
    passes(mainSrc) && passes(rendererSrc) && sdkKeys.length > 0 && missing.length === 0 && !onValues,
    JSON.stringify({ main: passes(mainSrc), renderer: passes(rendererSrc), sdkKeys, missing, onValues }))
}

// Top-10 #10 (audit #18) — sandbox.1. THE MAIN WINDOW IS SANDBOXED, AND ITS
// PRELOAD CAN STILL LOAD. A sandboxed preload may `require` only `electron`;
// any other package import that is left as a require fails at load, the
// bridge never appears, and the app opens on a blank canvas. Three facts:
// (a) window.ts says `sandbox: true` and nowhere `sandbox: false`; (b) every
// VALUE import in the preload is `electron`, the bundled
// `@sentry/electron/preload-namespaced`, or a relative/@shared module (also
// bundled); no `require(`; (c) the preload build excludes `@sentry/electron`
// from externalizeDepsPlugin, so it is bundled rather than required.
// verify:canvas sandbox.run.1 loads the BUILT preload in a sandboxed window.
{
  const win = stripComments(read('src/main/bootstrap/window.ts') ?? '')
  const pre = stripComments(read('src/preload/index.ts') ?? '')
  const cfg = stripComments(read('electron.vite.config.ts') ?? '')
  const sandboxOn = /\bsandbox:\s*true\b/.test(win) && !/\bsandbox:\s*false\b/.test(win)
  const valueImports = [...pre.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1])
  const allowed = (n) => n === 'electron' || n === '@sentry/electron/preload-namespaced' || n.startsWith('.') || n.startsWith('@shared')
  const strays = valueImports.filter((n) => !allowed(n))
  const noRequire = !/\brequire\(/.test(pre)
  const bundled = /preload:\s*\{[\s\S]*?externalizeDepsPlugin\(\{\s*exclude:\s*\[\s*'@sentry\/electron'\s*\]\s*\}\)/.test(cfg)
  ok('sandbox.1 the main window is sandboxed, and its preload imports nothing a sandbox cannot load',
    sandboxOn && valueImports.length >= 1 && strays.length === 0 && noRequire && bundled,
    JSON.stringify({ sandboxOn, valueImports, strays, noRequire, bundled }))
}

// M123 — update.1. THE UPDATE CHECK NEVER REACHES THE NETWORK FROM A SUITE,
// AND NO PLAN MAY SWITCH IT ON. Three facts pinned as text, each with a
// silent failure behind it. (a) The setting `update.checkOnLaunch` exists,
// is a boolean and is NOT `planWritable`: a plan that could flip a
// launch-time network call has the shape of exfiltration, the same reason
// telemetry's keys carry no flag. Its default is ON since 6.0 (M474, the B6
// step: an unsigned build never hears of a fix otherwise), so the default is
// pinned as TRUE — a quiet flip back would silence every install. (b) `main/update-check.ts`
// imports no `https` — the fetcher is injected and the real one lives in
// `main/bootstrap/workspace-handlers.ts`, which no suite bundles — so it runs under plain
// node in verify:file. (c) No suite script holds a real fetcher: `https.get(`,
// an `https` module import, or a TEMPLATED `api.github.com/repos/${…}` url
// (a recorded fixture body carries the literal host — verify-panels and
// shot do — and is not a call). Same honest limit as telemetry.3: a
// wrapper module one hop away evades a substring grep.
{
  const { readdirSync } = require('node:fs')
  // Comments stripped FIRST: the entry's own comment says "never planWritable",
  // and a text check that read it would fail on the sentence explaining it.
  const schema = stripComments(read('src/shared/settings-schema.ts') ?? '')
  const start = schema.indexOf("id: 'update.checkOnLaunch'")
  const entry = start === -1 ? '' : schema.slice(schema.lastIndexOf('{', start), schema.indexOf('}', start))
  const settingOk = entry !== '' && /type: 'boolean'/.test(entry) && /default: true/.test(entry) && !/planWritable/.test(entry)
  const moduleSrc = stripComments(read('src/main/update-check.ts') ?? '')
  const moduleOk = moduleSrc !== '' && !/['"](node:)?https['"]/.test(moduleSrc) && /export (async )?function checkForUpdate/.test(moduleSrc)
  // M1310. One suite speaks TLS, to a server it starts itself: allowed while every address in it is this machine's.
  const own = read('scripts/verify-one-phone.cjs') ?? ''
  const ownOnly = [...own.matchAll(/\bhost: '([^']+)'/g)].every((m) => m[1] === '127.0.0.1') && !/https?\.(?:get|request)\(\s*['"`]/.test(own)
  const offenders = readdirSync(join(ROOT, 'scripts')).filter((n) => /\.cjs$/.test(n) && !(n === 'verify-one-phone.cjs' && ownOnly))
    .filter((f) => /https\.get\(|['"](node:)?https['"]|api\.github\.com\/repos\/\$\{/.test(stripComments(read(join('scripts', f)) ?? '')))
  ok('update.1 update.checkOnLaunch is a boolean, default true, not planWritable; main/update-check.ts imports no https (the fetcher is injected); no script under scripts/ holds https.get, an https import or a templated api.github.com url',
    settingOk && moduleOk && offenders.length === 0,
    JSON.stringify({ settingOk, moduleOk, offenders }))
}
}
