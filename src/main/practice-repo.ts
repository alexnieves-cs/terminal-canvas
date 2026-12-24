import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { SKYLINE_NAME_MAX, type PracticePicture, type PracticeResult } from '../shared/practice'

/**
 * M836 (FR4). THE PRACTICE REPOSITORY: a new temporary folder with a README
 * that says it is practice, a shell script with one bug and a test that fails
 * because of it. Plain `sh`, because every Mac has it and not every Mac has
 * node or python; the fix is one more `tr`, small enough for a first task.
 *
 * A NEW folder on every call (`mkdtemp`), never a reused one: a second press
 * must not hand over a folder the first task already changed. With git it is
 * one commit, so the review shows exactly what the agent changed; the author
 * is set on the command line, because a fresh Mac has no git identity and a
 * commit without one fails. Without git (no Command Line Tools) it is still
 * the folder, and the task still works; `git: false` says so.
 *
 * Plain node over a real temp folder: `verify:onboarding practice.1` runs the
 * test, fixes the script and runs it again.
 */

export const PRACTICE_FILES: Record<string, string> = {
  'README.md': [
    '# Practice repository',
    '',
    'Terminal Canvas made this folder for a first task. Nothing in it is real code, and it lives in',
    'a temporary folder that your Mac clears on its own.',
    '',
    'One test fails. Run it with `sh test.sh`. The task is to make it pass.',
    ''
  ].join('\n'),
  'slugify.sh': [
    '#!/bin/sh',
    '# Turns a title into a URL slug: "Hello World" should become "hello-world".',
    'slugify() {',
    "  printf '%s' \"$1\" | tr ' ' '-'",
    '}',
    ''
  ].join('\n'),
  'test.sh': [
    '#!/bin/sh',
    '# The practice test. Run it with: sh test.sh',
    '. ./slugify.sh',
    'got=$(slugify "Hello World")',
    'if [ "$got" = "hello-world" ]; then',
    '  echo "PASS slugify"',
    '  exit 0',
    'fi',
    'echo "FAIL slugify: expected hello-world, got $got"',
    'exit 1',
    ''
  ].join('\n')
}

export function preparePractice(parent: string, git: string | null): PracticeResult {
  let dir: string
  try {
    dir = mkdtempSync(join(parent, 'tc-practice-'))
    for (const [name, text] of Object.entries(PRACTICE_FILES)) writeFileSync(join(dir, name), text, { mode: name.endsWith('.sh') ? 0o755 : 0o644 })
  } catch (e) {
    return { kind: 'refused', reason: `the practice folder could not be made: ${e instanceof Error ? e.message : String(e)}` }
  }
  if (git === null) return { kind: 'ready', dir, git: false }
  try {
    const id = ['-c', 'user.name=Terminal Canvas practice', '-c', 'user.email=practice@terminal-canvas.invalid', '-c', 'commit.gpgsign=false']
    execFileSync(git, ['init', '-q'], { cwd: dir, stdio: 'ignore', timeout: 10_000 })
    execFileSync(git, [...id, 'add', '-A'], { cwd: dir, stdio: 'ignore', timeout: 10_000 })
    execFileSync(git, [...id, 'commit', '-q', '-m', 'Practice repository: one failing test'], { cwd: dir, stdio: 'ignore', timeout: 10_000 })
    return { kind: 'ready', dir, git: true }
  } catch {
    // The files are there; only the history is missing. Still a target.
    return { kind: 'ready', dir, git: false }
  }
}

/**
 * M1290. THE FIRST ROOM'S PROJECT. `sh` and `awk`, which every Mac has, and a
 * Makefile, because that is where the lead looks for a check (`readFolder`) and
 * whoever has git from the Command Line Tools has make with it.
 */
export const SKYLINE_FILES: Record<string, string> = {
  'README.md': [
    '# Skyline',
    '',
    'Draws a name as a city at dusk. Every letter is a building: A is the shortest and Z is the tallest.',
    'A space is a gap between two blocks.',
    '',
    '    sh skyline.sh "Ada Lovelace" > ada.svg',
    '',
    'Open the file in a browser to see it. `make test` runs the tests.',
    '',
    'Terminal Canvas made this small project for a first change. It is yours to play with.',
    ''
  ].join('\n'),
  'skyline.sh': [
    '#!/bin/sh',
    '# Draws a name as a city at dusk, as an SVG. One building for each letter.',
    '#   sh skyline.sh "Ada Lovelace" > ada.svg',
    'NAME=${1:-Hello} awk \'',
    'BEGIN {',
    '  name = ENVIRON["NAME"]',
    '  letters = "abcdefghijklmnopqrstuvwxyz"',
    '  wide = 46; high = 360; ground = 300',
    '  city = length(name) * wide',
    '  width = city + 80; if (width < 640) width = 640',
    '',
    '  printf "<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 %d %d\\">\\n", width, high',
    '  print "<defs><linearGradient id=\\"dusk\\" x2=\\"0\\" y2=\\"1\\"><stop stop-color=\\"#1b2350\\"/><stop offset=\\"0.6\\" stop-color=\\"#7a4a8c\\"/><stop offset=\\"1\\" stop-color=\\"#f2a07b\\"/></linearGradient></defs>"',
    '  printf "<rect width=\\"%d\\" height=\\"%d\\" fill=\\"url(#dusk)\\"/>\\n", width, high',
    '',
    '  x = (width - city) / 2',
    '  for (i = 1; i <= length(name); i++) {',
    '    letter = tolower(substr(name, i, 1))',
    '    if (letter != " ") {',
    '      # 1 for a, 26 for z, 0 for anything else.',
    '      place = index(letters, letter)',
    '      tall = 60 + place * 7',
    '      printf "<rect class=\\"building\\" x=\\"%d\\" y=\\"%d\\" width=\\"%d\\" height=\\"%d\\" rx=\\"2\\" fill=\\"#%s\\"/>\\n", x + 2, ground - tall, wide - 4, tall, place % 2 ? "171b33" : "20264a"',
    '      for (y = ground - tall + 12; y < ground - 16; y += 20)',
    '        printf "<path class=\\"windows\\" d=\\"M%d %dh8v10h-8zm15 0h8v10h-8z\\" fill=\\"#39427a\\"/>\\n", x + 11, y',
    '    }',
    '    x += wide',
    '  }',
    '',
    '  printf "<rect y=\\"%d\\" width=\\"%d\\" height=\\"%d\\" fill=\\"#10142b\\"/>\\n", ground, width, high - ground',
    '  print "</svg>"',
    '}\'',
    ''
  ].join('\n'),
  'test.sh': [
    '#!/bin/sh',
    '# Run with: make test',
    'failed=0',
    'is() { # what it is, what came, what should have come',
    '  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: got $2, expected $3"; failed=1; fi',
    '}',
    'buildings() { sh skyline.sh "$1" | grep -c \'class="building"\'; }',
    '',
    'is "a building for every letter" "$(buildings Hello)" 5',
    'is "a space is a gap" "$(buildings "Ada L")" 4',
    'is "a drawing begins as an SVG" "$(sh skyline.sh Hello | head -n 1 | cut -c 1-4)" "<svg"',
    'is "a drawing is finished" "$(sh skyline.sh Hello | tail -n 1)" "</svg>"',
    'exit $failed',
    ''
  ].join('\n'),
  Makefile: 'test:\n\t@sh test.sh\n\n.PHONY: test\n',
  // A machine set to write Windows line endings writes them into every agent's copy, and `sh` cannot read those.
  '.gitattributes': '* text eol=lf\n'
}

const GIT_MS = 10_000

/**
 * A new project on every press, in a folder of its own called `skyline`: the
 * folder's name is what the room says the work is in. Without git there is no
 * room, because each agent works in a copy that git makes, so here that is a refusal.
 */
export function prepareSkyline(parent: string, git: string | null, env: Readonly<Record<string, string>> = {}): PracticeResult {
  if (git === null) return { kind: 'refused', reason: 'git was not found on this computer' }
  let dir: string
  try {
    mkdirSync(parent, { recursive: true })
    dir = join(mkdtempSync(join(parent, 'first-')), 'skyline')
    mkdirSync(dir)
    for (const [name, text] of Object.entries(SKYLINE_FILES)) writeFileSync(join(dir, name), text, { mode: name.endsWith('.sh') ? 0o755 : 0o644 })
  } catch (e) {
    return { kind: 'refused', reason: `the practice project could not be made: ${e instanceof Error ? e.message : String(e)}` }
  }
  // An app started from inside another repository's hook has GIT_DIR and its kind set, and all of this would land there.
  const around = Object.fromEntries(Object.entries({ ...process.env, ...env }).filter(([k]) => !/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/.test(k)))
  // No hook of the person's: they would judge a project they never made.
  const run = (...args: string[]): string => execFileSync(git, ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: GIT_MS, env: around })
  try {
    // Nor one that came with a template.
    run('init', '-q', '--template=')
    // By name, because `init -b` is newer than some gits.
    run('symbolic-ref', 'HEAD', 'refs/heads/main')
    // A fresh Mac has no name for commits, and then no agent here could make one and nothing could be accepted.
    for (const [key, value] of [['user.name', 'Terminal Canvas practice'], ['user.email', 'practice@terminal-canvas.invalid']] as const) {
      let known = ''
      try { known = run('config', key).trim() } catch { /* not set at all */ }
      if (known === '') run('config', key, value)
    }
    // Forced: a person may ignore `*.sh` everywhere, and this project is mostly that.
    run('add', '-A', '-f')
    run('-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '-m', 'A name, drawn as a skyline')
    return { kind: 'ready', dir, git: true }
  } catch (e) {
    try { rmSync(dirname(dir), { recursive: true, force: true }) } catch { /* what is left is a few small files */ }
    const said = String((e as { stderr?: unknown }).stderr ?? '').trim()
    // A Mac without Apple's developer tools has a `git` that only opens the window that installs them.
    if (/requesting install|install requested/i.test(said)) return { kind: 'refused', reason: 'git is not on this Mac yet. Your Mac has opened a window that installs it. Press Install there, and try again when it is done' }
    // And one that lost them, usually in an update, says so and opens nothing.
    if (/xcode-select|xcrun|developer tools/i.test(said)) return { kind: 'refused', reason: 'git on this Mac has lost the tools it needs. Run xcode-select --install in Terminal, press Install, and try again when it is done' }
    return { kind: 'refused', reason: `git could not make the project${said === '' ? '' : `: ${said.split('\n').pop()}`}` }
  }
}

const PICTURE_MS = 5_000
const PICTURE_MAX = 512 * 1024

/**
 * What the project draws now. Its script has been changed by agents, and its own
 * check runs it too; this runs it only in a folder this file made, on a press,
 * with a time and a size it may not pass. The window shows the answer as a
 * picture (`<img>`), where nothing in it can run.
 */
export function practicePicture(parent: string, dir: string, name: string, env: Readonly<Record<string, string>> = {}): Promise<PracticePicture> {
  const refused = (reason: string): PracticePicture => ({ kind: 'refused', reason })
  let real: string
  try {
    real = realpathSync(dir)
    if (!real.startsWith(realpathSync(parent) + sep)) return Promise.resolve(refused('that is not a practice project'))
  } catch { return Promise.resolve(refused('the practice project is not there any more')) }
  // A NUL cannot be an argument at all, and the script reads one line.
  const word = [...name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()].slice(0, SKYLINE_NAME_MAX).join('')
  return new Promise((done) => {
    // Its own group, so that a script that never ends is stopped with whatever it started. It is given
    // where programs are and nothing else: what the login shell holds (keys, tokens) is not a drawing's business.
    const start = () => spawn('/bin/sh', ['skyline.sh', word], { cwd: real, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: env.PATH ?? process.env.PATH ?? '/usr/bin:/bin', LANG: 'en_US.UTF-8' } })
    let child: ReturnType<typeof start>
    try { child = start() } catch (e) { done(refused(`the script could not be started: ${e instanceof Error ? e.message : String(e)}`)); return }
    // With no files left to open there is a child with nothing to read from, and its reason comes as an event.
    if (!child.stdout || !child.stderr) { child.on('error', () => undefined); done(refused('the script could not be started: this computer has too many files open')); return }
    const out: Buffer[] = []
    let size = 0
    let err = ''
    let answered = false
    const kill = (): void => { try { if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL') } catch { /* it had ended */ } }
    // Quitting the app inside those seconds would leave the clock behind and the script running.
    process.once('exit', kill)
    const end = (answer: PracticePicture): void => {
      if (answered) return
      answered = true
      clearTimeout(clock)
      process.off('exit', kill)
      kill()
      child.stdout.destroy(); child.stderr.destroy()
      done(answer)
    }
    const clock = setTimeout(() => end(refused('the script did not finish')), PICTURE_MS)
    child.stdout.on('data', (part: Buffer) => { size += part.length; if (size > PICTURE_MAX) end(refused('the picture is too big to show')); else out.push(part) })
    child.stderr.on('data', (part: Buffer) => { err = (err + part.toString('utf8')).slice(-2000) })
    child.on('error', (e) => end(refused(`the script could not be started: ${e.message}`)))
    child.on('close', (code, signal) => {
      const svg = Buffer.concat(out).toString('utf8').trim()
      if (code !== 0) end(refused(`the script failed: ${err.trim().split('\n').pop() || (signal === null ? `it ended with ${code}` : 'it was stopped')}`))
      // Each comment ends at its FIRST `-->`. A pattern that may try the later ones too doubles its work with every comment, in main.
      else if (!/^(?:<\?[^>]*>|<!--(?:(?!-->)[\s\S])*-->|<!DOCTYPE[^>]*>|\s)*<svg[\s>]/i.test(svg)) end(refused('the script did not draw a picture'))
      else end({ kind: 'picture', svg })
    })
  })
}
