/* Run with: node scripts/verify-one-first-practice.cjs
   M1290. The project the first room works on: made by main, in a folder of its
   own, with real git and its real script. Nothing here is a fixture. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const load = (from, name) => {
  const out = join(ROOT, 'out/verify', `one-first-${name}.cjs`)
  buildSync({ entryPoints: [join(ROOT, from)], outfile: out, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' })
  return require(out)
}
const git = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()

// A killed process may stay a zombie where nobody reaps it (a container's first process): that is not running.
const alive = (pid) => {
  try { process.kill(pid, 0); return !/^\d+ \(.*\) Z/.test(fs.existsSync(`/proc/${pid}/stat`) ? fs.readFileSync(`/proc/${pid}/stat`, 'utf8') : '') } catch { return false }
}

;(async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'tc-verify-first-'))
  try {
    const { prepareSkyline, practicePicture, preparePractice } = load('src/main/practice-repo.ts', 'repo')
    const { SKYLINE, SKYLINE_NAME_MAX } = load('src/shared/practice.ts', 'words')
    // A Mac nobody has set git up on, with somebody else's hooks in its template.
    const home = join(tmp, 'home'); fs.mkdirSync(join(home, 'hooks'), { recursive: true })
    fs.writeFileSync(join(home, 'hooks', 'prepare-commit-msg'), `#!/bin/sh\ntouch "${home}/a-hook-ran"\n`, { mode: 0o755 })
    fs.writeFileSync(join(home, '.gitconfig'), `[core]\n\thooksPath = ${home}/hooks\n\tautocrlf = true\n\texcludesFile = ${home}/ignored\n[init]\n\tdefaultBranch = trunk\n[user]\n\tname =\n`)
    fs.writeFileSync(join(home, 'ignored'), '*.sh\nMakefile\n')
    const env = { HOME: home, XDG_CONFIG_HOME: join(home, 'none'), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, '.gitconfig') }
    const parent = join(tmp, 'with a space', 'practice')
    // As if the app had been started from a hook of another repository.
    const other = join(tmp, 'other'); fs.mkdirSync(other); execFileSync(git, ['init', '-q'], { cwd: other })
    const one = prepareSkyline(parent, git, { ...env, GIT_DIR: join(other, '.git'), GIT_INDEX_FILE: join(other, 'index') })
    const two = prepareSkyline(parent, git, env)
    const said = (dir, ...args) => execFileSync(git, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } }).trim()
    ok('first-practice.1 a press makes a new project in a folder called skyline: one commit on main, nothing left over, and no hook of the person\'s runs',
      one.kind === 'ready' && two.kind === 'ready' && one.dir !== two.dir && one.dir.endsWith('/skyline') && one.dir.startsWith(parent) &&
        said(one.dir, 'rev-list', '--count', 'HEAD') === '1' && said(one.dir, 'rev-parse', '--abbrev-ref', 'HEAD') === 'main' &&
        said(one.dir, 'status', '--porcelain') === '' && !fs.existsSync(join(home, 'a-hook-ran')), JSON.stringify([one, two]))
    const lane = join(tmp, 'a lane'); said(one.dir, 'worktree', 'add', '-q', lane, '-b', 'lane')
    let inLane = ''
    try { inLane = execFileSync('make', ['test'], { cwd: lane, encoding: 'utf8' }) } catch (e) { inLane = `FAILED ${e.stdout} ${e.stderr}` }
    said(one.dir, 'worktree', 'remove', '--force', lane); said(one.dir, 'branch', '-D', 'lane')
    ok('first-practice.14 the repository the app was started from is left alone, and an agent\'s copy holds every file and passes its tests, on a machine that ignores scripts and writes Windows line endings',
      !fs.existsSync(join(other, 'index')) && execFileSync(git, ['rev-list', '--all', '--count'], { cwd: other, encoding: 'utf8' }).trim() === '0' && (inLane.match(/^ok /gm) ?? []).length === 4, inLane)

    fs.rmSync(join(home, 'hooks'), { recursive: true })
    fs.writeFileSync(join(one.dir, 'note'), 'x')
    said(one.dir, 'add', 'note'); said(one.dir, 'commit', '-qm', 'an agent commits')
    fs.writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = Sam\n\temail = sam@example.com\n')
    const known = prepareSkyline(parent, git, env)
    ok('first-practice.2 with no name set for git the project has one of its own, so an agent there can commit; a name the person has set is used and left alone',
      said(one.dir, 'log', '-1', '--format=%an') === 'Terminal Canvas practice' && said(known.dir, 'log', '-1', '--format=%an') === 'Sam' &&
        !/\[user\]/.test(fs.readFileSync(join(known.dir, '.git', 'config'), 'utf8')))

    const none = prepareSkyline(parent, null, env)
    fs.writeFileSync(join(tmp, 'a-file'), '')
    const nowhere = prepareSkyline(join(tmp, 'a-file'), git, env)
    ok('first-practice.3 no git, or nowhere to put it, is a refusal in words', none.kind === 'refused' && /git/.test(none.reason) && nowhere.kind === 'refused' && nowhere.reason.length > 20, JSON.stringify([none, nowhere]))

    const { detectSetup } = load('src/shared/repo-setup.ts', 'setup')
    const detected = detectSetup(one.dir, fs.readdirSync(one.dir))
    let tests = ''
    try { tests = execFileSync('make', ['test'], { cwd: known.dir, encoding: 'utf8' }) } catch (e) { tests = `FAILED ${e.stdout} ${e.message}` }
    ok('first-practice.4 its own tests pass as it is made, by the check the lead reads from its Makefile',
      SKYLINE.check === 'make test' && !/FAIL/.test(tests) && (tests.match(/^ok /gm) ?? []).length >= 4 && detected.checks.some((c) => (c.command ?? c) === SKYLINE.check), JSON.stringify({ tests, checks: detected.checks }))

    const drawn = await practicePicture(parent, known.dir, 'Ada Lovelace', env)
    ok('first-practice.5 it draws a building for every letter, and the first goal is not done yet: no name is written anywhere',
      drawn.kind === 'picture' && (drawn.svg.match(/class="building"/g) ?? []).length === 11 && !/<text/.test(drawn.svg) && SKYLINE.goal === 'Write the name under the skyline', JSON.stringify(drawn).slice(0, 300))

    // Git 2.47 and later tidies up by itself after a commit, while this copies the folder.
    const still = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'maintenance.auto', GIT_CONFIG_VALUE_0: 'false', GIT_CONFIG_KEY_1: 'gc.auto', GIT_CONFIG_VALUE_1: '0' }
    Object.assign(process.env, still); const outside = preparePractice(tmp, git); for (const k of Object.keys(still)) delete process.env[k]
    fs.writeFileSync(join(outside.dir, 'skyline.sh'), 'echo "<svg>outside</svg>"')
    const beside = `${parent}-beside`; fs.cpSync(outside.dir, beside, { recursive: true })
    fs.symlinkSync(outside.dir, join(parent, 'a-way-out'))
    const [away, near, link, gone] = await Promise.all([outside.dir, beside, join(parent, 'a-way-out'), join(parent, 'not-there')].map((d) => practicePicture(parent, d, 'x', env)))
    ok('first-practice.6 only a project made here is ever run: another folder, a link out of the practice folder and a missing one are refused',
      [away, near, link].every((r) => r.kind === 'refused' && /not a practice project/.test(r.reason)) && gone.kind === 'refused', JSON.stringify([away, near, link, gone]))

    const script = join(known.dir, 'skyline.sh')
    const swap = async (text, name = 'x', more = {}) => { fs.writeFileSync(script, text); return practicePicture(parent, known.dir, name, { ...env, ...more }) }
    const hostile = await swap('printf "<svg>%s|%s</svg>" "$1" "$SECRET"', `$(touch ${tmp}/ran) "; a\nb ${'z'.repeat(200)}`, { SECRET: 'sk-hidden' })
    const failed = await swap('echo "no such letter" >&2; exit 3')
    const page = await swap('echo "<html><script>1</script></html>"')
    const headed = await swap('echo "<?xml version=\\"1.0\\"?><!-- a city --><svg></svg>"')
    const from = Date.now()
    const comments = await swap("i=0; while [ $i -lt 400 ]; do printf '<!-- c -->'; i=$((i+1)); done; echo '<html>'")
    ok('first-practice.15 four hundred comments before something that is no picture are read at once: main never waits on a pattern', comments.kind === 'refused' && Date.now() - from < 2000, `${Date.now() - from} ms`)
    const huge = await swap('printf "<svg>"; while :; do echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa; done')
    ok('first-practice.7 a name is one short argument and never a command, and the script is not given what the login shell holds',
      hostile.kind === 'picture' && !fs.existsSync(join(tmp, 'ran')) && hostile.svg.includes('$(touch') && !hostile.svg.includes('sk-hidden') && hostile.svg.split('|')[0].length <= SKYLINE_NAME_MAX + 5, JSON.stringify(hostile))
    ok('first-practice.8 a script that fails, draws something else or never stops printing is said in words',
      failed.kind === 'refused' && /no such letter/.test(failed.reason) && page.kind === 'refused' && headed.kind === 'picture' && huge.kind === 'refused' && /too big/.test(huge.reason), JSON.stringify([failed, page, huge]))

    const inside = await practicePicture(parent, join(known.dir, 'Makefile'), 'x', env)
    const broken = join(tmp, 'broken-git')
    fs.writeFileSync(broken, '#!/bin/sh\necho "xcode-select: note: No developer tools were found, requesting install." >&2\nexit 1\n', { mode: 0o755 })
    const before = fs.readdirSync(parent).length
    const noTools = prepareSkyline(parent, broken, env)
    fs.writeFileSync(broken, '#!/bin/sh\necho "xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools)" >&2\nexit 1\n')
    const lostTools = prepareSkyline(parent, broken, env)
    ok('first-practice.10 a path that is no folder is an answer and not a throw; a Mac without the developer tools is told what to press, one that lost them what to run, and the half-made folder is taken away',
      inside.kind === 'refused' && noTools.kind === 'refused' && /Press Install/.test(noTools.reason) && /xcode-select --install/.test(lostTools.reason) && !/has opened/.test(lostTools.reason) && fs.readdirSync(parent).length === before, JSON.stringify([inside, noTools]))

    const quit = join(tmp, 'quit')
    fs.writeFileSync(script, `sleep 60 & echo $! > "${quit}"; wait`)
    require('node:child_process').spawnSync(process.execPath, ['-e', `const p = require(${JSON.stringify(join(ROOT, 'out/verify/one-first-repo.cjs'))}); p.practicePicture(${JSON.stringify(parent)}, ${JSON.stringify(known.dir)}, 'x', process.env); const t = setInterval(() => { if (require('fs').existsSync(${JSON.stringify(quit)})) setTimeout(() => process.exit(0), 100) }, 20)`])
    await new Promise((r) => setTimeout(r, 200))
    ok('first-practice.11 quitting the app stops a script that is still drawing', !alive(Number(fs.readFileSync(quit, 'utf8'))))

    const { withInstallFolder, adoptEnv } = load('src/main/shell-env.ts', 'shell-env')
    const bin = join(home, '.local/bin')
    const plain = withInstallFolder({ HOME: home, PATH: '/usr/bin' })
    fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(join(bin, 'claude'), '#!/bin/sh\n', { mode: 0o755 })
    const added = withInstallFolder({ HOME: home, PATH: '/usr/bin' })
    const had = withInstallFolder({ HOME: home, PATH: `${bin}/:/usr/bin` })
    ok('first-practice.12 Claude Code where its own installer puts it is found though PATH does not name the folder, after everything PATH does name',
      plain.PATH === '/usr/bin' && added.PATH === `/usr/bin:${bin}` && had.PATH === `${bin}/:/usr/bin`, JSON.stringify([plain, added, had]))
    const held = { PATH: '/usr/bin', KEEP: '1' }, state = { loginEnv: held, claudePath: null }
    adoptEnv(state, added)
    const wired = fs.readFileSync(join(ROOT, 'src/main/bootstrap/panel-handlers.ts'), 'utf8'), runtime = fs.readFileSync(join(ROOT, 'src/main/bootstrap/agent-runtime.ts'), 'utf8')
    ok('first-practice.13 Claude Code installed while the app is open can be started: Check again refreshes the variables everybody holds, and the path is read when it is used',
      state.claudePath === join(bin, 'claude') && held.PATH === added.PATH && held.KEEP === '1' && /if \(again && shellProbeOutcome\(\)\.ok\) adoptEnv\(state, env2\)/.test(wired) && /get command\(\) \{ return state\.claudePath/.test(runtime), JSON.stringify(state))

    const pidFile = join(tmp, 'pid')
    const at = Date.now()
    const stuck = await swap(`sleep 60 & echo $! > "${pidFile}"; wait`)
    const pid = Number(fs.readFileSync(pidFile, 'utf8'))
    await new Promise((r) => setTimeout(r, 200))
    const running = alive(pid)
    ok('first-practice.9 a script that never ends is stopped in seconds, with whatever it started',
      stuck.kind === 'refused' && /did not finish/.test(stuck.reason) && Date.now() - at < 9000 && !running, JSON.stringify({ stuck, running }))
  } catch (error) { ok('first-practice.0 the check itself ran', false, error.stack) } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})()
