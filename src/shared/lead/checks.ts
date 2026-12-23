import { checkCommandRefusal } from '../goal-team'

/**
 * M1130. WHAT CAN SHOW THAT WORK HOLDS. A task that names no check cannot pass
 * the breaking step, and one that names a check which always passes gets past
 * it with nothing shown. So the lead takes checks from what the repository
 * says about itself, asks the person when there are none, and never writes one.
 */

/** Checks a planner may add to a task: enough to choose from, few enough to read. */
export const CHECK_OFFERS_MAX = 12

const SCRIPT = /^(?:test|verify|check|lint|typecheck|build)(?::[\w.-]+)*$/
/** Same family of name, but it waits for a person, changes files, or never ends. */
const NOT_A_CHECK = /:(?:watch|fix|write|update|dev|ui|open|debug|headed|serve|start)\b/

/** `npm test`, `npm run x`, `pnpm x`, `yarn run x`, `bun run x`: the script it runs. */
function scriptOf(part: string): string | undefined {
  return /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?([\w:.-]+)(?=\s|$)/.exec(part)?.[1]
}

const EMPTY = /^(?:true|:|exit(?:\s+\d+)?|(?:echo|printf)\b.*)?$/

/**
 * Whether this command says the same thing whatever the work is like: it only
 * prints, always passes, always fails (what `npm init` writes for `test`), or
 * watches, or calls itself, and never ends. `scripts` is package.json's, so that `npm test` is
 * judged by what it runs.
 */
export function provesNothing(command: string, scripts: Readonly<Record<string, string>> = {}, depth = 0): boolean {
  // What is inside quotes is an argument, never a command of its own here.
  const line = command.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, 'x').trim()
  if (/\s--watch(?:All)?(?!=false)(?=\s|=|$)/.test(line)) return true
  if (/(?:\|\||;)\s*(?:true|:|exit\s+0)\s*$/.test(line)) return true
  return line.split(/&&|\|\||;|\n/).map((p) => p.trim()).every((part) => {
    if (EMPTY.test(part)) return true
    const name = scriptOf(part)
    const body = name !== undefined && Object.hasOwn(scripts, name) ? scripts[name] : undefined
    return body !== undefined && (depth >= 8 || provesNothing(body, scripts, depth + 1))
  })
}

/** Why a check the person typed cannot be used, or null. */
export function typedCheckProblem(command: string, scripts: Readonly<Record<string, string>> = {}): string | null {
  const why = checkCommandRefusal(command)
  if (why !== undefined) return `That check cannot be used, because ${why}`
  return provesNothing(command, scripts) ? 'That check says the same thing whether the work is right or not. Name one that fails when it is wrong' : null
}

/** What the repository says decides whether work is done. */
export interface RepoChecks {
  /** Every task runs these. Empty: nothing was found, so the person is asked. */
  always: string[]
  /** More of the repository's own, which a planner may add to a task. */
  more: string[]
}

/** `declared`: the checks saved for the repository, or those its own files name. `run`: how it runs a script. */
export function repoChecks(declared: readonly string[], scripts: Readonly<Record<string, string>>, run: (name: string) => string): RepoChecks {
  const good = (c: string): boolean => typedCheckProblem(c, scripts) === null
  const always = [...new Set(declared.map((c) => c.trim()))].filter(good)
  const more = Object.keys(scripts).filter((n) => SCRIPT.test(n) && !NOT_A_CHECK.test(n))
    // The whole suite before its parts: the list is cut, and `test` says more than `test:one-file`.
    .sort((a, b) => a.split(':').length - b.split(':').length).map(run)
    .filter((c) => !always.includes(c) && good(c)).slice(0, CHECK_OFFERS_MAX)
  return { always, more }
}
