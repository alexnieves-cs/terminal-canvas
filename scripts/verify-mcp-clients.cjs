/* Run with: node scripts/verify-mcp-clients.cjs
   M851 (WF8, the app half). The Environment report gives copy-ready MCP
   setup for Claude Code, Codex, Cursor, VS Code and Gemini CLI, built from
   the real path of this install's `tc` (src/shared/mcp-clients.ts), the same
   shapes docs/guide/mcp.md gives (M816). Plain node; the palette rows are
   driven from a report fixture through the built module. */
'use strict'
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const { existsSync, readFileSync } = require('node:fs')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const alias = { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
let m
let rowsMod
let loadError
try {
  const entry = join(ROOT, 'src/shared/mcp-clients.ts')
  if (!existsSync(entry)) throw new Error('src/shared/mcp-clients.ts does not exist')
  buildSync({ entryPoints: [entry], outfile: join(ROOT, 'out/verify/mcp-clients.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias })
  m = require(join(ROOT, 'out/verify/mcp-clients.cjs'))
  buildSync({ entryPoints: [join(ROOT, 'src/renderer/palette/commands/environment-rows.ts')], outfile: join(ROOT, 'out/verify/mcp-clients-rows.cjs'), bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias })
  rowsMod = require(join(ROOT, 'out/verify/mcp-clients-rows.cjs'))
} catch (error) { loadError = error.message }
const check = (id, test) => {
  try {
    if (typeof m?.mcpClientSnippets !== 'function') { ok(id, false, loadError ?? 'mcpClientSnippets is absent'); return }
    const r = test()
    ok(id, r.pass, JSON.stringify(r.detail))
  } catch (error) { ok(id, false, error.message) }
}
const TC = '/Users/ana "q"/Library/Application Support/Terminal Canvas/bin/tc'
const byId = (list, id) => list.find((s) => s.id === id)

check('mcp-clients.1 the five clients the plan names, each with where its config goes', () => {
  const s = m.mcpClientSnippets(TC)
  const ids = s.map((x) => x.id)
  return { pass: JSON.stringify(ids) === JSON.stringify(['claude', 'codex', 'cursor', 'vscode', 'gemini']) && s.every((x) => x.client !== '' && x.where !== '' && x.text !== ''), detail: ids }
})
check('mcp-clients.2 the command lines quote the real path for sh, so a space or a quote in it survives a paste', () => {
  const s = m.mcpClientSnippets(TC)
  const want = (cli) => `${cli} mcp add terminal-canvas -- "/Users/ana \\"q\\"/Library/Application Support/Terminal Canvas/bin/tc" mcp`
  return { pass: byId(s, 'claude').text === want('claude') && byId(s, 'codex').text === want('codex'), detail: [byId(s, 'claude').text, byId(s, 'codex').text] }
})
check('mcp-clients.3 the JSON configs parse, use each client\'s own key (VS Code: servers with type stdio; Cursor and Gemini: mcpServers) and carry the real path, no YOU to replace', () => {
  const s = m.mcpClientSnippets(TC)
  const cur = JSON.parse(byId(s, 'cursor').text).mcpServers['terminal-canvas']
  const vs = JSON.parse(byId(s, 'vscode').text).servers['terminal-canvas']
  const gem = JSON.parse(byId(s, 'gemini').text).mcpServers['terminal-canvas']
  const pass = [cur, vs, gem].every((e) => e.command === TC && JSON.stringify(e.args) === '["mcp"]') && vs.type === 'stdio' && !s.some((x) => /YOU/.test(x.text))
  return { pass, detail: { cur, vs, gem } }
})
check('mcp-clients.4 the guide names the same five clients and the same config keys', () => {
  const guide = readFileSync(join(ROOT, 'docs/guide/mcp.md'), 'utf8')
  const pass = /claude mcp add terminal-canvas --/.test(guide) && /codex mcp add terminal-canvas --/.test(guide) && /### Cursor[\s\S]*"mcpServers"/.test(guide) &&
    /### VS Code[\s\S]*"servers"[\s\S]*"type": "stdio"/.test(guide) && /### Gemini CLI[\s\S]*"mcpServers"/.test(guide)
  return { pass, detail: '' }
})
check('mcp-clients.rows.1 the Environment scope has a row per client that copies its snippet, and none without a tc', () => {
  const report = (control) => ({ probedAt: 1, shell: { path: '/bin/zsh', ok: true }, pathEntries: [], clis: [], tmux: { kind: 'direct', reason: 'x' }, layout: { path: '/l', backupWritten: false }, control })
  const withTc = rowsMod.buildEnvironmentRows(report({ cliPath: TC }))
  const without = rowsMod.buildEnvironmentRows(report(null))
  const mcp = withTc.filter((r) => r.id.startsWith('env.mcp.'))
  const copied = []
  const prev = globalThis.navigator
  Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async (t) => { copied.push(t) } } }, configurable: true })
  try { for (const r of mcp) r.run() } finally { Object.defineProperty(globalThis, 'navigator', { value: prev, configurable: true }) }
  const s = m.mcpClientSnippets(TC)
  const pass = mcp.length === 5 && mcp.every((r) => r.scope === 'environment' && r.hiddenAtRest === true && /^Set up MCP in /.test(r.title)) &&
    JSON.stringify(copied) === JSON.stringify(s.map((x) => x.text)) && !without.some((r) => r.id.startsWith('env.mcp.'))
  return { pass, detail: { rows: mcp.map((r) => r.title), copied: copied.length } }
})

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
if (results.some((r) => !r.pass)) process.exitCode = 1
