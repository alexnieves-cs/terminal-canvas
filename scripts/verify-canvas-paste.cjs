/* M1022. The person's own paste on the canvas, into a terminal they have taken
   over: it goes in at once and does not wait behind what the app is sending.
   Plain node: the real hook and the real registry, with React's two hooks, the
   bridge and the terminal handle faked. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, readFileSync } = require('node:fs')

const ROOT = join(__dirname, '..')
const DIR = join(ROOT, 'out', 'verify')
mkdirSync(DIR, { recursive: true })
const OUT = join(DIR, 'canvas-paste.cjs')
buildSync({
  stdin: {
    contents: `export { useCanvasClipboard } from './src/renderer/canvas/useCanvasClipboard'
export { createRegistry } from './src/renderer/session/session-registry'`,
    resolveDir: ROOT, loader: 'ts'
  },
  outfile: OUT, bundle: true, platform: 'node', format: 'cjs',
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') },
  external: ['react']
})
// A hook outside a component: these two run at once.
const React = require('react')
React.useRef = (current) => ({ current })
React.useEffect = (run) => { run() }
const { ok, results } = require('./lib/checks.cjs').createChecks()

globalThis.HTMLElement = class {}
globalThis.document = { activeElement: null, querySelector: () => null, addEventListener() {} }
let onPaste = null
let picture = { kind: 'empty' }
globalThis.window = { canvas: {
  edit: { onCopy: () => () => {}, onPaste: (l) => { onPaste = l; return () => {} } },
  agentSession: { clipboardFile: async () => picture }
} }
const { useCanvasClipboard, createRegistry } = require(OUT)

const written = []
const handles = new Map()
const factory = { create(id) {
  let gate = null
  const h = {
    id, host: { id }, input: () => {},
    attach() {}, detach() {}, measureIn() {}, present() {}, withdraw() {}, setTypable() {}, takesBlocks: () => false,
    gatePaste(g) { gate = g },
    paste(t) { if (gate) gate(t); else h.pasteThrough(t, 'program') },
    pasteThrough(t, by) { h.input(t, by === 'program') },
    write(d, drawn) { if (drawn) drawn() }, size: () => ({ cols: 80, rows: 24 }), refit() {}, tail: () => [], focus() {},
    getSelection: () => '', onInput(l) { h.input = l }, configure() {}, options: () => ({}), dispose() {}
  }
  handles.set(id, h)
  return h
} }
const bridge = { pty: {
  create: async (spec) => ({ panelId: spec.panelId, pid: 1, command: 'x', cwd: '/', reattached: false }),
  write: async (r) => { written.push(r.data) }, resize: async () => {}, kill: async () => {},
  onData: () => () => {}, onExit: () => () => {}
} }

;(async () => {
  const registry = createRegistry({ bridge, factory, settleMs: 0, afterKeyMs: 0 })
  registry.ensure('a', { panelId: 'a', cwd: '/', args: [] })
  registry.applyTiers({ a: 'live' })
  registry.attachSlot('a')
  const focused = { current: 'a' }
  useCanvasClipboard({ registry, focusedIdRef: focused, panelsRef: { current: [{ kind: 'terminal', rect: { id: 'a' } }] }, shouldIgnoreKeys: () => false, getAddImage: () => null })
  const settle = () => new Promise((r) => setTimeout(r, 5))
  await settle()

  onPaste('plain')
  ok('canvas.paste.1 a paste into a terminal nobody has taken over goes in', written.join('') === 'plain', JSON.stringify(written))

  written.length = 0
  const held = registry.hold('a')
  handles.get('a').input('ls ')
  handles.get('a').paste('from the app')
  onPaste('mine')
  ok('canvas.paste.2 taken over: the person\'s text goes in at once, and what the app pastes waits',
    held === true && written.join('') === 'ls mine' && registry.waiting('a') === 1, JSON.stringify({ held, written, waiting: registry.waiting('a') }))

  written.length = 0
  picture = { kind: 'ok', path: '/tmp/a b.png' }
  onPaste('')
  await settle()
  ok('canvas.paste.3 taken over: a picture goes in as its path, quoted, at once',
    written.join('') === "'/tmp/a b.png'" && registry.waiting('a') === 1, JSON.stringify({ written, waiting: registry.waiting('a') }))

  written.length = 0
  focused.current = null
  onPaste('nowhere')
  ok('canvas.paste.4 with no panel focused, text reaches no terminal', written.length === 0, JSON.stringify(written))

  // The two other ways a person puts text in a terminal are closures inside larger hooks, so these are read as text.
  const source = (name) => readFileSync(join(ROOT, 'src', 'renderer', 'canvas', name), 'utf8')
  ok('canvas.paste.5 a dropped file and a file-tree row go in by the same door',
    /registry\.pasteByHand\(hit, shellQuote\(path\)\)/.test(source('useDropVerbs.ts')) && /registry\.pasteByHand\(target, shellQuote\(text\)\)/.test(source('useFileTree.ts')))

  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed ? 1 : 0)
})()
