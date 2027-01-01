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

// ── names in the prompt bar ─────────────────────────────────────────────────
{
  const { drawn, markAt } = load('src/renderer/eight/prompt-marks.tsx', 'eight-marks.cjs')
  const m = (from, to) => ({ from, to, kind: 'room', label: 'x' })
  const stale = markAt([m(4, 12)], 7, 7), over = [m(0, 8), m(0, 12)], touching = [m(0, 3), m(3, 6)]
  ok('eight.marks.4 only a name that is drawn can be opened: not one the words no longer hold, and not one under another', stale === -1 && drawn(over, 12).join() === '0' && markAt(over, 12, 10) === -1 && markAt(touching, 6, 3) === 0 && markAt(touching, 6, 5) === 1 && markAt([m(2, 2)], 6, 2) === -1, say({ stale, over: drawn(over, 12) }))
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

// ── every stylesheet of the new design ──────────────────────────────────────
{
  // Wave 1 writes its CSS beside its components, outside the split sheets verify:styles reads. A sheet
  // belongs to the new design when it is here, when it names the root, or when a component that uses these parts imports it.
  const RENDERER = join(ROOT, 'src/renderer')
  const all = walk(RENDERER).filter((f) => /\.(css|tsx?)$/.test(f))
  const read = new Map(all.map((f) => [f, readFileSync(f, 'utf8')]))
  const mine = new Set(all.filter((f) => f.endsWith('.css') && (f.startsWith(EIGHT) || /\[data-eight/.test(bare(read.get(f))))))
  for (const f of all.filter((n) => /\.tsx?$/.test(n) && !n.startsWith(EIGHT)))
    if (/['"][^'"]*\/eight(?:\/[\w-]+)?['"]/.test(read.get(f)))
      for (const m of read.get(f).matchAll(/import\s+['"](\.[^'"]+\.css)['"]/g)) mine.add(resolve(f, '..', m[1]))
  const TOKENS = join(EIGHT, 'tokens.css'), FACES = join(EIGHT, 'fonts.css')
  const named = 'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|navy|teal|gold'
  const raw = new RegExp(`#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\(|(?<![\\w-])(?:${named})(?![\\w-])`, 'i')
  const faults = (text) => {
    const colours = [], sizes = []
    for (const m of bare(text).matchAll(/(?:^|[;{\s])([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)) {
      const [, prop, value] = m
      // A mask reads only how solid a colour is.
      if (!/mask/.test(prop) && raw.test(value.replace(/url\([^)]*\)/g, ''))) colours.push(`${prop}: ${value.trim()}`)
      if (prop === 'font-size' && !/^(?:var\(--z-fs-|inherit|1em)/.test(value) || prop === 'font' && /\d(?:px|rem|em|pt)/.test(value.split('/')[0])) sizes.push(`${prop}: ${value.trim()}`)
    }
    return { colours, sizes }
  }
  const text = (f) => read.get(f) ?? readFileSync(f, 'utf8')
  const where = (f) => f.slice(RENDERER.length + 1)
  const sheets = [...mine].filter((f) => f !== TOKENS && f !== FACES)
  const colours = sheets.flatMap((f) => faults(text(f)).colours.map((x) => `${where(f)} ${x}`))
  const sizes = sheets.flatMap((f) => faults(text(f)).sizes.map((x) => `${where(f)} ${x}`))
  const planted = [faults('[data-eight] .x { color: #fff }'), faults('.x{background:rgb(1 2 3 / .5)}'), faults('.x { border: 1px solid red; }')].every((x) => x.colours.length === 1) && faults('.x { mask: linear-gradient(#000, transparent); color: var(--z-ink); }').colours.length === 0
  ok('eight.css.1 no stylesheet of the new design writes a colour outside tokens.css, and the rule goes red on a planted one', sheets.length >= 6 && planted && colours.length === 0, say(colours.slice(0, 8)))
  ok('eight.css.2 every font size there is a --z-fs token, and the rule goes red on a planted one', faults('.x { font-size: 15px; }').sizes.length === 1 && faults('.x{font:600 15px/1 var(--z-ui)}').sizes.length === 1 && sizes.length === 0, say(sizes.slice(0, 8)))
  const set = new Set(tokens.keys())
  for (const f of [...mine, ...all.filter((n) => /\.tsx?$/.test(n))]) for (const m of text(f).matchAll(/['"\s;{](--z-[\w-]+)['"]?\s*[:,]/g)) set.add(m[1])
  const lost = sheets.concat(TOKENS).flatMap((f) => [...bare(text(f)).matchAll(/var\(\s*(--[\w-]+)/g)].filter((m) => !set.has(m[1])).map((m) => `${where(f)} ${m[1]}`))
  ok('eight.css.3 every token used there is one of the new design\'s own and is declared, so none quietly paints nothing', !set.has('--z-nothing') && lost.length === 0, say([...new Set(lost)].slice(0, 8)))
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
    ['--z-on-pri', '--z-pri'], ['--z-on-sel', '--z-sel'], ['--z-ink', '--z-thumb']
  ]
  const low = ['light', 'dark'].flatMap((t) => pairs.map(([a, b]) => [`${t} ${a} on ${b}`, ratio(colour(a, t), colour(b, t))])).filter(([, r]) => r < 4.5)
  ok('eight.contrast.1 every text colour clears AA on every paper tokens.css says it may sit on', low.length === 0, low.map(([n, r]) => `${n} ${r.toFixed(2)}`).join(', '))
}
{
  // The ground moves, so text on it is measured at every colour it can reach, not on one picture of it:
  // any blend of the lights is inside the shape their colours span, so its corners and the lines between are enough.
  const G = load('src/renderer/eight/ground-colour.ts', 'eight-ground-colour.cjs')
  const lights = [...Object.values(G.LIGHT_RGB), ...G.BASE_RGB]
  const blends = lights.flatMap((a) => lights.flatMap((b) => [0, 0.25, 0.5].map((t) => a.map((v, i) => v + (b[i] - v) * t))))
  const over = (top, under) => under.map((v, i) => v + (top[i] - v) * top[3])
  const head = tokens.get('--z-lit')
  const stops = [...head.matchAll(/light-dark\((#\w+), (#\w+)\)/g)].map((m) => ({ light: P.rgbOf(m[1]), dark: P.rgbOf(m[2]) }))
  // The light from above, at its strongest, which is the first stop of the gradient it is painted with.
  const fall = (name) => { const m = [...tokens.get(name).matchAll(/light-dark\(rgb\((.+?)\), rgb\((.+?)\)\)/g)][0], c = (v) => { const [r, gr, b, a] = v.split(/[ /]+/).map(Number); return [r / 255, gr / 255, b / 255, a] }; return { light: c(m[1]), dark: c(m[2]) } }
  const glow = { '--z-sheet': fall('--z-glow'), '--z-sheet-need': fall('--z-glow-need') }
  const worst = new Map()
  const see = (name, r) => worst.set(name, Math.min(worst.get(name) ?? 99, r))
  for (const t of ['light', 'dark']) for (const k of blends) for (const s of [0, 0.5, 1]) {
    const g = G.litGround(t, k, s)
    for (const ink of ['--z-ink', '--z-ink-2']) see(`${t} ${ink} on the ground`, ratio(colour(ink, t), g))
    for (const [paper, inks] of [['--z-sheet', ['--z-ink', '--z-ink-2', '--z-ink-3', '--z-pri', '--z-need-ink']], ['--z-sheet-need', ['--z-ink', '--z-ink-2', '--z-need-ink']]])
      for (const ink of inks) {
        const flat = over(colour(paper, t), g)
        see(`${t} ${ink} on ${paper}`, ratio(colour(ink, t), flat))
        see(`${t} ${ink} on ${paper} where light falls on it`, ratio(colour(ink, t), over(glow[paper][t], flat)))
      }
    // Large text: 3 to 1.
    stops.forEach((c, i) => see(`${t} headline stop ${i} on the ground`, ratio(c[t], g) * 1.5))
  }
  // M1285. Blurred light inside the edge was drawn again for every card in every frame of a zoom. It is a gradient, and the edge is sharp.
  const blurred = ['--z-edge', '--z-edge-need'].filter((n) => [...tokens.get(n).matchAll(/inset (\S+) (\S+) (\S+)/g)].some((m) => parseFloat(m[3]) > 0))
  ok('eight.glow.1 the edge of paper has no blur in it, and its light is a gradient', blurred.length === 0 && ['--z-glow', '--z-glow-need'].every((n) => tokens.get(n).startsWith('linear-gradient(')), blurred.join(', '))
  // Paper you cannot see through carries the same light.
  for (const t of ['light', 'dark']) for (const [paper, edge, inks] of [['--z-solid', '--z-sheet', ['--z-ink', '--z-ink-2', '--z-ink-3', '--z-pri']], ['--z-need-bg', '--z-sheet-need', ['--z-ink', '--z-ink-2', '--z-need-ink']]])
    for (const ink of inks) see(`${t} ${ink} on ${paper} where light falls on it`, ratio(colour(ink, t), over(glow[edge][t], colour(paper, t))))
  const low = [...worst].filter(([, r]) => r < 4.5)
  ok('eight.contrast.2 text on the bare ground, through a sheet, and in the headline clears AA at the ground\'s worst moment', stops.length === 3 && low.length === 0, low.map(([n, r]) => `${n} ${r.toFixed(2)}`).join(', '))
}

// ── the parts ───────────────────────────────────────────────────────────────
{
  const L = load('src/renderer/eight/agent-look.ts', 'eight-agent-look.cjs')
  const faint = L.HUES.map((h) => [h.fill, ratio(P.rgbOf(h.fill), P.rgbOf(h.letter))]).filter(([, r]) => r < 3)
  ok('eight.agent.1 every letter clears 3 to 1 on its shape', faint.length === 0, say(faint))
  const seen = new Set(), ids = Array.from({ length: 400 }, (_, i) => `agent-${i}`)
  for (const id of ids) seen.add(say(L.lookOf(id)))
  ok('eight.agent.2 an id always wears the same look, and ids one digit apart spread over every form and colour', say(L.lookOf('ada')) === say(L.lookOf('ada')) && seen.size === L.FORM_COUNT * L.HUES.length, `${seen.size} looks`)
  const matched = Array.from({ length: 300 }, (_, i) => Array.from({ length: 8 }, (_, n) => L.lookOf(`builder-${i % 7}-${i + n}`))).filter((team) => new Set(team.map((l) => l.hue)).size < 8 || new Set(team.map(say)).size < 8)
  ok('eight.agent.5 eight agents hired one after another wear eight colours', matched.length === 0, say(matched.slice(0, 2)))
  // The light stands still while the body turns under it: past the shallowest bay of a form it would lie on the paper.
  const shape = readFileSync(join(EIGHT, 'AgentShape.tsx'), 'utf8')
  const bay = Math.min(...L.FORM_PATHS.map((d) => Math.min(...d.slice(1, -1).split('L').map((p) => { const [x, y] = p.split(' ').map(Number); return Math.hypot(x - 50, y - 50) }))))
  const lit = [...shape.matchAll(/z8-agent__light" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => Math.hypot(m[1] - 50, m[2] - 50) + Number(m[3]))
  ok('eight.agent.6 the light and shade on an agent stay inside its shape at every turn', lit.length === 3 && Math.max(...lit) <= bay + 0.05, say({ bay, lit }))
  // Thinking, the drop swells: past the edge of its picture it would be cut flat.
  const orb = readFileSync(join(EIGHT, 'orb.ts'), 'utf8'), room = Number(/\*2\.-1\.\)\*([\d.]+);/.exec(orb)?.[1]), [, a, b, c] = (/e=1\.\+\(([\d.]+)\+([\d.]+)\*A\)\*sin.+?\+([\d.]+)\*A\*sin/.exec(orb) ?? []).map(Number)
  ok('eight.orb.1 the lead at its liveliest fits inside its picture', 1 + a + b + c <= room, say({ reach: 1 + a + b + c, room }))
  // Said without colour: every state draws a different ring or a different badge.
  const rings = P.MARKS.map((m) => `${L.ringDash(m, m === 'build' || m === 'check' ? 0.5 : null)} ${/need|done|fail/.test(m) ? m : ''}`)
  ok('eight.agent.3 no two states draw the same ring and sign, so none is told by colour alone', new Set(rings).size === P.MARKS.length && L.ringDash('build', null) !== L.ringDash('build', 0.5), say(rings))
  ok('eight.agent.4 a name in any script, or with none, still gives a letter', L.letterOf('ada') === 'A' && L.letterOf('  42 up') === '4' && L.letterOf('élan') === 'É' && L.letterOf('料理') === '料' && L.letterOf('...') === '•' && L.letterOf('ßen') === 'ß')
  // A Mac's disk calls Ground and ground one name, so `./ground` finds the wrong file there and only there.
  const stems = files.filter((f) => /\.tsx?$/.test(f)).map((f) => f.slice(EIGHT.length + 1).replace(/\.tsx?$/, '').toLowerCase())
  ok('eight.case.1 no two modules here differ only by capitals, which builds on Linux and fails on a Mac', new Set(stems).size === stems.length, say(stems.filter((n, i) => stems.indexOf(n) !== i)))
  // The browser allows about sixteen GL contexts and every live terminal wants one: the parts may hold two.
  const contexts = files.filter((f) => /\.tsx?$/.test(f)).flatMap((f) => (readFileSync(f, 'utf8').match(/getContext\(\s*'webgl/g) ?? []).map(() => f.slice(EIGHT.length + 1)))
  ok('eight.gl.1 the ground and the orb are the only two places that ask for a GL context', say(contexts.sort()) === say(['ground-painter.ts', 'orb.ts']), say(contexts))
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
