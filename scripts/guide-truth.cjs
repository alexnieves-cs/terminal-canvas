/* M817 (GD7). THE GUIDE NAMES ONLY WHAT EXISTS. The user guide names
   shortcuts, settings, palette rows and the app's own sentences, and each of
   those is a string in the code that can be renamed without the guide hearing
   about it. A renamed setting leaves a page telling people to turn on a switch
   that is not there, with nothing red anywhere. This reads every page in
   docs/guide/ and asks the code for each name, as TEXT, so it needs no build:

   - a ⌘ chord in backticks is a chord in src/shared/shortcuts.ts;
   - a dotted setting key in backticks (`agents.budgetUsd`) is a key in
     src/shared/settings-schema.ts;
   - a bold name ending in an ellipsis (**Environment…**) is a string in
     src/, where every palette row and button is titled (the first-run card's
     own words live in src/shared/onboarding.ts);
   - a troubleshooting heading in quotes is a sentence in src/, with `…` standing
     for the part the app fills in (a name, a path).

   `findings()` answers the misses; verify:meta guide.truth.1 is red on any,
   and its count clause keeps the check from passing by reading nothing.

     node scripts/guide-truth.cjs   print what was checked and what is missing */
'use strict'
const { readFileSync, readdirSync, statSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..')
const GUIDE = join(ROOT, 'docs', 'guide')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (/\.tsx?$/.test(name)) out.push(path)
  }
  return out
}

/** Source text with JS string escapes undone, so `didn\'t` in code matches didn't in the guide. */
function sourceText(dir) {
  return walk(join(ROOT, dir)).map((f) => readFileSync(f, 'utf8')).join('\n').replace(/\\'/g, "'").replace(/\\u2026/g, '…')
}

/** Every guide page's text without its fenced code, which quotes other programs, not the app. */
function pages() {
  return readdirSync(GUIDE).filter((f) => f.endsWith('.md')).sort().map((file) => ({
    file,
    text: readFileSync(join(GUIDE, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '')
  }))
}

// Names written into the guide that are not the app's, so not checked: file
// names and config keys of other programs.
// macOS's own chords, which every app answers and the registry does not list:
// a page may tell a person to quit (⌘Q) or copy (⌘C) without the app owning it.
const SYSTEM_CHORDS = new Set(['⌘Q', '⌘W', '⌘C', '⌘V', '⌘X', '⌘A', '⌘Z', '⌘⇧Z', '⌘,', '⌘H', '⌘M', '⌘⌥Esc', '⌘Space', '⌘Tab'])

const NOT_A_SETTING = /\.(md|json|jsonl|ts|cjs|js|toml|sh|png|svg|gif|app|dmg|yml|zshrc|zprofile|db)$/

function findings() {
  const SHORTCUTS = readFileSync(join(ROOT, 'src', 'shared', 'shortcuts.ts'), 'utf8')
  const chords = new Set([...SHORTCUTS.matchAll(/chord: '((?:[^'\\]|\\.)+)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1')))
  const SETTINGS = readFileSync(join(ROOT, 'src', 'shared', 'settings-schema.ts'), 'utf8')
  const SRC = sourceText('src')

  const checked = { shortcuts: 0, settings: 0, rows: 0, sentences: 0 }
  const missing = []
  for (const { file, text } of pages()) {
    for (const m of text.matchAll(/`([^`\n]+)`/g)) {
      const code = m[1]
      if (code.startsWith('⌘') && code !== '⌘') {
        checked.shortcuts++
        if (!chords.has(code) && !SYSTEM_CHORDS.has(code)) missing.push(`${file}: shortcut ${code}`)
      } else if (/^[a-z][a-zA-Z]*\.[a-z][a-zA-Z]+$/.test(code) && !NOT_A_SETTING.test(code)) {
        checked.settings++
        if (!SETTINGS.includes(`'${code}'`)) missing.push(`${file}: setting ${code}`)
      }
    }
    for (const m of text.matchAll(/\*\*([^*\n]+…)\*\*/g)) {
      const name = m[1]
      // "Broadcast input to …" and "Spawn … in a fresh worktree" name a family of rows, not one.
      if (/ …$|… /.test(name)) continue
      checked.rows++
      if (!SRC.includes(name)) missing.push(`${file}: palette row or button **${name}**`)
    }
    if (file === 'troubleshooting.md') {
      for (const m of text.matchAll(/^### "(.+)"$/gm)) {
        checked.sentences++
        const parts = m[1].split('…').map((s) => s.trim()).filter((s) => s.length >= 6)
        const absent = parts.filter((part) => !SRC.includes(part))
        if (absent.length > 0) missing.push(`${file}: sentence "${m[1]}" (not found: ${absent.map((a) => JSON.stringify(a)).join(', ')})`)
      }
    }
  }
  return { checked, missing }
}

module.exports = { findings }

if (require.main === module) {
  const { checked, missing } = findings()
  console.log(`checked ${JSON.stringify(checked)}`)
  for (const line of missing) console.log(`missing  ${line}`)
  if (missing.length > 0) process.exitCode = 1
}
