/* Run with: node scripts/verify-first-run.cjs
   M262. The first-run sequence and the creation forms. Plain node: the pure
   model (`src/shared/first-run.ts`, the hints' attempt rule, the recent-time
   parser) and STATIC MARKUP of the launcher and both sheets. Markup proves
   what is on the surface and in what order — never that a click starts
   anything; the product suites own that. Every check reports even when its
   module fails to build, so one broken import cannot hide the rest. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const alias = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }

const load = (entry, out, jsx) => {
  try {
    buildSync({
      entryPoints: [join(ROOT, entry)], outfile: join(ROOT, 'out/verify', out), bundle: true, platform: 'node', format: 'cjs',
      ...(jsx ? { jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'] } : {}), alias,
      loader: { '.css': 'empty', '.svg': 'text' }
    })
    return { mod: require(join(ROOT, 'out/verify', out)) }
  } catch (error) { return { error: error.message } }
}
const check = (loaded, id, test) => {
  if (loaded.error !== undefined) { ok(id, false, loaded.error); return }
  try { const r = test(loaded.mod); ok(id, r.pass, JSON.stringify(r.detail)) } catch (error) { ok(id, false, error.message) }
}

const FR = load('src/shared/first-run.ts', 'first-run.cjs')
const HINTS = load('src/renderer/canvas/hints.ts', 'first-run-hints.cjs')
const SCHEMA = load('src/shared/layout-schema.ts', 'first-run-schema.cjs')

const NOW = Date.UTC(2026, 8, 11, 12)
check(FR, 'fr.pure.1 a recent folder row leads with the repository name, carries the short path, and says when only when a time is known', (m) => {
  const rows = m.recentFolderRows(['/Users/a/code/app', '/Users/a/code/site/'], { '/Users/a/code/app': NOW - 3 * 3600e3 }, NOW)
  return { pass: rows.length === 2 && rows[0].name === 'app' && rows[0].when === '3 h ago' && typeof rows[0].short === 'string' && rows[0].short !== '' &&
    rows[1].name === 'site' && !('when' in rows[1]), detail: rows }
})
check(FR, 'fr.pure.2 last-used words are coarse buckets — just now, minutes, hours, yesterday, days, weeks', (m) => {
  const w = [30e3, 5 * 60e3, 2 * 3600e3, 26 * 3600e3, 3 * 86400e3, 20 * 86400e3].map((d) => m.lastUsedWords(NOW - d, NOW))
  return { pass: JSON.stringify(w) === JSON.stringify(['just now', '5 min ago', '2 h ago', 'yesterday', '3 days ago', '3 wk ago']), detail: w }
})
check(FR, 'fr.pure.3 the examples are the three named sentences about the CHOSEN repository, and there are none before one is chosen', (m) => {
  const none = m.repositoryExamples('  ')
  const ex = m.repositoryExamples('/code/billing')
  return { pass: none.length === 0 && ex.map((e) => e.label).join('|') === 'Review recent changes|Fix a failing test|Explain this codebase' &&
    ex.every((e) => e.intention.includes('billing')), detail: ex }
})
check(FR, 'fr.pure.4 the agent step is asked only when Claude Code is missing or unanswered', (m) => {
  const installed = m.agentStepNeeded([{ backend: 'claude', discovery: 'installed' }, { backend: 'codex', discovery: 'missing' }])
  const missing = m.agentStepNeeded([{ backend: 'claude', discovery: 'missing' }, { backend: 'codex', discovery: 'installed' }])
  const unknown = m.agentStepNeeded([{ backend: 'claude', discovery: 'unknown' }])
  return { pass: installed === false && missing === true && unknown === true, detail: { installed, missing, unknown } }
})
check(FR, 'fr.pure.5 the defaults are said in words — Claude Code · Standard effort · Default model — a set knob replaces its default, and a knob with no flag is left out', (m) => {
  const plain = m.runtimeDefaultsLine('Claude Code', {})
  const set = m.runtimeDefaultsLine('Claude Code', { effort: 'high', model: 'opus', mode: 'plan' })
  const noFlag = m.runtimeDefaultsLine('Copilot', { hasEffort: false, hasMode: false })
  return { pass: plain === 'Claude Code · Standard effort · Default model' && set === 'Claude Code · High effort · opus · Plan mode' && noFlag === 'Copilot · Default model' &&
    m.engineDisplayName('claude') === 'Claude Code', detail: { plain, set, noFlag } }
})
check(FR, 'fr.pure.6 each creation kind is explained at selection — agent, terminal, supervisor and chat each a distinct sentence naming itself', (m) => {
  const k = m.KIND_EXPLANATIONS
  const four = ['agent', 'terminal', 'supervisor', 'chat']
  return { pass: four.every((id) => typeof k[id] === 'string' && k[id].toLowerCase().startsWith(id)) && new Set(four.map((id) => k[id])).size === 4, detail: k }
})
check(HINTS, 'fr.hints.1 a gesture hint appears only after its attempt and alone; a seen one never returns; the attempt rule maps each input (M388: a double-click places a shape, so it teaches nothing)', (m) => {
  const rest = m.contextualHint(new Set(), null)
  const zoom = m.contextualHint(new Set(), 'zoom')
  const seen = m.contextualHint(new Set(['zoom']), 'zoom')
  const tmux = m.contextualHint(new Set(), 'tmux')
  const a = [m.attemptOf({ type: 'mousedown', button: 0 }), m.attemptOf({ type: 'wheel', deltaMode: 1 }), m.attemptOf({ type: 'wheel', deltaMode: 0 }),
    m.attemptOf({ type: 'wheel', deltaMode: 1, ctrlKey: true }), m.attemptOf({ type: 'dblclick' }), m.attemptOf({ type: 'keydown', key: 'a' }), m.attemptOf({ type: 'keydown', key: 'k', metaKey: true })]
  return { pass: rest.length === 0 && zoom.length === 1 && zoom[0].id === 'zoom' && seen.length === 0 && tmux.length === 0 &&
    JSON.stringify(a) === JSON.stringify(['pan', 'zoom', null, null, null, 'palette', null]), detail: { a, zoom } }
})
check(SCHEMA, 'fr.recent.1 recentDirectoryUsed: absent warns nothing, a non-object warns and is dropped, a bad entry costs only itself', (m) => {
  const w1 = []; const absent = m.parseRecentDirectoryUsed(undefined, w1)
  const w2 = []; const arr = m.parseRecentDirectoryUsed(['/a'], w2)
  const w3 = []; const mixed = m.parseRecentDirectoryUsed({ '/a': 5, '/b': 'x', '': 3, '/c': -1 }, w3)
  return { pass: JSON.stringify(absent) === '{}' && w1.length === 0 && JSON.stringify(arr) === '{}' && w2.length === 1 &&
    JSON.stringify(mixed) === '{"/a":5}' && w3.length === 3, detail: { mixed, w3 } }
})

// ── markup ──────────────────────────────────────────────────────────────
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const noop = () => {}
const tag = (html, attr) => html.match(new RegExp(`<button\\b[^>]*\\b${attr}(?:="[^"]*")?[^>]*>[\\s\\S]*?</button>`))?.[0]
const report = (paths) => ({ probedAt: 1, shell: { path: '/bin/zsh', ok: true }, pathEntries: [], clis: ['claude', 'codex', 'git'].map((name) => ({ name, path: paths[name] ?? null })) })

const LAUNCHER = load('src/renderer/canvas/Launcher.tsx', 'first-run-launcher.cjs', true)
const launcher = (m, paths, extra = {}) => renderToStaticMarkup(createElement(m.Launcher, {
  presets: [], report: report(paths), onCheckAgain: noop, onSpawnPreset: noop, onOpenSheet: noop, onOpenFile: noop, onNewNote: noop, noteReason: 'x',
  onNewChat: noop, chatReason: null, onNewCodexChat: noop, codexReason: null, onStartWork: async () => ({ kind: 'started' }), onAsk: noop,
  onCreateObject: noop, onBlankCanvas: noop, now: NOW, ...extra
}))
check(LAUNCHER, 'fr.launcher.1 a numbered sequence — intent, repository, start — with no agent question when Claude Code is installed, and the agent step between them when it is not', (m) => {
  const steps = (html) => [...html.matchAll(/data-launcher-step="([^"]+)"/g)].map((x) => x[1]).join(',')
  const ready = launcher(m, { claude: '/b/claude' })
  const missing = launcher(m, { codex: '/b/codex' })
  return { pass: steps(ready) === 'intent,folder,start' && steps(missing) === 'intent,folder,agent,start' &&
    /What are you working on\?/.test(ready) && /Pick or drop a repository/.test(ready), detail: { ready: steps(ready), missing: steps(missing) } }
})
check(LAUNCHER, 'fr.launcher.2 the composed next step is Start task · Ask a question · Create… — primary filled, no Ask without a folder, no creatable-kind pills', (m) => {
  const html = launcher(m, { claude: '/b/claude' })
  const start = tag(html, 'data-onboarding-start') ?? ''
  const ask = tag(html, 'data-onboarding-ask') ?? ''
  const create = tag(html, 'data-onboarding-create') ?? ''
  return { pass: /is-primary/.test(start) && />Start task</.test(start) && />Ask a question</.test(ask) && /Start a conversation without a repository/.test(ask) && />Create…</.test(create) &&
    /data-create-face="empty-strip"/.test(html) && !/data-create-object=/.test(html) && !/Ask without a folder/.test(html) &&
    !/>Start a general chat</.test(html), detail: { start, ask, create } }
})
// M395. A Start that cannot run for want of the sentence says WHY on itself
// (the dead-end rule), so at rest its line is the reason; with a sentence it
// is the outcome again — both arms through the one pure chooser.
check(LAUNCHER, 'fr.launcher.5 each of the three verbs says its OUTCOME — Start makes a task, Ask opens a conversation, Create adds an object — a Start waiting on the sentence says so instead, and the plan summary still names what Start will use', (m) => {
  const html = launcher(m, { claude: '/b/claude' })
  const start = html.match(/<button\b[^>]*data-onboarding-start[\s\S]*?<\/button>/)?.[0] ?? ''
  const create = html.match(/<button\b[^>]*data-onboarding-create[\s\S]*?<\/button>/)?.[0] ?? ''
  const outcome = typeof m.startVerbHint === 'function' ? [m.startVerbHint(undefined, false), m.startVerbHint(undefined, true), m.startVerbHint('folder', false)] : []
  return { pass: /data-launcher-verb-hint="start"[^>]*>Describe the task first</.test(start) &&
    /^An agent works on it/.test(outcome[0] ?? '') && /this folder/.test(outcome[1] ?? '') && /^An agent works on it/.test(outcome[2] ?? '') &&
    /data-launcher-verb-hint="create"[^>]*>Add an agent/.test(create) &&
    /data-onboarding-summary=/.test(html), detail: { start: start.slice(0, 400), create, outcome } }
})
// M395 — revamp.launcher.1/.2. Step 3 is a CHOICE and says so, never step 1's
// question again; the empty canvas's Create… promises what its sheet offers.
check(LAUNCHER, 'revamp.launcher.1 step 3 is labelled "Choose how to start", no step repeats "what you want to work on", and a disabled Start task names its reason on the control', (m) => {
  const html = launcher(m, { claude: '/b/claude' })
  const step3 = html.match(/<li\b[^>]*data-launcher-step="start"[\s\S]*?<\/li>/)?.[0] ?? ''
  const start = html.match(/<button\b[^>]*data-onboarding-start[\s\S]*?<\/button>/)?.[0] ?? ''
  return { pass: /data-launcher-step-label="start"[^>]*>Choose how to start</.test(step3) && !/what you want to work on/i.test(html) &&
    /\bdisabled=""/.test(start) && /Describe the task first/.test(start), detail: { step3: step3.slice(0, 300), start: start.slice(0, 300) } }
})
check(LAUNCHER, 'revamp.launcher.2 the Create… line names exactly what the create sheet offers — an agent, a terminal, a conversation, a workflow — and never a note or a file the sheet cannot make', (m) => {
  const html = launcher(m, { claude: '/b/claude' })
  const create = html.match(/<button\b[^>]*data-onboarding-create[\s\S]*?<\/button>/)?.[0] ?? ''
  const hint = create.match(/data-launcher-verb-hint="create"[^>]*>([^<]*)</)?.[1] ?? ''
  return { pass: hint === m.CREATE_SHEET_OFFERS && ['agent', 'terminal', 'conversation', 'workflow'].every((w) => hint.includes(w)) && !/\bnote\b|\bfile\b/.test(hint), detail: { hint } }
})
check(LAUNCHER, 'fr.launcher.3 the tmux notice and the engine status sit BELOW the action — after the start step in document order', (m) => {
  const html = launcher(m, { claude: '/b/claude' }, { tmux: 'no tmux', onDismissTmux: noop })
  const at = (s) => html.indexOf(s)
  return { pass: at('data-launcher-tmux') > at('data-onboarding-start') && at('data-onboarding-engine') > at('data-onboarding-start') && at('data-launcher-tmux') !== -1,
    detail: { tmux: at('data-launcher-tmux'), engine: at('data-onboarding-engine'), start: at('data-onboarding-start') } }
})
check(LAUNCHER, 'fr.launcher.4 recent folders are a list of rows — name, short path, last used — and More ways to start carries Terminal, Workflow, File and Blank canvas', (m) => {
  const html = launcher(m, { claude: '/b/claude' }, { recents: ['/Users/a/code/app'], recentUsed: { '/Users/a/code/app': NOW - 60 * 60e3 } })
  const row = tag(html, 'data-launcher-recent') ?? ''
  const more = html.match(/<details\b[^>]*data-launcher-more[\s\S]*<\/details>/)?.[0] ?? ''
  return { pass: /<ul\b[^>]*data-launcher-recents/.test(html) && /launcher__recent-name">app</.test(row) && /1 h ago/.test(row) &&
    ['data-launcher-terminal', 'data-launcher-workflow', 'data-launcher-open-file', 'data-launcher-blank', 'data-launcher-sheet'].every((a) => more.includes(a)), detail: { row } }
})

const SPAWN = load('src/renderer/palette/SpawnSheet.tsx', 'first-run-spawn.cjs', true)
const sheetModel = (extra = {}) => ({
  presets: [{ id: 'claude', name: 'Claude', available: true, agent: 'claude-code' }, { id: 'shell', name: 'Shell', available: true }], defaultPresetId: 'claude',
  recents: [], panelDirs: [], submit: async () => ({ kind: 'spawned' }), claudeAvailable: true, codexAvailable: false, ...extra
})
check(SPAWN, 'fr.sheet.1 New panel speaks plainly — Folder, Agent, Runtime; the defaults said as Claude Code · Standard effort · Default model; the kind explained', (m) => {
  const html = renderToStaticMarkup(createElement(m.SpawnSheet, { model: sheetModel(), onDone: noop, onCancel: noop }))
  const labels = [...html.matchAll(/class="sheet__label[^"]*">([^<]+)</g)].map((x) => x[1])
  const defaults = html.match(/data-sheet-defaults[^>]*>([^<]+)</)?.[1]
  return { pass: ['Folder', 'Agent', 'Runtime'].every((l) => labels.includes(l)) && !labels.some((l) => /^(where|what|how)$/i.test(l)) &&
    defaults === 'Claude Code · Standard effort · Default model' && /data-sheet-kind="agent"/.test(html), detail: { labels, defaults } }
})
check(SPAWN, 'fr.sheet.2 environment variables are under a closed Advanced; the footer has Cancel and a filled Create panel beside the keys; the Task switch leads when offered', (m) => {
  const shell = renderToStaticMarkup(createElement(m.SpawnSheet, { model: sheetModel({ defaultPresetId: 'shell', startTask: noop }), onDone: noop, onCancel: noop }))
  const adv = shell.match(/<details\b[^>]*data-sheet-advanced[^>]*>[\s\S]*?<\/details>/)?.[0] ?? ''
  const tabs = [...shell.matchAll(/data-sheet-switch-to="([^"]+)"/g)].map((x) => x[1]).join(',')
  return { pass: adv.includes('data-sheet-env') && !/<details\b[^>]*\bopen\b/.test(adv) && />Cancel</.test(tag(shell, 'data-sheet-cancel') ?? '') &&
    /is-primary[^>]*>Create panel</.test(tag(shell, 'data-sheet-submit') ?? '') && tabs === 'task,panel' && /data-sheet-kind="terminal"/.test(shell), detail: { tabs, adv: adv.slice(0, 120) } }
})

const START = load('src/renderer/palette/StartWorkSheet.tsx', 'first-run-start.cjs', true)
check(START, 'fr.sheet.3 Start work has plain labels, its runtime said, and Cancel beside a filled Start task that is disabled — not hidden — until the triple is answered', (m) => {
  const model = { title: '', titleFixed: false, wanted: null, teammates: [], repositories: async () => ({ kind: 'repos', repos: [] }), submit: async () => ({ kind: 'started' }), openTeammates: noop, openPanel: noop }
  const html = renderToStaticMarkup(createElement(m.StartWorkSheet, { model, onDone: noop, onCancel: noop }))
  const submit = tag(html, 'data-start-submit') ?? ''
  return { pass: /class="sheet__label">Task</.test(html) && /class="sheet__label">Repository</.test(html) && /data-start-defaults[^>]*>Claude Code · Standard effort · Default model/.test(html) &&
    /is-primary/.test(submit) && /\bdisabled=""/.test(submit) && />Start task</.test(submit) && /data-start-cancel/.test(html) && /data-sheet-switch-to="panel"/.test(html), detail: { submit } }
})

check(START, 'start-own.1 an agent with a program of its own is shown with that one and not the task’s, the choice is closed, and it says where it is made', (m) => {
  const ada = (engine) => ({ id: 'ada', name: 'ada', brief: '', places: ['/repo'], services: [], memory: 'ada', chats: [], messaging: false, scheduling: false, ...(engine === undefined ? {} : { engine: { by: 'you', at: 1, ...engine } }) })
  const draw = (engine, more = {}) => renderToStaticMarkup(createElement(m.StartWorkSheet, { model: { title: 'x', titleFixed: false, wanted: null, teammates: [ada(engine)], teammateId: 'ada', repositories: async () => ({ kind: 'repos', repos: [] }), submit: async () => ({ kind: 'started' }), openTeammates: noop, openPanel: noop, ...more }, onDone: noop, onCancel: noop }))
  const own = draw({ backend: 'codex', model: 'm-2' }), off = draw({ backend: 'gemini' }, { available: { gemini: false } }), none = draw(undefined, { backend: 'codex' }), chat = draw({ backend: 'codex' }, { standing: { backend: 'claude', model: 'm-1' } }), many = draw({ backend: 'codex-app' }, { swarm: 'test' }), review = draw(undefined, { swarm: 'test', standing: { backend: 'codex' } }), half = draw({ backend: 'codex-app' }, { swarm: 'test', available: { claude: false } }), undone = draw({})
  const picker = (h) => h.match(/<select\b[^>]*data-start-backend=[\s\S]*?<\/select>/)?.[0] ?? h.match(/<select\b[^>]*data-start-backend\b[\s\S]*?<\/select>/)?.[0] ?? ''
  const says = (h) => h.match(/data-start-own-engine[^>]*>([^<]*(?:<!-- -->[^<]*)*)/)?.[1].replace(/<!-- -->/g, '')
  return { pass: says(own) === 'ada runs on Codex with the model m-2. You can change that in its profile.' && /disabled=""/.test(picker(own).split('>')[0]) && (picker(own).match(/<option/g) ?? []).length === 1 && /data-start-defaults[^>]*>Codex[^<]*m-2/.test(own) &&
    (picker(off).match(/<option value="([^"]+)"/)?.[1] === 'gemini') && says(none) === undefined && (picker(none).match(/<option/g) ?? []).length > 1 && !/disabled=""/.test(picker(none).split('>')[0]) && says(undone) === undefined && /data-start-fit="refused"/.test(off) && !/data-start-fit="refused"/.test(none) &&
    says(chat) === 'This task goes on in the conversation it has, which runs on Claude Code with the model m-1.' && !/data-start-fit="refused"/.test(review) && /which runs on Codex\. The others run on Claude Code\.$/.test(says(review)) && /The others in this arrangement run on Claude Code, which was not found/.test(half) && !/which was not found\. Install it, or start/.test(many) &&
    / who starts, runs on .*The others run on Claude Code\.$/.test(says(many)), detail: { own: says(own), chat: says(chat), many: says(many), fit: off.match(/data-start-fit="[^"]*"/)?.[0], picker: picker(own).slice(0, 300), none: says(none) } }
})

check(load('src/renderer/palette/start-work.ts', 'first-run-start-engine.cjs', true), 'start-own.2 the task keeps its own program whatever its agent runs on, and a conversation it has comes before both', (m) => {
  const mate = { engine: { by: 'lead', at: 1, backend: 'codex' } }, of = (o) => { const r = m.startWorkEngine({ standing: undefined, mate: undefined, picked: null, card: undefined, fallback: 'claude', ...o }); return `${r.runs} ${r.keeps} ${r.decides}` }
  const got = [of({ mate, card: 'gemini' }), of({ mate, card: 'gemini', picked: 'copilot' }), of({ mate, standing: { backend: 'claude' }, card: 'codex' }), of({ card: 'gemini', fallback: 'claude' }), of({ mate: { engine: { by: 'you', at: 1 } } })]
  return { pass: got.join() === 'codex gemini agent,codex copilot agent,claude codex conversation,claude claude undefined,claude claude undefined', detail: got }
})

// M323. A closed who line with Change, then a closed Options — and the issue
// route offered beside the task rather than ahead of it.
// M400 (B1) CHANGED THIS ON PURPOSE: M323 opened on Repository then Task with
// the sole placed teammate PICKED. The order is now the launcher's — Task,
// then Repository, then who — and a placed teammate is a preference the
// folder confirms, so with no folder yet the who line says the agent works in
// the folder you choose, and Automatic is the picker's selection.
check(START, 'startwork-first.dom.1 the sheet opens in the launcher\'s order — Task, then Repository, then a closed who line with Change (Automatic selected until a folder decides), Options closed and holding criteria, checks, deliverables and the arrangement, and "Start from an issue" offered as the alternate route', (m) => {
  const ada = { id: 'ada', name: 'ada', brief: '', places: ['/repo'], services: [], memory: 'ada', chats: [], messaging: false, scheduling: false }
  const model = { title: '', titleFixed: false, wanted: null, teammates: [ada], repositories: async () => ({ kind: 'repos', repos: [] }), submit: async () => ({ kind: 'started' }), openTeammates: noop, openPanel: noop, issues: async () => ({ kind: 'items', items: [] }) }
  const html = renderToStaticMarkup(createElement(m.StartWorkSheet, { model, onDone: noop, onCancel: noop }))
  const who = html.match(/<details\b[^>]*data-start-who[\s\S]*?<\/details>/)?.[0] ?? ''
  const opts = html.match(/<details\b[^>]*data-start-options[\s\S]*?<\/details>/)?.[0] ?? ''
  const openTag = (d) => /^<details\b[^>]*\bopen\b/.test(d)
  return {
    pass: html.indexOf('sheet__label">Task<') < html.indexOf('sheet__label">Repository<') && html.indexOf('sheet__label">Repository<') < html.indexOf('data-start-who') &&
      who !== '' && !openTag(who) && /data-start-who-summary[^>]*>Claude Code · works in the folder you choose/.test(who) && /Change/.test(who) && /<option value=""[^>]*selected=""[^>]*>Automatic/.test(who) &&
      opts !== '' && !openTag(opts) && ['data-start-criteria', 'data-start-checks', 'data-start-deliverables', 'data-start-swarm'].every((a) => opts.includes(a)) &&
      /data-start-issue-route="typed"[^>]*>Start from an issue instead/.test(html) && !/data-start-issue-search/.test(html),
    detail: { who: who.slice(0, 200), opts: opts.slice(0, 160) }
  }
})
// M400 CHANGED the second half ON PURPOSE: who used to open itself (on
// "Choose who does it") whenever no teammate could be preselected — the gate
// B1 removes. Several teammates and no history is now no question at all:
// the folder decides, so who stays a closed line.
check(START, 'startwork-first.dom.2 Options opens by itself when the start arrives holding a choice (an arrangement from a palette row), and who stays a closed line with several teammates and no history — the folder decides', (m) => {
  const mate = (id) => ({ id, name: id, brief: '', places: ['/r'], services: [], memory: id, chats: [], messaging: false, scheduling: false })
  const model = { title: 'x', titleFixed: false, wanted: null, teammates: [mate('ada'), mate('bo')], swarm: 'test', repositories: async () => ({ kind: 'repos', repos: [] }), submit: async () => ({ kind: 'started' }), openTeammates: noop }
  const html = renderToStaticMarkup(createElement(m.StartWorkSheet, { model, onDone: noop, onCancel: noop }))
  return { pass: !/<details\b[^>]*data-start-who[^>]*\bopen\b/.test(html) && /<details\b[^>]*data-start-options[^>]*\bopen\b/.test(html) && !/Choose who does it/.test(html), detail: html.slice(html.indexOf('data-start-who') - 80, html.indexOf('data-start-who') + 120) }
})

// M400 (B1) — start.form.1. THE REPRODUCTION, as markup: a fresh install (no
// teammate at all) opening "+ New task" showed Repository DISABLED over the
// red "no teammate yet". Now: the Repository field is never disabled, Choose…
// is offered, no refusal is on the sheet, the who line is closed, and Start
// waits only on what is missing — its own title says the task first.
check(START, 'start.form.1 with NO teammate the sheet asks what, then where (Repository enabled, Choose… offered), no "no teammate yet" refusal, who closed; Start is disabled only for a missing task', (m) => {
  const model = { title: '', titleFixed: false, wanted: null, teammates: [], repositories: async () => ({ kind: 'repos', repos: [] }), recents: ['/tmp/tc-b1-repo'], chooseFolder: async () => null, submit: async () => ({ kind: 'started' }), openTeammates: noop, openPanel: noop }
  const html = renderToStaticMarkup(createElement(m.StartWorkSheet, { model, onDone: noop, onCancel: noop }))
  const repo = html.match(/<select\b[^>]*\bdata-start-repo\b[^>]*>/)?.[0] ?? ''
  const submit = tag(html, 'data-start-submit') ?? ''
  return {
    pass: repo !== '' && !/\bdisabled=""/.test(repo) && /data-start-choose-folder[^>]*>Choose…</.test(html) &&
      !/no teammate yet/.test(html) && !/data-start-blocked/.test(html) && !/<details\b[^>]*data-start-who[^>]*\bopen\b/.test(html) &&
      html.indexOf('sheet__label">Task<') < html.indexOf('data-start-repo') && /\bdisabled=""/.test(submit) && /title="give the task a title/.test(submit) &&
      /class="sheet__title">New task</.test(html) && /aria-label="New task"/.test(html),
    detail: { repo, submit }
  }
})

// Starting the first task, #8: optional setup is grouped and phrased as a benefit, never the amber banner.
check(LAUNCHER, 'fr.setup.1 persistence is an OPTIONAL improvement — inside a closed "Improve your setup", named "Keep agents running between sessions", tmux only in its How, and no amber banner', (m) => {
  const html = launcher(m, { claude: '/b/claude' }, { tmux: 'no tmux', onDismissTmux: noop })
  const at = html.indexOf('data-launcher-improve')
  const group = at === -1 ? '' : html.slice(html.lastIndexOf('<details', at), html.indexOf('data-launcher-more', at))
  const how = group.match(/<details\b[^>]*data-launcher-tmux-details[\s\S]*?<\/details>/)?.[0] ?? ''
  const outsideHow = group.replace(how, '')
  const none = launcher(m, { claude: '/b/claude' })
  return { pass: !/\bopen\b[^>]*data-launcher-improve|data-launcher-improve[^>]*\bopen\b/.test(html) && />Improve your setup</.test(group) &&
    /Keep agents running between sessions/.test(group) && /tmux/.test(how) && !/tmux/.test(outsideHow.replace(/<[^>]*>/g, '')) &&
    /data-launcher-tmux-dismiss/.test(group) && !/launcher__banner"[^>]*data-launcher-tmux/.test(html) && !/data-launcher-improve/.test(none),
  detail: { group: group.slice(0, 300) } }
})

// Starting the first task, #9: the handoff hint follows the conversation's real state.
check(HINTS, 'fr.handoff.1 the first-task hint is worded from the live state — starting, working, answered, or "send your first message" only when nothing was sent — and says nothing once the session ended', (m) => {
  const h = m.firstTaskHint
  const got = [h(undefined, 0, true), h('starting', 0, true), h('streaming', 1, true), h('ready', 2, true), h('ready', 0, false), h('exited', 2, true)]
  return { pass: /starting/.test(got[0]) && got[0] === got[1] && /working/.test(got[2]) && /answered/.test(got[3]) && /Send your first message/.test(got[4]) &&
    got[5] === null && !/Send your first message/.test(h('ready', 0, true)), detail: got }
})
// M310. The first task is the FLAGSHIP walk: after the agent answers, the
// guide moves on to review, checks and the pull request, read off the task's
// real state — never stopping at "answered", and never skipping a step the
// state has not reached.
check(HINTS, 'fr.flagship.1 the first-task guide walks start → agent works → review → checks → pull request from the task\'s own facts, the one verb always opens the review, a lane with no changes keeps it at the agent, and a finished flow says so', (m) => {
  const g = (over) => m.flagshipGuide({ status: 'ready', turns: 2, sent: true, hasChanges: true, checksPassed: false, github: true, pr: false, ...over })
  const cur = (x) => x.steps.find((s) => s.state === 'current')?.step
  const starting = g({ status: 'starting', turns: 0 })
  const working = g({ status: 'streaming' })
  const noChanges = g({ hasChanges: false })
  const review = g({ standing: 'none' })
  const stale = g({ standing: 'stale' })
  const checks = g({ standing: 'current' })
  const pr = g({ standing: 'current', checksPassed: true })
  const done = g({ standing: 'current', checksPassed: true, pr: true })
  // M315. A typed (non-GitHub) task ends in ACCEPT, not at "ready" with the
  // work still on a side branch; it is done only once merged.
  const typedAccept = g({ standing: 'current', checksPassed: true, github: false })
  const typedDone = g({ standing: 'current', checksPassed: true, github: false, merged: true })
  return { pass: cur(starting) === 'start' && cur(working) === 'work' && working.action === undefined &&
    cur(noChanges) === 'work' && /no changes/.test(noChanges.sentence) &&
    cur(review) === 'review' && review.action === 'Review changes' && review.steps[0].state === 'done' &&
    /moved since you reviewed/.test(stale.sentence) &&
    cur(checks) === 'checks' && checks.action === 'Run checks' &&
    cur(pr) === 'pr' && pr.action === 'Open pull request' &&
    done.steps.every((s) => s.state === 'done') && /pull request open/.test(done.sentence) &&
    cur(typedAccept) === 'accept' && typedAccept.action === 'Accept…' && typedAccept.steps[4].label === 'Accept' &&
    typedDone.steps.every((s) => s.state === 'done') && /merged/.test(typedDone.sentence) &&
    g({ status: 'exited' }) === null, detail: { review, checks, pr, done: done.sentence } }
})
// The first start's continuity: the rail is the sequence a person lives
// through — starting, working, needs your input, ready to review — and a
// pending permission request outranks "working" (the session still streams
// while it waits on the PERSON, so the status alone would say "wait").
check(HINTS, 'fr.handoff.3 a waiting agent says "needs your input" over "working", in the sentence and on both rails; the task rail reads Starting › Working › Ready to review', (m) => {
  const needs = m.firstTaskHint('streaming', 1, true, true)
  const rail = m.firstTaskRail('streaming', 1, true, true)
  const calm = m.firstTaskRail('ready', 2, true)
  const g = (over) => m.flagshipGuide({ status: 'streaming', turns: 1, sent: true, hasChanges: true, checksPassed: false, github: true, pr: false, ...over })
  const waiting = g({ needsInput: true })
  const review = g({ status: 'ready', turns: 2, standing: 'none' })
  const cur = (x) => x.steps.find((s) => s.state === 'current')
  return { pass: /needs your input/.test(needs) && !/working/.test(needs) &&
    rail.find((s) => s.state === 'current')?.label === 'Needs your input' && calm.every((s) => s.state === 'done' || s.step === 'answered') &&
    waiting.needsInput === true && cur(waiting)?.label === 'Needs your input' && waiting.action === undefined &&
    review.steps.map((s) => s.label).slice(0, 3).join(' › ') === 'Starting › Working › Ready to review' && cur(review)?.step === 'review' &&
    m.firstTaskRail('exited', 1, true, true) === null && m.firstTaskHint('starting', 0, true, true) === 'Your agent is starting.',
  detail: { needs, rail, waiting: waiting.steps, review: review.steps } }
})
const VP = load('src/renderer/canvas/viewport.ts', 'first-run-viewport.cjs')
check(VP, 'fr.handoff.2 the first start frames the new task readably — never above 100% for a lone pair, and the conversation alone when the pair would fall below READABLE_SCALE', (m) => {
  const size = { width: 1400, height: 900 }
  const card = { x: 0, y: 0, w: 300, h: 200 }, chat = { x: 340, y: 0, w: 420, h: 520 }
  const small = m.fitReadable([card, chat], chat, size)
  const farCard = { x: -4000, y: -3000, w: 300, h: 200 }
  const spread = m.fitReadable([farCard, chat], chat, size)
  const chatOnly = m.fitTo([chat], size)
  return { pass: small.scale === 1 && spread.scale >= m.READABLE_SCALE && Math.min(1, chatOnly.scale) === spread.scale, detail: { small, spread } }
})

// M263. Occupied create face: one +, never a band of data-create-object pills.
const CREATE = load('src/renderer/canvas/NewObjectRow.tsx', 'first-run-create-face.cjs', true)
check(CREATE, 'create-face.1 occupied canvas shows a single Create + (data-create-open), never data-create-object pills', (m) => {
  const html = renderToStaticMarkup(createElement(m.NewObjectRow, { onOpenCreate: noop }))
  const open = tag(html, 'data-create-open') ?? ''
  return { pass: /data-create-face="plus"/.test(html) && /data-create-open/.test(open) && !/data-create-object=/.test(html) &&
    (html.match(/<button\b/g) ?? []).length === 1, detail: { html: html.slice(0, 280) } }
})
check(CREATE, 'create-face.2 create + stays when refused — disabled with a named reason, never removed', (m) => {
  const html = renderToStaticMarkup(createElement(m.NewObjectRow, { onOpenCreate: noop, disabledReason: 'leave merged view to create an object' }))
  const open = tag(html, 'data-create-open') ?? ''
  return { pass: /\bdisabled=""/.test(open) && /leave merged view/.test(open), detail: { open } }
})

// M395 — revamp.create.1. THE ONE CREATE DOOR LIVES IN THE HUD: on the HUD's
// own ground, before the zoom cluster, once; never mounted on the canvas's
// top-left corner (where it printed onto a framed panel and clipped under the
// top bar); and over an empty canvas the HUD offers no Fit verbs (nothing to
// frame) — the launcher owns that surface. Static markup plus the mount site.
const HUD = load('src/renderer/canvas/CanvasHud.tsx', 'first-run-hud.cjs', true)
check(HUD, 'revamp.create.1 the canvas\'s one Create door sits inside the HUD before the zoom cluster, the canvas mounts it nowhere else, and an empty canvas\'s HUD offers no Fit verbs', (m) => {
  const vp = { x: 0, y: 0, scale: 1 }
  const html = renderToStaticMarkup(createElement(m.CanvasHud, { viewport: vp, onZoomBy: noop, onFit: noop, fitTask: { run: noop }, create: { onOpen: noop } }))
  const empty = renderToStaticMarkup(createElement(m.CanvasHud, { viewport: vp, onZoomBy: noop, onFit: noop, fitTask: { run: noop }, empty: true }))
  // M507. The HUD's mount moved to HostOverlays.tsx, which Canvas calls; the
  // canvas's source is both files, so "mounted nowhere else" covers both.
  const canvasOwn = require('./lib/canvas-source.cjs').canvasSource()
  const canvas = canvasOwn + (/\brenderHostOverlays\(\{/.test(canvasOwn) ? '\n' + require('node:fs').readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8') : '')
  const once = (html.match(/data-create-open/g) ?? []).length === 1
  const first = html.indexOf('data-create-open') > -1 && html.indexOf('data-create-open') < html.indexOf('data-hud-zoom-out')
  return { pass: /^<div class="canvas-hud"[ >]/.test(html) && once && first && /data-hud-fit\b/.test(html) &&
    !/data-hud-fit/.test(empty) && /data-hud-zoom-in/.test(empty) && !/data-create-open/.test(empty) &&
    !/<NewObjectRow\b/.test(canvas) && /create=\{panels\.length > 0/.test(canvas),
    detail: { html: html.slice(0, 320), empty: empty.slice(0, 200) } }
})

// FR1's fixes. The walk found the setup card saying "version unknown" for
// every CLI it found, even one that answers --version: main's report never
// carried a version. Now main asks each found CLI (discoverBinary, given its
// caller) and the report carries the answer to the card's row.
const REPORT = load('src/main/env-report.ts', 'first-run-env-report.cjs')
const ROWS = load('src/shared/onboarding.ts', 'first-run-onboarding-rows.cjs')
check(REPORT, 'fr1-card.version.1 a CLI that answers --version shows that version on the setup card, never "version unknown"', (m) => {
  if (ROWS.error !== undefined) throw new Error(ROWS.error)
  const report = m.buildEnvReport({
    env: { PATH: '/usr/local/bin' }, shell: { path: '/bin/zsh', ok: true }, which: (name) => name === 'claude' ? '/usr/local/bin/claude' : null,
    backend: { kind: 'direct', reason: 'test', tmuxPath: null }, layoutPath: '/tmp/layout.json', backupWritten: false, now: 0, control: null,
    probe: { shells: ['/bin/zsh'], timedOut: false },
    versionOf: (name) => name === 'claude' ? '2.1.259 (Claude Code)' : null
  })
  const rows = ROWS.mod.agentRows(ROWS.mod.probesFromReport(report), ['claude']).rows
  const claude = rows.find((r) => r.id === 'claude')
  const codex = rows.find((r) => r.id === 'codex')
  return { pass: claude !== undefined && claude.version === '2.1.259 (Claude Code)' && codex !== undefined && codex.version === undefined,
    detail: { claude, cli: report.clis.find((c) => c.name === 'claude') } }
})
check({ mod: null }, 'fr1-card.version.2 main\'s report asks each found CLI its version (the reporter hands buildEnvReport a versionOf from discoverBinary)', () => {
  const src = require('node:fs').readFileSync(join(ROOT, 'src/main/bootstrap/panel-handlers.ts'), 'utf8')
  return { pass: /discoverBinary\(/.test(src) && /versionOf:/.test(src), detail: 'src/main/bootstrap/panel-handlers.ts' }
})

// The walk found the setup card showing a raw id on its last
// step ("start-work", the sheet's name in code). The card speaks the
// person's words: no step's visible text holds an id from the code.
const CARD = load('src/renderer/onboarding/Onboarding.tsx', 'first-run-onboarding.cjs', true)
const CARD_IDS = load('src/shared/onboarding.ts', 'first-run-onboarding-ids.cjs')
check(CARD, 'fr1-card.words.1 no step of the setup card shows the person a raw id from the code (the walk found "start-work" on step 4)', (m) => {
  if (CARD_IDS.error !== undefined) throw new Error(CARD_IDS.error)
  const leaks = []
  for (const step of ['workspace', 'agents', 'sessions', 'task']) {
    const html = renderToStaticMarkup(createElement(m.Onboarding, { initialStep: step, workspaceName: 'Work', probes: [{ id: 'claude', path: '/usr/local/bin/claude' }], enabled: ['claude'], onSkip: noop }))
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    // An id is what the code names a thing by: the handoff's sheet, and any
    // hyphenated value the card writes into a data- attribute.
    const ids = new Set([CARD_IDS.mod.FIRST_TASK_HANDOFF.sheet, ...[...html.matchAll(/data-[a-z-]+="([a-z]+-[a-z-]+)"/g)].map((x) => x[1])])
    for (const id of ids) if (new RegExp(`(^|[^\\w-])${id}([^\\w-]|$)`).test(text)) leaks.push(`${step}: ${id}`)
  }
  return { pass: leaks.length === 0, detail: { leaks } }
})

// RL3's findings (M862), fixed after the launch. Each was HELD in
// verify:hostile; the pure half of each fix is pinned here on every PR.
const RL3_HINTS = load('src/renderer/canvas/hints.ts', 'first-run-rl3-hints.cjs')
check(RL3_HINTS, 'rl3.tmux.1 an installed tmux that is too old is named as too old, with the upgrade, never "install tmux"', (m) => {
  const old = m.tmuxNoticeText('tmux 2.6 is older than the required 3.0')
  const missing = m.tmuxNoticeText('tmux not found on the login shell PATH')
  return { pass: /2\.6/.test(old) && /older than the 3\.0/.test(old) && /brew upgrade tmux/.test(old) && !/Install tmux/.test(old) && missing === m.TMUX_HINT.text, detail: { old, missing } }
})

const RL3_ENV = load('src/main/env-report.ts', 'first-run-rl3-env.cjs')
check(RL3_ENV, 'rl3.locale.1 a login locale set to something other than UTF-8 is reported and given a sentence with its fix; UTF-8 and unset say nothing; no value crosses', (m) => {
  const base = { shell: { path: '/bin/zsh', ok: true }, which: () => null, backend: { kind: 'direct', reason: 'x', tmuxPath: null }, layoutPath: '/l', backupWritten: false, now: 0, control: null }
  const r = (env) => m.buildEnvReport({ ...base, env })
  const c = r({ PATH: '/bin', LANG: 'C', LC_ALL: 'C' })
  const utf = r({ PATH: '/bin', LANG: 'en_US.UTF-8' })
  const ctypeWins = r({ PATH: '/bin', LANG: 'C', LC_CTYPE: 'en_US.UTF-8' })
  const unset = r({ PATH: '/bin' })
  const said = m.localeSentence(c)
  return {
    pass: c.locale === 'other' && utf.locale === 'utf8' && ctypeWins.locale === 'utf8' && unset.locale === 'unset' &&
      typeof said === 'string' && /UTF-8/.test(said) && /~\/\.zprofile/.test(said) && m.localeSentence(utf) === null && m.localeSentence(unset) === null && !JSON.stringify(c).includes('"C"'),
    detail: { c: c.locale, utf: utf.locale, ctypeWins: ctypeWins.locale, unset: unset.locale, said }
  }
})

// RL3, found on the Mac runner after #200: on a full disk the Mac app OPENS
// (its first writes fit, or fail where nothing reads them) and then says
// nothing, so the boot box's sentence never shows. The report reads the data
// folder's free space every time it is built, and the launcher says it.
check(RL3_ENV, 'rl3.disk.1 a data folder\'s volume under the floor is reported full and given the boot box\'s own sentence; room, or a size that could not be read, says nothing; no size or path crosses; main reads statfs on the data folder for every report, and the launcher shows the line', (m) => {
  const base = { shell: { path: '/bin/zsh', ok: true }, which: () => null, backend: { kind: 'direct', reason: 'x', tmuxPath: null }, layoutPath: '/l', backupWritten: false, now: 0, control: null, env: { PATH: '/bin' } }
  const r = (dataFreeBytes) => m.buildEnvReport({ ...base, ...(dataFreeBytes === undefined ? {} : { dataFreeBytes }) })
  const full = r(4096), room = r(5 * 1024 * 1024 * 1024), edge = r(m.DATA_DISK_FLOOR), unread = r(null), absent = r(undefined)
  const said = m.diskSentence(full)
  const boot = require('node:fs').readFileSync(join(ROOT, 'src/main/crash-guard.ts'), 'utf8')
  const wiring = require('node:fs').readFileSync(join(ROOT, 'src/main/bootstrap/panel-handlers.ts'), 'utf8')
  const launcher = require('node:fs').readFileSync(join(ROOT, 'src/renderer/canvas/Launcher.tsx'), 'utf8')
  return {
    pass: full.disk === 'full' && room.disk === 'ok' && edge.disk === 'ok' && !('disk' in unread) && !('disk' in absent) &&
      typeof said === 'string' && boot.includes(said) && m.diskSentence(room) === null && m.diskSentence(unread) === null &&
      !/4096/.test(JSON.stringify(full)) &&
      /dataFreeBytes: dataFreeBytes\(app\.getPath\('userData'\)\)/.test(wiring) && /statfsSync\(dir\)/.test(wiring) &&
      /data-launcher-disk/.test(launcher) && /diskSentence\(report\)/.test(launcher),
    detail: { full: full.disk, room: room.disk, edge: edge.disk, unread: unread.disk, said }
  }
})

const RL3_CRASH = load('src/main/crash-guard.ts', 'first-run-rl3-crash.cjs')
check(RL3_CRASH, 'rl3.boot.1 a boot that fails on a read-only data folder or a full disk names the fix; any other failure adds nothing; no path is written; the fatal box and stdout carry it', (m) => {
  const rec = (message) => m.crashRecord('boot-failure', Object.assign(new Error(message), {}), { now: 0, version: 't', phase: 'boot', paths: { userData: '/Users/a/Library/Application Support/Terminal Canvas', home: '/Users/a' } })
  const ro = m.bootFixSentence(rec("EACCES: permission denied, mkdir '/Users/a/Library/Application Support/Terminal Canvas/tmux-exits'"))
  const rofs = m.bootFixSentence(rec("EROFS: read-only file system, open '/Volumes/x/a'"))
  const full = m.bootFixSentence(rec('ENOSPC: no space left on device, write'))
  const other = m.bootFixSentence(rec('TypeError: x is not a function'))
  const index = require('node:fs').readFileSync(join(ROOT, 'src/main/index.ts'), 'utf8')
  const fatal = index.slice(index.indexOf('fatal: (record) =>'), index.indexOf('app.exit(1)'))
  return {
    pass: typeof ro === 'string' && /read-only/.test(ro) && /permission/i.test(ro) && rofs === ro && typeof full === 'string' && /disk is full/.test(full) && /Free up space/.test(full) && other === null &&
      !/\/Users\//.test(ro + full) && /bootFixSentence\(record\)/.test(fatal) && /\[crash\] fix: /.test(fatal) && /showErrorBox\([^\n]*fix/.test(fatal),
    detail: { ro, full, other }
  }
})

const RL3_CHAT = load('src/renderer/chat/chat-model.ts', 'first-run-rl3-chat.cjs')
check(RL3_CHAT, 'rl3.net.1 a turn that ended in an error leaves its words on the status line: a connection error names the fix, any other error is quoted, a bare subtype is not; a live turn still wins; the store keeps the words, and a seed that lands after the result does not erase them', (m) => {
  const base = { live: false, sending: false, sendEnabled: true, interruptEnabled: true, attachments: 0 }
  const net = m.composerStatus({ ...base, failed: 'API Error: Connection error.' })
  const other = m.composerStatus({ ...base, failed: 'Credit balance is too low' })
  const bare = m.composerStatus({ ...base, failed: 'error_during_execution' })
  const live = m.composerStatus({ ...base, live: true, failed: 'API Error: Connection error.' })
  const ok = m.composerStatus(base)
  const store = require('node:fs').readFileSync(join(ROOT, 'src/renderer/chat/chat-store.ts'), 'utf8')
  const view = require('node:fs').readFileSync(join(ROOT, 'src/renderer/chat/ChatConversation.tsx'), 'utf8')
  return {
    pass: net.kind === 'failed' && /internet connection/.test(net.text) && /Connection error/.test(net.text) &&
      other.kind === 'failed' && /Credit balance is too low/.test(other.text) && !/internet/.test(other.text) &&
      bare.kind === 'failed' && !/error_during_execution/.test(bare.text) && live.kind === 'answering' && ok.kind === 'ready' &&
      /reason: \(event\.text \?\? event\.error/.test(store) && /prev\.lastTurn === undefined \? \{\} : \{ lastTurn: prev\.lastTurn \}/.test(store.slice(store.indexOf('export function seedChat'))) && /lastTurn\?\.kind === 'error' \? \{ failed:/.test(view),
    detail: { net: net.text, other: other.text, bare: bare.text }
  }
})

// FR1 (M830). THE WALK'S OWN PARTS, in the plain tier. The walk itself
// (verify:first-run:walk) needs the real app, so it runs nightly with the
// Electron tier; what it stands on is checked here on every pull request, so
// a broken fixture is red in minutes rather than a night later.
{
  const { spawnSync } = require('node:child_process')
  const fake = join(ROOT, 'scripts/fixtures/first-run/bin/claude')
  const run = (args, input) => spawnSync(process.execPath, [fake, ...args], { input, encoding: 'utf8', cwd: require('node:os').tmpdir(), timeout: 10000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
  const version = run(['--version'])
  ok('fr-walk-fixture.1 the fake claude answers --version like the real CLI, so the doctor calls it installed', version.status === 0 && /^\d+\.\d+\.\d+ \(Claude Code\)$/.test(version.stdout.trim()), version.stdout + version.stderr)
  const sid = '22222222-2222-4222-8222-222222222222'
  const dir = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'fr-fake-'))
  const turn = spawnSync(process.execPath, [fake, '-p', '--output-format', 'stream-json', '--session-id', sid], {
    input: `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'hello' } })}\n`, encoding: 'utf8', cwd: dir, timeout: 10000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
  })
  const lines = turn.stdout.split('\n').filter((l) => l.trim() !== '')
  const parsed = lines.map((l) => { try { return JSON.parse(l) } catch { return null } })
  const edited = require('node:fs').existsSync(join(dir, 'README.md')) && require('node:fs').readFileSync(join(dir, 'README.md'), 'utf8').includes('turn 1')
  ok('fr-walk-fixture.2 a user line on stdin gets the recorded turn back, every line JSON, under the session id the app pinned, and leaves an edit to review',
    turn.status === 0 && lines.length > 3 && parsed.every((p) => p !== null) && parsed[0].type === 'system' && parsed[0].session_id === sid && !turn.stdout.includes('11111111-1111') && edited,
    JSON.stringify({ status: turn.status, n: lines.length, err: turn.stderr.slice(0, 200), edited }))
  // M832 (FR2). The walk starts signed out and signs in from the card: the
  // fake run bare (what Sign in opens) leaves a credentials file where the
  // doctor looks, and says so, the way the real CLI's own sign-in does.
  const signHome = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'fr-fake-home-'))
  const signIn = spawnSync(process.execPath, [fake], { encoding: 'utf8', cwd: signHome, timeout: 10000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', HOME: signHome, CLAUDE_CONFIG_DIR: '' } })
  ok('fr-walk-fixture.4 the fake claude run bare signs in: it writes the credentials file the doctor looks for and prints that it is signed in',
    signIn.status === 0 && /Signed in/.test(signIn.stdout) && require('node:fs').existsSync(join(signHome, '.claude', '.credentials.json')),
    signIn.stdout + signIn.stderr)
  // RL3 (M862) walks the same fake with no network: the turn must end in the
  // error a real CLI prints when it cannot reach its API, and edit nothing.
  const offDir = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'fr-fake-off-'))
  const off = spawnSync(process.execPath, [fake, '-p', '--output-format', 'stream-json', '--session-id', sid], {
    input: `${JSON.stringify({ type: 'user', message: { role: 'user', content: 'hello' } })}\n`, encoding: 'utf8', cwd: offDir, timeout: 10000, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', TC_FAKE_OFFLINE: '1' }
  })
  const offLast = (() => { try { return JSON.parse(off.stdout.trim().split('\n').pop()) } catch { return null } })()
  ok('hostile-fixture.1 the fake claude with TC_FAKE_OFFLINE ends its turn in a connection-error result and edits nothing',
    off.status === 0 && offLast?.type === 'result' && offLast.is_error === true && /Connection error/.test(offLast.result) && offLast.session_id === sid &&
    !require('node:fs').existsSync(join(offDir, 'README.md')), off.stdout.slice(-300) + off.stderr.slice(0, 200))
  const hostileScript = JSON.parse(require('node:fs').readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts['verify:hostile'] ?? ''
  const hostileSrc = require('node:fs').readFileSync(join(ROOT, 'scripts/verify-hostile.cjs'), 'utf8')
  const caseIds = [...hostileSrc.matchAll(/^\s+id: '([a-z-]+)', what:/gm)].map((m) => m[1])
  const heldIds = [...(hostileSrc.match(/const HELD = \{([\s\S]*?)\n\}/)?.[1] ?? '').matchAll(/(?:^\s+|\{ )'?([a-z-]+)'?:/gm)].map((m) => m[1])
  ok('hostile-fixture.2 verify:hostile is a nightly Electron-tier suite, and every case it holds (none, once each finding is fixed) is a case it runs',
    /ELECTRON_RUN_AS_NODE=1/.test(hostileScript) && /verify-hostile\.cjs/.test(hostileScript) && caseIds.length >= 10 &&
    heldIds.every((id) => caseIds.includes(id)), JSON.stringify({ caseIds, heldIds }))
  const pkg = JSON.parse(require('node:fs').readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const walkScript = pkg.scripts['verify:first-run:walk'] ?? ''
  const walkSrc = require('node:fs').readFileSync(join(ROOT, 'scripts/verify-first-run-walk.cjs'), 'utf8')
  // The clean HOME, the fake CLI's PATH and the login shell are built in the shared walk parts.
  const walkLib = require('node:fs').readFileSync(join(ROOT, 'scripts/lib/first-run-walk.cjs'), 'utf8')
  ok('fr-walk-fixture.3 the walk is a suite of the nightly Electron tier, pins its step count with no headroom, and starts the app on a clean HOME with the fake CLI first on PATH',
    /ELECTRON_RUN_AS_NODE=1/.test(walkScript) && /verify-first-run-walk\.cjs/.test(walkScript) &&
    /steps: \{ measured: (\d+), budget: \1 \}/.test(walkSrc) && /env: walkEnv\(machine\)/.test(walkSrc) &&
    /HOME: machine\.home/.test(walkLib) && /PATH: `\$\{FAKE_BIN\}:/.test(walkLib) && /SHELL: LOGIN_SHELL/.test(walkLib),
    walkScript)
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
