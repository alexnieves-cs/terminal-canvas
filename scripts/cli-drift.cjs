/* `npm run cli-drift` (M842, AG3): the weekly agent-CLI drift watch.

   The agent CLIs change under the app. M723 found codex refusing a flag the
   app passed, and a user would have found it first. This installs the NEWEST
   release of every CLI in AGENT_SUPPORT (src/shared/agent-support.ts) that
   ships on npm, into a throwaway prefix, and checks three things against it:

     1. the package still installs the binary the preset runs (`command`);
     2. `<command> --help` still runs;
     3. every flag the app passes that CLI is still in its help text. The
        flags come from the argv builders the app really calls (the same
        builders handcheck's flag arms read), so a flag added to them later
        is covered without editing this file.

   No secret and no sign-in: `--help` needs neither. A CLI installed by a
   vendor script (curl | bash, uv) is listed as "not watched" rather than
   fetched and run, because running a remote script weekly on a schedule is
   a bigger door than this check is worth.

   Writes out/cli-drift/report.md and report.json, and prints the report.
   Exits 0 whatever it finds: the workflow turns drift into an issue, and a
   red job would only say the same thing louder. `--self-test` checks the
   pure parts offline. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs')
const { execFile } = require('node:child_process')
const { tmpdir } = require('node:os')

const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'out', 'cli-drift')

const loadApp = () => {
  const bundle = join(ROOT, 'out', 'verify', 'cli-drift-entry.cjs')
  buildSync({
    stdin: {
      contents: [
        "module.exports = {",
        "  ...require('./src/shared/agent-support.ts'),",
        "  ...require('./src/main/agent-session-args.ts'),",
        "  codexArgs: require('./src/shared/codex-transcript.ts').codexArgs,",
        "  copilotArgs: require('./src/shared/copilot-transcript.ts').copilotArgs,",
        "  BACKENDS: require('./src/shared/agent-backends.ts').BACKENDS",
        "}"
      ].join('\n'),
      resolveDir: ROOT,
      loader: 'js'
    },
    outfile: bundle,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['electron'],
    alias: { '@shared': join(ROOT, 'src', 'shared') },
    logLevel: 'silent'
  })
  return require(bundle)
}

/* The flags the app passes each CLI, where they must appear. `help` names the
   argv of the help command that must list them. A row with no entry here is
   one the app only starts in a terminal with no flags of its own, so only
   (1) and (2) apply to it. */
const flagPlan = (app) => {
  const flagsOf = (argv) => [...new Set(argv.filter((a) => /^-/.test(a)).map((a) => a.split('=')[0]))]
  const claude = [
    ...app.headlessArgs({ sessionId: 'x', resume: false, agentOptions: { permissionMode: 'plan', effort: 'high', model: 'opus' }, appendSystemPrompt: app.NO_PUBLISH_SENTENCE }),
    ...app.headlessArgs({ sessionId: 'x', resume: true }),
    ...(app.BACKENDS.claude && app.BACKENDS.claude.sandboxArgs || [])
  ]
  const codex = app.codexArgs({ cwd: '/w', text: 'x', resume: false, sessionId: 'x', agentOptions: { model: 'm', sandbox: 'read-only', approvalPolicy: 'on-request' } })
  const at = codex.indexOf('exec')
  const copilot = [...app.copilotArgs({ cwd: '/w', text: 'x', resume: true, sessionId: 'x', agentOptions: { model: 'm' }, attachments: ['/w/a.png'] }), ...(app.BACKENDS.copilot.sandboxArgs || [])]
  return {
    claude: [{ help: ['--help'], flags: flagsOf(claude) }],
    codex: [
      // Before `exec` are global options (codex --help); the rest are exec's.
      { help: ['--help'], flags: flagsOf(codex.slice(0, at)) },
      { help: ['exec', '--help'], flags: flagsOf(codex.slice(at)) },
      // The opt-in app-server door (M722) is a subcommand, not a flag.
      { help: ['app-server', '--help'], flags: [] }
    ],
    // `--acp` is the opt-in ACP door (backend-adapters.ts).
    copilot: [{ help: ['--help'], flags: [...flagsOf(copilot), '--acp'] }]
  }
}

/* The npm package in an install line, or null for a script install. */
const npmPackage = (install) => {
  const m = String(install).match(/^npm (?:install|i) -g (@?[a-z0-9][\w.-]*(?:\/[\w.-]+)?)(?:@[\w.-]+)?$/i)
  return m ? m[1] : null
}

/* A long flag is found as a substring, as handcheck's arms do: help text
   wraps and decorates (`--resume [value]`, `--model <model>`). A short flag
   (`-p`, `-C`) must stand alone, or every hyphen would match it. */
const inHelp = (flag, help) => /^--/.test(flag)
  ? help.includes(flag)
  : new RegExp(`(^|[\\s,])${flag.replace(/[-]/g, '\\-')}(\\s|\\[|$|,|=)`, 'm').test(help)

const run = (cmd, args, opts = {}) => new Promise((resolve) => {
  execFile(cmd, args, { encoding: 'utf8', timeout: opts.timeoutMs || 60000, maxBuffer: 32 * 1024 * 1024, cwd: opts.cwd, env: { ...process.env, CI: '1', NO_COLOR: '1', ...(opts.env || {}) } },
    (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: String(stdout || '') + String(stderr || '') }))
})

const latest = async (pkg) => {
  const res = await fetch(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/latest`, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`npm registry ${res.status} for ${pkg}`)
  return res.json()
}

const checkRow = async (row, plan) => {
  const pkg = npmPackage(row.install)
  if (pkg === null) return { id: row.id, label: row.label, watched: false, why: `installed by \`${row.install.split(' ')[0]}\`, not npm` }
  const r = { id: row.id, label: row.label, watched: true, pkg, problems: [], checked: 0 }
  let meta
  try { meta = await latest(pkg) } catch (e) { r.problems.push(`could not read the newest release: ${e.message}`); return r }
  r.version = meta.version
  const bins = typeof meta.bin === 'string' ? { [meta.name.split('/').pop()]: meta.bin } : (meta.bin || {})
  if (meta.deprecated) r.problems.push(`the package is deprecated: ${String(meta.deprecated).slice(0, 200)}`)
  if (!(row.command in bins)) r.problems.push(`version ${meta.version} installs ${Object.keys(bins).map((b) => '`' + b + '`').join(', ') || 'no binary'}, not \`${row.command}\``)
  const prefix = mkdtempSync(join(tmpdir(), `tc-drift-${row.id}-`))
  try {
    const inst = await run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', '--prefix', prefix, `${pkg}@${meta.version}`], { timeoutMs: 300000 })
    if (inst.code !== 0) { r.problems.push(`npm install failed: ${inst.out.trim().split('\n').slice(-3).join(' ').slice(0, 300)}`); return r }
    const bin = join(prefix, 'node_modules', '.bin', row.command)
    if (!existsSync(bin)) return r
    // HOME is the throwaway prefix, so no CLI reads or writes a real config.
    const env = { HOME: prefix, XDG_CONFIG_HOME: join(prefix, '.config') }
    for (const step of plan[row.id] || [{ help: ['--help'], flags: [] }]) {
      const help = await run(bin, step.help, { env, cwd: prefix })
      if (help.code !== 0 && help.out.trim() === '') { r.problems.push(`\`${row.command} ${step.help.join(' ')}\` exited ${help.code} with no output`); continue }
      const missing = step.flags.filter((f) => !inHelp(f, help.out))
      r.checked += step.flags.length
      if (missing.length) r.problems.push(`\`${row.command} ${step.help.join(' ')}\` no longer lists ${missing.map((f) => '`' + f + '`').join(', ')}`)
    }
  } finally {
    rmSync(prefix, { recursive: true, force: true })
  }
  return r
}

const report = (rows, when) => {
  const drift = rows.filter((r) => r.watched && r.problems.length)
  const lines = [
    `Agent CLI drift watch, ${when}. ${drift.length ? `**${drift.length} of the watched CLIs drifted.**` : 'No drift.'}`,
    '',
    '| CLI | Newest | Flags checked | Result |',
    '|---|---|---|---|',
    ...rows.map((r) => r.watched
      ? `| ${r.label} (\`${r.pkg}\`) | ${r.version || '?'} | ${r.checked} | ${r.problems.length ? r.problems.join('<br>') : 'OK'} |`
      : `| ${r.label} | | | not watched: ${r.why} |`),
    '',
    'The flags are the ones the app builds for each CLI (`scripts/cli-drift.cjs`). The rows are `AGENT_SUPPORT` in `src/shared/agent-support.ts`; a fix there updates the guide, the doctor and the presets together.'
  ]
  return { drift: drift.length, text: lines.join('\n') }
}

const selfTest = () => {
  let bad = 0
  const ok = (id, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${id}`); if (!cond) bad++ }
  ok('drift.1 npm install lines give their package', npmPackage('npm install -g @anthropic-ai/claude-code') === '@anthropic-ai/claude-code' && npmPackage('npm i -g foo@latest') === 'foo')
  ok('drift.2 a script install is not npm', npmPackage('curl -fsSL https://x/install | bash') === null && npmPackage('uv tool install kimi-cli') === null)
  ok('drift.3 a long flag is found inside decorated help', inHelp('--resume', '  -r, --resume [value]  resume'))
  ok('drift.4 a short flag must stand alone', inHelp('-p', '  -p, --print') && !inHelp('-p', '  --no-pager'))
  const app = loadApp()
  const plan = flagPlan(app)
  ok('drift.5 claude gets the headless flags', plan.claude[0].flags.includes('--output-format') && plan.claude[0].flags.includes('--disallowed-tools') && plan.claude[0].flags.length > 5)
  ok('drift.6 codex splits global and exec flags, and checks app-server', plan.codex[0].flags.length > 0 && plan.codex[1].flags.length > 0 && plan.codex[2].help[0] === 'app-server')
  ok('drift.7 copilot checks the sandbox flags and --acp', plan.copilot[0].flags.includes('--deny-tool') && plan.copilot[0].flags.includes('--acp'))
  ok('drift.8 every flag plan names a row in AGENT_SUPPORT', Object.keys(plan).every((id) => app.AGENT_SUPPORT.some((r) => r.id === id)))
  const t = report([{ id: 'a', label: 'A', watched: true, pkg: 'a', version: '1.0.0', checked: 3, problems: ['`a --help` no longer lists `--x`'] }, { id: 'b', label: 'B', watched: false, why: 'x' }], 'd')
  ok('drift.9 the report counts drift and names the flag', t.drift === 1 && t.text.includes('no longer lists `--x`'))
  ok('drift.10 no em dash in the report', !/—/.test(t.text))
  if (bad) { console.log(`FAILED: ${bad}`); process.exit(1) }
  console.log('cli-drift self-test passed')
}

const main = async () => {
  if (process.argv.includes('--self-test')) return selfTest()
  const app = loadApp()
  const plan = flagPlan(app)
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean)
  const rows = []
  for (const row of app.AGENT_SUPPORT) {
    if (only.length && !only.includes(row.id)) continue
    const r = await checkRow(row, plan)
    console.log(`${r.watched ? (r.problems.length ? 'DRIFT' : 'OK   ') : 'SKIP '} ${row.id}${r.version ? ' ' + r.version : ''}${r.watched ? ` (${r.checked} flags)` : ''}${r.problems && r.problems.length ? ': ' + r.problems.join('; ') : ''}`)
    rows.push(r)
  }
  const out = report(rows, new Date().toISOString().slice(0, 10))
  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, 'report.md'), out.text + '\n')
  writeFileSync(join(OUT, 'report.json'), JSON.stringify({ drift: out.drift, rows }, null, 2) + '\n')
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, out.text + '\n', { flag: 'a' })
  console.log(`\n${out.drift ? out.drift + ' drifted' : 'no drift'}; report at out/cli-drift/report.md`)
}

main().catch((e) => { console.error(e && e.stack || e); process.exit(1) })
