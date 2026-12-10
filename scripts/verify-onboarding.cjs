/* Run with: node scripts/verify-onboarding.cjs
   M180. Discovery is not authentication. These checks use report fixtures only:
   neither a login shell, a vendor CLI nor an installer is invoked. Every check
   reports even before the module exists, so one missing export cannot hide red. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const ENTRY = join(ROOT, 'src/shared/onboarding.ts')
const OUT = join(ROOT, 'out/verify/onboarding.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()
let model
let metadata
let loadError
try {
  if (!existsSync(ENTRY)) throw new Error('src/shared/onboarding.ts does not exist')
  metadata = buildSync({
    entryPoints: [ENTRY], outfile: OUT, bundle: true, platform: 'node', format: 'cjs',
    metafile: true,
    alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
  }).metafile
  model = require(OUT)
} catch (error) { loadError = error.message }

// An absent implementation fails EACH independent case rather than throwing
// before the tally. A failure inside a case also cannot hide later cases.
const check = (id, test) => {
  try {
    if (typeof model?.onboardingReadiness !== 'function') {
      ok(id, false, loadError ?? 'onboardingReadiness export is absent')
      return
    }
    const result = test()
    ok(id, result.pass, JSON.stringify(result.detail))
  } catch (error) { ok(id, false, error.message) }
}
const report = (paths = {}, extra = {}) => ({
  probedAt: 1234, shell: { path: '/bin/zsh', ok: true },
  pathEntries: ['/fixture/bin'],
  clis: ['claude', 'codex', 'git'].map((name) => ({ name, path: paths[name] ?? null })),
  tmux: { kind: 'direct', path: null, reason: 'fixture' },
  layout: { path: '/fixture/layout.json', backupWritten: false },
  envKeys: [], control: null, ...extra
})
const read = (...args) => model.onboardingReadiness(...args)
const row = (answer, backend) => answer.rows.find((r) => r.backend === backend)

check('onboarding.1 unanswered report keeps both setup rows and selects no engine', () => {
  const answer = read(null)
  return { pass: answer.rows.map((r) => r.backend).join(',') === 'claude,codex' &&
    answer.rows.every((r) => r.discovery === 'unknown' && r.sentence.trim().length > 0) &&
    !Object.hasOwn(answer, 'preferred'), detail: answer }
})
check('onboarding.2 installed engine stays authentication unknown even with auth key names', () => {
  const answer = read(report({ claude: '/fixture/bin/claude' }, {
    envKeys: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY']
  }))
  const found = row(answer, 'claude')
  return { pass: found.discovery === 'installed' && found.authentication === 'unknown' &&
    /sign[ -]?in|authenticat/i.test(found.sentence) && answer.preferred === 'claude', detail: answer }
})
check('onboarding.3 missing CLIs are named missing while git alone cannot start a conversation', () => {
  const answer = read(report({ git: '/fixture/bin/git' }))
  return { pass: answer.rows.length === 2 &&
    answer.rows.every((r) => r.discovery === 'missing' && r.sentence.trim().length > 0) &&
    !Object.hasOwn(answer, 'preferred'), detail: answer }
})
check('onboarding.4 timed out shell is unknown rather than advice to reinstall', () => {
  const answer = read(report({}, {
    probe: { shells: ['/bin/zsh'], folders: ['/fixture/bin'], timedOut: true }
  }))
  return { pass: answer.rows.every((r) => r.discovery === 'unknown' &&
    /answer|timed? out|check again/i.test(r.sentence)) && !Object.hasOwn(answer, 'preferred'), detail: answer }
})
check('onboarding.5 old report without probe still honors an unanswered shell', () => {
  const answer = read(report({}, { shell: { path: '/bin/zsh', ok: false, reason: 'no reply' } }))
  return { pass: answer.rows.every((r) => r.discovery === 'unknown') &&
    !Object.hasOwn(answer, 'preferred'), detail: answer }
})
check('onboarding.6 omitted CLI report row is unknown while explicit null means missing', () => {
  const answer = read(report({}, { clis: [{ name: 'claude', path: null }] }))
  return { pass: row(answer, 'claude').discovery === 'missing' &&
    row(answer, 'codex').discovery === 'unknown', detail: answer }
})
check('onboarding.7 installed preferred engine wins even when another is first', () => {
  const answer = read(report({ claude: '/fixture/bin/claude', codex: '/fixture/bin/codex' }), 'codex')
  return { pass: answer.preferred === 'codex' &&
    answer.rows.every((r) => r.authentication === 'unknown'), detail: answer }
})
check('onboarding.8 missing preferred engine falls back to installed engine', () => {
  const answer = read(report({ codex: '/fixture/bin/codex' }), 'claude')
  return { pass: answer.preferred === 'codex' && row(answer, 'claude').discovery === 'missing', detail: answer }
})
check('onboarding.9 unsupported preferred engine cannot become an available first-launch choice', () => {
  const answer = read(report({ claude: '/fixture/bin/claude' }), 'acp')
  const none = read(report(), 'copilot')
  return { pass: answer.preferred === 'claude' && !Object.hasOwn(none, 'preferred'), detail: { answer, none } }
})
check('onboarding.10 Check again result can replace missing discovery without mutating the reports', () => {
  const before = report()
  const after = report({ codex: '/fixture/bin/codex' }, { probedAt: 5678 })
  const untouched = JSON.stringify({ before, after })
  const first = read(before)
  const second = read(after)
  return { pass: row(first, 'codex').discovery === 'missing' &&
    row(second, 'codex').discovery === 'installed' && second.preferred === 'codex' &&
    JSON.stringify({ before, after }) === untouched, detail: { first, second } }
})
check('onboarding.11 setup is a plain HTTPS documentation link with no executable action', () => {
  const answer = read(report())
  const allowedHosts = new Set(['code.claude.com', 'docs.anthropic.com', 'platform.claude.com',
    'developers.openai.com', 'platform.openai.com', 'help.openai.com'])
  const declarative = (value) => typeof value !== 'function' &&
    (value === null || typeof value !== 'object' || Object.entries(value).every(([key, child]) =>
      !/^(command|args|script|installer|execute|run)$/i.test(key) && declarative(child)))
  return { pass: answer.rows.length === 2 && answer.rows.every((r) => {
    const url = new URL(r.setupUrl)
    return url.protocol === 'https:' && allowedHosts.has(url.hostname) &&
      url.username === '' && url.password === ''
  }) && declarative(answer), detail: answer }
})
check('onboarding.12 readiness bundle cannot import a process launcher or agent runtime', () => {
  const inputs = Object.keys(metadata.inputs)
  const imports = Object.values(metadata.outputs).flatMap((output) => output.imports)
  return { pass: inputs.length > 0 && inputs.every((path) =>
    resolve(ROOT, path).startsWith(join(ROOT, 'src/shared') + '/')) && imports.length === 0,
  detail: { inputs, imports } }
})

// M205 (D09). THE FIRST START as a pure decision. Guarded per export, like
// `check` above, so a missing `firstWorkPlan` fails each case by name rather
// than throwing past the tally.
const intent = (id, test) => {
  try {
    if (typeof model?.firstWorkPlan !== 'function' || typeof model?.firstWorkRepoAnswer !== 'function') {
      ok(id, false, loadError ?? 'firstWorkPlan / firstWorkRepoAnswer export is absent')
      return
    }
    const result = test()
    ok(id, result.pass, JSON.stringify(result.detail))
  } catch (error) { ok(id, false, error.message) }
}
const claudeReady = { preferred: 'claude' }
const mate = (id, places) => ({ id, name: id, places })
const plan = (req, teammates = [], readiness = claudeReady) => model.firstWorkPlan(req, { teammates, readiness })

intent('onboarding.intent.1 an empty sentence, an empty folder and a relative path are each refused by their own field and name', () => {
  const noWords = plan({ intention: '   ', folder: '/code/app' })
  const noFolder = plan({ intention: 'fix the login test', folder: ' ' })
  const relative = plan({ intention: 'fix the login test', folder: '~/code/app' })
  return { pass: noWords.kind === 'refused' && noWords.field === 'intention' &&
    noFolder.kind === 'refused' && noFolder.field === 'folder' &&
    relative.kind === 'refused' && relative.field === 'folder' && /full path/.test(relative.reason) &&
    noFolder.reason !== relative.reason, detail: { noWords, noFolder, relative } }
})
intent('onboarding.intent.2 no engine is refused by name, Codex-only resolves to a Codex conversation in the folder (sentence and folder still refused first), and Claude starts', () => {
  const none = plan({ intention: 'x', folder: '/code/app' }, [], {})
  const codex = plan({ intention: 'x', folder: '/code/app' }, [], { preferred: 'codex' })
  const codexNoWords = plan({ intention: ' ', folder: '/code/app' }, [], { preferred: 'codex' })
  const codexRelative = plan({ intention: 'x', folder: 'app' }, [], { preferred: 'codex' })
  const claude = plan({ intention: 'x', folder: '/code/app' })
  // M205 critic: an UNANSWERED lane engine is not a missing one — telling a
  // person to install what they have is the wrong fix. With Codex found and
  // Claude unanswered, and with nothing answered at all.
  const unanswered = plan({ intention: 'x', folder: '/code/app' }, [], { preferred: 'codex', rows: [{ backend: 'claude', discovery: 'unknown' }, { backend: 'codex', discovery: 'installed' }] })
  const silent = plan({ intention: 'x', folder: '/code/app' }, [], { rows: [{ backend: 'claude', discovery: 'unknown' }, { backend: 'codex', discovery: 'unknown' }] })
  return { pass: none.kind === 'refused' && none.field === 'engine' && /Check again/.test(none.reason) &&
    codex.kind === 'chat' && codex.engine === 'codex' && codex.folder === '/code/app' && /Codex/.test(codex.summary) && /no task branch/.test(codex.summary) &&
    codexNoWords.kind === 'refused' && codexNoWords.field === 'intention' && codexRelative.kind === 'refused' && codexRelative.field === 'folder' &&
    claude.kind === 'start' &&
    unanswered.kind === 'refused' && /not answered/.test(unanswered.reason) && !/install/i.test(unanswered.reason) &&
    silent.kind === 'refused' && /not answered/.test(silent.reason), detail: { none, codex, codexNoWords, codexRelative, claude, unanswered, silent } }
})
intent('onboarding.intent.3 a teammate is reused only when a place CONTAINS the folder by path segment; otherwise one is minted with exactly that folder and nothing wider', () => {
  const inside = plan({ intention: 'x', folder: '/code/app/' }, [mate('tA', ['/code/'])])
  const exact = plan({ intention: 'x', folder: '/code/app' }, [mate('tB', ['/code/app'])])
  const sibling = plan({ intention: 'x', folder: '/code/app2' }, [mate('tC', ['/code/app'])])
  const none = plan({ intention: 'x', folder: '/code/app' }, [mate('tD', [])])
  return { pass: inside.kind === 'start' && inside.teammate.reuse === 'tA' && inside.folder === '/code/app' &&
    exact.kind === 'start' && exact.teammate.reuse === 'tB' &&
    sibling.kind === 'start' && sibling.teammate.reuse === undefined && JSON.stringify(sibling.teammate.mint?.places) === JSON.stringify(['/code/app2']) &&
    none.kind === 'start' && none.teammate.reuse === undefined && JSON.stringify(none.teammate.mint?.places) === JSON.stringify(['/code/app']) &&
    typeof none.teammate.mint?.name === 'string' && /app/.test(none.teammate.mint.name), detail: { inside, exact, sibling, none } }
})
intent('onboarding.intent.4 the task title is the first line, capped; the full sentence rides as the description; the summary states the grant before anything is minted', () => {
  const long = 'Make the login test stop flaking on CI and explain what was wrong with it so I can review the change'
  const one = plan({ intention: long, folder: '/code/app' })
  const two = plan({ intention: 'Fix login\nIt fails on CI about once in five runs', folder: '/code/app' }, [mate('tB', ['/code/app'])])
  const short = plan({ intention: 'fix it', folder: '/code/app' })
  return { pass: one.kind === 'start' && one.title.length <= 80 && one.title.endsWith('…') && one.description === long &&
    two.kind === 'start' && two.title === 'Fix login' && /once in five/.test(two.description ?? '') && !(two.description ?? '').includes('Fix login') &&
    short.kind === 'start' && short.title === 'fix it' && !Object.hasOwn(short, 'description') &&
    /may work only in/.test(one.summary) && /app/.test(one.summary) && /branch/.test(one.summary) &&
    !/may work only in/.test(two.summary) && /tB/.test(two.summary), detail: { one, two, short } }
})
intent('onboarding.intent.5 the repository answer keeps three arms — a repository, git missing, and not a repository — with a different fix each', () => {
  const repo = model.firstWorkRepoAnswer({ kind: 'status', root: '/code/app', repository: '/code/app', branch: 'main', upstream: null }, '/code/app')
  const noGit = model.firstWorkRepoAnswer({ kind: 'git-missing' }, '/code/app')
  const plain = model.firstWorkRepoAnswer({ kind: 'unreadable', detail: 'fatal: not a git repository' }, '/code/notes')
  // M205 critic: a SUBFOLDER answers git too and would be refused after the
  // mint; a missing path is not a plain folder. macOS's /private prefix is
  // the same folder, not a subfolder.
  const status = (root) => ({ kind: 'status', root, repository: root, branch: 'main', upstream: null })
  const sub = model.firstWorkRepoAnswer(status('/private/var/code/app'), '/var/code/app/src')
  const same = model.firstWorkRepoAnswer(status('/private/var/code/app'), '/var/code/app/')
  const sibling = model.firstWorkRepoAnswer(status('/code/app'), '/code/app2')
  const missing = model.firstWorkRepoAnswer({ kind: 'unreadable', detail: "fatal: cannot change to '/code/typo': No such file or directory" }, '/code/typo')
  return { pass: repo.kind === 'repository' && noGit.kind === 'refused' && /git/.test(noGit.reason) &&
    plain.kind === 'not-a-repository' && /not a git repository/.test(plain.reason) && /notes/.test(plain.reason) &&
    noGit.reason !== plain.reason &&
    sub.kind === 'refused' && /inside the repository/.test(sub.reason) && same.kind === 'repository' && sibling.kind === 'repository' &&
    missing.kind === 'refused' && /does not exist/.test(missing.reason), detail: { repo, noGit, plain, sub, same, sibling, missing } }
})

// M403 (the M400 critic) — onboarding.intent.6. A symlinked folder is
// granted and started as the directory git works in; a link INTO a repository
// is the subfolder refusal, judged on the realpath (the string test alone
// never fired live: main's status echoes the root it was given); home and
// the filesystem root are never a new teammate's place.
intent('onboarding.intent.6 a symlink to a repository answers with its realpath as the canonical folder, a symlink into one is refused as a subfolder, home and / are refused by name, and a plain folder answers as before', () => {
  const st = (root, extra = {}) => ({ kind: 'status', root, repository: root, branch: 'main', upstream: null, ...extra })
  const link = model.firstWorkRepoAnswer(st('/Users/me/link', { real: '/Volumes/code/app' }), '/Users/me/link', '/Volumes/code/app')
  const into = model.firstWorkRepoAnswer(st('/Users/me/src', { real: '/Volumes/code/app/src' }), '/Users/me/src', '/Volumes/code/app')
  const home = model.firstWorkRepoAnswer(st('/Users/me', { real: '/Users/me', home: true }), '/Users/me', '/Users/me')
  const root = model.firstWorkRepoAnswer(st('/', { real: '/' }), '/', '/')
  const plain = model.firstWorkRepoAnswer(st('/code/app', { real: '/code/app' }), '/code/app', '/code/app')
  const tmp = model.firstWorkRepoAnswer(st('/tmp/app', { real: '/private/tmp/app' }), '/tmp/app', '/private/tmp/app')
  const old = model.firstWorkRepoAnswer(st('/code/app'), '/code/app')
  return { pass: link.kind === 'repository' && link.canonical === '/Volumes/code/app' &&
    into.kind === 'refused' && /inside the repository/.test(into.reason) &&
    home.kind === 'refused' && /home folder/.test(home.reason) &&
    root.kind === 'refused' && /filesystem root/.test(root.reason) &&
    plain.kind === 'repository' && plain.canonical === undefined &&
    tmp.kind === 'repository' && tmp.canonical === undefined && old.kind === 'repository' && old.canonical === undefined,
  detail: { link, into, home, root, plain, tmp, old } }
})

// M403 (the boundary critic) — onboarding.home.1. A symlink TO home walked
// past the home refusal: main judged the TYPED path (isHomeDir never
// realpaths the cwd), the status said home: false, and the mint granted the
// canonical home it resolved to. Real links on disk, into a temp dir passed
// as home — the real home is never read. Both doors: git:status's facts
// (through firstWorkRepoAnswer, as the form asks) and main's teammate save.
try {
  const homeOut = join(ROOT, 'out/verify/onboarding-home-dir.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/main/home-dir.ts')], outfile: homeOut, bundle: true, platform: 'node', format: 'cjs' })
  const H = require(homeOut)
  const fs = require('node:fs')
  const os = require('node:os')
  const base = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'tc-onb-home-')))
  const home = join(base, 'home')
  fs.mkdirSync(join(home, 'proj'), { recursive: true })
  const link = join(base, 'h')
  const slash = join(base, 'slash')
  fs.symlinkSync(home, link)
  fs.symlinkSync('/', slash)
  // The status the engine gives for a link: the root it was handed, echoed.
  const status = (root) => ({ kind: 'status', root, repository: root, branch: 'main', upstream: null, ...H.statusPlaceFacts(root, home) })
  const viaLink = model.firstWorkRepoAnswer(status(link), link, home)
  const viaProj = model.firstWorkRepoAnswer(status(join(home, 'proj')), join(home, 'proj'), join(home, 'proj'))
  const mate = (places) => ({ places })
  const saveLink = H.teammatePlaceRefusal(mate([link]), undefined, home)
  const saveSlash = H.teammatePlaceRefusal(mate([slash]), undefined, home)
  const saveRoot = H.teammatePlaceRefusal(mate(['/']), undefined, home)
  const saveProj = H.teammatePlaceRefusal(mate([join(link, 'proj')]), undefined, home)
  // An old layout's home place is kept on a re-save (a rename), never thrown.
  const saveHeld = H.teammatePlaceRefusal(mate([link, join(home, 'proj')]), mate([link]), home)
  fs.rmSync(base, { recursive: true, force: true })
  ok('onboarding.home.1 a symlink to home is refused as home by the git:status facts and by main\'s teammate save; / and a link to / are refused; a folder under home passes; a place an old record already holds is kept',
    viaLink.kind === 'refused' && /home folder/.test(viaLink.reason) && viaProj.kind === 'repository' &&
    /home folder/.test(saveLink ?? '') && /filesystem root/.test(saveSlash ?? '') && /filesystem root/.test(saveRoot ?? '') &&
    saveProj === null && saveHeld === null,
    JSON.stringify({ viaLink, viaProj, saveLink, saveSlash, saveRoot, saveProj, saveHeld }))
} catch (error) { ok('onboarding.home.1 a symlink to home is refused by both doors', false, error.message) }

// Static markup proves available/disabled affordances, never that a click sends
// a turn. The real renderer owns start/send verification separately.
try {
  const launcherOut = join(ROOT, 'out/verify/onboarding-launcher.cjs')
  buildSync({
    entryPoints: [join(ROOT, 'src/renderer/canvas/Launcher.tsx')], outfile: launcherOut,
    bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic',
    external: ['react', 'react/jsx-runtime'],
    alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
  })
  const { createElement } = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const { Launcher } = require(launcherOut)
  const noop = () => {}
  const render = (cliPaths) => renderToStaticMarkup(createElement(Launcher, {
    presets: [], report: report(cliPaths),
    onCheckAgain: noop, onSpawnPreset: noop, onOpenSheet: noop, onOpenFile: noop,
    onNewNote: noop, noteReason: 'choose a panel', onNewChat: noop,
    chatReason: cliPaths.claude ? null : 'claude is missing', onNewCodexChat: noop, codexReason: cliPaths.codex ? null : 'codex is missing',
    onStartWork: async () => ({ kind: 'started' }), onAsk: noop, onChatHere: noop, onOpenStarter: noop, starterReason: null
  }))
  const disabled = (tag) => /\bdisabled(?:=|\s|>)/.test(tag ?? '')
  const buttonTag = (source, attr) => source.match(new RegExp(`<button\\b[^>]*\\b${attr}(?:="[^"]*")?[^>]*>`))?.[0]
  const html = render({ codex: '/fixture/bin/codex' })
  // M205 (D09). Rewritten: the primary is Start work, not Start a
  // conversation. With Codex alone it is PRESENT and disabled by name (a
  // teammate carries no backend, so a lane runs Claude), the one alternative
  // is live, and every legacy door is still in the DOM — inside the CLOSED
  // disclosure, never removed.
  const start = buttonTag(html, 'data-onboarding-start')
  const ask = buttonTag(html, 'data-onboarding-ask')
  const more = html.match(/<details\b[^>]*\bdata-launcher-more[^>]*>[\s\S]*<\/details>/)?.[0] ?? ''
  const moreOpen = /<details\b[^>]*\bopen\b/.test(more)
  const legacy = ['data-launcher-sheet', 'data-launcher-open-file', 'data-launcher-new-chat', 'data-launcher-new-codex', 'data-launcher-starter', 'data-launcher-new-note'].map((a) => [a, buttonTag(more, a) !== undefined])
  // 2.1: Codex-only is no longer a wall — Start work waits on the sentence
  // like any other start, never on an engine, and the agent step says the
  // start becomes a conversation in the folder.
  ok('onboarding.markup.1 with Codex alone Start work waits only on the sentence (no engine wall), the agent step names the in-folder conversation, Ask is live, and every legacy door is inside the closed disclosure',
    Boolean(start && disabled(start) && /Describe the task first/.test(start) && !/not found/.test(start) && /conversation in the folder/.test(html) && ask && !disabled(ask) && !moreOpen &&
      legacy.every(([, found]) => found) && disabled(buttonTag(more, 'data-launcher-new-chat')) && !disabled(buttonTag(more, 'data-launcher-new-codex'))),
    JSON.stringify({ start: start ?? null, ask: ask ?? null, moreOpen, legacy }))
  ok('onboarding.markup.2 first-launch readiness explicitly separates installed from sign-in',
    /installed/i.test(html) && /sign[ -]?in|authenticat/i.test(html) &&
      /data-launcher-check-again/.test(html),
    'static readiness copy and Check again; no click/send claim')
  // M205. Readiness ONLY AS NEEDED: with Claude found, one row and no Check
  // again (Codex's missing row lives in Environment…); with nothing found,
  // every row and Check again. And no process mechanics in onboarding copy.
  const claudeOnly = render({ claude: '/fixture/bin/claude' })
  const nothing = render({})
  const both = render({ claude: '/fixture/bin/claude', codex: '/fixture/bin/codex' })
  const engines = (source) => [...source.matchAll(/data-onboarding-engine="([^"]+)"/g)].map((m) => m[1]).join(',')
  ok('onboarding.markup.3 readiness appears only as needed — one row with an engine found, every row and Check again with none — and no copy says process-per-turn',
    engines(claudeOnly) === 'claude' && !/data-launcher-check-again/.test(claudeOnly) &&
      engines(nothing) === 'claude,codex' && /data-launcher-check-again/.test(nothing) &&
      ![claudeOnly, nothing, both, html].some((source) => /process per turn|one process/i.test(source)),
    JSON.stringify({ claudeOnly: engines(claudeOnly), nothing: engines(nothing) }))
  // M205. At rest the primary names the FIRST missing thing (the sentence),
  // is disabled until it is answered, and the starter reads as optional.
  // M395: in the dead-end rule's words, "Describe the task first" — not step
  // 1's question again — and said on the disabled control itself.
  const summary = claudeOnly.match(/<p\b[^>]*\bdata-onboarding-summary="([^"]+)"[^>]*>([\s\S]*?)<\/p>/)
  const startTag = claudeOnly.match(/<button\b[^>]*data-onboarding-start[\s\S]*?<\/button>/)?.[0] ?? ''
  ok('onboarding.markup.4 at rest the primary is disabled and says the sentence is the one missing thing (the summary names the same field); the starter line reads as optional',
    Boolean(summary && summary[1] === 'intention' && /Describe the task first/.test(summary[2]) && /Describe the task first/.test(startTag) &&
      disabled(buttonTag(claudeOnly, 'data-onboarding-start')) && !disabled(buttonTag(claudeOnly, 'data-onboarding-ask')) &&
      /optional/.test(claudeOnly.match(/<button\b[^>]*\bdata-launcher-starter[^>]*>[\s\S]*?<\/button>/)?.[0] ?? '')),
    JSON.stringify({ summary: summary ? summary.slice(1) : null }))
} catch (error) {
  ok('onboarding.markup.1 with Codex alone Start work waits only on the sentence (no engine wall), the agent step names the in-folder conversation, Ask is live, and every legacy door is inside the closed disclosure', false, error.message)
  ok('onboarding.markup.2 first-launch readiness explicitly separates installed from sign-in', false, error.message)
  ok('onboarding.markup.3 readiness appears only as needed — one row with an engine found, every row and Check again with none — and no copy says process-per-turn', false, error.message)
  ok('onboarding.markup.4 at rest the primary is disabled and says the sentence is the one missing thing (the summary names the same field); the starter line reads as optional', false, error.message)
}

// doctor.* — M643 (lane W). The setup doctor: sign-in EVIDENCE (existence
// only, built in main), the fix line per row, and the card that shows them.
try {
  const DOC_OUT = join(ROOT, 'out/verify/sign-in-evidence.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/main/sign-in-evidence.ts')], outfile: DOC_OUT, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared') } })
  const E = require(DOC_OUT)
  const facts = (over = {}) => ({ env: {}, home: '/Users/u', exists: () => false, ...over })
  const asked = []
  const none = ['claude', 'codex', 'gemini'].map((n) => E.signInEvidence(n, facts({ exists: (p) => { asked.push(p); return false }, keychainHas: () => false })))
  ok('doctor.1 evidence is found from a variable NAME, a credentials file or a keychain item; nothing anywhere is `none`; a keychain that did not answer, or a CLI the table does not know, is no answer at all',
    none.join() === 'none,none,none' &&
      E.signInEvidence('claude', facts({ env: { ANTHROPIC_API_KEY: 'x' } })) === 'found' &&
      E.signInEvidence('claude', facts({ keychainHas: () => true })) === 'found' &&
      E.signInEvidence('claude', facts({ keychainHas: () => undefined })) === undefined &&
      E.signInEvidence('claude', facts({})) === 'none' &&
      E.signInEvidence('codex', facts({ exists: (p) => p === '/Users/u/.codex/auth.json' })) === 'found' &&
      E.signInEvidence('codex', facts({ env: { CODEX_HOME: '/x/' }, exists: (p) => p === '/x/auth.json' })) === 'found' &&
      E.signInEvidence('gemini', facts({ exists: (p) => p === '/Users/u/.gemini/oauth_creds.json' })) === 'found' &&
      // M841: amp has a row now (sign-in.*), so the unknown CLI is git alone.
      E.signInEvidence('git', facts({})) === undefined &&
      asked.includes('/Users/u/.claude/.credentials.json'),
    JSON.stringify({ none, asked }))
  const evidenceSrc = require('node:fs').readFileSync(join(ROOT, 'src/main/sign-in-evidence.ts'), 'utf8')
  const handlers = require('node:fs').readFileSync(join(ROOT, 'src/main/bootstrap/panel-handlers.ts'), 'utf8')
  ok('doctor.2 the evidence module reads no file and no secret: it imports only a type, and the keychain is asked for attributes alone (no -w, no -g)',
    !/readFile|require\(|from 'node:/.test(evidenceSrc) && /import type \{ CliName, SignInEvidence \}/.test(evidenceSrc) &&
      /\['find-generic-password', '-s', service\]/.test(handlers) && !/find-generic-password'[^\]]*'-[wg]'/.test(handlers) && /status === 44 \? false : undefined/.test(handlers),
    '')
  const rep = report({ claude: '/bin/claude', codex: '/bin/codex' })
  rep.clis = rep.clis.map((c) => c.name === 'claude' ? { ...c, signIn: 'none' } : c.name === 'codex' ? { ...c, signIn: 'found' } : c).concat([{ name: 'gemini', path: null }])
  const probes = model.probesFromReport(rep)
  const view = model.agentRows(probes, ['claude', 'codex'])
  const byId = (id) => view.rows.find((r) => r.id === id)
  ok('doctor.3 a row says what to do: no sign-in found gets the sign-in line, a missing CLI its install line, a signed-in one nothing; `none` never switches a found agent off and readiness still calls authentication unknown',
    byId('claude').fix?.kind === 'sign-in' && byId('claude').fix.command === 'claude' && byId('claude').status === 'found · no sign-in found' && byId('claude').enabled === true &&
      byId('codex').fix === undefined && byId('codex').status === 'found · signed in' &&
      byId('gemini').fix?.kind === 'install' && byId('gemini').fix.command === model.INSTALL_COMMANDS.gemini &&
      view.canContinue === true && model.signInCommand('codex') === 'codex login' && model.signInCommand('nope') === null &&
      model.agentRows(model.probesFromReport(report({ claude: '/bin/claude' })), ['claude']).rows[0].status === 'found' &&
      read(rep).rows.every((r) => r.authentication === 'unknown'),
    JSON.stringify(view.rows.map((r) => [r.id, r.status, r.fix?.kind])))
  const sum = (rows) => model.doctorSummary(rows)
  const allOut = model.agentRows([{ id: 'claude', path: '/c', signIn: 'none' }], ['claude']).rows
  const nothing = model.agentRows([{ id: 'claude', path: null }, { id: 'codex', path: null }, { id: 'gemini', path: null }], []).rows
  const silent = model.agentRows([], []).rows
  ok('doctor.4 the summary is one sentence with no zero in it: ready names who is signed in, all-signed-out says the first message will ask, nothing found offers a shell, and an unanswered discovery is not "not installed"',
    sum(view.rows).tone === 'ready' && /Codex CLI is installed and signed in/.test(sum(view.rows).sentence) &&
      sum(allOut).tone === 'fix' && /no sign-in was found/.test(sum(allOut).sentence) &&
      sum(nothing).tone === 'fix' && /plain shell/.test(sum(nothing).sentence) &&
      sum(silent).tone === 'unknown' && !/install/i.test(sum(silent).sentence.split('.')[0]) &&
      [view.rows, allOut, nothing, silent].every((rows) => !/\b0\b/.test(sum(rows).sentence)),
    JSON.stringify([view.rows, allOut, nothing, silent].map((rows) => sum(rows))))
  const card = require('node:fs').readFileSync(join(ROOT, 'src/renderer/onboarding/Onboarding.tsx'), 'utf8')
  const overlays = require('node:fs').readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
  ok('doctor.5 the card shows the line itself beside Copy, offers Check again through the launcher\'s own re-probe, and still runs nothing',
    /<code>\{row\.fix\.command\}<\/code>/.test(card) && /data-copy-sign-in/.test(card) && /data-copy-install/.test(card) && /data-doctor-check-again/.test(card) &&
      /<Onboarding[\s\S]*?onCheckAgain=\{\(\) => paletteActions\.checkReadiness\(\)\}/.test(overlays) &&
      !/child_process|\bspawn\s*\(|\bexec(?:File|Sync)?\s*\(|pty:create|window\.canvas\.pty/.test(card),
    '')
} catch (error) {
  for (const id of ['doctor.1', 'doctor.2', 'doctor.3', 'doctor.4', 'doctor.5']) ok(`${id} the setup doctor`, false, error.message)
}

// sign-in.*: M841 (AG2). Sign-in evidence for EVERY built-in CLI, not only
// the three the first-run card offers. Each row of the support table has a
// place to look, the Environment scope says what was found, and an answer
// main cannot give without opening a file (OpenCode's database, Kimi's
// config) stays silence rather than turning into `none`.
try {
  const DOC_OUT = join(ROOT, 'out/verify/sign-in-evidence.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/main/sign-in-evidence.ts')], outfile: DOC_OUT, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared') } })
  delete require.cache[require.resolve(DOC_OUT)]
  const E = require(DOC_OUT)
  const S_OUT = join(ROOT, 'out/verify/agent-support.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/agent-support.ts')], outfile: S_OUT, bundle: true, platform: 'node', format: 'cjs' })
  const S = require(S_OUT)
  const R_OUT = join(ROOT, 'out/verify/env-report-shared.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/env-report.ts')], outfile: R_OUT, bundle: true, platform: 'node', format: 'cjs' })
  const R = require(R_OUT)
  const H = '/Users/u'
  const facts = (over = {}) => ({ env: {}, home: H, exists: () => false, keychainHas: () => false, list: () => [], ...over })
  const ids = S.AGENT_SUPPORT.map((row) => row.id)
  const unlisted = ids.filter((id) => E.SIGN_IN_SOURCES[id] === undefined)
  const unprobed = ids.filter((id) => !R.REPORTED_CLIS.includes(id))
  const nothing = Object.fromEntries(ids.map((id) => [id, E.signInEvidence(id, facts())]))
  ok('sign-in.1 every support-table CLI is probed and has a place to look, so each one can read "no sign-in found" on a Mac where nothing is there',
    unlisted.length === 0 && unprobed.length === 0 && ids.every((id) => nothing[id] === 'none'),
    JSON.stringify({ unlisted, unprobed, nothing }))
  const found = (id, over) => E.signInEvidence(id, facts(over))
  const at = (path) => ({ exists: (p) => p === path })
  const cases = {
    copilotEnv: found('copilot', { env: { COPILOT_GITHUB_TOKEN: 'x' } }),
    copilotKeychain: found('copilot', { keychainHas: (s) => s === 'copilot-cli' }),
    copilotGh: found('copilot', at(`${H}/.config/gh/hosts.yml`)),
    opencodeFile: found('opencode', at(`${H}/.local/share/opencode/auth.json`)),
    opencodeXdg: found('opencode', { env: { XDG_DATA_HOME: '/d' }, exists: (p) => p === '/d/opencode/auth.json' }),
    opencodeDb: found('opencode', at(`${H}/.local/share/opencode/opencode.db`)),
    cursorEnv: found('cursor-agent', { env: { CURSOR_API_KEY: 'x' } }),
    cursorKeychain: found('cursor-agent', { keychainHas: (s) => s === 'cursor-access-token' }),
    cursorFile: found('cursor-agent', at(`${H}/.cursor/auth.json`)),
    ampEnv: found('amp', { env: { AMP_API_KEY: 'x' } }),
    ampFile: found('amp', at(`${H}/.local/share/amp/secrets.json`)),
    kimiCreds: found('kimi', { list: (dir) => dir === `${H}/.kimi-code/credentials` ? ['kimi-code.json'] : [] }),
    kimiHome: found('kimi', { env: { KIMI_CODE_HOME: '/k' }, list: (dir) => dir === '/k/credentials' ? ['a.json'] : [] }),
    kimiConfig: found('kimi', at(`${H}/.kimi-code/config.toml`)),
    kimiUnlisted: found('kimi', { list: undefined })
  }
  ok('sign-in.2 each new CLI is found from its own variable name, credentials file, keychain item or credentials folder; a file that may or may not hold a key (OpenCode\'s database, Kimi\'s config) or a folder that could not be listed is silence, never `none`',
    ['copilotEnv', 'copilotKeychain', 'copilotGh', 'opencodeFile', 'opencodeXdg', 'cursorEnv', 'cursorKeychain', 'cursorFile', 'ampEnv', 'ampFile', 'kimiCreds', 'kimiHome'].every((k) => cases[k] === 'found') &&
      cases.opencodeDb === undefined && cases.kimiConfig === undefined && cases.kimiUnlisted === undefined,
    JSON.stringify(cases))
  const evidenceSrc = require('node:fs').readFileSync(join(ROOT, 'src/main/sign-in-evidence.ts'), 'utf8')
  const handlers = require('node:fs').readFileSync(join(ROOT, 'src/main/bootstrap/panel-handlers.ts'), 'utf8')
  ok('sign-in.3 the folder fact lists names only: main hands it a readdir, never a read of a file inside',
    /list: listNames/.test(handlers) && /readdirSync\(dir\)/.test(handlers) && !/readFile/.test(handlers.match(/function listNames[\s\S]*?\n\}/)?.[0] ?? 'readFile') &&
      !/readFile|require\(|from 'node:/.test(evidenceSrc),
    '')
  const P_OUT = join(ROOT, 'out/verify/environment-rows.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/renderer/palette/commands/environment-rows.ts')], outfile: P_OUT, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
  const P = require(P_OUT)
  const rep = report({ claude: '/bin/claude' })
  rep.clis = rep.clis.map((c) => c.name === 'claude' ? { ...c, signIn: 'none' } : c).concat([
    { name: 'amp', path: '/bin/amp', signIn: 'found' }, { name: 'kimi', path: '/bin/kimi' }, { name: 'copilot', path: null }])
  const rows = P.buildEnvironmentRows(rep)
  const title = (name) => rows.find((r) => r.id === `env.cli.${name}`)?.title
  ok('sign-in.4 the Environment scope says what was found for each CLI: installed and signed in, installed with no sign-in found, plain found when main could not tell, and not found',
    title('claude') === 'claude: installed, no sign-in found' && title('amp') === 'amp: installed and signed in' &&
      title('kimi') === 'kimi: found' && title('copilot') === 'copilot: not found' &&
      /optional; install GitHub Copilot CLI/.test(rows.find((r) => r.id === 'env.cli.copilot')?.subtitle ?? ''),
    JSON.stringify(['claude', 'amp', 'kimi', 'copilot'].map(title)))
} catch (error) {
  for (const id of ['sign-in.1', 'sign-in.2', 'sign-in.3', 'sign-in.4']) ok(`${id} sign-in evidence for every CLI`, false, error.message)
}

// fix.*: M832 (FR2). Setup that fixes. Each missing or signed-out row has its
// next step as a button named for that agent: a missing CLI's copies its
// install line, a signed-out one's opens a terminal panel on the CLI's own
// sign-in (and the card steps aside so the panel can be used), and each row
// has its own Check again.
try {
  const rows = model.agentRows([{ id: 'claude', path: '/c', signIn: 'none' }, { id: 'codex', path: '/x', signIn: 'none' }, { id: 'gemini', path: null }], ['claude', 'codex']).rows
  const by = (id) => rows.find((r) => r.id === id)
  ok('fix.1 a missing CLI\'s button copies its install line and a signed-out one\'s opens its sign-in as a command and arguments (never a shell string), each named for its agent',
    by('gemini').fix?.button === 'Copy install line' && by('gemini').fix.name === 'Copy the Gemini CLI install line' && by('gemini').fix.open === undefined &&
      by('claude').fix?.button === 'Sign in' && by('claude').fix.name === 'Sign in to Claude Code in a terminal panel' &&
      JSON.stringify(by('claude').fix.open) === JSON.stringify({ command: 'claude', args: [], title: 'Claude Code · sign in' }) &&
      JSON.stringify(by('codex').fix.open) === JSON.stringify({ command: 'codex', args: ['login'], title: 'Codex CLI · sign in' }),
    JSON.stringify(rows.map((r) => [r.id, r.fix])))
  const out = join(ROOT, 'out/verify/onboarding-card.cjs')
  buildSync({
    entryPoints: [join(ROOT, 'src/renderer/onboarding/Onboarding.tsx')], outfile: out, bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
    alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty', '.svg': 'text' }
  })
  const { Onboarding } = require(out)
  const { createElement } = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const html = renderToStaticMarkup(createElement(Onboarding, { initialStep: 'agents', workspaceName: 'Work', probes: [{ id: 'claude', path: '/c', signIn: 'none' }, { id: 'codex', path: null }, { id: 'gemini', path: null }], enabled: ['claude'], onSkip() {}, onCheckAgain() {}, onSignIn() {} }))
  const names = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => (/aria-label="([^"]*)"/.exec(m[1])?.[1] ?? m[2].replace(/<[^>]+>/g, '')).trim())
  ok('fix.2 the card draws each row\'s one button, one Check again under the list, and no two buttons share a name',
    /data-sign-in-open="claude"/.test(html) && /data-copy-install="codex"/.test(html) && /data-copy-install="gemini"/.test(html) &&
      names.filter((n) => n === 'Check again').length === 1 &&
      new Set(names).size === names.length,
    JSON.stringify(names))
  const card = require('node:fs').readFileSync(join(ROOT, 'src/renderer/onboarding/Onboarding.tsx'), 'utf8')
  const overlays = require('node:fs').readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
  ok('fix.3 Sign in opens a terminal panel through the canvas\'s own spawn (the card spawns nothing itself), the card steps aside without trapping focus, and Back to setup checks again',
    /<Onboarding[\s\S]*?onSignIn=\{\(open\) => onSpawn\(worldCentre\(\), \{ cwd: '~', command: open\.command, args: open\.args \}, \{ title: open\.title, focus: true \}\)\}/.test(overlays) &&
      /useModalFocus\(rootRef, away === null\)/.test(card) && /data-onboard-away/.test(card) && /data-onboard-back[\s\S]{0,200}checkAgain\(\)/.test(card) &&
      !/child_process|\bspawn\s*\(|\bexec(?:File|Sync)?\s*\(|pty:create|window\.canvas\.pty/.test(card),
    '')
} catch (error) {
  for (const id of ['fix.1', 'fix.2', 'fix.3']) ok(`${id} setup that fixes`, false, error.message)
}

// sample.*: M833 (FR3). Nothing installed still works: a sample canvas the
// setup card offers when no agent CLI was found, labelled as a sample, with
// scripted agents that run nothing, cleared in one click.
try {
  const S_OUT = join(ROOT, 'out/verify/sample-canvas.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/sample-canvas.ts')], outfile: S_OUT, bundle: true, platform: 'node', format: 'cjs' })
  const S = require(S_OUT)
  const objs = S.SAMPLE_OBJECTS
  const scripted = objs.filter((o) => o.lines !== undefined)
  const { spawnSync } = require('node:child_process')
  const run = (o) => spawnSync('/bin/sh', S.sampleSpawn(o).args, { input: 'yes\n', encoding: 'utf8', timeout: 20000, env: { PATH: '/usr/bin:/bin' } })
  const outs = scripted.map(run)
  ok('sample.1 every sample panel is titled as a sample, each scripted agent says so first, and none of its lines can break out of its quotes',
    objs.length >= 3 && objs.every((o) => S.isSampleTitle(o.title)) && scripted.length >= 2 && objs.some((o) => o.lines === undefined) &&
      scripted.every((o) => /^\[sample\] A scripted agent/.test(o.lines[0])) &&
      [...scripted.flatMap((o) => o.lines), S.SAMPLE_REPLY].every((l) => !/['\\\n]/.test(l)) && !S.isSampleTitle('my shell') && !S.isSampleTitle(undefined),
    JSON.stringify(objs.map((o) => o.title)))
  ok('sample.2 a scripted agent is /bin/sh printing its lines in order, then answering what is typed with the sample sentence; it runs no other program',
    outs.every((r, i) => r.status === 0 && r.stdout === [...scripted[i].lines, S.SAMPLE_REPLY].join('\n') + '\n') &&
      scripted.every((o) => S.sampleSpawn(o).command === '/bin/sh' && S.sampleSpawn(o).args[0] === '-c' &&
        S.sampleSpawn(o).args[1].split('; ').every((part) => /^(?:do )?printf '%s\\n' '[^']*'$|^sleep 1$|^while read _$|^done$/.test(part))) &&
      S.sampleSpawn(objs.find((o) => o.lines === undefined)).command === undefined,
    JSON.stringify(outs.map((r) => [r.status, r.stdout.slice(0, 80), r.stderr.slice(0, 80)])))
  const out = join(ROOT, 'out/verify/onboarding-card-sample.cjs')
  buildSync({
    entryPoints: [join(ROOT, 'src/renderer/onboarding/Onboarding.tsx')], outfile: out, bundle: true, platform: 'node', format: 'cjs',
    jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
    alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty', '.svg': 'text' }
  })
  const { Onboarding } = require(out)
  const { createElement } = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const draw = (probes) => renderToStaticMarkup(createElement(Onboarding, { initialStep: 'agents', workspaceName: 'Work', probes, enabled: [], onSkip() {}, onCheckAgain() {}, onSample() {} }))
  const none = draw([{ id: 'claude', path: null }, { id: 'codex', path: null }, { id: 'gemini', path: null }])
  const one = draw([{ id: 'claude', path: '/c' }, { id: 'codex', path: null }, { id: 'gemini', path: null }])
  const unknown = draw([])
  const noneView = model.agentRows([{ id: 'claude', path: null }, { id: 'codex', path: null }, { id: 'gemini', path: null }], [])
  ok('sample.3 the setup card offers the sample canvas only when every agent row answered "not installed", never beside a found agent or an unanswered discovery; with nothing installed Continue works and says it carries on with the plain shell',
    /data-onboard-sample=""/.test(none) && none.includes(S.SAMPLE_OFFER.button) && !/data-onboard-sample/.test(one) && !/data-onboard-sample/.test(unknown) &&
      noneView.canContinue === true && noneView.label === 'Continue with the plain shell' && model.agentRows([], []).canContinue === false,
    '')
  const overlays = require('node:fs').readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
  const strip = require('node:fs').readFileSync(join(ROOT, 'src/renderer/onboarding/SampleStrip.tsx'), 'utf8')
  ok('sample.4 the sample opens through the canvas\'s own spawn after setup closes, and a strip names it with Clear sample, which closes every sample panel and nothing else',
    /onSample=\{openSample\}/.test(overlays) && /SAMPLE_OBJECTS\.forEach[\s\S]{0,300}onSpawn\([\s\S]{0,120}sampleSpawn\(object\)/.test(overlays) &&
      /<SampleStrip[\s\S]{0,200}onClear=\{\(\) => \{ for \(const panel of panels\) if \(isSampleTitle\(panel\.title\)\) paletteActions\.closePanel\(panel\.rect\.id\) \}\}/.test(overlays) &&
      /panels\.some\(\(panel\) => isSampleTitle\(panel\.title\)\)/.test(overlays) && /SAMPLE_STRIP\.clear/.test(strip) && /data-sample-clear/.test(strip),
    '')
} catch (error) {
  for (const id of ['sample.1', 'sample.2', 'sample.3', 'sample.4']) ok(`${id} the sample canvas`, false, error.message)
}

// guide.* — M644 (lane W). The guided first canvas: three moves, watched
// rather than enforced, skippable from every step.
try {
  const G_OUT = join(ROOT, 'out/verify/first-canvas-guide.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/first-canvas-guide.ts')], outfile: G_OUT, bundle: true, platform: 'node', format: 'cjs' })
  const G = require(G_OUT)
  const none = { hasPanel: false, jumped: false, reviewed: false }
  const views = [0, 1, 2].map((i) => G.guideView(i, none))
  ok('guide.1 the tour is three steps in the order of the loop (start, answer, review); each waits on its own move alone; the last one says Done and a step past the end is no card',
    G.GUIDE_STEPS.map((s) => s.id).join() === 'spawn,attention,review' && views.every((v, i) => v.at === i + 1 && v.of === 3 && v.done === false) &&
      views.map((v) => v.advance).join() === 'Next,Next,Done' && G.guideView(3, none) === null && G.guideView(-1, none) === null &&
      G.guideView(0, { ...none, hasPanel: true }).done === true && G.guideView(1, { ...none, hasPanel: true }).done === false &&
      G.guideView(1, { ...none, jumped: true }).done === true && G.guideView(2, { ...none, reviewed: true }).done === true,
    JSON.stringify(views.map((v) => [v.step.id, v.advance])))
  const chord = (id) => ({ 'new-task': '⌘N', jump: '⌘J' })[id]
  const bodies = G.GUIDE_STEPS.map((s) => G.guideBody(s, chord))
  const bare = G.GUIDE_STEPS.map((s) => G.guideBody(s, () => undefined))
  ok('guide.2 a step shows the registry\'s chord, never a literal one, and reads cleanly when a chord cannot be found',
    /press ⌘N\./.test(bodies[0]) && /Press ⌘J to fly/.test(bodies[1]) && bodies.every((b) => !/\{chord\}/.test(b)) && bare.every((b) => !/\{chord\}|⌘/.test(b)) &&
      G.GUIDE_STEPS.every((s) => !/⌘|Cmd/.test(s.body + s.title + s.done)),
    JSON.stringify({ bodies, bare }))
  const fs2 = require('node:fs')
  const card = fs2.readFileSync(join(ROOT, 'src/renderer/onboarding/FirstCanvasGuide.tsx'), 'utf8')
  const store = fs2.readFileSync(join(ROOT, 'src/renderer/onboarding/guide-store.ts'), 'utf8')
  const tail = fs2.readFileSync(join(ROOT, 'src/renderer/canvas/useShellTail.ts'), 'utf8')
  const overlays = fs2.readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
  const css = fs2.readFileSync(join(ROOT, 'src/renderer/styles.css'), 'utf8')
  const guideCss = css.slice(css.indexOf('/* M644. THE GUIDED FIRST CANVAS'))
  ok('guide.3 the card is never modal and never in the way: no dialog role, no focus trap, no scrim, a key it only NOTICES (never prevents), and Skip and Next on every step',
    !/role="dialog"|aria-modal|useModalFocus|preventDefault/.test(card) && /data-guide-skip/.test(card) && /data-guide-next/.test(card) &&
      /window\.addEventListener\('keydown', onKey, true\)/.test(card) && /data-screen-control/.test(card) &&
      !/inset:\s*0|backdrop|scrim/.test(guideCss.slice(0, guideCss.indexOf('/* ── /st:W'))),
    '')
  ok('guide.4 it starts once, as the first-run card closes, stays ended, and never interrupts someone who set up before it existed; it steps aside for the card and the merged view',
    /startGuide\(\)/.test(tail) && /getItem\(KEY\) !== null\) return/.test(store) && /ended \|\| next === null \? 'done'/.test(store) &&
      /if \(step === null\) return\n  write\(null, true\)/.test(store) &&
      /<FirstCanvasGuide panelCount=\{panels\.filter\(\(p\) => isTerminalPanel\(p\) \|\| isChatPanel\(p\)\)\.length\} reviewOpen=\{chrome\.centerView === 'review'\} hidden=\{showOnboarding \|\| merged\} \/>/.test(overlays),
    '')
} catch (error) {
  for (const id of ['guide.1', 'guide.2', 'guide.3', 'guide.4']) ok(`${id} the guided first canvas`, false, error.message)
}

// update.* — M883 (IN3). An update in two clicks: the check carries what is new
// and the DMG for this Mac's chip, ONE notice offers it as one action (plus the
// brew line), and the first run asks once whether to check at launch.
try {
  const fs3 = require('node:fs')
  const U_OUT = join(ROOT, 'out/verify/onboarding-update-check.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/main/update-check.ts')], outfile: U_OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  const UC = require(U_OUT)
  const N_OUT = join(ROOT, 'out/verify/onboarding-update-notice.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/update-notice.ts')], outfile: N_OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  const UN = require(N_OUT)
  const dl = (v, chip) => ({ name: `Terminal-Canvas-${v}-${chip}.dmg`, browser_download_url: `https://github.com/acme/canvas/releases/download/v${v}/Terminal-Canvas-${v}-${chip}.dmg` })
  const feed = [{
    tag_name: 'v6.5.0', prerelease: false, html_url: 'https://github.com/acme/canvas/releases/tag/v6.5.0',
    body: '## What changed\n\n- **Setup** fixes what is missing ([#196](https://github.com/acme/canvas/pull/196))\n* A sample canvas when nothing is installed\n- One quiet ask for feedback\n- A fourth line that is not shown',
    assets: [dl('6.5.0', 'arm64'), dl('6.5.0', 'x64'), { name: 'Terminal-Canvas-6.5.0-arm64.dmg.blockmap', browser_download_url: 'https://github.com/x' }]
  }]
  const ask = (arch, rows = feed) => UC.checkForUpdate('6.4.1', { repo: 'acme/canvas', arch, fetch: async () => ({ status: 200, body: JSON.stringify(rows) }) })
  Promise.all([ask('arm64'), ask('x64'), ask('ia32'), ask('arm64', [{ ...feed[0], assets: [dl('6.5.0', 'x64')] }]),
    ask('arm64', [{ ...feed[0], assets: [{ name: 'Terminal-Canvas-6.5.0-arm64.dmg', browser_download_url: 'https://evil.example/x.dmg' }] }])])
    .then(([arm, intel, odd, noArm, offsite]) => {
      ok('update.check.1 a newer answer carries the release\'s first three notes as plain words and the DMG for THIS chip (arm64 or x64); an unknown chip, a release without this chip\'s DMG or a url off github.com gives no download',
        arm.kind === 'newer' && arm.download?.chip === 'arm64' && /-arm64\.dmg$/.test(arm.download.url) &&
          intel.download?.chip === 'x64' && /-x64\.dmg$/.test(intel.download.url) &&
          odd.kind === 'newer' && odd.download === undefined && noArm.download === undefined && offsite.download === undefined &&
          JSON.stringify(arm.notes) === JSON.stringify(['Setup fixes what is missing (#196)', 'A sample canvas when nothing is installed', 'One quiet ask for feedback']),
        JSON.stringify({ arm, odd: odd.download ?? null }))
      const n = UN.noticeFor(arm, null)
      const page = UN.noticeFor(odd, null)
      ok('update.notice.1 the notice\'s one action names the chip ("Download for Apple silicon"), falls back to the release page when there is no DMG, carries the brew line, and is absent for current, could-not-check, no answer, or a version the person set aside',
        n !== null && n.action.label === 'Download for Apple silicon' && n.action.url === arm.download.url && n.brew === 'brew upgrade --cask terminal-canvas' &&
          UN.noticeFor(intel, null).action.label === 'Download for Intel' &&
          page.action.label === 'Open the release page' && page.action.url === odd.url &&
          UN.noticeFor({ kind: 'current', version: '6.4.1' }, null) === null && UN.noticeFor({ kind: 'could-not-check', reason: 'x' }, null) === null &&
          UN.noticeFor(null, null) === null && UN.noticeFor(arm, '6.5.0') === null && UN.noticeFor(arm, '6.4.9') !== null &&
          !/—/.test(JSON.stringify([n, UN.UPDATE_ASK])),
        JSON.stringify(n))
      const NOTICE_OUT = join(ROOT, 'out/verify/onboarding-update-notice-view.cjs')
      buildSync({
        entryPoints: [join(ROOT, 'src/renderer/session/UpdateNotice.tsx')], outfile: NOTICE_OUT, bundle: true, platform: 'node', format: 'cjs',
        jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
        alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
      })
      const { UpdateNotice } = require(NOTICE_OUT)
      const { createElement } = require('react')
      const { renderToStaticMarkup } = require('react-dom/server')
      const html = renderToStaticMarkup(createElement(UpdateNotice, { notice: n, onAction() {}, onCopyBrew() {}, onDismiss() {} }))
      const buttons = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[0])
      ok('update.notice.2 the notice is a region, never a dialog: its title, the notes as a list, ONE primary button naming the chip, the brew line as text with a named copy button, and Not now',
        /role="region"/.test(html) && !/role="dialog"|aria-modal/.test(html) && html.includes('Terminal Canvas 6.5.0 is out') &&
          (html.match(/<li>/g) ?? []).length === 3 && buttons.filter((b) => /data-update-action/.test(b)).length === 1 &&
          /data-update-action[^>]*>Download for Apple silicon</.test(html) && html.includes('<code>brew upgrade --cask terminal-canvas</code>') &&
          /aria-label="Copy the Homebrew upgrade line"/.test(html) && /data-update-dismiss[^>]*>Not now</.test(html),
        html.slice(0, 600))
      const overlays = fs3.readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
      const host = fs3.readFileSync(join(ROOT, 'src/renderer/session/UpdateNotice.tsx'), 'utf8')
      const launcher = fs3.readFileSync(join(ROOT, 'src/renderer/canvas/Launcher.tsx'), 'utf8')
      const reads = fs3.readFileSync(join(ROOT, 'src/renderer/canvas/useShellReads.ts'), 'utf8')
      ok('update.notice.3 ONE notice: the overlays draw UpdateNotice, the zoom bar no longer gets the version, the launcher draws no second line, and the action opens through main\'s link door',
        /<UpdateNoticeHost ready=\{onboardingDone && !showOnboarding\} state=\{updateState\} \/>/.test(overlays) && !/data-launcher-update/.test(launcher) &&
          /links\.open\(\{ panelId: '', target: notice\.action\.url \}\)/.test(host) && /noticeFor\(state\.result, dismissed\)/.test(host) && !/update\.check\(\)/.test(reads),
        '')
      // M838 (Q-012). M883 left the zoom bar's own update link reachable only through a prop
      // every caller passed as null. Gone now, so a second update line cannot come back by a
      // caller passing a version: the HUD has no prop to take one, no span and no rule to draw it.
      const hud = fs3.readFileSync(join(ROOT, 'src/renderer/canvas/CanvasHud.tsx'), 'utf8')
      const css = fs3.readFileSync(join(ROOT, 'src/renderer/styles.css'), 'utf8')
      ok('hud.update.1 the zoom bar has no update link: no updateNewer prop in CanvasHud or HostOverlays, no canvas-hud__notice span or rule',
        !/updateNewer/.test(hud) && !/updateNewer/.test(overlays) && !/canvas-hud__notice|data-hud-update/.test(hud) && !/\.canvas-hud__notice/.test(css),
        [/updateNewer/.test(hud) && 'CanvasHud', /updateNewer/.test(overlays) && 'HostOverlays', /canvas-hud__notice/.test(hud) && 'span', /\.canvas-hud__notice/.test(css) && 'css'].filter(Boolean).join(', '))
      const card = fs3.readFileSync(join(ROOT, 'src/renderer/onboarding/Onboarding.tsx'), 'utf8')
      const OUT2 = join(ROOT, 'out/verify/onboarding-card-update.cjs')
      buildSync({
        entryPoints: [join(ROOT, 'src/renderer/onboarding/Onboarding.tsx')], outfile: OUT2, bundle: true, platform: 'node', format: 'cjs',
        jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
        alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty', '.svg': 'text' }
      })
      const { Onboarding } = require(OUT2)
      const sessions = renderToStaticMarkup(createElement(Onboarding, { initialStep: 'sessions', workspaceName: 'Work', probes: [], enabled: [], checkUpdates: true, onCheckUpdates() {} }))
      ok('update.ask.1 the first run asks once, on the Sessions step, whether to check at launch (a checkbox showing the setting); the overlays write update.checkOnLaunch, and the launch check waits until setup is done',
        /<input type="checkbox"[^>]*data-onboard-update-check=""[^>]*checked=""/.test(sessions) && sessions.includes(UN.UPDATE_ASK.label) &&
          /onCheckUpdates/.test(card) && /settings\.set\('update\.checkOnLaunch', on\)/.test(overlays) &&
          /if \(!ready\) return/.test(host) && /if \(row === undefined \|\| row\.value !== true\) return/.test(host),
        sessions.slice(sessions.indexOf('Sessions'), sessions.indexOf('Sessions') + 500))
    })
    .then(() => {
      // ask.* — M875 (FB6). One quiet ask after the first task the person
      // reviews in this app: never modal, never twice, and it opens the same
      // draft as Help, Prepare feedback.
      const A_OUT = join(ROOT, 'out/verify/onboarding-feedback-ask.cjs')
      buildSync({ entryPoints: [join(ROOT, 'src/shared/feedback-ask.ts')], outfile: A_OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
      const FA = require(A_OUT)
      const mark = (at) => ({ id: 'i' + at, reviewed: { at, signature: 's', files: 1 } })
      ok('ask.1 the ask shows only for a review recorded after the app opened (an old mark, a workspace switch or an unreviewed item never asks), and never once it has been asked',
        FA.shouldAsk([mark(50)], 100, false) === false && FA.shouldAsk([{ id: 'x' }], 100, false) === false &&
          FA.shouldAsk([mark(50), mark(150)], 100, false) === true && FA.shouldAsk([mark(150)], 100, true) === false &&
          FA.shouldAsk([], 100, false) === false && !/—/.test(JSON.stringify(FA.FEEDBACK_ASK)),
        JSON.stringify(FA.FEEDBACK_ASK))
      const V_OUT = join(ROOT, 'out/verify/onboarding-feedback-ask-view.cjs')
      buildSync({
        entryPoints: [join(ROOT, 'src/renderer/shell/FeedbackAsk.tsx')], outfile: V_OUT, bundle: true, platform: 'node', format: 'cjs',
        jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
        alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
      })
      const { FeedbackAsk } = require(V_OUT)
      const { createElement } = require('react')
      const { renderToStaticMarkup } = require('react-dom/server')
      const html = renderToStaticMarkup(createElement(FeedbackAsk, { onPrepare() {}, onClose() {} }))
      ok('ask.2 the ask is a quiet region, never a dialog: one sentence, Prepare feedback and No thanks, and nothing that takes focus',
        /role="region"/.test(html) && !/role="dialog"|aria-modal|autofocus/i.test(html) && html.includes(FA.FEEDBACK_ASK.sentence) &&
          /data-feedback-ask-go[^>]*>Prepare feedback</.test(html) && /data-feedback-ask-no[^>]*>No thanks</.test(html),
        html)
      const fs4 = require('node:fs')
      const host = fs4.readFileSync(join(ROOT, 'src/renderer/shell/FeedbackAsk.tsx'), 'utf8')
      const overlays = fs4.readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
      ok('ask.3 the host records the ask the moment it shows (so it never comes twice, even if ignored), and Prepare feedback runs the palette\'s own prepareFeedback, the draft Help, Prepare feedback opens',
        /setItem\(FEEDBACK_ASK_KEY, '1'\)/.test(host) && /shouldAsk\(items, openedAt\.current, asked\)/.test(host) &&
          /<FeedbackAskHost items=\{workItems\} hidden=\{showOnboarding \|\| merged\} onPrepare=\{\(\) => \{ void paletteActions\.prepareFeedback\(\) \}\} \/>/.test(overlays),
        '')
    })
    .then(() => {
      // pickup.* — M856 (WF6). Pick up what is already running: the setup
      // card's Sessions step offers tmux sessions already running an agent and
      // a Claude Code resume in their folders, once (the card shows once).
      try {
        const P_OUT = join(ROOT, 'out/verify/onboarding-pickup.cjs')
        buildSync({ entryPoints: [join(ROOT, 'src/shared/pickup.ts')], outfile: P_OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
        const PU = require(P_OUT)
        const tmux = { tmuxPath: '/opt/homebrew/bin/tmux', sessions: [
          { target: 'api:0.0', session: 'api', agent: 'claude', cwd: '/Users/a/code/api' },
          { target: 'web:1.0', session: 'web', agent: 'codex', cwd: '/Users/a/code/web' }
        ] }
        const both = PU.pickUpOffer({ tmux, recentDirs: ['/Users/a/code/api', '/Users/a/code/site', '', '/Users/a/code/x', '/Users/a/code/y'], claudePath: '/usr/local/bin/claude' })
        const noClaude = PU.pickUpOffer({ tmux, recentDirs: ['/Users/a/code/site'], claudePath: null })
        const nothing = PU.pickUpOffer({ tmux: null, recentDirs: [], claudePath: '/usr/local/bin/claude' })
        const onlyRecent = PU.pickUpOffer({ tmux: { tmuxPath: '/t', sessions: [] }, recentDirs: ['/Users/a/code/site'], claudePath: '/c' })
        ok('pickup.1 the offer holds the tmux sessions (each attached through tmux, as the empty canvas does) and up to three Claude Code resumes, one per folder (tmux folders first, then recent ones, no repeats, no empty path), each `claude --resume` run in that folder; no Claude, no resumes; nothing running and no folders, no offer',
          both !== null && both.tmux.spawns.length === 2 && both.tmux.spawns[0].command === '/usr/bin/env' && both.tmux.spawns[0].args.join(' ') === '-u TMUX /opt/homebrew/bin/tmux attach-session -t api:0.0' &&
            both.tmux.spawns[0].cwd === '/Users/a/code/api' && both.tmux.spawns[0].title === 'claude · api' &&
            JSON.stringify(both.claude.map((r) => r.spawn.cwd)) === JSON.stringify(['/Users/a/code/api', '/Users/a/code/web', '/Users/a/code/site']) &&
            both.claude.every((r) => r.spawn.command === '/usr/local/bin/claude' && r.spawn.args.join(' ') === '--resume') &&
            both.claude[0].label === 'Resume a Claude Code conversation in api' &&
            noClaude !== null && noClaude.claude.length === 0 && nothing === null &&
            onlyRecent !== null && onlyRecent.tmux === null && onlyRecent.claude.length === 1 &&
            !/—/.test(JSON.stringify([both, PU.PICKUP_WORDS])),
          JSON.stringify(both))
        const V_OUT = join(ROOT, 'out/verify/onboarding-pickup-view.cjs')
        buildSync({
          entryPoints: [join(ROOT, 'src/renderer/onboarding/Onboarding.tsx')], outfile: V_OUT, bundle: true, platform: 'node', format: 'cjs',
          jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
          alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty', '.svg': 'text' }
        })
        const { Onboarding } = require(V_OUT)
        const { createElement } = require('react')
        const { renderToStaticMarkup } = require('react-dom/server')
        const html = renderToStaticMarkup(createElement(Onboarding, { initialStep: 'sessions', workspaceName: 'Work', probes: [], enabled: [], pickUp: both, onPickUp() {} }))
        const bare = renderToStaticMarkup(createElement(Onboarding, { initialStep: 'sessions', workspaceName: 'Work', probes: [], enabled: [] }))
        ok('pickup.2 the Sessions step shows the offer: the tmux sentence with Place them on the canvas, one Resume button per folder named for it, and says they open when setup closes; with no offer there is nothing',
          /data-pickup=""/.test(html) && html.includes('2 agents are already running in your tmux.') && /data-pickup-tmux=""[^>]*>Place them on the canvas</.test(html) &&
            (html.match(/data-pickup-resume=/g) ?? []).length === 3 && html.includes('aria-label="Resume a Claude Code conversation in api"') &&
            html.includes(PU.PICKUP_WORDS.after) && !/data-pickup/.test(bare),
          html.slice(html.indexOf('data-pickup'), html.indexOf('data-pickup') + 700))
        const overlays = require('node:fs').readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
        ok('pickup.3 the overlays build the offer from the existing tmux read and recent folders, spawn through the one spawn door, and clear the tmux offer once placed so the empty canvas does not offer it again',
          /pickUpOffer\(\{ tmux: adoptable, recentDirs: launcherRecents, claudePath: onboardingProbes\.find\(\(p\) => p\.id === 'claude'\)\?\.path \?\? null \}\)/.test(overlays) &&
            /onPickUp=\{\(spawns, tmux\) => \{ for \(const s of spawns\) onSpawn\(worldCentre\(\), \{ cwd: s\.cwd, command: s\.command, args: s\.args \}, \{ title: s\.title \}\); if \(tmux\) setAdoptable\(null\) \}\}/.test(overlays),
          '')
      } catch (error) {
        for (const id of ['pickup.1', 'pickup.2', 'pickup.3']) ok(`${id} pick up what is already running`, false, error.message)
      }
    })
    .then(() => {
      // practice.* — M836 (FR4). A safe first target: a practice repository
      // with one failing test, made in a temp folder only when the person
      // picks it, handed to the new-task sheet filled in and never started.
      try {
        const os = require('node:os')
        const fs5 = require('node:fs')
        const { spawnSync, execFileSync } = require('node:child_process')
        const PR_OUT = join(ROOT, 'out/verify/onboarding-practice.cjs')
        buildSync({ entryPoints: [join(ROOT, 'src/main/practice-repo.ts')], outfile: PR_OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
        const PRm = require(PR_OUT)
        const tmp = fs5.mkdtempSync(join(os.tmpdir(), 'tc-verify-practice-'))
        let git = null
        try { git = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim() || null } catch { git = null }
        const made = PRm.preparePractice(tmp, git)
        const again = PRm.preparePractice(tmp, git)
        const noGit = PRm.preparePractice(tmp, null)
        const refused = PRm.preparePractice(join(tmp, 'missing', 'deeper', '\u0000bad'), git)
        const fails = made.kind === 'ready' ? spawnSync('/bin/sh', ['test.sh'], { cwd: made.dir, encoding: 'utf8' }) : null
        let fixed = null
        if (made.kind === 'ready') {
          const src = fs5.readFileSync(join(made.dir, 'slugify.sh'), 'utf8')
          fs5.writeFileSync(join(made.dir, 'slugify.sh'), src.replace("tr ' ' '-'", "tr ' ' '-' | tr '[:upper:]' '[:lower:]'"))
          fixed = spawnSync('/bin/sh', ['test.sh'], { cwd: made.dir, encoding: 'utf8' })
        }
        const log = made.kind === 'ready' && made.git ? spawnSync(git, ['log', '--oneline'], { cwd: made.dir, encoding: 'utf8' }).stdout.trim().split('\n') : []
        ok('practice.1 the practice repository is a NEW temp folder each time (never reused), holding a README that says it is practice, a script and a test that fails with its own words, which passes once the script is fixed; with git it is one commit, without git it is still the folder; a folder that cannot be made is refused in words',
          made.kind === 'ready' && again.kind === 'ready' && made.dir !== again.dir && made.dir.startsWith(tmp) &&
            /practice/i.test(fs5.readFileSync(join(made.dir, 'README.md'), 'utf8')) &&
            fails.status === 1 && /FAIL slugify: expected hello-world, got Hello-World/.test(fails.stdout) &&
            fixed.status === 0 && /PASS slugify/.test(fixed.stdout) &&
            (git === null || (made.git === true && log.length === 1)) &&
            noGit.kind === 'ready' && noGit.git === false && fs5.existsSync(join(noGit.dir, 'test.sh')) && !fs5.existsSync(join(noGit.dir, '.git')) &&
            refused.kind === 'refused' && typeof refused.reason === 'string' && refused.reason !== '',
          JSON.stringify({ made, git, fails: fails && fails.stdout, fixed: fixed && fixed.stdout, log, refused }))
        try { fs5.rmSync(tmp, { recursive: true, force: true }) } catch { /* the OS clears tmp */ }
        const PW_OUT = join(ROOT, 'out/verify/onboarding-practice-words.cjs')
        buildSync({ entryPoints: [join(ROOT, 'src/shared/practice.ts')], outfile: PW_OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
        const PW = require(PW_OUT)
        const CARD_OUT = join(ROOT, 'out/verify/onboarding-practice-card.cjs')
        buildSync({
          entryPoints: [join(ROOT, 'src/renderer/onboarding/Onboarding.tsx')], outfile: CARD_OUT, bundle: true, platform: 'node', format: 'cjs',
          jsx: 'automatic', external: ['react', 'react/jsx-runtime', 'react-dom'], logLevel: 'silent',
          alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, loader: { '.css': 'empty', '.svg': 'text' }
        })
        const { Onboarding } = require(CARD_OUT)
        const { createElement } = require('react')
        const { renderToStaticMarkup } = require('react-dom/server')
        const task = renderToStaticMarkup(createElement(Onboarding, { initialStep: 'task', workspaceName: 'Work', probes: [], enabled: [], onPractice() {} }))
        const bare = renderToStaticMarkup(createElement(Onboarding, { initialStep: 'task', workspaceName: 'Work', probes: [], enabled: [] }))
        ok('practice.2 the First task step offers the practice repository beside Start a task, saying it is practice in a temp folder; the task it hands over is titled, briefed and checked by sh test.sh, and no words carry an em dash',
          /data-onboard-practice=""[^>]*>Use a practice repository</.test(task) && task.includes(PW.PRACTICE.sentence) && !/data-onboard-practice/.test(bare) &&
            PW.PRACTICE.title === 'Make the practice test pass' && /sh test\.sh/.test(PW.PRACTICE.brief) && PW.PRACTICE.criteria.includes('sh test.sh passes') &&
            /temporary folder|temp folder/.test(PW.PRACTICE.sentence) && !/—/.test(JSON.stringify(PW.PRACTICE)),
          task.slice(task.indexOf('First task'), task.indexOf('First task') + 600))
        const overlays = fs5.readFileSync(join(ROOT, 'src/renderer/canvas/HostOverlays.tsx'), 'utf8')
        const tail = fs5.readFileSync(join(ROOT, 'src/renderer/canvas/useShellTail.ts'), 'utf8')
        const contract = fs5.readFileSync(join(ROOT, 'src/shared/ipc-contract.ts'), 'utf8')
        ok('practice.3 nothing starts by itself: the folder is made only on the press (practice:prepare, main), then setup closes into the new-task sheet filled in with the practice folder, which the person still starts',
          /PRACTICE_PREPARE: 'practice:prepare'/.test(contract) &&
            /onPractice=\{\(answers\) => \{ void window\.canvas\.practice\.prepare\(\)\.then\(\(r\) => \{ if \(r\.kind === 'ready'\) completeOnboarding\(answers, \{ title: PRACTICE\.title, brief: PRACTICE\.brief, criteria: \[\.\.\.PRACTICE\.criteria\], preferRoot: r\.dir \}\)/.test(overlays) &&
            /paletteActionsRef\.current\?\.beginStartWork\(start\)/.test(tail),
          '')
      } catch (error) {
        for (const id of ['practice.1', 'practice.2', 'practice.3']) ok(`${id} a safe first target`, false, error.message)
      }
    })
    .catch((error) => { for (const id of ['update.check.1', 'update.notice.1', 'update.notice.2', 'update.notice.3', 'update.ask.1', 'ask.1', 'ask.2', 'ask.3']) ok(`${id} the update notice or the feedback ask`, false, error.message) })
    .then(() => {
      console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
      if (results.some((r) => !r.pass)) process.exitCode = 1
    })
} catch (error) {
  for (const id of ['update.check.1', 'update.notice.1', 'update.notice.2', 'update.notice.3', 'update.ask.1']) ok(`${id} the update notice`, false, error.message)
  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
  if (results.some((r) => !r.pass)) process.exitCode = 1
}
