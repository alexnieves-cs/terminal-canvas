import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PracticeResult } from '../shared/practice'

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
