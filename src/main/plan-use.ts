import type { AgentProcess, AgentRunner } from './agent-runner'
import { BACKEND_IDS, BACKENDS, type AgentBackend } from '../shared/agent-backends'
import { engineName } from '../shared/agent-support'
import type { EnvReport } from '../shared/env-report'
import { isRecord } from '../shared/guards'
import { claudeModels, claudePlan, claudeTold, codexModels, codexPlan, codexSignedIn, laterPlan, type EngineAnswer, type EngineFacts, type PlanUse } from '../shared/plan-use'
import type { RateLimitState } from '../shared/rate-limit'

/**
 * M1251. ASKS EACH AGENT CLI about its models and the plan behind it.
 *
 * Nothing is asked of a model, so it costs nothing: a process is started, told
 * what is wanted over the protocol it already speaks, and ended. It is given no
 * message, no folder of the person's, and none of their MCP servers. What
 * identifies them (an email, an account id) is never read out of the answer.
 */

interface Asker {
  /** One process may serve two rows of the registry (codex and its app-server), and is asked once. */
  binary: string
  args: readonly string[]
  /** Every line it is told at the start. */
  say: readonly unknown[]
  /** One line it said. */
  hear: (line: Record<string, unknown>, got: EngineAnswer, at: number) => { done?: string; say?: readonly unknown[] }
  /** All of these heard, and it may go. */
  wants: readonly string[]
  /** What its running conversations were told in passing. */
  told?: (state: RateLimitState) => PlanUse | undefined
}

const claude: Asker = {
  binary: 'claude',
  args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--strict-mcp-config', '--setting-sources', ''],
  say: [
    { type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } },
    { type: 'control_request', request_id: 'plan', request: { subtype: 'get_usage', skip_behaviors: true } }
  ],
  hear(line, got, at) {
    const r = line.type === 'control_response' && isRecord(line.response) ? line.response : undefined
    if (r === undefined) return {}
    if (r.request_id === 'models' && r.subtype === 'success') got.models = claudeModels(r.response)
    if (r.request_id === 'plan' && r.subtype === 'success') got.plan = claudePlan(r.response, at)
    return { done: String(r.request_id) }
  },
  wants: ['models', 'plan'],
  told: claudeTold
}

const codex: Asker = {
  binary: 'codex',
  args: ['app-server'],
  say: [{ id: 'hello', method: 'initialize', params: { clientInfo: { name: 'terminal-canvas', title: null, version: '1' }, capabilities: null } }],
  hear(line, got, at) {
    if (line.id === 'hello') return { say: [{ method: 'initialized' }, { id: 'models', method: 'model/list', params: {} }, { id: 'account', method: 'account/read', params: {} }, { id: 'plan', method: 'account/rateLimits/read', params: {} }] }
    if (line.id === 'models') got.models = codexModels(line.result)
    if (line.id === 'account') got.signedIn = codexSignedIn(line.result)
    // An error is an answer too: signed out, or signed in with a key that has no plan.
    if (line.id === 'plan') got.plan = codexPlan(line.result, at)
    return typeof line.id === 'string' ? { done: line.id } : {}
  },
  wants: ['models', 'account', 'plan']
}

const ASKERS: Partial<Record<AgentBackend, Asker>> = { claude, codex, 'codex-app': codex }

/** What each CLI answers in is well under this; one that hangs must not hold the page. */
const PATIENCE = 12_000
/** How long it has to go when it is asked to. */
const GRACE = 2_000
/** Models change with a release of the CLI, plan use with every turn: one answer serves both for this long. */
export const FRESH = 3 * 60_000

export function askEngine(run: AgentRunner, asker: Asker, how: { command: string; cwd: string; env: Record<string, string>; now: () => number; patience?: number; grace?: number }): Promise<EngineAnswer> {
  return new Promise((resolve) => {
    const got: EngineAnswer = {}, left = new Set(asker.wants)
    let proc: AgentProcess, carry = '', over = false
    let gone = false
    const finish = (): void => {
      if (over) return
      over = true
      clearTimeout(timer)
      resolve(got)
      if (gone) return
      const end = (hard?: true): void => { try { proc.kill(hard) } catch { /* gone already */ } }
      end()
      // One that does not listen would stay, and there would be one more with every look.
      setTimeout(() => { if (!gone) end(true) }, how.grace ?? GRACE).unref?.()
    }
    const timer = setTimeout(finish, how.patience ?? PATIENCE)
    const tell = (lines: readonly unknown[]): void => { try { proc.write(lines.map((l) => `${JSON.stringify(l)}\n`).join('')) } catch { finish() } }
    try { proc = run({ command: how.command, args: [...asker.args], cwd: how.cwd, env: how.env }) } catch { over = true; clearTimeout(timer); resolve(got); return }
    proc.onExit(() => { gone = true; finish() })
    proc.onData((chunk) => {
      const lines = (carry + chunk).split('\n')
      carry = lines.pop() ?? ''
      for (const line of lines) {
        let said: unknown
        try { said = JSON.parse(line) } catch { continue }
        if (over || !isRecord(said)) continue
        const r = asker.hear(said, got, how.now())
        if (r.done !== undefined) left.delete(r.done)
        if (r.say !== undefined) tell(r.say)
      }
      if (left.size === 0) finish()
    })
    tell(asker.say)
  })
}

export interface EngineReader { read(again?: boolean): Promise<EngineFacts[]> }

export interface EngineReaderDeps {
  runner: AgentRunner
  env: () => Record<string, string>
  /** A folder with nothing of the person's in it. */
  cwd: string
  now: () => number
  report: (again: boolean) => Promise<EnvReport> | EnvReport
  /** The program a row runs, or undefined when it was not found. */
  commandOf: (backend: AgentBackend) => string | undefined
  /** What running conversations were told since. */
  told?: () => RateLimitState
  patience?: number
  grace?: number
}

export function createEngineReader(deps: EngineReaderDeps): EngineReader {
  // Looking for each program and its sign-in takes a while too, and they do not come and go.
  let looked: { at: number; report: Promise<EnvReport> } | undefined
  const look = (again: boolean): Promise<EnvReport> => {
    if (!again && looked !== undefined && deps.now() - looked.at < FRESH) return looked.report
    const mine = { at: deps.now(), report: Promise.resolve(deps.report(again)) }
    looked = mine
    mine.report.catch(() => { if (looked === mine) looked = undefined })
    return mine.report
  }
  const kept = new Map<Asker, { at: number; answer: Promise<EngineAnswer> }>()
  const ask = (asker: Asker, command: string): Promise<EngineAnswer & { at: number }> => {
    const had = kept.get(asker)
    if (had !== undefined && deps.now() - had.at < FRESH) return had.answer.then((a) => ({ ...a, at: had.at }))
    const entry = { at: deps.now(), answer: askEngine(deps.runner, asker, { command, cwd: deps.cwd, env: deps.env(), now: deps.now, ...(deps.patience === undefined ? {} : { patience: deps.patience }), ...(deps.grace === undefined ? {} : { grace: deps.grace }) }) }
    kept.set(asker, entry)
    // An empty hand is not kept: it is asked again the next time somebody looks.
    return entry.answer.then((a) => { if (a.models === undefined && a.plan === undefined && kept.get(asker) === entry) kept.delete(asker); return { ...a, at: entry.at } })
  }
  return {
    async read(again = false) {
      const report = await look(again)
      // Cleared here and not per row: two rows share one program, asked once.
      if (again) kept.clear()
      return Promise.all(BACKEND_IDS.map(async (backend): Promise<EngineFacts> => {
        const row = BACKENDS[backend], asker = ASKERS[backend], command = deps.commandOf(backend)
        const cli = report.clis.find((c) => c.name === row.binary)
        const base = { backend, installed: command !== undefined, ...(cli?.version === undefined ? {} : { version: cli.version }), ...(cli?.signIn === undefined ? {} : { signIn: cli.signIn }) }
        const no = (what: string): string => `${engineName(backend)} ${what}`
        if (command === undefined) return { ...base, models: { kind: 'none', why: no('is not installed') }, plan: { kind: 'silent', why: no('is not installed') } }
        if (asker === undefined) return { ...base, models: { kind: 'none', why: row.takesModel ? no('has no list the app can ask for') : no('chooses its own model') }, plan: { kind: 'silent', why: no('does not say how much of a plan is used') } }
        const a = await ask(asker, command)
        const plan: PlanUse = a.plan ?? { kind: 'silent', why: no('did not answer when it was asked') }
        return {
          ...base, ...(a.signedIn === undefined ? {} : { signedIn: a.signedIn }),
          models: a.models === undefined || a.models.length === 0 ? { kind: 'none', why: no('did not say which models it has') } : { kind: 'list', at: a.at, models: a.models },
          plan: asker.told === undefined || deps.told === undefined ? plan : laterPlan(plan, asker.told(deps.told()))
        }
      }))
    }
  }
}
