import { insideDirectory } from '../work-scope'

/**
 * M1240. WHAT AN AGENT MAY DO IN ITS OWN COPY WITHOUT ASKING, under every rule
 * a room can have: read what is there, run a check its task names, and change
 * files in the copy. *Ask me* means a person decides what is accepted and what
 * leaves that copy; it never meant a question before each `git status`.
 *
 * It is a list of what is known to be harmless, never of what is harmful:
 * whatever this does not recognise is asked. So a wrong line here costs a
 * question, as long as nothing is added that can write, start a program or
 * reach another folder.
 *
 * It is not a sandbox. An agent that may write a test and run the check that
 * runs it can do what a test can do, and the app runs that same check itself
 * once the work is built. What this holds is the plain case: no command that
 * sends, deletes or reaches elsewhere goes through because it looks like reading.
 */
export type OwnWork = 'reads' | 'checks' | 'edits'

/** `places`: every path it names, so whoever can see the disk can tell whether one of them is a link to somewhere else. */
export interface OwnUse { what: OwnWork; places: string[] }

const READS: Record<string, readonly string[]> = { Read: ['file_path'], NotebookRead: ['notebook_path'], Glob: ['path', 'pattern'], Grep: ['path', 'glob'], LS: ['path'] }
const EDITS: Record<string, string> = { Write: 'file_path', Edit: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' }
/** Files that say what a check, an install or a commit runs. Changing one is worth a look. */
// What agents are told before they begin is one too: whoever breaks the work or reads it cold would be told by its builder.
const STEERS = /^(claude\.md|agents\.md|gemini\.md|package\.json|makefile|gnumakefile|justfile|rakefile|cmakelists\.txt|node_modules)$/i

/** Two names some disks take for one: by case, by how an accent is written, by a letter's old form. */
export const sameName = (name: string): string => name.normalize('NFKD').toUpperCase()
/** One path in one spelling. `a//b` and `a/./b` are `a/b`, and whatever compares paths by their letters has to know. */
export const tidy = (path: string): string => path.replace(/\/(\.?\/)+/g, '/')

const away = (path: string, folder: string): boolean =>
  /^(~|file:|[A-Za-z]:[\\/]|\\\\)/.test(path) || path.split(/[\\/]/).includes('..') || (path.startsWith('/') && !insideDirectory(folder, path))

function mayWrite(path: string, folder: string): boolean {
  if (path === '' || away(path, folder)) return false
  const plain = tidy(path), within = plain.startsWith('/') ? plain.slice(tidy(folder).replace(/\/+$/, '').length) : plain
  // What starts with a dot sets something up: git itself, hooks, the agent's own permissions, continuous checks.
  // Characters that cannot be seen are dropped by some disks, so `.g\u200cit` would be `.git` there.
  return !/[\p{Cc}\p{Cf}]/u.test(within) && !within.split(/[\\/]/).some((part) => part !== '.' && (sameName(part).startsWith('.') || STEERS.test(sameName(part))))
}

/** Null for everything that must be asked. `folder` is the agent's own copy, `checks` what its task names. */
export function ownWork(tool: string, input: Record<string, unknown>, folder: string, checks: readonly string[] = []): OwnUse | null {
  if (Object.hasOwn(READS, tool)) {
    const places = (READS[tool] as readonly string[]).map((k) => input[k]).filter((p) => p !== undefined)
    return places.every((p): p is string => typeof p === 'string' && !away(p, folder) && !/\{[^}]*(\.\.|\/)/.test(p)) ? { what: 'reads', places: places as string[] } : null
  }
  if (Object.hasOwn(EDITS, tool)) {
    const path = input[EDITS[tool] as string]
    return typeof path === 'string' && mayWrite(path, folder) ? { what: 'edits', places: [path] } : null
  }
  if (tool !== 'Bash' || typeof input['command'] !== 'string') return null
  // Anything else said beside the command changes how it runs: outside the sandbox, say, or in the background.
  for (const [k, v] of Object.entries(input)) if (!(k === 'command' || k === 'description' || k === 'timeout' || (k === 'run_in_background' && v === false) || (k === 'cwd' && v === folder))) return null
  return shell(input['command'], folder, checks.map((c) => c.trim()).filter((c) => c !== ''))
}

/* ── A command line, read strictly ───────────────────────────────────────── */

interface Command { words: string[]; /** One of them stands for whatever names fit it. */ wild?: true; raw: string; /** It writes this file, with text that is given as it stands. */ writes?: string }

/** A message git reads as it stands. Nothing the shell or its parser could take for its own may be in it, and the first line that is the mark ends it. */
const LITERAL = /^"\$\(cat <<'EOF'\n([^'"`$\\()]*?)\nEOF\n\s*\)"/
/**
 * A file, or what a commit says, written out in the command itself. The quotes round the end mark are what makes the shell leave the text
 * alone, up to the first line that is that mark and nothing else.
 */
const WRITES = /^(?:git commit(?: -[aq]+)* -[aq]*F -[ \t]*<<[ \t]*'(\w+)'|cat[ \t]*(?:>>?[ \t]*([\w./@+-]+)[ \t]*<<[ \t]*'(\w+)'|<<[ \t]*'(\w+)'[ \t]*>>?[ \t]*([\w./@+-]+)))(?=[ \t\n;&|])([^\n'"<]*)\n/

/**
 * The commands of a line, or null when there is anything in it that is not
 * plain words, quotes, `&&`, `||`, `;`, `|` and a line end. No variable, no
 * substitution, no brace, no file written: `2>&1` and `/dev/null` are the only
 * redirections there are, beside a file written out with `cat` and a message given to `git commit`.
 */
export function commandsOf(all: string): Command[] | null {
  let line = all
  const out: Command[] = []
  let words: string[] = [], word: string | null = null, wild = false, wide = false, from = 0, end = 0
  const endWord = (): boolean => {
    if (word === null) return true
    // A pattern may only stand after something: alone it could turn into an option, and `.*` is the folder above.
    // In the middle of a path it could go through a link nobody looked at.
    // An option that is named before it stays that option.
    if (wild && (/^([*?]|-(?!-[a-z-]+=))/.test(word) || /[*?].*\//.test(word) || word.split('/').some((p) => p.startsWith('.') && /[*?]/.test(p)))) return false
    wide ||= wild
    words.push(word); word = null; wild = false
    return true
  }
  const endCommand = (at: number): boolean => {
    if (!endWord()) return false
    if (words.length > 0) out.push({ words, raw: line.slice(from, Math.max(from, end)).trim(), ...(wide ? { wild: true as const } : {}) })
    words = []
    wide = false
    from = end = at
    return true
  }
  for (let i = 0; i < line.length;) {
    const c = line[i] as string, rest = line.slice(i)
    const wrote = word === null && words.length === 0 ? WRITES.exec(rest) : null
    if (wrote !== null) {
      const mark = (wrote[1] ?? wrote[3] ?? wrote[4]) as string, text = `\n${rest.slice(wrote[0].length)}`, to = text.search(new RegExp(`\\n${mark}(?=\\n|$)`))
      if (to === -1) return null
      const file = wrote[2] ?? wrote[5]
      out.push(file === undefined ? { words: ['git', 'commit', '-m', ''], raw: 'git commit' } : { words: ['cat'], raw: 'cat', writes: file })
      // What stands after it on its own line comes next, and then what follows the text.
      line = `${line.slice(0, i)};${wrote[6] as string}${text.slice(to + mark.length + 1)}`
      i += 1; from = end = i
      if (!/^[ \t]*([;|&\n]|$)/.test(line.slice(i))) return null
      continue
    }
    // Only what a commit says about itself, which is never taken for a path or an option.
    const literal: RegExpExecArray | null = c === '"' && word === null && words[0] === 'git' && words[1] === 'commit' && /^-[aq]*m$/.test(words[words.length - 1] ?? '') ? LITERAL.exec(rest) : null
    if (literal !== null) {
      if (/^EOF$/m.test(literal[1] as string)) return null
      word = (word ?? '') + (literal[1] as string); i = end = i + literal[0].length; continue }
    if (c === "'" || c === '"') {
      const to = line.indexOf(c, i + 1)
      if (to === -1) return null
      const text = line.slice(i + 1, to)
      if (c === '"' && /[$`\\]/.test(text)) return null
      word = (word ?? '') + text
      i = end = to + 1
      continue
    }
    if (c === ' ' || c === '\t') { if (!endWord()) return null; i += 1; continue }
    if (word === null) {
      const quiet = /^(?:[12]>&[12]|[12]?>\s?\/dev\/null)(?=[\s;|&]|$)/.exec(rest)
      if (quiet !== null) { i += quiet[0].length; continue }
    }
    const mark = /^(?:&&|\|\||[;|\n])/.exec(rest)
    if (mark !== null) { i += mark[0].length; if (!endCommand(i)) return null; continue }
    if (!/[A-Za-z0-9_./:=@%+,^~*?-]/.test(c)) return null
    // The shell opens these up: another folder, or in zsh the place a program is.
    if ((word === null && (c === '~' || c === '=')) || (c === '~' && /[=:]$/.test(word ?? ''))) return null
    if (c === '*' || c === '?') wild = true
    word = (word ?? '') + c
    i += 1
    end = i
  }
  return endCommand(line.length) ? out : null
}

function shell(command: string, folder: string, checks: readonly string[]): OwnUse | null {
  const line = command.trim()
  const home = (p: string | undefined): boolean => p !== undefined && p.replace(/(.)\/+$/, '$1') === folder.replace(/(.)\/+$/, '$1')
  // A check may hold marks of the shell's own. Those are the task's words, so it is taken out whole before the rest is read.
  const first = /^cd\s+("[^"$`\\]*"|'[^']*'|[^\s;&|"'$`\\]+)\s*&&\s*/.exec(line)
  const at = first !== null && home((first[1] as string).replace(/^(["'])(.*)\1$/, '$2')) ? first[0].length : 0
  const named = checks.find((c) => line.startsWith(c, at) && /^\s*([12]>&[12]\s*)?($|\n|;|\||&&)/.test(line.slice(at + c.length)))
  const list = commandsOf(named === undefined ? line : `${line.slice(0, at)}true${line.slice(at + named.length)}`)
  if (list === null || list.length === 0) return null
  // It leaves the shell in another folder, where no name after it means what it says.
  if (named !== undefined && /\b(cd|pushd|popd)\b/.test(named) && list.length > (at === 0 ? 1 : 2)) return null
  let what: OwnWork = named === undefined ? 'reads' : 'checks'
  const places: string[] = []
  for (const { words, raw, writes, wild } of list) {
    if (writes !== undefined) {
      if (!mayWrite(writes, folder)) return null
      places.push(writes)
      if (what === 'reads') what = 'edits'
      continue
    }
    const [name, ...args] = words as [string, ...string[]]
    if (name === 'cd') { if (args.length !== 1 || !home(args[0])) return null; continue }
    if (checks.includes(raw)) { what = 'checks'; continue }
    if (name === 'git') {
      const use = git(args, home)
      // A name the shell finds elsewhere would go into what the commit says.
      if (use === null || (wild === true && words.includes('commit'))) return null
      if (use.edits && what === 'reads') what = 'edits'
      if (!allHere(wild === true ? args : use.paths, folder, places)) return null
      continue
    }
    // The shell turns a pattern into the names it finds.
    if (name === 'echo') { if (!allHere(args.filter((a) => /[*?]/.test(a)), folder, places)) return null; continue }
    if (name === 'true' || name === 'pwd') continue
    if (name === 'mkdir') {
      if (!args.every((a) => a === '-p' || (!a.startsWith('-') && !a.split('/').some((p) => p.startsWith('.') && p !== '.')))) return null
      if (what === 'reads') what = 'edits'
    } else if (!Object.hasOwn(LOOKS, name) || !(LOOKS[name] as (args: string[]) => boolean)(args)) return null
    if (!allHere(GREPS.has(name) && wild !== true ? afterPattern(args) : args, folder, places)) return null
  }
  return { what, places }
}

const GREPS = new Set(['grep', 'egrep', 'fgrep', 'rg'])
/** Options that take no file after them, so the first word that is no option is not one either. */
const PLAIN = /^(-[A-Zabcdg-z]+\d*|--(in|ex)clude(-dir)?=.*|--colou?r(=\w+)?|--(line-number|ignore-case|recursive|files-with-matches|count|only-matching|word-regexp|fixed-strings|hidden|no-ignore|heading|no-heading))$/
/** What is looked for is words, not a place, unless the shell makes names of it first. Whenever it is not plain which word that is, every one is taken for a place. */
function afterPattern(args: readonly string[]): readonly string[] {
  const at = args.findIndex((a) => !a.startsWith('-'))
  return at === -1 || !args.slice(0, at).every((a) => PLAIN.test(a)) || args.some((a) => /^-\w*[ef]/.test(a) || /^--(reg|fi|and|or|not)?$|^--(reg|fi)/.test(a)) ? args : args.filter((_, i) => i !== at)
}

/** Every word is taken for a path, because which of them is one depends on the program. False when one is elsewhere. */
function allHere(words: readonly string[], folder: string, places: string[]): boolean {
  for (const w of words) {
    // `main..HEAD` and `HEAD~2..` are two commits. A path says `..` between slashes, or after what gives an option its value.
    if (/(^|[/=:])\.\.($|\/)|\.\.\//.test(w) || /\p{Cc}/u.test(w)) return false
    // Which names to look at or leave out, and no file of its own.
    if (/^--(in|ex)clude(-dir)?=[^/]*$/.test(w)) continue
    // Which of the letters after one dash is the last option, and what follows its value, only the program knows.
    if (/^-[^-]/.test(w)) {
      if (w.includes('/')) return false
      for (let i = 2; i < w.length; i += 1) places.push(w.slice(i))
      continue
    }
    const path = w.startsWith('-') ? /^--[^=]*=([\s\S]*)$/.exec(w)?.[1] ?? '' : w
    if (away(path, folder)) return false
    if (path !== '') places.push(path)
  }
  return true
}

const none = (...no: RegExp[]) => (args: readonly string[]): boolean => !args.some((a) => a.startsWith('-') && no.some((re) => re.test(a)))
const FIND = new Set(['-name', '-iname', '-path', '-ipath', '-type', '-maxdepth', '-mindepth', '-not', '-o', '-a', '-or', '-and', '-print', '-print0', '-size', '-newer', '-empty', '-prune'])

/** `diff` is not one: given two folders it opens whatever has the same name in both, links and all. `git diff` does not.
 * Programs that only read, each with the options that would make it write, start another program, follow a link or never end. */
const LOOKS: Record<string, (args: string[]) => boolean> = {
  cat: none(), ls: none(/^-\w*[LH]/, /^--d/), head: none(), wc: none(/^--f/), nl: none(), cut: none(), tr: none(), stat: none(), du: none(/^-\w*[LHD]/, /^--(d|f)/), basename: none(), dirname: none(),
  tail: none(/^-\w*[fF]/, /^--(f|r)/),
  grep: none(/^-\w*[RS]/, /^--de/), egrep: none(/^-\w*[RS]/, /^--de/), fgrep: none(/^-\w*[RS]/, /^--de/),
  rg: none(/^--(pre|host|search|fol)/, /^-\w*[zL]/),
  sort: none(/^-[^-]*[oT]/, /^--(o|c|t|f)/),
  // Its second name is a file it writes.
  uniq: (a) => a.every((x) => /^-[cdiu]+$/.test(x)),
  // Its own language writes files and starts programs. Printing lines by number is the one thing it is asked for here.
  sed: (a) => a[0] === '-n' && /^(\d+(,(\d+|\$))?p;?)+$/.test(a[1] ?? '') && a.slice(2).every((x) => !x.startsWith('-')),
  find: (a) => a.every((x) => !/^[-(!]/.test(x) || FIND.has(x))
}

/* ── git ─────────────────────────────────────────────────────────────────── */

const GIT_LOOKS = new Set(['status', 'log', 'diff', 'show', 'blame', 'ls-files', 'rev-parse', 'merge-base', 'describe', 'shortlog', 'grep'])
/** Writes to a file, or opens another program. Git takes an option by its first letters. */
const GIT_NO = [/^--(ou|op|ext|textc)/, /^-\w*O/, /%[-+ ]?G/, /^--he/, /^--sh(o(w(-(s(i.*)?)?)?)?)?$/]

function git(all: string[], home: (p: string | undefined) => boolean): { edits: boolean; paths: readonly string[] } | null {
  let args = all
  // Only here: git in another folder does what the settings in that folder say.
  for (;;) {
    if (args[0] === '--no-pager') args = args.slice(1)
    else if (args[0] === '-C' && home(args[1])) args = args.slice(2)
    else break
  }
  const [verb, ...rest] = args
  if (verb === undefined) return null
  if (GIT_LOOKS.has(verb)) return none(...GIT_NO)(rest) ? { edits: false, paths: verb === 'grep' ? afterPattern(rest) : rest } : null
  if (verb === 'branch') return rest.every((a) => ['-a', '-r', '-v', '-vv', '--all', '--list', '--show-current'].includes(a)) ? { edits: false, paths: [] } : null
  if (verb === 'add') return rest.length > 0 && rest.every((a) => ['-A', '--all', '-u', '-v', '--'].includes(a) || !a.startsWith('-')) ? { edits: true, paths: rest } : null
  if (verb !== 'commit') return null
  let said = false
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i] as string
    if (/^-[aq]*m$/.test(a) && rest[i + 1] !== undefined) { said = true; i += 1 }
    else if (!/^(-[aq]+|--all|--quiet)$/.test(a)) return null
  }
  return said ? { edits: true, paths: [] } : null
}
