/* M722. The probe that recorded this folder's .log files: spawns `codex app-server`
   with CODEX_HOME pointed at a scratch folder and prints every line it writes (->)
   and reads (<-). Usage: node probe-client.cjs <cwd> <codex-home> interrupt
   (start a thread, send a turn, interrupt it) or ... resume <thread-id>. Run by
   hand on a machine with codex installed; nothing in verify runs it.
   M848. `turn` mode (any mode but interrupt) sends one turn and waits for it;
   CODEX_BIN=<path> runs that binary instead of `npx codex`; any
   `*/requestApproval` is answered { decision: $DECISION } (default accept).
   turn-0175.log and approval-0175.log were recorded this way, against
   codex-cli 0.175.0 with a model_providers entry in CODEX_HOME/config.toml
   pointing at ../acp-more/fake-models.cjs. */
const { spawn } = require('node:child_process')
const [cwd, home, mode, tid] = process.argv.slice(2)
const p = spawn(process.env.CODEX_BIN || 'npx', process.env.CODEX_BIN ? ['app-server'] : ['codex', 'app-server'], { cwd, env: { ...process.env, CODEX_HOME: home } })
let buf = ''
const send = (o) => { const l = JSON.stringify(o); console.log('-> ' + l); p.stdin.write(l + '\n') }
p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); console.log('<- ' + l); onLine(JSON.parse(l)) } })
let thread, turn
function onLine(m) {
  if (typeof m.method === 'string' && m.method.endsWith('/requestApproval') && m.id !== undefined) send({ id: m.id, result: { decision: process.env.DECISION || 'accept' } })
  if (m.id === 1) { send({ method: 'initialized' }); send(mode === 'resume' ? { id: 2, method: 'thread/resume', params: { threadId: tid, cwd } } : { id: 2, method: 'thread/start', params: { cwd, approvalPolicy: 'on-request', sandbox: 'read-only' } }) }
  if (m.id === 2 && mode === 'resume') setTimeout(() => p.kill(), 300)
  if (m.id === 2 && m.result && mode !== 'resume') { thread = m.result.thread.id; send({ id: 3, method: 'turn/start', params: { threadId: thread, input: [{ type: 'text', text: 'say hi', text_elements: [] }] } }) }
  if (m.method === 'turn/started' && mode === 'interrupt') { turn = m.params.turn.id; setTimeout(() => send({ id: 4, method: 'turn/interrupt', params: { threadId: thread, turnId: turn } }), 800) }
  if (m.method === 'turn/completed') setTimeout(() => p.kill(), 300)
}
send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'terminal-canvas', title: 'Terminal Canvas', version: '6' }, capabilities: null } })
setTimeout(() => p.kill(), 15000)
