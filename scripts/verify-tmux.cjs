/* Verifies the pure tmux core: argv construction, config text, version
   parsing, and list parsing.
   Run with: npm run verify:tmux

   Plain node, no tmux server, no Electron. Every check here guards a failure
   that is SILENT in a running app: a missing config line that degrades colour
   or steals Ctrl+B, or a list that reports a dead pane as live. */
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync } = require('node:fs')

const OUT = join(__dirname, '..', 'out', 'verify', 'tmux.cjs')
mkdirSync(join(__dirname, '..', 'out', 'verify'), { recursive: true })
buildSync({
  entryPoints: [join(__dirname, 'tmux-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  // node-pty joined this bundle's dependency graph once tmux-probe.ts pulled in
  // session-backend.ts (Task 4). It must stay external: node-pty resolves its
  // native binding by a path relative to ITS OWN file, and bundling that file
  // into out/verify/ moves it somewhere the relative lookup no longer finds
  // pty.node. External keeps the require pointed at the real node_modules
  // package, whose prebuilt binary this suite proved loads fine under plain
  // node (unlike the Electron-only suites, which externalize it for the
  // opposite reason: node-pty there is rebuilt against Electron's ABI).
  external: ['electron', 'node-pty'],
  // Same alias the other plain-node bundles gained in M4b. A value import from
  // @shared fails to resolve without it, and type-only imports hide the gap.
  alias: { '@shared': join(__dirname, '..', 'src', 'shared') }
})
const T = require(OUT)

/* Deliberately contains a SPACE. The production exitDir is
   app.getPath('userData') + '/tmux-exits', i.e.
   ~/Library/Application Support/terminal-canvas/tmux-exits — a space is not an
   edge case there, it is the only shape that ever ships. Every fixture in this
   suite used '/tmp/exits' until a whole-branch review found the pane-died
   hook's redirect target unquoted: the shell split the path, the exit code
   landed in a junk file named ~/Library/Application, exitCodeFor() found
   nothing, and every panel reported "exited with code 1". A check that asserts
   the right property against an input that never resembles production is how
   that survived eight task reviews. */
const EXIT_DIR = '/tmp/tc verify/exits'

const { ok, results } = require('./lib/checks.cjs').createChecks()

// 1. Version strings tmux actually emits, including suffixed and prefixed forms.
{
  const cases = [
    ['tmux 3.7c', 3, 7],
    ['tmux 3.0', 3, 0],
    ['tmux 2.9a', 2, 9],
    ['tmux next-3.4', 3, 4],
    ['tmux 3.5\n', 3, 5]
  ]
  let bad = null
  for (const [raw, major, minor] of cases) {
    const v = T.parseTmuxVersion(raw)
    if (!v || v.major !== major || v.minor !== minor) bad = `${raw} -> ${JSON.stringify(v)}`
  }
  ok('1 real tmux version strings parse', bad === null, bad ?? 'all 5 parsed')
}

// 2. Unparseable input yields null rather than a wrong number. A version we
// cannot read must send us to the fallback, never to an optimistic guess.
{
  const bad = ['', 'tmux', 'not a version', 'tmux abc'].filter((r) => T.parseTmuxVersion(r) !== null)
  ok('2 unreadable version output is null, not a guess', bad.length === 0, `leaked=${JSON.stringify(bad)}`)
}

// 3. The >= 3.0 gate, including the null case.
{
  const v = (major, minor) => ({ major, minor, raw: 'x' })
  const pass =
    T.isSupportedTmuxVersion(v(3, 0)) === true &&
    T.isSupportedTmuxVersion(v(3, 7)) === true &&
    T.isSupportedTmuxVersion(v(4, 0)) === true &&
    T.isSupportedTmuxVersion(v(2, 9)) === false &&
    T.isSupportedTmuxVersion(null) === false
  ok('3 the >= 3.0 gate accepts 3.0+ and rejects 2.9 and null', pass)
}

// 4. Every load-bearing config line is present. Each of these fails SILENTLY:
// a missing prefix line steals Ctrl+B from the agent, a missing :RGB line
// downsamples 24-bit colour, a missing hook hangs the panel on exit.
{
  const conf = T.buildTmuxConf(EXIT_DIR)
  const required = [
    'status off',
    'prefix None',
    'default-terminal "xterm-256color"',
    'terminal-features ",xterm-256color:RGB"',
    'remain-on-exit on',
    'pane-died'
  ]
  const missing = required.filter((line) => !conf.includes(line))
  ok('4 the generated config carries every load-bearing line', missing.length === 0,
    `missing=${JSON.stringify(missing)}`)
}

// 5. mouse must stay OFF. `mouse on` makes tmux capture mouse reporting
// instead of passing it to the application, which would silently defeat all of
// M4a's pointer correction from one process further down.
{
  const conf = T.buildTmuxConf(EXIT_DIR)
  ok('5 the config never enables tmux mouse capture', !/mouse\s+on/.test(conf),
    JSON.stringify(conf.match(/.*mouse.*/g) ?? []))
  // Absent was not enough: the hosted macOS runner's tmux server reported
  // `mouse on` with nothing here setting it, and captured the mouse all the same.
  ok('tmux.mouse.1 the config turns tmux mouse capture OFF by name, never leaving it to the default',
    /^set -g mouse off$/m.test(conf), JSON.stringify(conf.match(/.*mouse.*/g) ?? []))
}

// 6. The hook writes the exit file BEFORE killing the session. That ordering is
// what lets main read the real exit code inside the onExit handler it already
// has, with no watcher and no polling. Reverse them and the file is racing.
{
  const conf = T.buildTmuxConf(EXIT_DIR)
  const hook = (conf.match(/set-hook -g pane-died .*/) ?? [''])[0]
  const writeAt = hook.indexOf('pane_dead_status')
  const killAt = hook.indexOf('kill-session')
  ok('6 the pane-died hook writes the exit file before killing the session',
    writeAt !== -1 && killAt !== -1 && writeAt < killAt,
    `write@${writeAt} kill@${killAt}`)
}

// 7. The spawn argv: private socket, create-or-attach, explicit size, and the
// command after `--`.
{
  const args = T.buildTmuxArgs({
    confPath: '/tmp/tc.conf', panelId: 'n5', cols: 100, rows: 30,
    command: '/bin/zsh', args: ['-l']
  })
  const j = args.join(' ')
  const pass =
    j.includes('-L terminal-canvas') &&
    j.includes('-f /tmp/tc.conf') &&
    j.includes('new-session -A -s n5') &&
    j.includes('-x 100') && j.includes('-y 30') &&
    args[args.indexOf('--') + 1] === '/bin/zsh' &&
    args[args.indexOf('--') + 2] === '-l'
  ok('7 the spawn argv creates-or-attaches on the private socket at a real size', pass, j)
}

// 8. `--` must precede the command, or a command starting with `-` is eaten as
// a tmux flag rather than run.
{
  const args = T.buildTmuxArgs({
    confPath: '/tmp/tc.conf', panelId: 'p1', cols: 80, rows: 24,
    command: '-weird', args: []
  })
  ok('8 a command starting with a dash survives as the command', args[args.indexOf('--') + 1] === '-weird',
    args.join(' '))
}

// 9. Every subcommand targets the private socket. A missing -L here reaches
// the user's real tmux server, and kill-server would destroy their work.
// This includes the embedded tmux invocation in the pane-died hook.
{
  const all = [T.buildListArgs(), T.buildKillSessionArgs('p1'), T.buildKillServerArgs()]
  const bad = all.filter((a) => !(a[0] === '-L' && a[1] === T.TMUX_SOCKET))
  const conf = T.buildTmuxConf(EXIT_DIR)
  const hookHasSocket = conf.includes(`tmux -L ${T.TMUX_SOCKET} kill-session`)
  ok('9 list, kill-session, kill-server, and the hook all target the private socket',
    bad.length === 0 && hookHasSocket, `${bad.length ? 'offenders=' + JSON.stringify(bad) : ''} ${hookHasSocket ? 'hook-ok' : 'hook-missing-L'}`)
}

// 10. list parsing keeps live panes and DROPS dead ones. Under
// remain-on-exit on, a session whose command has exited still EXISTS until the
// hook kills it; reporting it live would restore that panel non-dormant and
// attach a client to a corpse.
{
  const stdout = [
    'alpha\t0\t111\t/bin/zsh\t/Users/x',
    'beta\t1\t222\t/bin/zsh\t/Users/y',
    'gamma\t0\t333\tclaude\t/Users/z'
  ].join('\n')
  const entries = T.parseListOutput(stdout)
  const ids = entries.map((e) => e.panelId)
  ok('10 a dead pane is not reported as a live session',
    ids.length === 2 && ids.includes('alpha') && ids.includes('gamma') && !ids.includes('beta'),
    JSON.stringify(ids))
}

// 11. Parsed fields land in the right place, and pid is a number rather than a
// string — PtyCreateResult.pid is typed number and the renderer prints it.
{
  const entries = T.parseListOutput('alpha\t0\t4242\tclaude\t/Users/x/proj')
  const e = entries[0]
  ok('11 list fields map to PtyCreateResult shape with a numeric pid',
    e.panelId === 'alpha' && e.pid === 4242 && e.command === 'claude' && e.cwd === '/Users/x/proj',
    JSON.stringify(e))
}

// 12. Empty and ragged output never throws. tmux prints nothing at all when no
// server is running, and that is the NORMAL first-run case, not an error.
{
  let threw = null
  for (const raw of ['', '\n', 'garbage', 'a\tb']) {
    try { T.parseListOutput(raw) } catch (e) { threw = `${raw}: ${e.message}` }
  }
  ok('12 empty or ragged list output yields no sessions and never throws',
    threw === null && T.parseListOutput('').length === 0, threw ?? 'ok')
}

// 13. The exit-file path is derived from the panel id, which ID_PATTERN
// already constrains to [A-Za-z0-9_-]+ — so it can never escape exitDir.
{
  const p = T.exitFilePath(EXIT_DIR, 'n5')
  ok('13 the exit file lives under exitDir, named by panel id',
    p === `${EXIT_DIR}/n5.exit`, p)
}

// 14. No tmux on the resolved PATH -> direct, with a reason that names the
// cause. The reason string is shown to the user, so "unknown" is a bug.
{
  const c = T.chooseBackend({ tmuxPath: null, versionOutput: null })
  ok('14 a missing tmux chooses the direct backend and says why',
    c.kind === 'direct' && /not found/i.test(c.reason), JSON.stringify(c))
}

// 15. Too old -> direct. 2.9 is below the floor even though it is a real,
// working tmux, because we never tested the hook behaviour there.
{
  const c = T.chooseBackend({ tmuxPath: '/usr/bin/tmux', versionOutput: 'tmux 2.9a' })
  ok('15 a tmux below 3.0 chooses the direct backend and names the version',
    c.kind === 'direct' && c.reason.includes('2.9'), JSON.stringify(c))
}

// 16. A version we cannot read is treated as unusable, NOT as good enough.
{
  const c = T.chooseBackend({ tmuxPath: '/usr/bin/tmux', versionOutput: 'weird output' })
  ok('16 an unreadable version falls back rather than guessing',
    c.kind === 'direct', JSON.stringify(c))
}

// 17. A supported tmux is chosen, and the ABSOLUTE path is carried forward.
// A GUI app launched by launchd has a bare PATH; spawning "tmux" by name would
// fail exactly the way `claude` does, which is the defect shell-env.ts exists
// for.
{
  const c = T.chooseBackend({ tmuxPath: '/opt/homebrew/bin/tmux', versionOutput: 'tmux 3.7c' })
  ok('17 a supported tmux is chosen by absolute path',
    c.kind === 'tmux' && c.tmuxPath === '/opt/homebrew/bin/tmux', JSON.stringify(c))

  // 17b. `-V` output already begins with "tmux ", so a reason built as
  // `tmux ${version.raw}` rendered "tmux tmux 3.7c" in the HUD. The reason
  // string is user-facing; nothing else would have caught this.
  ok('17b the success reason names the version once, not twice',
    c.reason === 'tmux 3.7c', JSON.stringify(c.reason))
}

// 18. THE REDIRECT TARGET IS QUOTED. This is the one line in the config whose
// correctness depends on the SHAPE of exitDir rather than on the line itself,
// and the production shape always has a space in it (see EXIT_DIR above).
// Unquoted, `echo N > /a b/p1.exit` writes to "/a" and passes "b/p1.exit" as a
// second argument to echo, so no exit file is ever written — while the
// `; tmux kill-session` half still runs, so the session dies and the panel
// looks completely normal while reporting the wrong code forever.
{
  const conf = T.buildTmuxConf(EXIT_DIR)
  const hook = (conf.match(/set-hook -g pane-died .*/) ?? [''])[0]
  ok('18 the pane-died redirect target is quoted, so a spaced exitDir survives',
    hook.includes(`> \\"${EXIT_DIR}/#{session_name}.exit\\"`), hook)
}

// 19. EXACT-MATCH TARGETS (`=`). tmux resolves a -t target that is not an
// exact session name by unique PREFIX, so with only `n10` alive
// `kill-session -t n1` kills n10 and exits 0. Panel ids are n1..n12, which
// makes that collision an everyday shape rather than an exotic one. This is
// the cheap half of the coverage — verify:pty-manager 14d is the half that
// actually runs tmux and watches n10 survive; a string assertion alone could
// not tell a working `=` from a decorative one.
{
  const args = T.buildKillSessionArgs('n1')
  const conf = T.buildTmuxConf(EXIT_DIR)
  const hook = (conf.match(/set-hook -g pane-died .*/) ?? [''])[0]
  const argOk = args[args.indexOf('-t') + 1] === '=n1'
  const hookOk = hook.includes('kill-session -t =#{session_name}')
  ok('19 kill-session targets are exact-match, in the argv builder and in the hook',
    argOk && hookOk, `argv=${JSON.stringify(args)} hookOk=${hookOk}`)
}

// 20. Dev and packaged builds must land on DIFFERENT tmux servers. before-quit
// calls shutdown(), which is kill-server: sharing a socket means quitting
// either build destroys the other's running agents, which is precisely the
// outcome M4c exists to prevent. M5c is the first thing that makes two
// simultaneous instances plausible, so this is where the split is made.
{
  const dev = T.resolveSocket({ packaged: false })
  const packaged = T.resolveSocket({ packaged: true })
  ok('20 dev and packaged resolve to different sockets',
    dev === T.TMUX_SOCKET && packaged === T.TMUX_SOCKET_PACKAGED && dev !== packaged,
    `dev=${dev} packaged=${packaged}`)
}

// 21. The dev value is unchanged. Every argv builder still defaults to
// TMUX_SOCKET, so check 9 keeps its meaning; M5c adds a socket, it does not
// move one.
{
  ok('21 the dev socket is still the historic production value',
    T.resolveSocket({ packaged: false }) === 'terminal-canvas',
    T.resolveSocket({ packaged: false }))
}

// 22. The developer override. verify:packaged launches a REAL packaged binary,
// and must be able to point it at a scratch server: without this it would
// spawn sessions on — and could kill-server — the socket a real packaged app
// is using. Same rule as "the verify suites must never touch the production
// socket", one level up.
{
  ok('22 an explicit override beats both defaults',
    T.resolveSocket({ packaged: true, override: 'tc-scratch' }) === 'tc-scratch' &&
      T.resolveSocket({ packaged: false, override: 'tc-scratch' }) === 'tc-scratch')
}

// 23. THE SILENT ONE. `TC_TMUX_SOCKET=` in a shell yields '', not undefined,
// and an empty -L argument does not mean "no socket" — tmux falls back to its
// DEFAULT socket, i.e. the user's own tmux server, the one shutdown()'s
// kill-server would then destroy. A whitespace-only value is the same shape.
// Blank must be indistinguishable from unset.
{
  const cases = [undefined, null, '', '   ', '\t\n']
  const bad = cases.filter((o) => T.resolveSocket({ packaged: false, override: o }) !== 'terminal-canvas')
  ok('23 a blank or whitespace override is ignored, never passed through',
    bad.length === 0, `leaked=${JSON.stringify(bad)}`)
}

// 24. start-server was the ONE tmux argv in this codebase built by hand,
// inline in tmux-probe.ts, which is why check 9's list of socket-targeting
// argvs does not mention it. Socket isolation is worthless if the probe starts
// a server on a different socket than the panels then attach to — and the
// symptom would be a working app that quietly runs two tmux servers.
{
  const args = T.buildStartServerArgs('/tmp/tc verify/tmux.conf')
  const pass =
    args[0] === '-L' && args[1] === T.TMUX_SOCKET &&
    args[args.indexOf('-f') + 1] === '/tmp/tc verify/tmux.conf' &&
    args[args.length - 1] === 'start-server'
  ok('24 start-server is built, not hand-rolled, and defaults to the private socket',
    pass, JSON.stringify(args))
}

// 25. And it threads a custom socket, like every other builder in this file.
{
  const args = T.buildStartServerArgs('/tmp/c.conf', T.TMUX_SOCKET_PACKAGED)
  ok('25 start-server threads an explicit socket',
    args[1] === 'terminal-canvas-app', JSON.stringify(args))
}

// 26 — M6a. The exact-match `=` is the same rule check 19 pins for every kill
//     target, and it matters more here, not less: has-session without `=`
//     matches by PREFIX, so a panel `n1` would report a surviving session
//     whenever `n12` was running, and every fresh `n1` would claim to have
//     reattached to a session that was never its own.
{
  const args = T.buildHasSessionArgs('n1')
  ok('26 has-session targets the socket and matches exactly',
    args.includes('-L') &&
    args[args.indexOf('-L') + 1] === T.TMUX_SOCKET &&
    args.includes('has-session') &&
    args[args.indexOf('-t') + 1] === '=n1')
}

// 27. The sixth column. pane_current_command is the program running NOW —
// claude, node, zsh — as distinct from pane_start_command, which is what the
// pane was launched as and which parseListOutput already reports as `command`.
// Both are in the format string and both must land, because the whole point of
// the pair is that they DISAGREE for a panel that is doing work.
{
  const args = T.buildListArgs()
  const format = args[args.indexOf('-F') + 1]
  const e = T.parseListOutput('alpha\t0\t4242\tclaude\t/Users/x/proj\tnode')[0]
  ok('27 the list format and parse carry the CURRENT command beside the start one',
    format.includes('#{pane_current_command}') &&
      format.includes('#{pane_start_command}') &&
      e.command === 'claude' && e.currentCommand === 'node' &&
      e.cwd === '/Users/x/proj',
    `format=${format} entry=${JSON.stringify(e)}`)
}

// 28. A FIVE-column line still yields an entry, with currentCommand ''. Not
// defensiveness about a shape we control: `-f <conf>` is applied only when a
// client STARTS a server and is ignored against one already running, and a
// format string is the same — a tmux server left running by a build that
// predates this column answers the OLD shape to a NEW client. Dropping the
// entry there turns a cosmetic gap into a panel that reads as dead, which is
// what boot reconciliation acts on. The dead filter is asserted again WITH the
// new column present, so the widening cannot have quietly shifted the field
// position it reads.
{
  const old = T.parseListOutput('alpha\t0\t4242\tclaude\t/Users/x/proj')[0]
  const withDead = T.parseListOutput(
    'alpha\t0\t1\tsh\t/a\tsh\nbeta\t1\t2\tsh\t/b\tsh\ngamma\t0\t3\tsh\t/c\tnode')
  const ids = withDead.map((x) => x.panelId)
  ok('28 an older five-column line survives, and the dead filter still reads pane_dead',
    old !== undefined && old.panelId === 'alpha' && old.currentCommand === '' &&
      ids.length === 2 && ids.includes('alpha') && ids.includes('gamma') &&
      !ids.includes('beta'),
    `old=${JSON.stringify(old)} ids=${JSON.stringify(ids)}`)
}

console.log('\n' + '='.repeat(60))
// M48 — env.1. The environment report is built from facts main already
//      holds, by a PURE builder: the resolved PATH's entries, each CLI's path
//      or absence, the shell probe's outcome and reason, tmux's choice and
//      reason, the layout file and whether a .bak was written, env key NAMES
//      only (never values — #31's rule for the login environment), and the
//      time the probe ran, because a `brew install` mid-session is invisible
//      until relaunch and a report that does not say when it looked would turn
//      that limit into a lie.
{
  const env = { PATH: '/opt/homebrew/bin:/usr/bin', HOME: '/Users/x', ANTHROPIC_API_KEY: 'sk-secret' }
  const report = typeof T.buildEnvReport === 'function' ? T.buildEnvReport({
    env,
    shell: { path: '/bin/zsh', ok: false, reason: 'login shell produced no PATH' },
    which: (name) => (name === 'git' ? '/usr/bin/git' : null),
    backend: { kind: 'direct', reason: 'tmux not on PATH', tmuxPath: null },
    layoutPath: '/Users/x/Library/Application Support/tc/layout.json',
    backupWritten: true,
    now: 1234
  }) : null
  const text = report ? JSON.stringify(report) : ''
  ok('env.1 buildEnvReport carries the PATH entries, each CLI found or absent, the probe outcome, tmux, the layout file and env key NAMES only',
    report !== null && report.probedAt === 1234 &&
      JSON.stringify(report.pathEntries) === JSON.stringify(['/opt/homebrew/bin', '/usr/bin']) &&
      report.shell.ok === false && report.shell.reason === 'login shell produced no PATH' && report.shell.path === '/bin/zsh' &&
      JSON.stringify(report.clis) === JSON.stringify([{ name: 'claude', path: null }, { name: 'codex', path: null }, { name: 'git', path: '/usr/bin/git' }, ...['gemini', 'copilot', 'opencode', 'cursor-agent', 'amp', 'kimi'].map((name) => ({ name, path: null }))]) &&
      report.tmux.kind === 'direct' && report.tmux.reason === 'tmux not on PATH' && report.tmux.path === null &&
      report.layout.path.endsWith('layout.json') && report.layout.backupWritten === true &&
      JSON.stringify(report.envKeys) === JSON.stringify(['ANTHROPIC_API_KEY', 'HOME', 'PATH']) &&
      !text.includes('sk-secret'),
    text.slice(0, 300) || 'buildEnvReport is not exported')
}

// M51 — link-open.1. resolveLinkOpen is the pure half of link:open: a URL
//      opens only on http/https (never file:, never javascript:); a path is
//      resolved against the panel's cwd with ~ expanded and its :line:col
//      suffix stripped, and opens only if it exists; everything else is a
//      RESULT with a reason, never a throw and never a window navigation.
{
  const can = typeof T.resolveLinkOpen === 'function'
  const deps = { home: '/Users/x', exists: (p) => p === '/Users/x/repo/src/a.ts' || p === '/Users/x/notes/b.md' }
  const r = (target, cwd = '/Users/x/repo') => (can ? T.resolveLinkOpen({ target, cwd }, deps) : null)
  const url = r('https://example.com/a?b=1'), bad = r('javascript:alert(1)'), file = r('file:///etc/passwd')
  const rel = r('src/a.ts:118'), tilde = r('~/notes/b.md'), missing = r('src/zzz.ts'), abs = r('/Users/x/notes/b.md:3:4')
  ok('link-open.1 resolveLinkOpen opens http(s) only, resolves a path against the cwd with ~ and :line stripped, and refuses what does not exist',
    can && url.kind === 'url' && url.url === 'https://example.com/a?b=1' &&
      bad.kind === 'refused' && file.kind === 'refused' &&
      rel.kind === 'path' && rel.path === '/Users/x/repo/src/a.ts' && /118/.test(rel.note ?? '') &&
      tilde.kind === 'path' && tilde.path === '/Users/x/notes/b.md' &&
      missing.kind === 'refused' && /exist/.test(missing.reason) &&
      abs.kind === 'path' && abs.path === '/Users/x/notes/b.md',
    JSON.stringify({ url, bad, file, rel, tilde, missing, abs }))
}

// M764 — link-open.reveal.1. A path macOS would RUN when opened (an app, a
//      .command, an installer, a file with an execute bit) resolves to a
//      reveal in Finder with a sentence, never to an open; a plain file still opens.
{
  const can = typeof T.resolveLinkOpen === 'function'
  const there = new Set(['/w/Evil.app', '/w/run.command', '/w/setup.pkg', '/w/bin/tool', '/w/notes.md', '/w/Go.webloc'])
  const deps = { home: '/Users/x', exists: (p) => there.has(p), isExecutableFile: (p) => p === '/w/bin/tool' }
  const r = (target) => (can ? T.resolveLinkOpen({ target, cwd: '/w' }, deps) : null)
  const got = ['Evil.app', 'run.command:3', 'setup.pkg', 'bin/tool', 'Go.webloc', 'notes.md'].map(r)
  ok('link-open.reveal.1 an app, a .command (even with a :line), an installer, a link file and an executable are revealed in Finder with a reason; a note still opens',
    can && got.slice(0, 5).every((x) => x.kind === 'reveal' && /program/.test(x.note)) && got[5].kind === 'path' && got[5].path === '/w/notes.md',
    JSON.stringify(got))
}

// M52 — shell-integration.1. Injection is decided by the RESOLVED shell,
//      for a panel whose command was absent (a login shell): zsh gets
//      ZDOTDIR pointed at the integration directory, whose rc files source
//      the user's own (from the ORIGINAL ZDOTDIR, else $HOME) BEFORE the
//      hooks; bash gets --rcfile, and since bash ignores --rcfile in a LOGIN
//      shell a `-l` is dropped and replayed by the rcfile under TC_BASH_LOGIN
//      (it read no hooks at all before M459); an agent command gets nothing and loses
//      nothing. Pure: it returns the env and args to spawn with and the files
//      to write, and PtyManager does the writing.
{
  const can = typeof T.shellIntegrationFor === 'function'
  const dir = '/tmp/ud/shell-integration'
  const zsh = can ? T.shellIntegrationFor({ command: '/bin/zsh', absentCommand: true, args: ['-l'], env: { HOME: '/Users/x', PATH: '/bin' }, dir }) : null
  const zshCustom = can ? T.shellIntegrationFor({ command: '/opt/homebrew/bin/zsh', absentCommand: true, args: [], env: { HOME: '/Users/x', ZDOTDIR: '/Users/x/.config/zsh' }, dir }) : null
  const bash = can ? T.shellIntegrationFor({ command: '/bin/bash', absentCommand: true, args: ['-l'], env: { HOME: '/Users/x' }, dir }) : null
  const bashInteractive = can ? T.shellIntegrationFor({ command: '/bin/bash', absentCommand: true, args: [], env: { HOME: '/Users/x' }, dir }) : null
  const agent = can ? T.shellIntegrationFor({ command: '/opt/homebrew/bin/claude', absentCommand: false, args: ['--resume'], env: { HOME: '/Users/x' }, dir }) : null
  const fish = can ? T.shellIntegrationFor({ command: '/opt/homebrew/bin/fish', absentCommand: true, args: ['-l'], env: { HOME: '/Users/x' }, dir }) : null
  const zrc = zsh && zsh.files.find((f) => f.path === dir + '/zsh/.zshrc')
  const brc = bash && bash.files.find((f) => f.path === dir + '/bash/bashrc')
  const sourcesBeforeHooks = (content, needle) => content.indexOf(needle) >= 0 && content.indexOf(needle) < content.indexOf('133;A')
  ok('shell-integration.1 zsh gets ZDOTDIR and rc files that source the user\'s own before the hooks, bash gets --rcfile (a login bash with its login files replayed, since bash ignores --rcfile with -l), an agent or an unknown shell gets nothing',
    can && zsh.env.ZDOTDIR === dir + '/zsh' && zsh.env.TC_ORIG_ZDOTDIR === '/Users/x' && zsh.args.join(' ') === '-l' &&
      zrc !== undefined && sourcesBeforeHooks(zrc.content, '.zshrc') && /precmd|preexec/.test(zrc.content) && /133;D;%s/.test(zrc.content) &&
      zshCustom.env.TC_ORIG_ZDOTDIR === '/Users/x/.config/zsh' &&
      bash.env.ZDOTDIR === undefined && bash.args.join(' ') === '--rcfile ' + dir + '/bash/bashrc' && bash.env.TC_BASH_LOGIN === '1' &&
      bashInteractive.args.join(' ') === '--rcfile ' + dir + '/bash/bashrc' && bashInteractive.env.TC_BASH_LOGIN === undefined &&
      brc !== undefined && sourcesBeforeHooks(brc.content, '.bashrc') && sourcesBeforeHooks(brc.content, '/etc/profile') && sourcesBeforeHooks(brc.content, '.bash_profile') &&
      /PROMPT_COMMAND/.test(brc.content) && brc.content.indexOf('trap ') > brc.content.indexOf('PS1=') &&
      agent.files.length === 0 && agent.env.ZDOTDIR === undefined && agent.args.join(' ') === '--resume' &&
      fish.files.length === 0 && fish.args.join(' ') === '-l',
    JSON.stringify({ zsh: zsh && { env: zsh.env, args: zsh.args, files: zsh.files.map((f) => f.path) }, bash: bash && { args: bash.args, login: bash.env.TC_BASH_LOGIN, files: bash.files.map((f) => f.path) }, bashInteractive: bashInteractive && bashInteractive.args, agent, fish }))
  // shell-integration.arm.1 — the DEBUG trap marks only a command typed at
  // the prompt. It also fires for the user's own PROMPT_COMMAND entries, and
  // unarmed each one (`history -a`) ran as a phantom C after every prompt
  // that held the terminal "running" and swallowed the real command's C. The
  // last PROMPT_COMMAND entry arms it, the prompt and the first mark disarm it.
  const pc = brc ? (brc.content.match(/^PROMPT_COMMAND=(.*)$/m) || [])[1] || '' : ''
  const dbg = brc ? (brc.content.match(/^__tc_debug\(\) \{(.*)\}$/m) || [])[1] || '' : ''
  ok('shell-integration.arm.1 bash\'s DEBUG trap is armed by the LAST PROMPT_COMMAND entry and marks nothing unarmed, so a user\'s own PROMPT_COMMAND is never a command',
    can && /;__tc_arm"$/.test(pc) && /^"__tc_prompt/.test(pc) &&
      dbg.indexOf('[[ -z "$__tc_armed" ]] && return') >= 0 && dbg.indexOf('[[ -z "$__tc_armed" ]] && return') < dbg.indexOf('133;C') &&
      dbg.indexOf('unset __tc_armed') >= 0 && dbg.indexOf('unset __tc_armed') < dbg.indexOf('133;C') &&
      /__tc_prompt\(\) \{[^\n]*unset __tc_armed/.test(brc.content),
    JSON.stringify({ pc, dbg }))
}

  // shell-integration.2 — a spec with NO args at all (the harnesses' seed
  // panels, and `ptyManager.create({ panelId, cwd })` anywhere) must inject
  // rather than throw. Watched: the unguarded spread of `args` hung
  // verify:panels before its first check, because setup awaits that seed
  // create ahead of the watchdog.
  let noArgs = null
  let noArgsThrew = null
  try {
    noArgs = T.shellIntegrationFor({ command: '/bin/zsh', absentCommand: true, args: undefined, env: { HOME: '/Users/x' }, dir: '/tmp/tc-si' })
  } catch (error) { noArgsThrew = String(error) }
  ok('shell-integration.2 a spec with no args injects without throwing',
    noArgsThrew === null && noArgs !== null && noArgs.shell === 'zsh' && Array.isArray(noArgs.args),
    noArgsThrew ?? JSON.stringify(noArgs && noArgs.args))


// M55 — orphan recovery's pure half. `findOrphans` is fed by list() rows,
// which parseListOutput has already stripped of dead panes (check above), so
// a corpse is never a candidate — by construction, not by a second filter.
{
  const can = typeof T.findOrphans === 'function' && typeof T.orphanPrompt === 'function'
  const sessions = [
    { panelId: 'n1', pid: 11, command: '/bin/zsh', cwd: '/a' },
    { panelId: 'n7', pid: 17, command: 'claude', cwd: '/b' },
    { panelId: 'r3', pid: 13, command: '/bin/zsh', cwd: '/c' }
  ]
  // Known ids drawn from SEVERAL workspaces: the active one holds n1 only,
  // a hidden one holds r3. The defect this pins: a known set built from the
  // active workspace alone would call r3 an orphan and kill a kept session.
  const known = ['n1', 'r3']
  const orphans = can ? T.findOrphans(sessions, known) : null
  ok('orphan.1 findOrphans keeps only the ids no workspace knows, and nothing else',
    can && Array.isArray(orphans) && orphans.length === 1 && orphans[0].panelId === 'n7' && orphans[0].pid === 17 && orphans[0].cwd === '/b',
    can ? JSON.stringify(orphans) : 'findOrphans/orphanPrompt are not exported')
  const many = Array.from({ length: 30 }, (_, i) => ({ panelId: `n${100 + i}`, pid: 1000 + i, command: 'claude', cwd: `/w/${i}` }))
  const prompt = can ? T.orphanPrompt(many) : null
  const one = can ? T.orphanPrompt([sessions[1]]) : null
  ok('orphan.2 the prompt names each session (id, command, cwd) and caps a long list with "+N more"; one session reads in the singular',
    can && /30 sessions/.test(prompt.message) && prompt.detail.includes('n100') && prompt.detail.includes('/w/0') && prompt.detail.includes('claude') &&
      /\+\d+ more/.test(prompt.detail) && !prompt.detail.includes('n129') &&
      /1 session\b/.test(one.message) && one.detail.includes('n7') && !/more/.test(one.detail) &&
      prompt.buttons[0] === 'Restore' && prompt.buttons[1] === 'Discard',
    can ? JSON.stringify({ message: prompt.message, detail: prompt.detail.slice(0, 200), one }) : 'absent')
}

const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
process.exit(failed.length ? 1 : 0)
