/** M54 — the real entry for `tc`: a socket connect and the process's own io. */
import { createConnection } from 'node:net'
import { runCli, type Connect } from './tc'
import { runInit } from './tc-init'
import { runProof, runVerify } from './tc-verify'

const connect: Connect = (path, line) => new Promise((resolve, reject) => {
  const sock = createConnection(path)
  let buf = ''
  sock.setEncoding('utf8')
  sock.on('data', (d: string) => { buf += d })
  sock.on('end', () => resolve(buf))
  sock.on('error', reject)
  sock.write(line)
})

// M487. `tc mcp` owns stdin and stdout for the protocol, so it never reaches
// runCli, which writes a reply to stdout. The SDK is loaded only on this
// path: a plain `tc list` must not pay for (or break on) a module it never uses.
if (process.argv[2] === 'mcp') {
  void (async () => {
    const [{ createMcpServer }, { StdioServerTransport }] = await Promise.all([import('./mcp'), import('@modelcontextprotocol/sdk/server/stdio.js')])
    const server = createMcpServer({ env: process.env, connect, version: '6' })
    await server.connect(new StdioServerTransport())
  })().catch((error: unknown) => {
    process.stderr.write(`tc mcp: ${String(error)}\n`)
    process.exitCode = 2
  })
} else if (process.argv[2] === 'init') {
  // M854 (WF4). `tc init` writes a file in the repository and talks to no app,
  // so it never reaches runCli (which would ask the socket and exit 2 with no app).
  void runInit(process.argv.slice(3), process.env, {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s)
  }).then((code) => { process.exitCode = code })
} else if (process.argv[2] === 'verify' || process.argv[2] === 'proof') {
  // M930. A file and a repository; no app is asked, so a CI machine can run them.
  void (process.argv[2] === 'verify' ? runVerify : runProof)(process.argv.slice(3), process.env, {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s)
  }).then((code) => { process.exitCode = code })
} else {
  // M534 (G4). `tc hook` runs inside claude's Stop and Notification hooks,
  // which wait for it: an app that stops answering must not hold claude's
  // turn. Two seconds, then a silent exit 0 (the bell still works).
  if (process.argv[2] === 'hook') setTimeout(() => process.exit(0), 2000).unref()
  void runCli(process.argv.slice(2), process.env, connect, {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s)
  }).then((code) => { process.exitCode = code })
}
