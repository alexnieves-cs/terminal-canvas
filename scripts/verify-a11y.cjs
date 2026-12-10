/* Run with: node scripts/verify-a11y.cjs
   M645. The second accessibility pass, pinned. Plain node: it reads SOURCE,
   because each fix is a one-attribute or one-character decision that a later
   edit can undo with no visual change and no other suite going red. The
   evidence for every line here was an axe-core 4.10 run over the web demo
   (light and dark, canvas, Sessions, Review, People, the palette and the
   four Settings panes) and a Tab walk from a fresh window; this suite holds
   what that run found fixed. It does not run axe: there is no browser in the
   plain-node tier, and an Electron suite would pin pixels this does not need. */
const { readFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const check = (id, test) => {
  try { const r = test(); ok(id, r.pass, JSON.stringify(r.detail)) } catch (error) { ok(id, false, error.message) }
}

// a11y.guard.1 Radix's focus guards (two tabindex=0 spans at the ends of
// <body>) stay mounted for as long as a force-mounted menu does, which is
// always: the first Tab of a fresh window landed on an invisible span. Each
// content primitive reports its `open` to one counter, and the guards are
// tab stops only while that count is above zero.
check('a11y.guard.1 the menu, popover and dialog primitives all report open surfaces to the guard counter', () => {
  const files = ['Menu.tsx', 'Popover.tsx', 'Dialog.tsx'].map((f) => [f, read(`src/renderer/primitives/${f}`)])
  const missing = files.filter(([, s]) => !/import \{ useFocusGuardStops \} from '\.\/focus-guard-stops'/.test(s) || !/useFocusGuardStops\(open\)/.test(s)).map(([f]) => f)
  return { pass: missing.length === 0, detail: { missing } }
})
check('a11y.guard.2 the guards are -1 with nothing open and 0 with something open, counted, never one surface\'s own flag', () => {
  const s = read('src/renderer/primitives/focus-guard-stops.ts')
  return {
    pass: /openSurfaces > 0 \? 0 : -1/.test(s) && /\[data-radix-focus-guard\]/.test(s) && /if \(open\) openSurfaces \+= 1/.test(s) && /Math\.max\(0, openSurfaces - 1\)/.test(s),
    detail: { length: s.length }
  }
})

// a11y.landmark.1 A <header> outside <article>/<section> maps to the BANNER
// landmark, so every panel on the canvas was a second page header (axe
// landmark-banner-is-top-level, one per panel, and landmark-unique).
check('a11y.landmark.1 a panel\'s chrome strip is role="none", not a banner landmark', () => {
  const s = read('src/renderer/components/PanelFrame.tsx')
  return { pass: /<header ref=\{headerRef\} className="pf__chrome panel__chrome" role="none"/.test(s), detail: { found: (s.match(/<header[^>]*pf__chrome[^>]*>/) ?? [''])[0] } }
})
check('a11y.landmark.2 no live region is an <aside> (role="status" is not allowed on it)', () => {
  const s = read('src/renderer/shell/ResumeBanner.tsx')
  return { pass: !/<aside\b/.test(s) && (s.match(/role="status"/g) ?? []).length === 2, detail: { asides: (s.match(/<aside\b/g) ?? []).length } }
})

// a11y.heading.1 Sessions, Review, Orchestrate and Settings print their own
// h1; the canvas with objects on it had none (axe page-has-heading-one). Its
// h1 sits in the top bar's banner (a heading outside a landmark is axe
// `region`) and only while the canvas is the view, so no view has two.
check('a11y.heading.1 the top bar carries one visually hidden h1, shown only on the canvas view', () => {
  const top = read('src/renderer/shell/TopBar.tsx')
  return { pass: (top.match(/<h1\b/g) ?? []).length === 1 && /\{centerView === 'canvas' && <h1 className="sr-only">Canvas<\/h1>\}/.test(top), detail: { h1: (top.match(/<h1[^>]*>[^<]*<\/h1>/g) ?? []) } }
})
check('a11y.heading.2 the inspector\'s section headings are h2', () => {
  const s = read('src/renderer/shell/Inspector.tsx')
  const h3 = (s.match(/<h3 className="inspector__section-heading/g) ?? []).length
  const h2 = (s.match(/<h2 className="inspector__section-heading/g) ?? []).length
  return { pass: h3 === 0 && h2 > 0, detail: { h2, h3 } }
})

// a11y.ink.1 State text measured 2.8 to 3.6 to 1 on the light ground. A tone
// is tuned as paint (dot, rim, wash); text takes it pulled towards the ink,
// derived from --tone so the colour still comes only from the Tone.
check('a11y.ink.1 state text in Sessions is the tone mixed towards the ink, and the selected palette hint steps up to --fg-2', () => {
  const s = read('src/renderer/styles.css')
  const w = s.slice(s.indexOf('/* ── st:W ── */'), s.indexOf('/* ── /st:W ── */'))
  return {
    pass: /\.sessions-state,\s*\.sessions-card__sentence \{ color: color-mix\(in oklab, var\(--tone\) \d+%, var\(--fg\)\); \}/.test(w) && /\.palette__row--selected \.palette__hint \{ color: var\(--fg-2\); \}/.test(w),
    detail: { fence: w.length }
  }
})

// a11y.name.1 A button whose label is two spans in a flex row was read as one
// run-together word ("vitest watchidle", "3needs you", "CanvasArrange and
// work"). A literal space between them paints nothing in a flex row and puts
// the gap back in the accessible name.
check('a11y.name.1 the rail row, the live status and the centre switch keep a space between their two words', () => {
  const rail = read('src/renderer/shell/RailPanelRow.tsx')
  const live = read('src/renderer/shell/LiveStatus.tsx')
  const top = read('src/renderer/shell/TopBar.tsx')
  const detail = {
    rail: /\{' '\}\s*<span className="rail-row__tail"/.test(rail),
    live: (live.match(/<span className="live-status__count">\{\w+\}<\/span>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?\{' '\}/g) ?? []).length,
    top: (top.match(/<\/span>\{' '\}<span className="shell__center-purpose">/g) ?? []).length
  }
  return { pass: detail.rail && detail.live === 2 && detail.top === 3, detail }
})

// ── M646 (unslop). The polish pass that took out the tells that make an
// interface read as generated: neon glows on chrome, a 3D flip-in, a bouncy
// overshoot, and copy that hangs every second clause off an em dash. Each
// was one declaration or one string, so each is pinned here as source.
const css = read('src/renderer/styles.css').replace(/\/\*[\s\S]*?\*\//g, '')
const rule = (sel) => {
  const out = []
  const re = /([^{}]+)\{([^{}]*)\}/g
  let m
  while ((m = re.exec(css)) !== null) if (m[1].split(',').some((x) => x.trim() === sel)) out.push(m[2])
  return out
}
// unslop.glow.1 Chrome does not spill light. The current dock place, the
// search field's hover and an agent's glyph each carried a blurred box-shadow
// of the accent; needs-you is the one tone that glows (rd-tone.glow.1), and a
// halo on navigation competed with it.
check('unslop.glow.1 the dock\'s current place, the search hover and the agent glyph carry no blurred glow', () => {
  // A shadow's THIRD length is its blur; `0 0 0 1px` is a hairline ring, `0 0 12px` a glow.
  const blurred = (body) => (/box-shadow:([^;]*)/.exec(body)?.[1] ?? '').split(/,(?![^(]*\))/)
    .some((sh) => { const n = sh.replace(/color-mix\([^)]*\)|var\([^)]*\)|inset/g, '').match(/-?[\d.]+(px)?/g) ?? []; return n.length >= 3 && parseFloat(n[2]) > 0 })
  const detail = {
    dock: rule('.dock__button--on').filter(blurred).length,
    search: rule('.shell__top .shell__search:hover').filter(blurred).length,
    glyph: rule('.pf--kind-terminal .pf__state--kind[data-agent-glyph]').filter(blurred).length
  }
  return { pass: detail.dock === 0 && detail.search === 0 && detail.glyph === 0 && rule('.dock__button--on').length > 0, detail }
})
// unslop.dock.1 The labelled dock's buttons are rows. `.icon-button` is an
// inline-grid that centres its items, so expanded, the icon sat ABOVE its
// name and the two rows overflowed the 32px button into the next one.
check('unslop.dock.1 an expanded dock button is a flex row with a gap, so the icon sits beside its name', () => {
  const body = rule('.shell[data-dock="expanded"] .dock__button').join(';')
  return { pass: /display:\s*flex/.test(body) && /align-items:\s*center/.test(body) && /gap:\s*var\(--sp-/.test(body), detail: { body } }
})
// unslop.motion.1 Arrivals decelerate into place and stop. The success pop
// overshot to 1.06 and sprang back; the Watch callout flipped in on rotateX.
check('unslop.motion.1 the verified pop never overshoots and the callout rises without a 3D flip', () => {
  const pop = /@keyframes integration-verified-pop\s*\{([\s\S]*?)\}\s*\}/.exec(css)?.[1] ?? ''
  const scales = [...pop.matchAll(/scale\(([\d.]+)\)/g)].map((m) => Number(m[1]))
  const rise = /@keyframes orch-callout-rise[^\n]*/.exec(css)?.[0] ?? ''
  return { pass: scales.length > 0 && Math.max(...scales) <= 1 && rise !== '' && !/rotate/.test(rise), detail: { scales, rise } }
})
// unslop.copy.1 The empty states and the blank canvas's purpose are written
// as sentences. An em dash joining two clauses is the most recognisable tell
// of generated copy; a full stop or a semicolon says the same thing.
check('unslop.copy.1 no empty-state sentence and no blank-canvas line joins its clauses with an em dash', () => {
  const s = read('src/shared/empty-states.ts')
  const code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const strings = [...code.matchAll(/'([^'\\]*(?:\\.[^'\\]*)*)'/g)].map((m) => m[1]).filter((x) => /[—]/.test(x))
  // orch-activity is a template that composes NO_RECENT_EVENTS with \u2014; it is the Orchestrate feed's, read by verify:orchestration.
  return { pass: strings.length === 0, detail: { strings } }
})

// unslop.copy.main.1 (M741) The same rule for what main and the CLI say: a
// refusal, a note, a tray label. Kept on purpose, as M647 kept them in the
// renderer: TITLE separators, which name a thing rather than join two clauses
// (presets.ts's panel names and preset labels, team-ask-router.ts's record
// title in permissionRecordTitle's form), and world-sim.ts, the scripted demo
// night, whose quoted page titles keep their own punctuation.
check('unslop.copy.main.1 no string in src/main or src/cli joins two clauses with a spaced em dash', () => {
  const { readdirSync, statSync } = require('node:fs')
  const { join } = require('node:path')
  const root = join(__dirname, '..')
  const walk = (dir) => readdirSync(join(root, dir)).flatMap((n) => statSync(join(root, dir, n)).isDirectory() ? walk(join(dir, n)) : n.endsWith('.ts') ? [join(dir, n)] : [])
  const found = []
  for (const file of [...walk('src/main'), ...walk('src/cli')]) {
    if (/(world-sim|presets|team-ask-router)\.ts$/.test(file)) continue
    const lines = read(file).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).split('\n')
    lines.forEach((line, i) => {
      const code = line.replace(/^\s*\/\/.*$/, '')
      if (/console\.(log|warn|error|info)/.test(code)) return
      for (const m of code.matchAll(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g)) if (m[0].includes(' — ')) found.push(`${file}:${i + 1}`)
    })
  }
  return { pass: found.length === 0, detail: { found: found.slice(0, 10), count: found.length } }
})

// glyph-name.1 (M747) A button whose only text is a symbol is named by
// aria-label: a screen reader reads "⋯" as "midline horizontal ellipsis", and
// a title does not replace text content in the accessible name.
check('glyph-name.1 no renderer button has a lone symbol as its only text without an aria-label', () => {
  const { readdirSync, statSync } = require('node:fs')
  const { join } = require('node:path')
  const root = join(__dirname, '..')
  const walk = (dir) => readdirSync(join(root, dir)).flatMap((n) => statSync(join(root, dir, n)).isDirectory() ? walk(join(dir, n)) : n.endsWith('.tsx') ? [join(dir, n)] : [])
  const found = []
  for (const file of walk('src/renderer')) {
    const text = read(file)
    for (const m of text.matchAll(/>\s*([^\sA-Za-z0-9<>{}()'"`;]{1,2})\s*<\/button>/g)) {
      const open = text.lastIndexOf('<button', m.index)
      if (open >= 0 && !/aria-label=/.test(text.slice(open, m.index))) found.push(`${file}: ${m[1]}`)
    }
  }
  return { pass: found.length === 0, detail: { found } }
})

// FR8 (M831). THE FIRST RUN, READ BY A SCREEN READER. The setup card,
// rendered at each of its four steps (static markup, so this reads what a
// screen reader is handed, not what it does with focus; the keyboard half is
// verify:a11y:first-run, nightly on the real app). A machine with Claude Code
// found and two CLIs missing, so the agents step shows a toggle and two fixes.
//
// What the walk found wrong (docs/build-log/m831-first-run-a11y.md) was
// held through the launch freeze and is asserted since its fix.
{
  const { buildSync } = require('esbuild')
  const card = (() => {
    try {
      const out = join(ROOT, 'out/verify/a11y-first-run.cjs')
      buildSync({
        entryPoints: [join(ROOT, 'src/renderer/onboarding/Onboarding.tsx')], outfile: out, bundle: true, platform: 'node', format: 'cjs',
        jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
        alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty', '.svg': 'text' }
      })
      const { Onboarding } = require(out)
      const { createElement } = require('react')
      const { renderToStaticMarkup } = require('react-dom/server')
      const probes = [{ id: 'claude', path: '/usr/local/bin/claude' }, { id: 'codex', path: null }, { id: 'gemini', path: null }]
      const steps = {}
      for (const step of ['workspace', 'agents', 'sessions', 'task']) {
        steps[step] = renderToStaticMarkup(createElement(Onboarding, { initialStep: step, workspaceName: 'Work', probes, enabled: ['claude'], onSkip() {}, onCheckAgain() {} }))
      }
      return { steps }
    } catch (error) { return { error: error.message } }
  })()
  const onCard = (id, test) => check(id, () => { if (card.error !== undefined) throw new Error(card.error); return test(card.steps) })
  const text = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
  // Every <button> with the name a screen reader reads: aria-label, else its text.
  const buttons = (html) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => {
    const label = /aria-label="([^"]*)"/.exec(m[1])
    return { name: (label ? label[1] : text(m[2])).trim(), attrs: m[1] }
  })

  onCard('fr8.dialog.1 every step of the setup card is one modal dialog with a name', (steps) => {
    const bad = Object.entries(steps).filter(([, h]) => !/^<div[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-label="Set up Terminal Canvas"/.test(h)).map(([s]) => s)
    return { pass: bad.length === 0, detail: { bad } }
  })
  onCard('fr8.heading.1 every step has exactly one h1, and it is the step\'s title', (steps) => {
    const counts = Object.fromEntries(Object.entries(steps).map(([s, h]) => [s, (h.match(/<h1\b/g) ?? []).length]))
    return { pass: Object.values(counts).every((n) => n === 1), detail: counts }
  })
  onCard('fr8.name.1 every button on every step has a name a screen reader can read', (steps) => {
    const nameless = Object.entries(steps).flatMap(([s, h]) => buttons(h).filter((b) => b.name === '').map((b) => `${s}: ${b.attrs.trim()}`))
    return { pass: nameless.length === 0, detail: { nameless } }
  })
  onCard('fr8.name.2 the workspace field is named by its label', (steps) => {
    const m = /<label[^>]*>\s*<span>([^<]+)<\/span>\s*<input\b/.exec(steps.workspace)
    return { pass: m !== null && m[1].trim() === 'Workspace' && (steps.workspace.match(/<input\b/g) ?? []).length === 1, detail: m?.[1] ?? null }
  })
  onCard('fr8.toggle.1 an agent\'s on/off is a pressed button named for the agent and its state', (steps) => {
    const t = buttons(steps.agents).filter((b) => /aria-pressed=/.test(b.attrs))
    return { pass: t.length === 1 && /aria-pressed="true"/.test(t[0].attrs) && t[0].name === 'Claude Code, on', detail: t }
  })
  onCard('fr8.status.1 the doctor\'s sentence is a status region, so a new report is read out', (steps) =>
    ({ pass: /<p[^>]*data-doctor="[^"]*"[^>]*role="status"/.test(steps.agents), detail: null }))

  // HELD, and fixed elsewhere: the two install lines each end in a button
  // named only "Copy". Draft #196 (AG2/FR2) names each row's button for its
  // agent and takes this off HELD; this branch leaves the button to it.
  const held = (bug, stands, detail) => ({ pass: stands, detail: stands ? { held: bug, ...detail } : { fixed: `${bug}: it passes now, take it off HELD in the change that fixed it`, ...detail } })
  onCard('fr8.name.3 HELD: buttons that do different things share a name (each install line\'s "Copy")', (steps) => {
    const names = buttons(steps.agents).map((b) => b.name)
    const dupes = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))]
    return held('two install lines each have a button named only "Copy"', dupes.includes('Copy'), { dupes })
  })
  // FR8's other findings, fixed after the launch: they were HELD (m831's log).
  // The rail says which step is current the way a screen reader reads it.
  onCard('fr8.rail.1 the step rail marks the current step, and only it, with aria-current="step"', (steps) => {
    const bad = Object.entries(steps).filter(([s, h]) => {
      const marked = [...h.matchAll(/<li\b[^>]*data-rail="([^"]+)"[^>]*>/g)].filter((m) => /aria-current="step"/.test(m[0])).map((m) => m[1])
      return !(marked.length === 1 && marked[0] === s)
    }).map(([s]) => s)
    return { pass: bad.length === 0, detail: { bad } }
  })
  check('fr8.kbd-suite.1 the keyboard half is a nightly Electron-tier suite that walks with key events only (no click, no focus())', () => {
    const script = JSON.parse(read('package.json')).scripts['verify:a11y:first-run'] ?? ''
    const src = read('scripts/verify-a11y-first-run.cjs')
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    return { pass: /ELECTRON_RUN_AS_NODE=1/.test(script) && /verify-a11y-first-run\.cjs/.test(script) && /Input\.dispatchKeyEvent/.test(code) && !/\.click\(\)|\.focus\(/.test(code), detail: script }
  })
  // A step change moves focus to the new step's heading, so it is read out;
  // the heading takes focus without joining the Tab order.
  onCard('fr8.step.1 every step\'s heading can take focus (tabindex="-1") and the card moves focus to it when the step changes', (steps) => {
    const src = read('src/renderer/onboarding/Onboarding.tsx')
    const headings = Object.entries(steps).filter(([, h]) => !/<h1\b[^>]*tabindex="-1"/.test(h)).map(([s]) => s)
    return { pass: headings.length === 0 && /titleRef\.current\?\.focus\(/.test(src) && /\[step\]\)/.test(src), detail: { without: headings } }
  })
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
