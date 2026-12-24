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

;(async () => {
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'tc-verify-first-'))
  try {
    const { prepareSkyline, practicePicture, preparePractice } = load('src/main/practice-repo.ts', 'repo')
    const { SKYLINE, SKYLINE_NAME_MAX } = load('src/shared/practice.ts', 'words')
    // A Mac nobody has set git up on, with somebody else's hooks in its template.
    const home = join(tmp, 'home'); fs.mkdirSync(join(home, 'hooks'), { recursive: true })
    fs.writeFileSync(join(home, 'hooks', 'prepare-commit-msg'), `#!/bin/sh\ntouch "${home}/a-hook-ran"\n`, { mode: 0o755 })
    fs.writeFileSync(join(home, '.gitconfig'), `[core]\n\thooksPath = ${home}/hooks\n[init]\n\tdefaultBranch = trunk\n`)
    const env = { HOME: home, XDG_CONFIG_HOME: join(home, 'none'), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, '.gitconfig') }
    const parent = join(tmp, 'with a space', 'practice')
    const one = prepareSkyline(parent, git, env)
    const two = prepareSkyline(parent, git, env)
    const said = (dir, ...args) => execFileSync(git, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env } }).trim()
    ok('first-practice.1 a press makes a new project in a folder called skyline: one commit on main, nothing left over, and no hook of the person\'s runs',
      one.kind === 'ready' && two.kind === 'ready' && one.dir !== two.dir && one.dir.endsWith('/skyline') && one.dir.startsWith(parent) &&
        said(one.dir, 'rev-list', '--count', 'HEAD') === '1' && said(one.dir, 'rev-parse', '--abbrev-ref', 'HEAD') === 'main' &&
        said(one.dir, 'status', '--porcelain') === '' && !fs.existsSync(join(home, 'a-hook-ran')), JSON.stringify([one, two]))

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

    const outside = preparePractice(tmp, git)
    fs.symlinkSync(outside.dir, join(parent, 'a-way-out'))
    const [away, link, gone] = await Promise.all([outside.dir, join(parent, 'a-way-out'), join(parent, 'not-there')].map((d) => practicePicture(parent, d, 'x', env)))
    ok('first-practice.6 only a project made here is ever run: another folder, a link out of the practice folder and a missing one are refused',
      [away, link, gone].every((r) => r.kind === 'refused'), JSON.stringify([away, link, gone]))

    const script = join(known.dir, 'skyline.sh')
    const swap = async (text, name = 'x', more = {}) => { fs.writeFileSync(script, text); return practicePicture(parent, known.dir, name, { ...env, ...more }) }
    const hostile = await swap('printf "<svg>%s|%s</svg>" "$1" "$SECRET"', `$(touch ${tmp}/ran) "; a\nb ${'z'.repeat(200)}`, { SECRET: 'sk-hidden' })
    const failed = await swap('echo "no such letter" >&2; exit 3')
    const page = await swap('echo "<html><script>1</script></html>"')
    const huge = await swap('printf "<svg>"; while :; do echo aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa; done')
    ok('first-practice.7 a name is one short argument and never a command, and the script is not given what the login shell holds',
      hostile.kind === 'picture' && !fs.existsSync(join(tmp, 'ran')) && hostile.svg.includes('$(touch') && !hostile.svg.includes('sk-hidden') && hostile.svg.split('|')[0].length <= SKYLINE_NAME_MAX + 5, JSON.stringify(hostile))
    ok('first-practice.8 a script that fails, draws something else or never stops printing is said in words',
      failed.kind === 'refused' && /no such letter/.test(failed.reason) && page.kind === 'refused' && huge.kind === 'refused' && /too big/.test(huge.reason), JSON.stringify([failed, page, huge]))

    const pidFile = join(tmp, 'pid')
    const at = Date.now()
    const stuck = await swap(`sleep 60 & echo $! > "${pidFile}"; wait`)
    const pid = Number(fs.readFileSync(pidFile, 'utf8'))
    await new Promise((r) => setTimeout(r, 200))
    // A killed process may stay a zombie where nobody reaps it (a container's first process): that is not running.
    let running = false
    try { process.kill(pid, 0); running = !/^\d+ \(.*\) Z/.test(fs.existsSync(`/proc/${pid}/stat`) ? fs.readFileSync(`/proc/${pid}/stat`, 'utf8') : '') } catch { /* gone */ }
    ok('first-practice.9 a script that never ends is stopped in seconds, with whatever it started',
      stuck.kind === 'refused' && /did not finish/.test(stuck.reason) && Date.now() - at < 9000 && !running, JSON.stringify({ stuck, running }))
  } catch (error) { ok('first-practice.0 the check itself ran', false, error.stack) } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})()
