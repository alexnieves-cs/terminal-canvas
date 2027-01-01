'use strict'
/* Run with: node scripts/verify-one-voice-model.cjs
   M1262. Getting the speech model, in plain node with a server of this file's own: asked for, checked, stopped, removed.
   And what the speech process is made of. The voice itself is verify-one-voice-talk.cjs. */
const { build } = require('esbuild')
const { createHash } = require('node:crypto')
const { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const say = (x) => JSON.stringify(x), alias = { '@shared': join(ROOT, 'src/shared') }
const until = async (fn) => { for (let i = 0; i < 200; i++) { if (fn()) return true; await new Promise((r) => setTimeout(r, 10)) } return false }

let done = false
// What never comes leaves node with nothing to do, and it would end as if all were well.
process.on('exit', () => { if (!done) { console.log('FAIL  one-voice.model.ended it ended before its checks did'); process.exitCode = 1 } })
async function main() {
  const out = join(ROOT, 'out/verify/one-voice-model.cjs')
  await build({ stdin: { resolveDir: ROOT, loader: 'ts', contents: `export * from './src/shared/voice-speech'\nexport * from './src/main/voice-model'` }, outfile: out, bundle: true, platform: 'node', format: 'cjs', alias, logLevel: 'error' })
  const M = require(out)
  // The list is the app's; small files in place of the large ones.
  const real = M.SPEECH_MODEL.files.map((f) => ({ ...f }))
  ok('one-voice.model.1 each file comes from one fixed revision and is named with its size and sum, and the question says how much it is', /\/resolve\/[0-9a-f]{40}$/.test(M.SPEECH_MODEL.from) && real.every((f) => /^[0-9a-f]{64}$/.test(f.sha256) && f.bytes > 1000) && M.SPEECH_SIZE === '141 MB', say([M.SPEECH_MODEL.from, M.SPEECH_SIZE]))
  const bytes = M.SPEECH_MODEL.files.map((f, i) => Buffer.alloc(5000 + i, `${i}`))
  M.SPEECH_MODEL.files.forEach((f, i) => { f.bytes = bytes[i].length; f.sha256 = createHash('sha256').update(bytes[i]).digest('hex') })

  const scratch = mkdtempSync(join(tmpdir(), 'tc-speech-'))
  let n = 0
  /** `give(name, nth)`: what the server answers, or a throw. */
  const one = (give) => {
    const root = join(scratch, `${n++}`), seen = [], asked = {}
    const fetch = async (url, init) => { const name = url.split('/').pop(); asked[name] = (asked[name] ?? 0) + 1; return give(name, asked[name], init) }
    const model = M.createVoiceModel({ root, fetch, changed: () => seen.push(model?.state()), pauseMs: 1 })
    return { model, root, seen, asked, left: () => (existsSync(model.dir) ? readdirSync(model.dir).sort() : []) }
  }
  const of = (name) => bytes[M.SPEECH_MODEL.files.findIndex((f) => f.name === name)]
  const names = M.SPEECH_MODEL.files.map((f) => f.name).sort()

  const a = one((name) => new Response(of(name)))
  const before = [a.model.state().state, say(a.asked), a.left().length]
  await a.model.get()
  ok('one-voice.model.2 nothing is fetched before it is asked for, and then it is there', say(before) === '["none","{}",0]' && a.model.state().state === 'ready' && say(a.left()) === say(names) && a.seen.some((s) => s.state === 'getting' && s.of === M.SPEECH_BYTES), say([before, a.seen]))
  const again = M.createVoiceModel({ root: a.root, fetch: () => { throw new Error('asked') }, changed: () => {} })
  ok('one-voice.model.3 the next start finds it there', again.state().state === 'ready')
  again.remove()
  ok('one-voice.model.4 removed, nothing of it is left', again.state().state === 'none' && readdirSync(a.root).length === 0)

  const b = one((name, nth) => (nth < 3 ? new Response(nth === 1 ? '<html>wait</html>' : 'busy', { status: nth === 1 ? 200 : 503 }) : new Response(of(name))))
  await b.model.get()
  ok('one-voice.model.5 a page in place of the file, or a no, is asked again', b.model.state().state === 'ready' && Object.values(b.asked).every((x) => x === 3), say([b.model.state(), b.asked]))
  const other = (name) => { const x = Buffer.from(of(name)); x[9] ^= 1; return x }
  const c = one((name) => new Response(other(name)))
  await c.model.get()
  ok('one-voice.model.6 a file of the right size with one other byte is never kept, and it says so', c.model.state().state === 'failed' && /thrown away/.test(c.model.state().reason) && c.left().length === 0, say([c.model.state(), c.left()]))
  const d = one((name) => new Response(Buffer.concat([of(name), Buffer.alloc(9e6)])))
  await d.model.get()
  ok('one-voice.model.7 nor is one that goes on after its end', d.model.state().state === 'failed' && d.left().length === 0, say(d.left()))
  const e = one(() => { throw new Error('net::ERR_INTERNET_DISCONNECTED') })
  await e.model.get()
  ok('one-voice.model.8 with no connection it says what could not be reached', e.model.state().reason === 'huggingface.co could not be reached', say(e.model.state()))

  const slow = one((name, _n, init) => new Response(new ReadableStream({ start(s) { s.enqueue(of(name).subarray(0, 100)); init.signal.addEventListener('abort', () => s.error(new Error('aborted'))) } })))
  const going = slow.model.get()
  await until(() => slow.left().length > 0)
  const mid = [slow.model.state().state, slow.left()]
  slow.model.stop(); await going
  ok('one-voice.model.9 stopped, it stops, leaves no half file and is no failure', mid[0] === 'getting' && mid[1][0].endsWith('.part') && slow.model.state().state === 'none' && slow.left().length === 0, say([mid, slow.model.state(), slow.left()]))
  let midway = null
  const w = one((name, _n, init) => new Response(new ReadableStream({ start(s) { init.signal.addEventListener('abort', () => setTimeout(() => s.error(new Error('aborted')), 5)) }, pull(s) { if (midway === null) return; s.enqueue(of(name).subarray(0, 100)); midway() } }, { highWaterMark: 0 })))
  midway = () => { midway = null; w.model.stop() }
  await w.model.get(); await new Promise((r) => setTimeout(r, 50))
  ok('one-voice.model.11 stopped while a piece is being written, it does not say afterwards that it is still coming', w.model.state().state === 'none' && w.left().length === 0, say([w.model.state(), w.left()]))
  let hang = true
  const g = one((name, _n, init) => (hang ? new Response(new ReadableStream({ start(s) { s.enqueue(of(name).subarray(0, 100)); init.signal.addEventListener('abort', () => setTimeout(() => s.error(new Error('aborted')), 30)) } })) : new Response(new ReadableStream({ async start(s) { s.enqueue(of(name).subarray(0, 100)); await new Promise((r) => setTimeout(r, 60)); s.enqueue(of(name).subarray(100)); s.close() } }))))
  const first = g.model.get(); await until(() => g.left().length > 0); hang = false; g.model.stop(); await Promise.all([first, g.model.get()])
  ok('one-voice.model.12 stopped and asked for again at once, the first takes nothing from the second', g.model.state().state === 'ready' && Object.values(g.asked).reduce((a, b) => a + b) === 4, say([g.model.state(), g.asked]))
  writeFileSync(join(g.model.dir, 'left.part'), 'x')
  M.createVoiceModel({ root: join(g.model.dir, '..'), fetch: () => Promise.reject(new Error('no')), changed: () => {} })
  ok('one-voice.model.13 half a file that a crash left goes at the next start, and the model stays', !g.left().includes('left.part') && g.left().length === 3, say(g.left()))
  const f = one((name) => new Response(of(name)))
  mkdirSync(f.model.dir, { recursive: true }); writeFileSync(join(f.model.dir, `${names[0]}.part`), 'x'); writeFileSync(join(f.model.dir, M.SPEECH_MODEL.files[0].name), other(M.SPEECH_MODEL.files[0].name))
  await Promise.all([f.model.get(), f.model.get()])
  ok('one-voice.model.10 what a crash left is not taken for the model, and asking twice fetches once', f.model.state().state === 'ready' && readFileSync(join(f.model.dir, M.SPEECH_MODEL.files[0].name)).equals(bytes[0]) && Object.values(f.asked).every((x) => x === 1) && !f.left().some((x) => x.endsWith('.part')), say([f.asked, f.left()]))
  rmSync(scratch, { recursive: true, force: true })

  // ── Is there anything to hear ──
  const sound = (s, fn) => Float32Array.from({ length: 16000 * s }, (_, i) => fn(i))
  ok('one-voice.hear.1 silence, a hum of the room and one click are nothing to hear, and a quiet voice is', !M.anySound(sound(3, () => 0)) && !M.anySound(sound(3, () => (Math.random() - 0.5) * 0.008)) && !M.anySound(sound(3, (i) => (i > 9000 && i < 9500 ? 0.5 : 0))) && M.anySound(sound(3, (i) => (i > 9000 && i < 16000 ? Math.sin(i / 9) * 0.02 : 0))))
  ok('one-voice.hear.2 what is said goes after what was typed, with one space', M.joined('', 'Hello.') === 'Hello.' && M.joined('Add', 'this') === 'Add this' && M.joined('Add ', 'this') === 'Add this' && M.joined('Add', '') === 'Add')

  // ── The process that gets the sound ──
  const worker = await build({ entryPoints: [join(ROOT, 'src/main/voice-worker.ts')], bundle: true, write: false, metafile: true, platform: 'node', format: 'cjs', external: ['sherpa-onnx'], alias, logLevel: 'error' })
  const needs = Object.values(worker.metafile.inputs).flatMap((i) => i.imports).filter((i) => i.external).map((i) => i.path).sort()
  const engine = readFileSync(join(ROOT, 'node_modules/sherpa-onnx/sherpa-onnx-wasm-nodejs.js'), 'utf8')
  ok('one-voice.process.1 it needs the engine and a way to join a path: no part of Node that reaches the network, and our own part asks for nothing', say([...new Set(needs)]) === say(['node:path', 'sherpa-onnx']) && !/require\(["'](?:node:)?(?:https?|net|tls|dgram|http2)["']\)/.test(engine) && !/fetch\(|writeFile|WebSocket/.test(worker.outputFiles[0].text), say(needs))
  const ear = readFileSync(join(ROOT, 'src/main/voice-ear.ts'), 'utf8')
  ok('one-voice.process.2 it is given none of the app’s environment, where keys can be, and main writes no sound', /env: \{\}/.test(ear) && !/writeFile|appendFile|createWriteStream/.test(ear))
  const mac = require('../build/builder-config.cjs').buildConfig({})
  ok('one-voice.process.3 every build says why it asks for the microphone, and carries the licences of the speech parts', /hold to talk/i.test(mac.mac.extendInfo.NSMicrophoneUsageDescription) && mac.extraResources.some((r) => r.from === 'build/licenses/speech') && readdirSync(join(ROOT, 'build/licenses/speech')).length === 3)

  done = true
  const bad = results.filter((r) => !r.pass)
  console.log(`\n${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
}
main().catch((e) => { console.error(e); process.exit(1) })
