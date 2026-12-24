'use strict'
/* Run with: node scripts/verify-one-agents-use.cjs
   M1251. What each agent CLI says about itself, and who the lead puts on what.

   The CLIs are stand-ins that answer line for line what the real ones did on
   2026-12-24 (Claude Code 2.1.357, codex-cli 0.180.0, `scripts/fixtures/one-agents/`),
   cut to a few models. One thing nobody here could record is a plan with
   limits: neither CLI was signed in to one. Those answers are written from the
   makers' own types (the Agent SDK's `SDKControlGetUsageResponse`, codex's
   generated `GetAccountRateLimitsResponse`). */
const { buildSync } = require('esbuild')
const { readFileSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-agents-use.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/plan-use'
    export * from './src/shared/agent-choice'
    export { engineName } from './src/shared/agent-support'
    export { BACKENDS, BACKEND_IDS } from './src/shared/agent-backends'
    export { emptyTeammate } from './src/shared/teammates'
    export { foldRateLimit, RATE_LIMIT_NONE } from './src/shared/rate-limit'
    export { createEngineReader, FRESH } from './src/main/plan-use'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs'
})
const M = require(out)
const said = JSON.parse(readFileSync(join(ROOT, 'scripts/fixtures/one-agents/answers.json'), 'utf8'))
const say = (x) => JSON.stringify(x)?.slice(0, 1500)
const check = async (id, fn) => { try { const r = await fn(); const pass = r === true || r?.pass === true; ok(id, pass, pass ? '' : say(r)) } catch (e) { ok(id, false, e.stack) } }
const T = Date.parse('2026-12-24T12:00:00Z'), HOUR = 3600_000

/** `answers`: what each CLI says to each request, or 'silence' / 'gone'. */
function reader({ claude = said.claude, codex = said.codex, installed = ['claude', 'codex', 'codex-app', 'copilot', 'acp'], clis = [], told, patience = 40, deaf = false, clock = { now: T } } = {}) {
  const spawns = []
  const runner = (spec) => {
    const cli = spec.command.split('/').pop(), answers = { claude, codex }[cli], data = [], exits = []
    const rec = { cli, args: spec.args, cwd: spec.cwd, said: [], killed: false }
    spawns.push(rec)
    if (answers === 'gone') setTimeout(() => exits.forEach((f) => f({ code: 1, signal: null })), 1)
    return {
      pid: 1, onData: (f) => data.push(f), onExit: (f) => exits.push(f), kill: (hard) => { rec.killed = true; if (hard) rec.hard = true; else if (!deaf) setTimeout(() => exits.forEach((f) => f({ code: null, signal: 'SIGTERM' })), 1) },
      write: (text) => { for (const line of text.split('\n').filter(Boolean)) {
        const m = JSON.parse(line)
        rec.said.push(m)
        if (typeof answers === 'string') continue
        const what = m.request?.subtype ?? m.method, body = answers[what]
        if (body === undefined) continue
        const back = cli === 'claude' ? { type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: body } } : { id: m.id, ...body }
        const words = `${JSON.stringify({ type: 'system', subtype: 'noise' })}\nnot json\n${JSON.stringify(back)}\n`
        // In two halves, as a pipe does it.
        setTimeout(() => { data.forEach((f) => f(words.slice(0, 40))); data.forEach((f) => f(words.slice(40))) }, 1)
      } }
    }
  }
  const r = M.createEngineReader({ runner, env: () => ({}), cwd: '/empty', now: () => clock.now, patience, grace: 20, report: () => ({ clis }), commandOf: (b) => (installed.includes(b) ? `/bin/${M.BACKENDS[b].binary}` : undefined), ...(told === undefined ? {} : { told: () => told }) })
  return { read: r.read, spawns, clock, of: async (b, again) => M.factsOf(await r.read(again), b) }
}
const claudeUse = (rate_limits) => ({ ...said.claude, get_usage: { subscription_type: 'max', rate_limits_available: true, rate_limits } })
const codexUse = (result) => ({ ...said.codex, 'account/read': { result: { account: { type: 'chatgpt', email: 'someone@example.invalid', planType: 'plus' }, requiresOpenaiAuth: true } }, 'account/rateLimits/read': { result } })
const bucket = (o) => ({ limitId: 'codex', limitName: null, primary: null, secondary: null, planType: 'plus', ...o })

;(async () => {
  await check('one-agents-use.ask.1 the models are the ones each CLI lists, with its own words and its standard one, and no model is run to ask', async () => {
    const w = reader(), all = await w.read(), claude = M.factsOf(all, 'claude'), codex = M.factsOf(all, 'codex')
    const values = (f) => f.models.models.map((m) => m.value)
    return {
      pass: !values(claude).includes('default') && claude.models.models.filter((m) => m.standard).length === 1 && codex.models.models.filter((m) => m.standard).length === 1 && codex.models.at === T &&
        w.spawns.length === 2 && w.spawns.every((s) => s.killed && s.cwd === '/empty') && w.spawns.flatMap((s) => s.said).every((m) => m.type !== 'user' && !/thread|turn/.test(m.method ?? '')) &&
        w.spawns[0].args.includes('--strict-mcp-config'),
      claude, codex, spawns: w.spawns
    }
  })
  await check('one-agents-use.ask.2 it is asked once for all who look, again after a while or when told to, and an empty answer is not kept', async () => {
    const w = reader()
    await Promise.all([w.read(), w.read()]); await w.read()
    const one = w.spawns.length; w.clock.now += M.FRESH + 1; await w.read(); const two = w.spawns.length; await w.read(true); const three = w.spawns.length
    const mute = reader({ claude: 'silence', codex: 'gone' }), first = await mute.of('claude'); await mute.read()
    return { pass: one === 2 && two === 4 && three === 6 && mute.spawns.length === 4 && first.models.kind === 'none' && first.plan.kind === 'silent' && mute.spawns.every((s) => s.killed === (s.cli === 'claude')), one, two, three, first }
  })
  await check('one-agents-use.ask.3 a program that does not go when it is asked is made to, and one that goes is left alone', async () => {
    const deaf = reader({ deaf: true }), good = reader()
    await Promise.all([deaf.read(), good.read()]); await new Promise((r) => setTimeout(r, 60))
    return { pass: deaf.spawns.every((s) => s.hard === true) && good.spawns.every((s) => s.killed && s.hard === undefined), deaf: deaf.spawns.map((s) => s.hard) }
  })
  await check('one-agents-use.plan.1 plan use is what the service reports, with its time; where it reports none the app says so, and never zero', async () => {
    const none = await reader().read(), real = await reader({ claude: claudeUse({ five_hour: { utilization: 42, resets_at: '2026-12-24T14:00:00Z' }, seven_day: { utilization: null, resets_at: null }, model_scoped: [{ display_name: 'Opus', utilization: 90, resets_at: '2026-12-28T00:00:00Z' }] }), codex: codexUse({ ordinaryUsageAllowed: true, rateLimits: bucket(), rateLimitsByLimitId: { codex: bucket({ primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: T / 1000 + 60 }, secondary: { usedPercent: 86, windowDurationMins: 10080, resetsAt: null } }) } }) }).read()
    const silent = none.map((f) => f.plan), c = M.factsOf(real, 'claude').plan, x = M.factsOf(real, 'codex').plan
    return {
      pass: silent.every((p) => p.kind === 'silent' && p.why.length > 10) && c.at === T && c.plan === 'max' && say(c.windows) === say([{ name: '5 hours', used: 0.42, resetsAt: T + 2 * HOUR }, { name: '7 days', used: 0.9, resetsAt: Date.parse('2026-12-28T00:00:00Z'), only: 'Opus' }]) &&
        say(x.windows) === say([{ name: '5 hours', used: 0.1, resetsAt: T + 60_000 }, { name: '7 days', used: 0.86 }]),
      silent, c, x
    }
  })
  await check('one-agents-use.plan.2 what a running conversation was told since is newer than the last answer, and a report never gives way to silence', async () => {
    const event = (status, at, w) => M.foldRateLimit(M.RATE_LIMIT_NONE, { type: 'rate-limit', status, overage: false, windows: w, resetsAt: (T + HOUR) / 1000 }, at)
    const five = (u) => ({ five_hour: { utilization: u, resetsAt: (T + HOUR) / 1000 } })
    const newer = await reader({ told: event('allowed', T + 5, five(0.5)) }).of('claude'), older = await reader({ claude: claudeUse({ five_hour: { utilization: 42, resets_at: null } }), told: event('allowed', T - 5, five(0.1)) }).of('claude'), quiet = await reader({ told: M.RATE_LIMIT_NONE }).of('claude'), out = await reader({ told: event('rejected', T + 5, {}) }).of('claude')
    return { pass: newer.plan.windows[0].used === 0.5 && older.plan.windows[0].used === 0.42 && quiet.plan.kind === 'silent' && M.planRoom(out.plan, T).until === T + HOUR && out.plan.windows.length === 0, newer, older, quiet, out }
  })
  await check('one-agents-use.plan.4 a warning near the end is not a no, a no brings no figure of its own, and what was told in passing leaves the other windows with their time', async () => {
    const five = { five_hour: { utilization: 0.87, resetsAt: (T + HOUR) / 1000 } }, fold = (status, more = {}) => M.foldRateLimit(M.RATE_LIMIT_NONE, { type: 'rate-limit', status, overage: false, windows: five, ...more }, T + 5)
    const claude = claudeUse({ five_hour: { utilization: 42, resets_at: null }, seven_day_opus: { utilization: 90, resets_at: null }, seven_day_oauth_apps: { utilization: 5, resets_at: null } })
    const warned = (await reader({ claude, told: fold('allowed_warning') }).of('claude')).plan, no = M.claudeTold(M.foldRateLimit(M.RATE_LIMIT_NONE, { type: 'rate-limit', status: 'rejected', overage: false, windows: {} }, T + 5))
    return {
      pass: warned.stopped === undefined && M.planRoom(warned, T + 5).kind === 'near' && say(warned.windows.map((w) => [w.name, w.used, w.only ?? null, w.at ?? null])) === say([['5 hours', 0.87, null, null], ['7 days', 0.9, 'Opus', T]]) &&
        no.stopped === true && no.windows.length === 0 && no.opensAt === undefined && M.planRoom(no, T + 6).kind === 'out' && M.planRoom(no, T + 24 * HOUR).kind === 'open',
      warned, no
    }
  })
  await check('one-agents-use.plan.3 only a figure that holds now slows anybody down: an old window, another model\'s or none does not', () => {
    const use = (windows, more = {}) => ({ kind: 'reported', at: T, windows, ...more }), w = (used, o = {}) => ({ name: '5 hours', used, resetsAt: T + HOUR, ...o })
    const opus = { value: 'opus', name: 'Opus 5', says: '' }, kind = (u, m) => M.planRoom(u, T, m).kind
    const got = [kind(undefined), kind({ kind: 'silent', why: 'x' }), kind(use([w(0.5)])), kind(use([w(M.NEAR)])), kind(use([w(1)])), kind(use([w(1, { resetsAt: T - 1 })])), kind(use([w(1, { only: 'Opus' })])), kind(use([w(1, { only: 'Opus' })]), opus), kind(use([w(0.4)], { stopped: true })), kind(use([w(0.4, { resetsAt: T - 1 })], { stopped: true })), kind(use([], { stopped: true }))]
    const near = M.planRoom(use([w(1, { only: 'Codex-Spark' })]), T, { value: 'codex', name: 'Codex', says: '' }).kind
    const both = M.planRoom(use([w(1), w(1, { name: '7 days', resetsAt: T + 9 * HOUR })]), T)
    return { pass: got.join() === 'open,open,open,near,out,open,open,out,out,open,out' && both.until === T + 9 * HOUR && near === 'open', got, both, near }
  })
  await check('one-agents-use.who.1 nothing that says who is signed in leaves main', async () => {
    const all = say(await reader({ codex: codexUse({ ordinaryUsageAllowed: true, rateLimits: bucket(), rateLimitsByLimitId: null, accountId: 'acct-1' }), claude: { ...said.claude, initialize: { ...said.claude.initialize, account: { email: 'someone@example.invalid', organization: 'Org' } } } }).read())
    return { pass: !/example\.invalid|acct-1|Org\b/.test(all) && all.includes('"signedIn":true'), all }
  })
  await check('one-agents-use.fix.1 a CLI that is not there or not signed in is named with the line that puts it right, and a doubt is said as a doubt', async () => {
    const w = await reader({ installed: ['claude', 'codex', 'copilot'], clis: [{ name: 'claude', path: '/bin/claude', signIn: 'none' }, { name: 'copilot', path: '/x', signIn: 'found' }] }).read(), p = (b, on = false) => M.engineProblem(w, b, on)
    return {
      pass: p('codex').why === 'Nobody is signed in to Codex' && p('codex').line === 'codex login' && p('codex').maybe === undefined && p('claude').maybe === true && p('copilot') === null && p('gemini').why.includes('switched off') && p('gemini', true).why === 'Gemini CLI is not installed' && p('gemini', true).line.includes('gemini') && M.engineProblem([], 'claude', false) === null,
      codex: p('codex'), claude: p('claude'), gemini: p('gemini', true), copilot: p('copilot')
    }
  })

  const hand = (n) => M.emptyTeammate(n.toLowerCase(), n), three = ['Ada', 'Bram', 'Cleo'].map(hand), four = [...three, hand('Dov')]
  const both = await reader({ codex: codexUse({ ordinaryUsageAllowed: true, rateLimits: bucket(), rateLimitsByLimitId: null }), clis: [{ name: 'claude', path: '/x', signIn: 'found' }] }).read()
  const alone = await reader({ clis: [{ name: 'claude', path: '/x', signIn: 'found' }] }).read()
  const staff = (o) => M.staff({ hands: three, tasks: [{ title: 'Read mixed lengths' }], facts: both, optIn: false, at: T, ...o })
  await check('one-agents-use.staff.1 with a second maker ready one of three runs on it, and the reason is one line', () => {
    const s = staff({}), e = s[0]?.engine
    return { pass: s.length === 1 && s[0].id === 'cleo' && e.backend === 'codex' && e.model === undefined && e.by === 'lead' && /Codex/.test(e.why) && !e.why.includes('\n') && staff({ facts: alone }).length === 0 && staff({ facts: [] }).length === 0, s }
  })
  await check('one-agents-use.staff.2 the lighter model is the one its maker calls right for small work, and only small work brings it', () => {
    const tasks = [{ title: 'Fix the typo', small: true }], s = staff({ tasks }), light = s.find((t) => t.engine.model !== undefined), list = M.factsOf(both, 'claude').models.models
    const named = list.find((m) => m.value === light?.engine.model), mixed = [...tasks, { title: 'Rework the parser' }]
    return { pass: light.id === 'ada' && named.says.includes('simpler tasks') && light.engine.why.includes(named.says) && staff({ tasks: mixed }).every((t) => t.engine.model === undefined) && staff({ tasks: mixed, hands: four }).some((t) => t.engine.model === named.value), s, named }
  })
  await check('one-agents-use.staff.3 an agent somebody has chosen for is left alone, and a full plan gets nobody', () => {
    const mine = three.map((t) => ({ ...t, engine: { backend: 'claude', by: 'you', at: 1 } })), full = both.map((f) => (f.backend.startsWith('codex') ? { ...f, plan: { kind: 'reported', at: T, windows: [{ name: '5 hours', used: 1, resetsAt: T + HOUR }] } } : f))
    return { pass: staff({ hands: mine, tasks: [{ title: 'x', small: true }] }).length === 0 && staff({ facts: full }).length === 0, full: staff({ facts: full }) }
  })
  await check('one-agents-use.staff.4 with the usual CLI missing everybody runs on one that is there, and it says why', async () => {
    const facts = both.map((f) => (f.backend === 'claude' ? { ...f, installed: false } : f)), s = staff({ facts })
    return { pass: s.length === 3 && s.every((t) => t.engine.backend === 'codex' && t.engine.why.startsWith('Claude Code is not installed')), s }
  })
  await check('one-agents-use.rank.1 whoever checks is first of another maker than the builder, and a light model builds small work and nothing else', () => {
    const [a, b, c] = three, x = { ...c, engine: { backend: 'codex', by: 'lead', at: 1 } }, light = { ...b, engine: { model: M.lightModel(M.factsOf(both, 'claude')).value, by: 'lead', at: 1 } }
    const on = (t) => t.engine ?? {}, order = (who, piece) => [...who].sort((p, q) => M.rankFor(on(p), piece, both) - M.rankFor(on(q), piece, both)).map((t) => t.id).join()
    const got = [order([light, b, x], { stage: 'breaking', builders: [on(a)] }), order([light, a], { stage: 'building', builders: [], small: true }), order([light, a], { stage: 'building', builders: [] }), order([a, x], { stage: 'reading', builders: [on(x)] })]
    return { pass: got.join('|') === 'cleo,bram,bram|bram,ada|ada,bram|ada,cleo', got }
  })
  await check('one-agents-use.staff.5 with the usual one missing and two makers ready the last of three is of the other, and a full plan gets no lighter model of its own', () => {
    const two = [...both.map((f) => (f.backend === 'claude' ? { ...f, installed: false } : f.backend === 'copilot' ? { ...f, installed: true, signIn: 'found', signedIn: undefined } : f))], out = both.map((f) => (f.backend === 'claude' ? { ...f, plan: { kind: 'reported', at: T, windows: [{ name: '5 hours', used: 1, resetsAt: T + HOUR }] } } : f))
    const made = new Set(staff({ facts: two }).map((t) => M.BACKENDS[t.engine.backend].binary)), light = staff({ facts: out, tasks: [{ title: 'x', small: true }] })
    // One of them already has yours: whoever is last still gets the other maker.
    const mine = staff({ facts: two, hands: three.map((t, i) => (i === 0 ? { ...t, engine: { backend: 'codex', by: 'you', at: 1 } } : t)) }).map((t) => M.BACKENDS[t.engine.backend].binary)
    return { pass: mine.join() === 'codex,copilot' && made.size === 2 && light.every((t) => t.engine.model === undefined), made: [...made], mine, light }
  })
  await check('one-agents-use.names.1 no model is named in the code that chooses', () => {
    const src = ['src/shared/agent-choice.ts', 'src/shared/agent-engine.ts', 'src/shared/plan-use.ts', 'src/shared/agent-support.ts', 'src/main/plan-use.ts'].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n')
    const found = src.match(/\b(opus|sonnet|haiku|fable|gpt-?\d|gemini-\d)\b/gi)
    return { pass: found === null, found }
  })
  const bad = results.filter((r) => !r.pass)
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`)
  process.exit(bad.length ? 1 : 0)
})()
