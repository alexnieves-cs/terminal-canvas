/* Run with: node scripts/verify-tc-path.cjs
   M852 (WF1). `tc` on the PATH in one click, and `tc .` opens the current
   folder as a task. The plan (which profile, which line, already there or
   not) and the dialog's words are pure (src/shared/tc-path.ts); the write is
   run for real against a throwaway home, and then a NEW login shell is asked
   where `tc` is and runs it: the plan's done-when is "a new shell runs
   tc status after one button". The menu wiring is read as text. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, chmodSync, readdirSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { spawnSync } = require('node:child_process')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const read = (p) => { try { return readFileSync(join(ROOT, p), 'utf8') } catch { return '' } }
const build = (entry, out) => { buildSync({ entryPoints: [join(ROOT, entry)], outfile: join(ROOT, 'out/verify', out), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', external: ['electron'] }); return require(join(ROOT, 'out/verify', out)) }
let m = null
let w = null
let cli = null
let loadError = null
try {
  if (!existsSync(join(ROOT, 'src/shared/tc-path.ts'))) throw new Error('src/shared/tc-path.ts does not exist')
  m = build('src/shared/tc-path.ts', 'tc-path.cjs')
  w = build('src/main/tc-path-install.ts', 'tc-path-install.cjs')
} catch (e) { loadError = e.message }
try { cli = build('src/cli/tc.ts', 'tc-path-cli.cjs') } catch (e) { loadError = loadError ?? e.message }
const check = (id, test) => {
  try {
    if (m === null) { ok(id, false, loadError ?? 'not loaded'); return }
    const r = test()
    ok(id, r.pass, JSON.stringify(r.detail))
  } catch (e) { ok(id, false, e.message) }
}
const HOME = '/Users/ana'
const BIN = `${HOME}/Library/Application Support/Terminal Canvas/bin`

check('tc-path.profile.1 each shell gets the profile a new terminal window reads: zsh ~/.zshrc, bash ~/.bash_profile, fish its config.fish, anything else ~/.profile', () => {
  const got = ['/bin/zsh', '/usr/local/bin/bash', '/opt/homebrew/bin/fish', '/bin/tcsh', undefined].map((s) => m.tcPathPlan({ home: HOME, shell: s, binDir: BIN, profileText: '' }).file)
  const want = ['~/.zshrc', '~/.bash_profile', '~/.config/fish/config.fish', '~/.profile', '~/.profile'].map((p) => p.replace('~', HOME))
  return { pass: JSON.stringify(got) === JSON.stringify(want), detail: got }
})
check('tc-path.line.1 the line puts the bin folder FIRST on the PATH, quoted for a path with spaces, and fish gets its own syntax', () => {
  const zsh = m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: BIN, profileText: '' })
  const fish = m.tcPathPlan({ home: HOME, shell: '/opt/homebrew/bin/fish', binDir: BIN, profileText: '' })
  const pass = zsh.kind === 'add' && zsh.line === `export PATH="${BIN}:$PATH"` && fish.kind === 'add' && fish.line === `set -gx PATH "${BIN}" $PATH` &&
    zsh.text.includes(m.TC_PATH_MARK) && zsh.text.endsWith(`${zsh.line}\n`)
  return { pass, detail: { zsh, fish } }
})
check('tc-path.present.1 a profile that already names the bin folder is left alone; a folder name with a quote or a newline is refused, never half-quoted', () => {
  const present = m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: BIN, profileText: `# mine\nexport PATH="${BIN}:$PATH"\n` })
  const odd = m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: '/tmp/a"b/bin', profileText: '' })
  const nl = m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: '/tmp/a\nb/bin', profileText: '' })
  const rel = m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: 'bin', profileText: '' })
  return { pass: present.kind === 'present' && odd.kind === 'refused' && nl.kind === 'refused' && rel.kind === 'refused', detail: { present: present.kind, odd: odd.kind, nl: nl.kind, rel: rel.kind } }
})
check('tc-path.dialog.1 the button says exactly what it writes and where: the profile by path, the line itself, the folder; Cancel is the default', () => {
  const plan = m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: BIN, profileText: '' })
  const d = m.tcPathDialog(plan, HOME)
  const text = d.message + '\n' + d.detail
  const pass = d.buttons[0] === 'Cancel' && d.defaultId === 0 && d.cancelId === 0 && d.buttons[1] === 'Add to ~/.zshrc' &&
    d.detail.includes(plan.line) && d.detail.includes('~/.zshrc') && /nothing else/i.test(d.detail) && /tc status/.test(d.detail) && !/[—–]/.test(text)
  const present = m.tcPathDialog(m.tcPathPlan({ home: HOME, shell: '/bin/zsh', binDir: BIN, profileText: BIN }), HOME)
  return { pass: pass && present.buttons.length === 1, detail: { d, present } }
})

// For real: a throwaway home, the install, and a NEW login shell that finds tc.
{
  let pass = false
  let detail = ''
  try {
    if (w === null) throw new Error(loadError ?? 'not loaded')
    const home = mkdtempSync(join(tmpdir(), 'tc-path-'))
    const bin = join(home, 'Library/Application Support/Terminal Canvas/bin')
    mkdirSync(bin, { recursive: true })
    writeFileSync(join(bin, 'tc'), '#!/bin/sh\necho "tc says $1"\n')
    chmodSync(join(bin, 'tc'), 0o755)
    writeFileSync(join(home, '.bash_profile'), '# mine\nexport KEEP=1\n')
    const first = w.installTcOnPath({ home, shell: '/bin/bash', binDir: bin })
    const second = w.installTcOnPath({ home, shell: '/bin/bash', binDir: bin })
    const profile = readFileSync(join(home, '.bash_profile'), 'utf8')
    const files = readdirSync(home).sort()
    const run = spawnSync('bash', ['-l', '-c', 'tc status'], { env: { HOME: home, PATH: '/usr/bin:/bin', TERM: 'dumb' }, encoding: 'utf8' })
    const fish = w.installTcOnPath({ home, shell: '/usr/bin/fish', binDir: bin })
    const fishFile = readFileSync(join(home, '.config/fish/config.fish'), 'utf8')
    pass = first.kind === 'added' && second.kind === 'present' && profile.startsWith('# mine\nexport KEEP=1\n') && profile.split(bin).length === 2 &&
      JSON.stringify(files) === JSON.stringify(['.bash_profile', 'Library']) && run.stdout.trim() === 'tc says status' && fish.kind === 'added' && fishFile.includes(`set -gx PATH "${bin}" $PATH`)
    detail = JSON.stringify({ first: first.kind, second: second.kind, files, out: run.stdout.trim(), err: run.stderr.trim().slice(0, 200), fish: fish.kind })
  } catch (e) { detail = e.message }
  ok('tc-path.install.1 one install appends to the profile only (a second is a no-op), and a new login shell then runs tc status', pass, detail)
}

{
  const env = { PWD: '/Users/ana/code/shop' }
  const r = cli === null ? null : cli.buildRequest(['.'], env)
  const panel = cli === null ? null : cli.buildRequest(['.'], { PWD: '/x', TC_PANEL_CWD: '/Users/ana/code/api' })
  const extra = cli === null ? null : cli.buildRequest(['.', 'x'], env)
  const nowhere = cli === null ? null : cli.buildRequest(['.'], {})
  const pass = r !== null && r.kind === 'ok' && JSON.stringify(JSON.parse(r.line)) === JSON.stringify({ verb: 'task', title: 'shop', cwd: '/Users/ana/code/shop' }) &&
    panel.kind === 'ok' && JSON.parse(panel.line).cwd === '/Users/ana/code/api' && extra.kind === 'usage' && nowhere.kind === 'usage' && /tc \. /.test(String(cli.USAGE))
  ok('tc-path.dot.1 `tc .` proposes a task for the folder it is run in (the panel\'s folder first), named after it; Start work opens and a person presses Start', pass, JSON.stringify({ r, panel, extra, nowhere }))
}

{
  const menu = read('src/main/menu.ts')
  const actions = read('src/main/bootstrap/menu-actions.ts')
  ok('tc-path.wire.1 the app menu has the one button; main shows the dialog and writes only after a yes',
    /label: 'Put tc on the PATH…'[\s\S]{0,120}options\.onTcOnPath\(\)/.test(menu) &&
      /confirmTcOnPath = async[\s\S]{0,900}tcPathDialog\(plan, home\)[\s\S]{0,400}response !== 1\) return[\s\S]{0,300}installTcOnPath\(/.test(actions), '')
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
