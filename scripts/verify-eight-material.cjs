/* Run with: node scripts/verify-eight-material.cjs
   M1040. The One zoom design's material (docs/eight/lanes/ZM.md): the switch, the
   tokens, the faces, and the parts. What fails quietly here: a token that leaks into
   the 7.x app, a colour WebGL and the stylesheet disagree about, and text that is
   readable until the ground behind it brightens. Plain node: all of it is numbers
   and source text. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { readFileSync, readdirSync, statSync, existsSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const EIGHT = join(ROOT, 'src/renderer/eight')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const load = (entry, name) => {
  const outfile = join(ROOT, 'out/verify', name)
  buildSync({ entryPoints: [join(ROOT, entry)], outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
  return require(outfile)
}
const say = (x) => JSON.stringify(x)
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p] })
const files = walk(EIGHT)
const P = load('src/renderer/eight/palette.ts', 'eight-palette.cjs')
const TONES = load('src/renderer/panels/panel-state.ts', 'eight-panel-state.cjs').TONES
const LABS = load('src/shared/labs.ts', 'eight-labs.cjs')
const { settingDef } = load('src/shared/settings-schema.ts', 'eight-settings.cjs')

// ── the switch ──────────────────────────────────────────────────────────────
{
  const def = settingDef('labs.oneZoom')
  ok('eight.switch.1 the One zoom switch is a declared setting, off by default', def !== undefined && def.type === 'boolean' && def.default === false && def.planWritable !== true && LABS.labsOff(() => undefined).has('oneZoom'))
  ok('eight.switch.2 Full mode does not turn it on: only its own switch does', LABS.labsOff((id) => id === LABS.FULL_SETTING ? true : undefined).has('oneZoom') && !LABS.labsOff((id) => id === 'labs.oneZoom' ? true : undefined).has('oneZoom'))
}

// ── the tokens ──────────────────────────────────────────────────────────────
const css = bare(readFileSync(join(EIGHT, 'tokens.css'), 'utf8'))
const tokens = new Map([...css.slice(css.indexOf('[data-eight] {'), css.indexOf('}')).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
/** A token as [r, g, b, a] in 0..1, in one theme. */
function colour(name, theme) {
  let v = tokens.get(name)
  if (v === undefined) throw new Error(`no token ${name}`)
  const ref = /^var\((--[\w-]+)\)$/.exec(v)
  if (ref) return colour(ref[1], theme)
  const pair = /^light-dark\((.+?\)?), (.+)\)$/.exec(v)
  if (pair) v = theme === 'light' ? pair[1] : pair[2]
  if (v[0] === '#') return [...P.rgbOf(v), 1]
  const n = v.match(/[\d.]+/g).map(Number)
  return [n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1]
}
{
  // Every rule in every stylesheet here, faces and keyframes aside, must need a [data-eight] root.
  const loose = []
  for (const f of files.filter((n) => n.endsWith('.css'))) {
    const text = bare(readFileSync(f, 'utf8')).replace(/@font-face\s*\{[^}]*\}/g, '').replace(/@property[^{]*\{[^}]*\}/g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '')
    for (const m of text.matchAll(/([^{}]+)\{/g)) {
      const sel = m[1].trim()
      if (sel.startsWith('@')) continue
      for (const one of sel.split(/,(?![^(]*\))/)) if (!one.includes('[data-eight')) loose.push(`${f.slice(EIGHT.length + 1)}: ${one.trim()}`)
    }
    const names = [...text.matchAll(/(?:^|[\s;{])(--[\w-]+)\s*:/g)].map((m) => m[1]).filter((n) => !n.startsWith('--z-'))
    for (const n of names) loose.push(`${f.slice(EIGHT.length + 1)}: ${n}`)
  }
  ok('eight.scope.1 every rule needs a [data-eight] root and every custom property starts --z-, so the 7.x app cannot be reached', loose.length === 0, loose.slice(0, 8).join(' | '))
  // `eight` itself is the door that brings the styles; palette.ts is plain data and may be imported anywhere.
  // src/renderer/one is the new window, reached only by lazy() itself (verify:one one.lazy.1).
  const outside = walk(join(ROOT, 'src/renderer')).filter((f) => !f.startsWith(EIGHT) && !f.startsWith(join(ROOT, 'src/renderer/one')) && /\.tsx?$/.test(f))
    .filter((f) => /^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*from\s+)?['"][^'"]*\/eight(?:\/index)?['"]/m.test(readFileSync(f, 'utf8'))).map((f) => f.slice(ROOT.length + 1))
  ok('eight.lazy.1 nothing in the 7.x renderer imports the parts statically, so the first chunk pays nothing for a design that is off', outside.length === 0, outside.join(' | '))
  const loads = files.filter((f) => /\.(css|tsx?)$/.test(f)).filter((f) => /url\(\s*["']?(?:https?:)?\/\/|@import/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(EIGHT.length + 1))
  ok('eight.offline.1 nothing here loads anything from the network', loads.length === 0, say(loads))
}

// ── the palette ─────────────────────────────────────────────────────────────
{
  const off = ['light', 'dark'].flatMap((t) => P.MARKS.filter((m) => say([...P.rgbOf(P.MARK_HEX[t][m]), 1]) !== say(colour(`--z-${m}`, t))).map((m) => `${t} ${m}`))
  ok('eight.palette.1 WebGL and the stylesheet paint each mark in the same colour, in both themes', off.length === 0, say(off))
  const unmapped = TONES.filter((t) => !P.MARKS.includes(P.markOf(t)))
  ok('eight.mark.1 every tone the app derives has a mark', TONES.length > 0 && unmapped.length === 0, say(unmapped))
  ok('eight.mark.2 a job splits work into building and checking, and never hides that an agent needs you or failed',
    P.markOf('working', 'build') === 'build' && P.markOf('working', 'fix') === 'build' && P.markOf('working', 'break') === 'check' && P.markOf('working', 'read') === 'check' && P.markOf('needs-you', 'read') === 'need' && P.markOf('exited', 'break') === 'fail' && P.markOf('idle', 'read') === 'idle')
}

// ── contrast ────────────────────────────────────────────────────────────────
const lin = (c) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
{
  const states = P.MARKS.map((m) => `--z-${m}-ink`)
  const every = ['--z-ink', '--z-ink-2', '--z-ink-3', '--z-pri', ...states]
  const pairs = [
    ...every.flatMap((t) => ['--z-solid', '--z-tone'].map((p) => [t, p])),
    ...['--z-ink', '--z-ink-2'].flatMap((t) => ['--z-ground', '--z-tone-2', ...P.MARKS.map((m) => `--z-${m}-bg`)].map((p) => [t, p])),
    ...P.MARKS.map((m) => [`--z-${m}-ink`, `--z-${m}-bg`]),
    ['--z-on-pri', '--z-pri'], ['--z-on-sel', '--z-sel']
  ]
  const low = ['light', 'dark'].flatMap((t) => pairs.map(([a, b]) => [`${t} ${a} on ${b}`, ratio(colour(a, t), colour(b, t))])).filter(([, r]) => r < 4.5)
  ok('eight.contrast.1 every text colour clears AA on every paper tokens.css says it may sit on', low.length === 0, low.map(([n, r]) => `${n} ${r.toFixed(2)}`).join(', '))
}

// ── the faces ───────────────────────────────────────────────────────────────
{
  const faces = bare(readFileSync(join(EIGHT, 'fonts.css'), 'utf8'))
  const urls = [...faces.matchAll(/url\("\.\/(fonts\/[^"]+)"\)/g)].map((m) => m[1])
  const real = urls.filter((u) => existsSync(join(EIGHT, u)) && readFileSync(join(EIGHT, u)).subarray(0, 4).toString() === 'wOF2')
  ok('eight.font.1 every face is a real file in the app', urls.length === 4 && real.length === urls.length, say(urls))
  const licences = ['flex', 'code'].map((n) => readFileSync(join(EIGHT, `fonts/OFL-google-sans-${n}.txt`), 'utf8'))
  ok('eight.font.2 each face keeps its SIL OFL licence beside it, and the licences ship in the built app', licences.every((t) => /Copyright \d{4} The Google Sans/.test(t) && /SIL OPEN FONT LICENSE Version 1\.1/.test(t)) &&
    say(require('../build/builder-config.cjs').buildConfig({}).extraResources ?? []).includes('src/renderer/eight/fonts'))
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length > 0 ? 1 : 0)
