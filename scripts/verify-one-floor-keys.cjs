'use strict'
/* M1100. The canvas under the One zoom window hears no key and gets no menu
   command. This half is the gate itself, in plain node; the real window, the
   real canvas and every shortcut are verify-one-floor-covered.cjs. */
const { readFileSync, readdirSync } = require('node:fs')
const { join } = require('node:path')
const { buildSync } = require('esbuild')
const ROOT = join(__dirname, '..')
const read = (f) => readFileSync(join(ROOT, f), 'utf8')
let failed = 0
const ok = (name, pass, detail = '') => { if (!pass) failed += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !detail ? '' : ` — ${detail}`}`) }
const load = (entry) => {
  const { outputFiles } = buildSync({ entryPoints: [join(ROOT, entry)], bundle: true, write: false, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
}

{
  const { installCoverGate, cover, isCovered, heardByBoth } = load('src/renderer/covered.ts')
  const t = new EventTarget()
  installCoverGate(t)
  const heard = []
  const on = (type, options, name = type) => { const f = () => heard.push(name); t.addEventListener(type, f, options); return f }
  // `{ capture: true }`, not `true`: Node's removeEventListener does not read the short form, a browser's does.
  const removed = on('keydown', { capture: true }, 'removed')
  t.removeEventListener('keydown', removed, { capture: true })
  const twice = on('keydown', undefined, 'twice')
  t.addEventListener('keydown', twice)
  on('keydown', { capture: true }, 'capture')
  on('keydown', { once: true }, 'once')
  t.addEventListener('keydown', { handleEvent: () => heard.push('object') })
  t.addEventListener('keydown', null)
  for (const type of ['keypress', 'keyup', 'blur', 'mousemove']) on(type)
  const fire = () => { heard.length = 0; for (const type of ['keydown', 'keypress', 'keyup', 'blur', 'mousemove']) t.dispatchEvent(new Event(type)); return heard.join(' ') }
  const rest = 'keyup blur mousemove'
  {
    const page = new EventTarget(), got = []
    installCoverGate(page)
    page.addEventListener('keydown', heardByBoth(() => got.push('page')))
    page.addEventListener('keydown', () => got.push('canvas'))
    const un = cover()
    page.dispatchEvent(new Event('keydown'))
    un()
    // Read as text too: bound after the gate and unmarked, the hosted tab's copy, undo and menu keys are dead in the new window.
    const host = [...read('src/host-web/host-chrome.ts').matchAll(/window\.addEventListener\('key\w+', ([^\s(]*)/g)].map((m) => m[1])
    ok('one-floor-keys.gate.6 the hosted tab\'s own keys, which stand in for the Mac menu, are heard by both windows',
      got.join() === 'page' && host.length > 0 && host.every((h) => h === 'heardByBoth'), JSON.stringify({ got, host }))
  }
  {
    // What Radix does: a menu of the current app that stays mounted while closed, and one the new window opens.
    const page = new EventTarget(), got = []
    installCoverGate(page, 'earlier')
    const under = () => got.push('under')
    page.addEventListener('keydown', under, { capture: true })
    const un = cover()
    const own = () => got.push('own')
    page.addEventListener('keydown', own, { capture: true })
    page.dispatchEvent(new Event('keydown'))
    const covered = got.splice(0).join()
    page.removeEventListener('keydown', own, { capture: true })
    page.dispatchEvent(new Event('keydown'))
    // While the new window's menu was open Radix took the closed one's listener off. Now it goes back on, still covered.
    page.removeEventListener('keydown', under, { capture: true })
    page.addEventListener('keydown', under, { capture: true })
    page.dispatchEvent(new Event('keydown'))
    const removed = got.splice(0).join()
    un()
    page.dispatchEvent(new Event('keydown'))
    ok('one-floor-keys.gate.7 on the document, what was there before the cover hears nothing and what the new window adds is heard, until it is removed; taken off and put back while covered it keeps its side',
      covered === 'own' && removed === '' && got.join() === 'under' && /installCoverGate\(document, 'earlier'\)/.test(read('src/renderer/main.tsx')), JSON.stringify({ covered, removed, got }))
  }
  // First covered, so a `once` listener that was only skipped would show as lost below.
  const a = cover(), b = cover()
  const both = fire()
  a(); a()
  const one = fire(), still = isCovered()
  b()
  on('keydown', undefined, 'late')
  const open = fire()
  ok('one-floor-keys.gate.1 covered, no key listener on the page is called and everything else is; uncovering is counted, so one of two covers still covers',
    both === rest && one === rest && still === true && isCovered() === false, JSON.stringify({ both, one, still }))
  ok('one-floor-keys.gate.2 uncovered, every listener is called exactly as before: removed is removed, added twice is once, an object listener works',
    open.replace(/\b(twice|capture|object|late|once)\b ?/g, '') === `keypress ${rest}` && ['twice', 'capture', 'object', 'late'].every((n) => open.split(' ').filter((h) => h === n).length === 1) && !open.includes('removed'), open)
}

{
  const main = read('src/renderer/main.tsx')
  const at = (s) => main.indexOf(s)
  ok('one-floor-keys.gate.3 the gate goes on before React and before any other key listener, after the Linux translation both windows need',
    at('\ninstallLinuxKeys()') !== -1 && at('\ninstallLinuxKeys()') < at('\ninstallCoverGate()') && at('\ninstallCoverGate()') < at('createRoot(container!)') && !/addEventListener\(\s*['"]key/.test(main))

  // A 7.x key listener that goes on `document` while the canvas is covered is taken for the new window's, so each one is named with why it may.
  const MAY = {
    'primitives/useModalFocus.ts': 'answers only a Tab pressed inside its own container, which is inert',
    'eight/surfaces.tsx': 'the new window\'s own sheet, opened while the canvas is covered',
    'pack/PackPreview.tsx': 'open only inside the palette, which cannot be open under the new window'
  }
  const files = readdirSync(join(ROOT, 'src/renderer'), { recursive: true }).map((f) => f.split('\\').join('/')).filter((f) => /\.tsx?$/.test(f))
  const round = files.filter((f) => /(?:document|defaultView|globalThis|ownerDocument)\??\.addEventListener\(\s*['"]key(?:down|press)/.test(read(`src/renderer/${f}`)) || /(?:prototype\.addEventListener|(?<![.\w])addEventListener\(\s*['"]key)/.test(read(`src/renderer/${f}`)))
  ok('one-floor-keys.gate.4 no key listener goes round the gate except the ones named here',
    JSON.stringify(round.sort()) === JSON.stringify(Object.keys(MAY).sort()), JSON.stringify(round))
  const own = files.filter((f) => f.startsWith('one/') && /window\.addEventListener\(\s*['"]key/.test(read(`src/renderer/${f}`)))
  ok('one-floor-keys.gate.5 the new window listens on its own root: on `window` it would be deaf too', own.length === 0, own.join(', '))
}

{
  // What the app puts on the body itself, outside `.app`. A new one must be covered by name, or said to be above.
  const ON_BODY = {
    'movement/MovementStage.tsx': '.mv', 'shell/SkillsPane.tsx': '.skills-ws', 'settings/mount.tsx': '[data-rd-settings-host]',
    'canvas/StartupSplash.tsx': null, // the splash is above both windows and goes by itself
    'shell/CanvasToaster.tsx': null, // the app's toasts are above both windows, and must work over either
    'terminal/session-factory.ts': null // a hidden box to measure a terminal in, on and off within one call
  }
  const files = readdirSync(join(ROOT, 'src/renderer'), { recursive: true }).map((f) => f.split('\\').join('/')).filter((f) => /\.tsx?$/.test(f) && !/^(?:one|eight)\//.test(f))
  const found = files.filter((f) => /\bcreatePortal\(|document\.body\.append/.test(read(`src/renderer/${f}`))).sort()
  const under = /const UNDER = '([^']*)'/.exec(read('src/renderer/one/OneZoom.tsx'))?.[1] ?? ''
  ok('one-floor-keys.under.1 everything the app draws outside its own root is covered too, or is named as above both windows',
    JSON.stringify(found) === JSON.stringify(Object.keys(ON_BODY).sort()) && Object.values(ON_BODY).every((q) => q === null || under.includes(q)), JSON.stringify({ found, under }))
}

{
  const { windowCommand } = load('src/main/bootstrap/one-window.ts')
  const on = { getSetting: (id) => id === 'labs.oneZoom' }
  const off = { getSetting: () => false }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  ok('one-floor-keys.menu.1 a menu command goes to the window that is open: with the switch off, exactly the event and payload it always was',
    same(windowCommand(off, { kind: 'tidy' }, 'canvas:tidy'), ['canvas:tidy']) && same(windowCommand(off, { kind: 'show' }, 'attention:jump', null), ['attention:jump', null]) &&
      same(windowCommand(on, { kind: 'show', panelId: 'p' }, 'attention:jump', 'p'), ['one:command', { kind: 'show', panelId: 'p' }]))

  // Read as text, because what fails is a NEW row that sends straight to the canvas.
  const main = readdirSync(join(ROOT, 'src/main'), { recursive: true }).map((f) => f.split('\\').join('/')).filter((f) => f.endsWith('.ts'))
  const canvasOnly = /(?:\.send\(|sendToRenderer\([^)]*?,\s*)IPC_EVENTS\.(?:SPAWN_OPEN_SHEET|CANVAS_TIDY|CANVAS_FLIP|CANVAS_FEEDBACK|ATTENTION_JUMP)\b/
  const straight = main.filter((f) => canvasOnly.test(read(`src/main/${f}`)))
  ok('one-floor-keys.menu.2 nothing in main sends a canvas command except through windowCommand', straight.length === 0, straight.join(', '))

  const actions = read('src/main/bootstrap/menu-actions.ts')
  const built = actions.slice(actions.indexOf('buildAppMenu({'), actions.indexOf('const afterPresetChange'))
  // Every row's act, and what it does under the new window. A row not here is one nobody decided.
  const ROWS = { onReset: 'unlessOne', onSpawnPreset: 'unlessOne', onSavePreset: 'unlessOne', onOpenSheet: 'send', onNewTask: 'send', onTidy: 'send', onFlip: 'send', onToggleSetting: null, onTcOnPath: null, onFeedback: 'send' }
  const rows = [...new Set([...read('src/main/menu.ts').matchAll(/options\.(on\w+)\(/g)].map((m) => m[1]))].sort()
  const wrong = Object.entries(ROWS).filter(([row, how]) => how !== null && !new RegExp(`${row}: \\([^)]*\\) => \\{\\s*${how}\\(\\{ kind:`).test(built)).map(([row]) => row)
  ok('one-floor-keys.menu.3 every menu row that acts on the canvas is handed to the new window, and every row is one of the decided ones',
    JSON.stringify(rows) === JSON.stringify(Object.keys(ROWS).sort()) && wrong.length === 0, JSON.stringify({ rows, wrong }))
}

{
  const first = (file, open, verb) => new RegExp(`${open}\\s*if \\(serveCoveredEdit\\(registry, '${verb}'`).test(read(file))
  ok('one-floor-keys.edit.1 the canvas asks who has the keyboard before anything else in all four edits, the overlay guard included',
    first('src/renderer/canvas/useCanvasClipboard.ts', 'const copy = \\(\\): void => \\{', 'copy') && first('src/renderer/canvas/useCanvasClipboard.ts', 'const paste = \\(text: string\\): void => \\{', 'paste') &&
      first('src/renderer/canvas/useHistoryVerbs.ts', 'edit\\.onUndo\\(\\(\\) => \\{', 'undo') && first('src/renderer/canvas/useHistoryVerbs.ts', 'edit\\.onRedo\\(\\(\\) => \\{', 'redo'))
}
process.exit(failed ? 1 : 0)
