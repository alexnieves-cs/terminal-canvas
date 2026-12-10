/* M847/M848. A scripted MODEL server, so a real agent CLI can be recorded in a
   place that cannot reach (and holds no key for) any vendor's model. The CLI is
   real: every ACP line, permission request and session file in the recordings
   is its own. Only the model's answers are scripted, and every recording says so.
   Serves three wire shapes on one port:
     Gemini   POST /v1beta/models/<m>:streamGenerateContent | :generateContent | :countTokens
     OpenAI   POST /v1/chat/completions (stream)            (opencode's custom provider)
     OpenAI   POST /v1/responses (stream)                   (codex's custom provider)
   SCRIPT=pong answers "pong". SCRIPT=shell first asks for one shell command
   (CMD, default echo probe-ok), then answers with its output. Usage: node fake-models.cjs <port>
   Run by hand; nothing in verify runs it. */
const http = require('node:http')
const port = Number(process.argv[2] || 8787)
const script = process.env.SCRIPT || 'pong'
const usage = { input: 1200, cached: 200, output: 7 }
let calls = 0
const sse = (res) => res.writeHead(200, { 'content-type': 'text/event-stream' })
// A request that already carries a tool's answer (Gemini's functionResponse,
// OpenAI's role: tool message) gets the closing text instead of a second call.
const hasToolResult = (body) => /"functionResponse"|"role":"tool"/.test(JSON.stringify(body))
const command = process.env.CMD || 'echo probe-ok'

function gemini(req, res, body) {
  const url = req.url
  if (url.includes(':countTokens')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ totalTokens: 42 })); return }
  const wantTool = script === 'shell' && !hasToolResult(body) && Array.isArray(body.tools) && body.tools.length > 0
  const parts = wantTool ? [{ functionCall: { name: 'run_shell_command', args: { command, description: 'the probe command' } } }] : [{ text: script === 'shell' ? 'The command printed probe-ok.' : 'pong' }]
  const chunk = { candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP', index: 0 }], usageMetadata: { promptTokenCount: usage.input, candidatesTokenCount: usage.output, cachedContentTokenCount: usage.cached, totalTokenCount: usage.input + usage.output }, modelVersion: 'gemini-2.5-pro' }
  if (url.includes(':streamGenerateContent')) { sse(res); res.write('data: ' + JSON.stringify(chunk) + '\r\n\r\n'); res.end(); return }
  // A non-streamed call is the CLI's own router asking which model to use: it wants JSON text.
  const routed = { ...chunk, candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ reasoning: 'scripted', model_choice: 'pro' }) }] }, finishReason: 'STOP', index: 0 }] }
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(routed))
}

function chat(req, res, body) {
  const wantTool = script === 'shell' && !hasToolResult(body) && Array.isArray(body.tools) && body.tools.some((t) => t.function && t.function.name === 'bash')
  sse(res)
  const base = { id: 'chatcmpl-probe', object: 'chat.completion.chunk', created: 1765339200, model: body.model }
  if (wantTool) {
    res.write('data: ' + JSON.stringify({ ...base, choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'call_probe', type: 'function', function: { name: 'bash', arguments: JSON.stringify({ command, description: 'the probe command' }) } }] }, finish_reason: null }] }) + '\n\n')
    res.write('data: ' + JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }) + '\n\n')
  } else {
    const text = script === 'shell' ? 'The command printed probe-ok.' : 'pong'
    res.write('data: ' + JSON.stringify({ ...base, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] }) + '\n\n')
    res.write('data: ' + JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n')
  }
  res.write('data: ' + JSON.stringify({ ...base, choices: [], usage: { prompt_tokens: usage.input, completion_tokens: usage.output, total_tokens: usage.input + usage.output, prompt_tokens_details: { cached_tokens: usage.cached } } }) + '\n\n')
  res.write('data: [DONE]\n\n'); res.end()
}

function responses(req, res, body) {
  sse(res)
  const id = 'resp_probe_' + (++calls)
  const ev = (type, data) => res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...data }) + '\n\n')
  // codex's tool answers come back as function_call_output input items.
  const wantTool = script === 'shell' && !JSON.stringify(body.input || []).includes('function_call_output')
  const text = script === 'shell' ? 'The command printed probe-ok.' : 'pong'
  const item = wantTool
    ? { type: 'function_call', id: 'fc_probe_' + calls, call_id: 'call_probe', name: 'exec_command', status: 'completed', arguments: JSON.stringify({ cmd: command, sandbox_permissions: 'require_escalated', justification: 'the probe command writes a file' }) }
    : { type: 'message', id: 'msg_probe_' + calls, role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] }
  ev('response.created', { response: { id, object: 'response', status: 'in_progress', model: body.model, output: [] } })
  if (wantTool) {
    ev('response.output_item.added', { output_index: 0, item: { ...item, status: 'in_progress', arguments: '' } })
    ev('response.function_call_arguments.done', { item_id: item.id, output_index: 0, arguments: item.arguments })
  } else {
    ev('response.output_item.added', { output_index: 0, item: { ...item, status: 'in_progress', content: [] } })
    ev('response.output_text.delta', { item_id: item.id, output_index: 0, content_index: 0, delta: text })
  }
  ev('response.output_item.done', { output_index: 0, item })
  ev('response.completed', { response: { id, object: 'response', status: 'completed', model: body.model, output: [item], usage: { input_tokens: usage.input, input_tokens_details: { cached_tokens: usage.cached }, output_tokens: usage.output, output_tokens_details: { reasoning_tokens: 3 }, total_tokens: usage.input + usage.output } } })
  res.end()
}

http.createServer((req, res) => {
  let raw = ''
  req.on('data', (d) => { raw += d })
  req.on('end', () => {
    let body = {}
    try { body = JSON.parse(raw || '{}') } catch {}
    const tools = Array.isArray(body.tools) ? body.tools.map((t) => t.name || (t.function && t.function.name) || t.type).join(',') : ''
    process.stderr.write(`${req.method} ${req.url}${process.env.TOOLS ? ' tools=' + tools : ''}\n`)
    if (req.url.startsWith('/v1beta/models/')) return gemini(req, res, body)
    if (req.url.startsWith('/v1/chat/completions')) return chat(req, res, body)
    if (req.url.startsWith('/v1/responses')) return responses(req, res, body)
    if (req.url.startsWith('/v1/models')) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ object: 'list', data: [{ id: 'probe-model', object: 'model' }] })); return }
    res.writeHead(404); res.end('{}')
  })
}).listen(port, '127.0.0.1', () => process.stderr.write(`fake models on ${port} (${script})\n`))
