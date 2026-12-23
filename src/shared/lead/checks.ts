import { checkCommandRefusal } from '../goal-team'

/**
 * M1130. WHAT CAN SHOW THAT WORK HOLDS. A task that names no check cannot pass
 * the breaking step, and one that names a check which always passes gets past
 * it with nothing shown. So the lead takes checks from what the repository
 * says about itself, asks the person when there are none, and never writes one.
 */

/** Checks a planner may add to a task: enough to choose from, few enough to read. */
export const CHECK_OFFERS_MAX = 12

type Scripts = Readonly<Record<string, string>>

const SCRIPT = /^(?:test|verify|check|lint|typecheck|build)(?::[\w.-]+)*$/
/** Same family of name, but it waits for a person, changes files, sends something out, or never ends. */
const NOT_A_CHECK = /:(?:watch|fix|write|update|dev|ui|open|debug|headed|serve|start|release|publish|deploy)\b/

/** What is inside quotes is an argument, never a command of its own here. */
const unquoted = (command: string): string => command.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, 'x')

/** Without what is set for it: `CI=1 npm test`. */
const bare = (part: string): string => part.replace(/^(?:(?:npx\s+)?cross-env\s+)?(?:\w+=\S*\s+)*/, '')

/** A package.json may be a stranger's, so how much of it is read for one check has an end. */
const BODY_MAX = 4000
const FOLLOW_MAX = 50
/** Names with stars, however often each is written, times scripts they could mean. */
const MATCH_MAX = 20_000

/** It runs in another package, so a script of that name HERE says nothing about it. */
const ELSEWHERE = /\s(?:-r|-F|-w|-ws|-C|--(?:recursive|filter|workspaces?|prefix|cwd|dir))(?=[\s=]|$)|^yarn\s+workspaces?\b/

/** `npm test`, `npm -s run x`, `npm t`, `pnpm x`, `yarn run x`: the script it runs here. `bun test` is Bun's own runner. */
function scriptOf(part: string): string | undefined {
  if (ELSEWHERE.test(part.split(' -- ')[0] as string)) return undefined
  const m = /^(npm|pnpm|yarn|bun)(?:\s+-[\w-]+(?:=\S+)?)*\s+((?:run|run-script)(?:\s+-[\w-]+(?:=\S+)?)*\s+)?([\w:.-]+)(?=\s|$)/.exec(part)
  if (m === null || (m[1] === 'bun' && m[2] === undefined && m[3] === 'test')) return undefined
  return m[2] === undefined && (m[3] === 't' || m[3] === 'tst') ? 'test' : m[3]
}
const bodyOf = (name: string | undefined, scripts: Scripts): string | undefined => (name !== undefined && Object.hasOwn(scripts, name) ? scripts[name] : undefined)

/** How a command ends: always well, always badly, not on its own, or it depends, which is the only one that shows anything. */
type Ending = 'passes' | 'fails' | 'never' | 'depends'

const WATCH_FLAG = /\s--watch(?:All)?(?!=false)(?=\s|=|$)/
const WATCHES = /^(?:npx\s+)?(?:tsc|mocha|ava|vitest|rollup|webpack|tsup)\b.*\s-w(?=\s|$)|^(?:npx\s+)?nodemon\b/
/** Shell that decides things for itself. It is not read, so it is given the benefit of the doubt. */
const NOT_READ = /[{}]|(?:^|[;&|(\n]\s*)(?:if|for|while|until|case|function|set|trap|eval|cd|pushd)\b|\bexit\s+\$/

/** Judges a command, and each script it runs once. */
function judge(scripts: Scripts): (command: string) => Ending {
  const known = new Map<string, Ending>()
  let deep = 0
  const one = (raw: string): Ending => {
    // A pipe ends as its last command does, and these end well whatever they are given.
    const pipe = raw.split('|').map((p) => p.trim())
    if (pipe.some((p) => WATCHES.test(p))) return 'never'
    const part = bare(pipe[pipe.length - 1] as string)
    if (pipe.length > 1 && /^(?:cat|tee|head|tail|sort|less|more|wc)\b/.test(part)) return 'passes'
    const group = /^@(passes|fails|never|depends)$/.exec(part)?.[1]
    if (group !== undefined) return group as Ending
    if (/^(?:true|:|exit(?:\s+0)?|(?:echo|printf)\b.*)?$/.test(part) || /[^&>]&$/.test(part)) return 'passes'
    if (/^(?:false|exit\s+\S+)$/.test(part)) return 'fails'
    const name = scriptOf(part), body = bodyOf(name, scripts)
    if (name === undefined || body === undefined) return 'depends'
    const before = known.get(name)
    if (before !== undefined) return before
    // Met again before it is known: it runs itself.
    known.set(name, 'never')
    deep += 1
    const end = whole(body)
    deep -= 1
    known.set(name, end)
    return end
  }
  const whole = (command: string): Ending => {
    if (command.length > BODY_MAX || deep > FOLLOW_MAX) return 'depends'
    let line = unquoted(command).replace(/\$\([^()]*\)/g, 'x').replace(/(^|\s)#.*$/gm, '').trim()
    if (WATCH_FLAG.test(line)) return 'never'
    if (NOT_READ.test(line)) return 'depends'
    for (let i = 0; i < 20 && /\([^()]*\)/.test(line); i += 1) line = line.replace(/\(([^()]*)\)/, (_m, inner: string) => ` @${whole(inner)} `).trim()
    const lines = line.split(/;|\n/).map((l) => l.trim()).filter((l) => l !== '')
    // An `exit` anywhere but at the very end leaves early, and then what is after it does not decide.
    if (/(?:^|[&|;\n])\s*exit\b[^&|;\n]*[&|;\n]/.test(lines.join(';'))) return 'depends'
    // A bare `exit` at the end ends as whatever came before it did.
    if (lines.length > 1 && lines[lines.length - 1] === 'exit') lines.pop()
    const ends = lines.map((l) => {
      const [first, ...rest] = l.split(/(&&|\|\|)/)
      let now = one((first as string).trim())
      for (let i = 0; i < rest.length; i += 2) {
        const part = (rest[i + 1] ?? '').trim()
        const next = part === 'exit' ? now : one(part)
        if (now === 'never' || next === 'never') return 'never'
        if (rest[i] === '&&') now = now === 'passes' ? next : now === 'fails' || next === 'fails' ? 'fails' : 'depends'
        else now = now === 'fails' ? next : now === 'passes' || next === 'passes' ? 'passes' : 'depends'
      }
      return now
    })
    return ends.includes('never') ? 'never' : ends[ends.length - 1] ?? 'passes'
  }
  return whole
}

/**
 * Whether this command says the same thing whatever the work is like: it
 * always passes, always fails (what `npm init` writes for `test`), or watches
 * or runs itself and never ends. `scripts` is package.json's, so that `npm
 * test` is judged by what it runs.
 *
 * It answers yes only for what it can read from end to end, because a check
 * wrongly refused leaves somebody without their own tests. Shell that decides
 * for itself (an `if`, braces, a `cd`, an early `exit`), another package's script, or a program that does nothing
 * all pass for real ones. Bare `vitest` does too: a check runs without a
 * terminal, and then it runs once.
 */
export const provesNothing = (command: string, scripts: Scripts = {}): boolean => judge(scripts)(command) !== 'depends'

const SENDS_OUT = /\b(?:npm|pnpm|yarn|bun|cargo|lerna|changeset|vsce|poetry|twine)\b[^&|;]{0,300}\s(?:publish|upload)\b|\bgit\b(?!\s+stash)[^&|;]{0,300}\spush\b|\bdocker\b[^&|;]{0,300}\spush\b|\bgh\s+release\b|\bsemantic-release\b|\b(?:vercel|netlify|firebase|wrangler|fly|flyctl|serverless|sls)\b[^&|;]{0,300}\s(?:deploy|--prod)\b|\b(?:terraform|kubectl|helm)\b[^&|;]{0,300}\s(?:apply|destroy|delete|install|upgrade)\b/

/** It edits the files it is judging, so what it says is about something else than what was built. */
const REWRITES = /\s--(?:fix|write|updateSnapshot|update-snapshots?)(?=\s|=(?!false)|$)|\b(?:prettier|gofmt)\b[^&|;]{0,300}\s-w(?=\s|$)|\b(?:jest|vitest)\b[^&|;]{0,300}\s-u(?=\s|$)|(?:^|[;&|(\n]\s*|\s(?:run|-m|exec|dlx)\s+)(?:(?:\w+=\S*|-\S+|time|env|nice|nohup|command|xvfb-run|sudo|cross-env|timeout|\d[\w.]*|npx|bunx|uvx)\s+)*(?:cargo\s+fmt|go\s+fmt|black|isort|(?:ruff|deno|dotnet|swift|terraform)\s+(?:format|fmt))\b(?![^&|;]{0,300}\s(?:--check|--diff|--verify-no-changes|-check|-c(?=\s|$)|--lint|lint)\b)/

/** `lint:*` as npm-run-all reads it. Not a regular expression: a few stars in a stranger's package.json would hold the app up for minutes. */
function matches(glob: string, name: string): boolean {
  const parts = glob.split(/\*+/), first = parts[0] as string, last = parts[parts.length - 1] as string
  if (parts.length === 1) return glob === name
  if (name.length < first.length + last.length || !name.startsWith(first) || !name.endsWith(last)) return false
  const end = name.length - last.length
  let at = first.length
  for (const p of parts.slice(1, -1)) {
    const found = name.indexOf(p, at)
    if (found < 0 || found + p.length > end) return false
    at = found + p.length
  }
  return true
}
type Danger = 'sends' | 'rewrites' | 'unread'
interface Read { danger?: Danger; next: string[] }

/**
 * Whether running a command would do such a thing, or is more than is read.
 * It follows scripts, and what npm runs before and after each. Unlike
 * `judge` it doubts: a flag that may mean another package may also be the test
 * program's own, so the script here is looked at anyway.
 */
function dangers(scripts: Scripts): (command: string) => Danger | undefined {
  const seen = new Map<string, Read>(), names = Object.keys(scripts)
  const read = (command: string): Read => {
    if (command.length > BODY_MAX) return { danger: 'unread', next: [] }
    const line = unquoted(command)
    if (SENDS_OUT.test(line)) return { danger: 'sends', next: [] }
    if (REWRITES.test(line)) return { danger: 'rewrites', next: [] }
    // However the runner is reached (`time npm run x`, `{ npm run x; }`), what it is asked for is followed.
    // A quoted name is a name, and `npm exec -- x` is x.
    const asked = unquoted(command.replace(/(["'])([\w:.*-]+)\1/g, '$2')).replace(/(^|\s)(?:npm|pnpm|yarn|bun)\s+(?:exec|x|dlx)\s+(?:-\S+\s+)*/g, '$1')
    const stars = asked.split(/\s+/).filter((w) => w.includes('*')).length
    if (stars * names.length > MATCH_MAX) return { danger: 'unread', next: [] }
    const named = asked.split(/&&|\|\||[;|&\n(){}]/).flatMap((p) => {
      const many = /(?:^|\s)(?:npm-run-all2?|run-s|run-p)\s+(.*)$/.exec(p)
      if (many !== null) return [...new Set((many[1] as string).split(/\s+/))].flatMap((w) => (w.includes('*') ? names.filter((n) => matches(w, n)) : [w]))
      const one = /(?:^|\s)((?:npm|pnpm|yarn|bun)\s.*)$/.exec(p)
      // Flags are dropped first: one that means another package may as well be the script's own, and this is the side to doubt on.
      if (one === null) return []
      // `npm --loglevel warn run x`: which flags take a word of their own is not known here, and `run` says it anyway.
      const run = /\srun(?:-script)?\s+(.*)$/.exec(one[1] as string)?.[1]?.split(/(?:^|\s)--(?:\s|$)/)[0]?.split(/\s+/).filter((w) => Object.hasOwn(scripts, w)) ?? []
      return run.length > 0 ? run : scriptOf((one[1] as string).split(/\s--\s/)[0]?.replace(/\s(?:-F|-w|-C|--(?:filter|workspace|prefix|cwd|dir))[\s=]\S+|\s-\S+/g, '') as string) ?? []
    })
    return { next: [...new Set(named)].filter((n) => Object.hasOwn(scripts, n)).flatMap((n) => [`pre${n}`, n, `post${n}`]).filter((n) => Object.hasOwn(scripts, n)) }
  }
  return (command) => {
    const first = read(command), met = new Set(first.next), queue = [...met]
    if (first.danger !== undefined) return first.danger
    for (let i = 0; i < queue.length; i += 1) {
      if (i >= FOLLOW_MAX) return 'unread'
      const name = queue[i] as string
      const r = seen.get(name) ?? read(scripts[name] as string)
      seen.set(name, r)
      if (r.danger !== undefined) return r.danger
      for (const n of r.next) if (!met.has(n)) { met.add(n); queue.push(n) }
    }
    return undefined
  }
}

const DANGER: Record<Danger, string> = {
  sends: 'what it runs would push, publish or deploy something',
  rewrites: 'it changes the files it is checking',
  unread: 'what it runs is too long to read'
}

/** `npm test` where package.json has scripts and no `test`: it fails whatever the work is like. npm alone: the others run a program of that name too. */
function noScript(command: string, scripts: Scripts): string | undefined {
  const part = bare(command.trim()), name = scriptOf(part)
  return /^npm\s/.test(part) && Object.keys(scripts).length > 0 && name !== undefined && (name === 'test' || /\srun(?:-script)?\s/.test(part)) && !Object.hasOwn(scripts, name) ? name : undefined
}

/**
 * Why a check cannot be used, or null. A check is run again and again, by
 * agents, with nobody asked, so it may not send anything out or edit what it
 * judges. `scripts` is not optional: without it `npm test` is judged by its name.
 */
export const checkProblem = (command: string, scripts: Scripts): string | null => reader(scripts)(command)

/** Remembers each script it has read, so that asking about many checks of one folder reads each once. */
function reader(scripts: Scripts): (command: string) => string | null {
  const danger = dangers(scripts), ends = judge(scripts)
  return (command) => {
    const refused = checkCommandRefusal(command)
    if (refused !== undefined) return refused
    const d = danger(command), missing = noScript(command, scripts)
    return d !== undefined ? DANGER[d]
      : missing !== undefined ? `package.json has no script called ${missing}`
        : ends(command) !== 'depends' ? 'it says the same thing whether the work is right or not' : null
  }
}

/** The same, as the sentence for whoever typed it. */
export function typedCheckProblem(command: string, scripts: Scripts): string | null {
  const why = checkProblem(command, scripts)
  return why === null ? null : `That check cannot be used, because ${why}. Name one that fails when the work is wrong`
}

/** What the repository says decides whether work is done. */
export interface RepoChecks {
  /** Every task runs these. Empty: nothing was found, so the person is asked. */
  always: string[]
  /** More of the repository's own, which a planner may add to a task. */
  more: string[]
  /** Declared, and not used: a sentence for each, because whoever saved one thinks it decides. */
  notes: string[]
  /** package.json's scripts, so that what a person types is judged by what it runs. */
  scripts: Record<string, string>
}

/** `declared`: the checks saved for the repository, or those its own files name. `run`: how it runs a script. */
export function repoChecks(declared: readonly string[], scripts: Scripts, run: (name: string) => string): RepoChecks {
  const problem = reader(scripts)
  const good = (c: string): boolean => problem(c) === null
  const said = [...new Set(declared.map((c) => c.trim()))]
  const always = said.filter(good)
  const notes = said.filter((c) => c !== '' && !good(c)).map((c) => `The check ${c.length > 80 ? `${c.slice(0, 79)}…` : c} is not used, because ${problem(c)}.`)
  const more = Object.keys(scripts).filter((n) => SCRIPT.test(n) && !NOT_A_CHECK.test(n)).slice(0, 200)
    // The whole suite before its parts: the list is cut, and `test` says more than `test:one-file`.
    .sort((a, b) => a.split(':').length - b.split(':').length).map(run)
    .filter((c) => !always.includes(c) && good(c)).slice(0, CHECK_OFFERS_MAX)
  return { always, more, notes, scripts: { ...scripts } }
}
