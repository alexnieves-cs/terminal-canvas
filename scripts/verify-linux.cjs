/* Run with: npm run verify:linux
   M886 (IN6). THE LINUX PREVIEW, pinned in plain node.

   What can go wrong without a red anywhere else:
     - the packaging drops a target, renames the binary linux-preview.yml
       launches, or starts publishing what is only a preview;
     - the modifier rule (shared/linux-keys.ts) drifts from the menu it leans
       on, so a Linux key fires twice or not at all;
     - the sign-in row goes back to "not looked" off a Mac, which is what kept
       FR1's walk red on Linux (fr-walk.signin.1, docs/build-log/M886.md).

   The installed walk itself is linux-preview.yml's: this suite needs no build,
   no Electron and no display. */
'use strict'
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const load = require('./lib/load-ts.cjs').createLoader('linux')

const ROOT = join(__dirname, '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const check = (id, loaded, test) => {
  if (loaded.mod === undefined) { ok(id, false, loaded.error); return }
  try {
    const r = test(loaded.mod)
    ok(id, r === true || (r && r.pass === true), r && r.detail !== undefined ? r.detail : undefined)
  } catch (error) { ok(id, false, String(error && error.message)) }
}

// ---- the packaging --------------------------------------------------------
const { linuxConfig, debConfig } = require('../build/linux-config.cjs')
const { buildConfig } = require('../build/builder-config.cjs')
const linux = linuxConfig()
{
  const targets = (linux.target || []).map((t) => `${t.target}:${(t.arch || []).join('+')}`).sort()
  ok('linux.config.1 the preview builds an AppImage and a .deb, both x64', JSON.stringify(targets) === JSON.stringify(['AppImage:x64', 'deb:x64']), JSON.stringify(targets))
}
{
  // A .deb without a maintainer address fails to build; a personal address
  // in it would be published with every download.
  ok('linux.config.2 the .deb names a maintainer by the GitHub no-reply address, and recommends tmux and git',
    /<[^>]+@users\.noreply\.github\.com>$/.test(linux.maintainer || '') &&
    JSON.stringify(debConfig().recommends) === JSON.stringify(['tmux', 'git']), linux.maintainer)
}
{
  // electron-builder.config.cjs is what electron-builder loads: the Linux keys
  // must be in it, and the Mac config verify:package pins must stay Linux-free.
  const loaded = require('../electron-builder.config.cjs')
  const mac = buildConfig()
  ok('linux.config.3 the builder entry carries linux and deb, and builder-config itself stays the Mac config',
    loaded.linux && loaded.linux.executableName === 'terminal-canvas' && loaded.deb !== undefined &&
    mac.linux === undefined && loaded.mac !== undefined && loaded.productName === mac.productName)
}

// ---- the workflow ---------------------------------------------------------
{
  const wf = existsSync(join(ROOT, '.github/workflows/linux-preview.yml')) ? read('.github/workflows/linux-preview.yml') : ''
  // The deb installs to /opt/<productName>/<executableName>; a rename of
  // either is a walk that cannot find the app.
  const installed = `/opt/${buildConfig().productName}/${linux.executableName}`
  ok('linux.preview.1 linux-preview.yml builds without publishing, keeps both files, and walks the installed deb and the AppImage',
    wf.includes('--linux --publish never') && wf.includes('release/*.AppImage') && wf.includes('release/*.deb') &&
    wf.includes(`TC_APP_BINARY: ${installed}`) && wf.includes('squashfs-root/terminal-canvas') &&
    (wf.match(/node scripts\/verify-first-run-walk\.cjs/g) || []).length === 2, installed)
  const release = read('.github/workflows/release.yml')
  ok('linux.preview.2 a preview: release.yml builds no Linux file, so nothing Linux is published until the plan says so',
    !/--linux|AppImage|\.deb\b/.test(release))
}
{
  const realApp = read('scripts/lib/real-app.cjs')
  ok('linux.preview.3 the walk can launch an installed app (TC_APP_BINARY), with no app path handed to it',
    realApp.includes('process.env.TC_APP_BINARY') && realApp.includes('...(installed ? [] : [root])'))
}

// ---- the modifier ---------------------------------------------------------
const keys = load('src/shared/linux-keys.ts', 'keys')
const K = (mods, key) => ({ meta: mods.includes('super'), ctrl: mods.includes('ctrl'), alt: mods.includes('alt'), shift: mods.includes('shift'), key })
const chordOf = (mod, mods, key, inField) => {
  const a = mod.linuxChordOf(K(mods, key), inField)
  if (a.kind === 'pass') return 'pass'
  const c = a.chord
  return `${c.ctrl ? '⌃' : ''}${c.alt ? '⌥' : ''}${c.shift ? '⇧' : ''}${c.meta ? '⌘' : ''}${c.key}`
}
check('linux.keys.1 outside a field Ctrl stands for ⌘ (Ctrl+K is ⌘K, Ctrl+Shift+F is ⌘⇧F, Ctrl+Alt+T is ⌘⌥T)', keys, (m) => {
  const got = [chordOf(m, ['ctrl'], 'k', false), chordOf(m, ['ctrl', 'shift'], 'f', false), chordOf(m, ['ctrl', 'alt'], 't', false), chordOf(m, ['ctrl'], 'n', false)]
  return { pass: JSON.stringify(got) === JSON.stringify(['⌘k', '⇧⌘f', '⌥⌘t', '⌘n']), detail: JSON.stringify(got) }
})
check('linux.keys.2 in a terminal or field bare Ctrl is the shell\'s (Ctrl+C, Ctrl+R, Ctrl+K, Ctrl+Z pass) and Ctrl+Shift stands for ⌘', keys, (m) => {
  const got = [chordOf(m, ['ctrl'], 'c', true), chordOf(m, ['ctrl'], 'r', true), chordOf(m, ['ctrl'], 'k', true), chordOf(m, ['ctrl'], 'z', true), chordOf(m, ['ctrl', 'shift'], 'k', true), chordOf(m, ['ctrl', 'shift'], 'n', true)]
  return { pass: JSON.stringify(got) === JSON.stringify(['pass', 'pass', 'pass', 'pass', '⌘k', '⌘n']), detail: JSON.stringify(got) }
})
check('linux.keys.3 copy and paste are never translated (the menu\'s Ctrl+Shift+C/V; the field\'s bare Ctrl+C/V), and a Super chord is left alone', keys, (m) => {
  const got = [chordOf(m, ['ctrl', 'shift'], 'c', true), chordOf(m, ['ctrl', 'shift'], 'v', false), chordOf(m, ['ctrl'], 'v', false), chordOf(m, ['super'], 'k', false), chordOf(m, [], 'k', false)]
  return { pass: got.every((g) => g === 'pass'), detail: JSON.stringify(got) }
})
// MENU_ONLY must be exactly the menu's own chords that no renderer listener
// answers. A row missing here makes a Linux key do nothing (translated, then
// swallowed); a row too many makes a canvas chord unreachable.
const shortcuts = load('src/shared/shortcuts.ts', 'shortcuts')
{
  const want = ['undo', 'redo', 'spawn-sheet', 'flip']
  if (keys.mod === undefined || shortcuts.mod === undefined) ok('linux.keys.4 MENU_ONLY is the menu-only chords (Undo, Redo, New panel…, Flip), read from their accelerators', false, keys.error || shortcuts.error)
  else {
    const fromMenu = want.map((id) => {
      const a = shortcuts.mod.electronAccelerator(id).split('+')
      return { key: a[a.length - 1].toLowerCase(), shift: a.includes('Shift'), alt: a.includes('Alt') }
    })
    const norm = (rows) => rows.map((r) => `${r.alt ? 'alt+' : ''}${r.shift ? 'shift+' : ''}${r.key}`).sort()
    ok('linux.keys.4 MENU_ONLY is the menu-only chords (Undo, Redo, New panel…, Flip), read from their accelerators',
      JSON.stringify(norm(fromMenu)) === JSON.stringify(norm(keys.mod.MENU_ONLY)), JSON.stringify({ menu: norm(fromMenu), list: norm(keys.mod.MENU_ONLY) }))
  }
}
{
  const menu = read('src/main/menu.ts')
  ok('linux.keys.5 on Linux the menu\'s Copy and Paste are Ctrl+Shift+C and Ctrl+Shift+V',
    menu.includes("copy: 'Ctrl+Shift+C', paste: 'Ctrl+Shift+V'") && menu.includes("process.platform === 'linux' && (id === 'copy' || id === 'paste')"))
}
check('linux.keys.6 the Keyboard page prints Linux chords in Ctrl words, copy and paste with their Shift', keys, (m) => {
  const got = [m.linuxChordLabel('⌘⇧N'), m.linuxChordLabel('⌘K'), m.linuxChordLabel('⌘⌥T'), m.linuxChordLabel('⌘C', 'copy'), m.linuxChordLabel('F')]
  return { pass: JSON.stringify(got) === JSON.stringify(['Ctrl+Shift+N', 'Ctrl+K', 'Ctrl+Alt+T', 'Ctrl+Shift+C', 'F']), detail: JSON.stringify(got) }
})
{
  const main = read('src/renderer/main.tsx')
  const layer = read('src/renderer/linux-keys.ts')
  const pane = read('src/renderer/settings/KeyboardPane.tsx')
  ok('linux.keys.7 the renderer installs the layer before React, skips a hosted tab and untrusted events, and the Keyboard page says the rule',
    main.indexOf('installLinuxKeys()') > 0 && main.indexOf('installLinuxKeys()') < main.lastIndexOf('createRoot(') &&
    layer.includes('!isHosted()') && layer.includes('!event.isTrusted') && pane.includes('LINUX_KEYS_NOTE'))
}

// ---- the sign-in row off a Mac -------------------------------------------
const signIn = load('src/main/sign-in-evidence.ts', 'signin')
check('linux.signin.1 off a Mac, a clean HOME reads as signed out (none), and a credentials file as found', signIn, (m) => {
  const base = { env: {}, home: '/home/p', exists: () => false }
  const none = m.signInEvidence('claude', base)
  const found = m.signInEvidence('claude', { ...base, exists: (p) => p === '/home/p/.claude/.credentials.json' })
  return { pass: none === 'none' && found === 'found', detail: JSON.stringify({ none, found }) }
})
{
  const handlers = read('src/main/bootstrap/panel-handlers.ts')
  ok('linux.signin.2 main hands over the keychain probe only on a Mac (a probe that never answers made every keychain CLI "not looked" on Linux)',
    handlers.includes("...(process.platform === 'darwin' ? { keychainHas } : {})"))
}

// ---- the guide ------------------------------------------------------------
{
  const page = existsSync(join(ROOT, 'docs/guide/linux.md')) ? read('docs/guide/linux.md') : ''
  ok('linux.guide.1 docs/guide/linux.md says it is a preview, how to install both files, and the modifier rule',
    /^# .*preview/im.test(page) && page.includes('.AppImage') && page.includes('.deb') && page.includes('Ctrl+Shift') && !page.includes('—'))
}

const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
process.exit(failed.length ? 1 : 0)
