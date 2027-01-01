'use strict'
/* M1271. What the covered 7.x canvas is told while the One zoom window is over it, in plain node: a chat's words
   wake nobody who reads across chats, a covered reader is told at most so often, and nothing is lost when the
   cover goes. The frames this buys are scripts/bench-one.cjs. */
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { buildSync } = require('esbuild')
const ROOT = join(__dirname, '..')
let failed = 0
const ok = (name, pass, detail = '') => { if (!pass) failed += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass || !detail ? '' : `: ${detail}`}`) }
const say = (x) => JSON.stringify(x)

/* A clock that moves only when told. */
let now = 0, timers = []
const later = (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t }
const never = (t) => { timers = timers.filter((x) => x !== t) }
const pass = (ms) => {
  const end = now + ms
  for (;;) {
    const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0]
    if (next === undefined) break
    now = next.at; never(next); next.fn()
  }
  now = end
}

/* The hooks, without a page: what a component subscribes with, and what it would read. */
let hook = null
const react = { useCallback: (f) => f, useSyncExternalStore: (subscribe, read) => { hook = { subscribe, read }; return read() } }
const { outputFiles } = buildSync({
  stdin: { contents: `export * from './src/renderer/chat/chat-store'; export { cover, setCoverMoving } from './src/renderer/covered'`, resolveDir: ROOT, loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty' }
})
const mod = { exports: {} }
new Function('module', 'exports', 'require', 'setTimeout', 'clearTimeout', outputFiles[0].text)(mod, mod.exports, (id) => (id === 'react' ? react : require(id)), later, never)
const S = mod.exports

const text = () => S.getChat('c1').live?.blocks[0]?.text ?? null
const start = () => { S.applyChatEvent({ type: 'message-start', id: 'c1', messageId: 'm' }); S.applyChatEvent({ type: 'block-start', id: 'c1', index: 0, block: { type: 'text', text: '' } }) }
const word = (w) => S.applyChatEvent({ type: 'block-delta', id: 'c1', index: 0, text: w })
/** Told `n` times, and what it read each time. */
const reader = (use) => { use(); const { subscribe, read } = hook, seen = []; const off = subscribe(() => seen.push(read())); return { seen, off } }

S.seedChat('c1', { snapshot: { status: 'idle', pending: [] } })
start()
const across = reader(() => S.useChatsVersion())
const one = reader(() => S.useChat('c1'))
for (let i = 0; i < 20; i += 1) word('a')
ok('one-speed.covered.1 twenty more words are told to the chat that shows them, at once, and to nobody who reads across chats', one.seen.length === 20 && across.seen.length === 0 && text() === 'a'.repeat(20), say([one.seen.length, across.seen.length]))
start()
ok('one-speed.covered.2 what a reader across chats asks for still reaches it at once', across.seen.length > 0)

one.seen.length = across.seen.length = 0
const uncover = S.cover()
const shell = reader(() => S.useShellChatsVersion())
for (let i = 0; i < 50; i += 1) { word('b'); pass(100) }
ok('one-speed.covered.3 covered, a panel is told of no word, and no clock is left running for it', one.seen.length === 0 && timers.length === 0, say([one.seen.length, timers.length]))
const status = (s) => S.applyChatEvent({ type: 'status', id: 'c1', status: s })
status('streaming'); pass(1000); status('idle'); pass(1000)
ok('one-speed.covered.9 but of a change it has to act on within a second', one.seen.length === 2 && one.seen.at(-1).snapshot.status === 'idle', say(one.seen.length))
shell.seen.length = across.seen.length = 0
for (let i = 0; i < 20; i += 1) { start(); pass(50) }
ok('one-speed.covered.4 covered, a reader across chats is told at most five times a second', across.seen.length >= 4 && across.seen.length <= 6, say(across.seen.length))
ok('one-speed.covered.10 and the 7.x canvas once in that second', shell.seen.length === 1, say(shell.seen.length))
pass(2000); shell.seen.length = 0
S.setCoverMoving(true); start(); pass(2500)
const held = shell.seen.length
S.setCoverMoving(false); pass(300)
ok('one-speed.covered.11 while the camera moves the canvas waits, and hears of it when the camera is at rest', held === 0 && shell.seen.length === 1, say([held, shell.seen.length]))
S.setCoverMoving(true); start(); pass(10000)
ok('one-speed.covered.12 but not for ever', shell.seen.length === 2, say(shell.seen.length))
S.setCoverMoving(false); shell.off()

pass(2000); one.seen.length = across.seen.length = 0
start(); word('last')
const waited = [one.seen.length, across.seen.length]
uncover()
ok('one-speed.covered.5 when the cover goes, what waited is told at once', say(waited) === '[0,0]' && one.seen.length === 1 && across.seen.length === 1 && one.seen[0].live.blocks[0].text === 'last', say([waited, one.seen.length, across.seen.length]))
word('!')
ok('one-speed.covered.6 and from then on every word again', one.seen.length === 2 && timers.length === 0, say([one.seen.length, timers.length]))

const again = S.cover()
word('?'); one.off()
pass(5000); again()
ok('one-speed.covered.7 a panel that went away while it waited is not told, and leaves no timer', one.seen.length === 2 && timers.length === 0, say([one.seen.length, timers.length]))

/* The rule the numbers rest on. `display: none` would size every terminal to nothing. */
const css = readFileSync(join(ROOT, 'src/renderer/styles/theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
ok('one-speed.covered.8 the covered app is neither styled nor laid out nor painted, and keeps its size', /body\[data-one-zoom\] :is\(\.app:not\(\[data-web-page\]\)[^{]*\{ content-visibility: hidden; \}/.test(css))

if (failed > 0) { console.error(`${failed} failed`); process.exit(1) }
console.log('one-speed covered: all passed')
