/* M847. Records any ACP agent the way the app talks to it: both client
   capabilities DECLINED (shared/acp-transcript.ts ACP_CLIENT_CAPABILITIES),
   clientInfo terminal-canvas. Each log line is "-> " (client to agent),
   "<- " (agent to client) or "## " (a note: stderr, exit, an error).
   LOAD=<id> loads that session instead of session/new; CANCEL=<ms> cancels the prompt.
   Usage: node probe-client.cjs <cwd> <out.log> <prompt> <command> [args...]
   Run by hand; nothing in verify runs it. With HOME pointed at an empty
   folder it records the signed-out path, which is what the cloud can reach. */
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const [cwd, out, prompt, command, ...args] = process.argv.slice(2)
const log = fs.createWriteStream(out)
const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] })
child.stderr.on('data', (d) => log.write('## stderr ' + JSON.stringify(String(d).slice(0, 400)) + '\n'))
let nextId = 1
const pending = new Map()
const send = (obj) => { const s = JSON.stringify(obj); log.write('-> ' + s + '\n'); child.stdin.write(s + '\n') }
const request = (method, params) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); send({ jsonrpc: '2.0', id, method, params }) })
let buf = ''
child.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) onLine(line) }
})
function onLine(line) {
  log.write('<- ' + line + '\n')
  let msg
  try { msg = JSON.parse(line) } catch { return }
  if (msg.id !== undefined && msg.method === undefined) { const p = pending.get(msg.id); if (p) { pending.delete(msg.id); msg.error ? p.rej(msg.error) : p.res(msg.result) } return }
  if (msg.method === 'session/request_permission') {
    const opts = msg.params.options || []
    const allow = opts.find((o) => o.kind === 'allow_once') || opts[0]
    send({ jsonrpc: '2.0', id: msg.id, result: { outcome: { outcome: 'selected', optionId: allow.optionId } } })
  }
}
const timer = setTimeout(() => { log.write('## timeout\n'); child.kill() }, 60000)
;(async () => {
  try {
    await request('initialize', { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }, clientInfo: { name: 'terminal-canvas', version: '3' } })
    // LOAD=<session id> resumes an earlier session instead of starting one.
    const sessionId = process.env.LOAD
      ? (await request('session/load', { sessionId: process.env.LOAD, cwd, mcpServers: [] }), process.env.LOAD)
      : (await request('session/new', { cwd, mcpServers: [] })).sessionId
    // CANCEL=<ms> sends session/cancel that long after the prompt.
    if (process.env.CANCEL) setTimeout(() => send({ jsonrpc: '2.0', method: 'session/cancel', params: { sessionId } }), Number(process.env.CANCEL))
    await request('session/prompt', { sessionId, prompt: [{ type: 'text', text: prompt }] })
  } catch (e) { log.write('## error ' + JSON.stringify(e) + '\n') }
  clearTimeout(timer)
  child.stdin.end()
  setTimeout(() => { child.kill(); setTimeout(() => log.end(), 200) }, 1500)
})()
child.on('exit', (c, sig) => log.write('## exit ' + c + ' ' + sig + '\n'))
