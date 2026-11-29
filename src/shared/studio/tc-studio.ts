/**
 * Stage 1 prototype (M702). The `tc` lines Stage 1 adds to the control socket.
 *
 * The socket is the public half of the extension API: an agent or a script
 * drives kits, wires and agent state with the same lines a person types.
 * Each line parses to one request or one refusal; nothing here acts. The
 * socket's own rule still holds: a line can never press Allow, turn a kit on
 * without the person, or approve an outward wire (those stay buttons).
 *
 *   tc kit list
 *   tc kit verify <folder>
 *   tc kit new <name>                     scaffold a kit folder from the template
 *   tc kit on <name>   / tc kit off <name>   on only asks: the person still says yes
 *   tc panel new <kind> [--at X,Y] [--name N]
 *   tc wire add <panel.port> <panel.port> [--replace]
 *   tc wire rm <wire-id>
 *   tc wire list [--panel <id>]
 *   tc agent signal --panel <id> --event <HookEvent> [--message <text>]
 *   tc <space> <verb> [--panel <id>] [args...]   a kit's own verb
 */

export type StudioRequest =
  | { verb: 'kit.list' }
  | { verb: 'kit.verify'; folder: string }
  | { verb: 'kit.new'; name: string }
  | { verb: 'kit.on'; name: string }
  | { verb: 'kit.off'; name: string }
  | { verb: 'panel.new'; kind: string; at?: [number, number]; name?: string }
  | { verb: 'wire.add'; from: { panel: string; port: string }; to: { panel: string; port: string }; replace: boolean }
  | { verb: 'wire.rm'; id: string }
  | { verb: 'wire.list'; panel?: string }
  | { verb: 'agent.signal'; panel: string; event: string; message?: string }
  | { verb: 'kit.verb'; space: string; name: string; panel?: string; args: string[] }

export type StudioParse = { ok: true; req: StudioRequest } | { ok: false; reason: string }

/** Split a line the way a shell would for these verbs: spaces, with "double" or 'single' quotes. */
export function words(line: string): string[] | null {
  const out: string[] = []
  let cur = ''
  let q: '"' | "'" | null = null
  let any = false
  for (const c of line) {
    if (q) { if (c === q) q = null; else cur += c; continue }
    if (c === '"' || c === "'") { q = c; any = true; continue }
    if (/\s/.test(c)) { if (any || cur) { out.push(cur); cur = ''; any = false } continue }
    cur += c
    any = true
  }
  if (q) return null
  if (any || cur) out.push(cur)
  return out
}

const PORT_REF = /^([A-Za-z0-9_-]{1,64})\.([a-z][a-zA-Z0-9]{0,23})$/
const ID = /^[A-Za-z0-9_-]{1,64}$/
const KIT = /^[a-z][a-z0-9-]{1,39}$/

function flags(ws: string[]): { pos: string[]; f: Record<string, string | true> } | { bad: string } {
  const pos: string[] = []
  const f: Record<string, string | true> = {}
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i]
    if (w.startsWith('--')) {
      const k = w.slice(2)
      if (!/^[a-z][a-z-]*$/.test(k)) return { bad: `${w} is not a flag` }
      const v = ws[i + 1]
      if (v !== undefined && !v.startsWith('--')) { f[k] = v; i++ } else f[k] = true
    } else pos.push(w)
  }
  return { pos, f }
}

export function parseStudioLine(line: string, kitSpaces: readonly string[] = []): StudioParse {
  const ws = words(line.trim())
  if (!ws) return { ok: false, reason: 'A quote is not closed' }
  if (ws[0] === 'tc') ws.shift()
  const [head, sub, ...rest] = ws
  const p = flags(rest)
  if ('bad' in p) return { ok: false, reason: p.bad }
  const { pos, f } = p
  if (head === 'allow' || head === 'approve' || (head === 'kit' && sub === 'grant')) return { ok: false, reason: 'Allow is yours to press' }
  const str = (k: string): string | undefined => (typeof f[k] === 'string' ? (f[k] as string) : undefined)
  if (head === 'kit') {
    if (sub === 'list') return { ok: true, req: { verb: 'kit.list' } }
    if (sub === 'verify') return pos[0] ? { ok: true, req: { verb: 'kit.verify', folder: pos[0] } } : { ok: false, reason: 'tc kit verify <folder>' }
    if (sub === 'new' || sub === 'on' || sub === 'off') {
      const name = pos[0]
      if (!name || !KIT.test(name)) return { ok: false, reason: `tc kit ${sub} <name>: lowercase letters, digits and dashes` }
      return { ok: true, req: { verb: `kit.${sub}`, name } as StudioRequest }
    }
    return { ok: false, reason: 'tc kit list | verify | new | on | off' }
  }
  if (head === 'panel') {
    if (sub !== 'new' || !pos[0]) return { ok: false, reason: 'tc panel new <kind> [--at X,Y]' }
    const at = str('at')
    let xy: [number, number] | undefined
    if (at !== undefined) {
      const m = /^(-?\d{1,6}),(-?\d{1,6})$/.exec(at)
      if (!m) return { ok: false, reason: '--at takes X,Y in canvas pixels' }
      xy = [Number(m[1]), Number(m[2])]
    }
    const name = str('name')
    return { ok: true, req: { verb: 'panel.new', kind: pos[0], ...(xy ? { at: xy } : {}), ...(name ? { name } : {}) } }
  }
  if (head === 'wire') {
    if (sub === 'add') {
      const a = PORT_REF.exec(pos[0] ?? '')
      const b = PORT_REF.exec(pos[1] ?? '')
      if (!a || !b) return { ok: false, reason: 'tc wire add <panel.port> <panel.port>' }
      return { ok: true, req: { verb: 'wire.add', from: { panel: a[1], port: a[2] }, to: { panel: b[1], port: b[2] }, replace: f.replace === true } }
    }
    if (sub === 'rm') return pos[0] && ID.test(pos[0]) ? { ok: true, req: { verb: 'wire.rm', id: pos[0] } } : { ok: false, reason: 'tc wire rm <wire-id>' }
    if (sub === 'list') { const panel = str('panel'); return { ok: true, req: { verb: 'wire.list', ...(panel ? { panel } : {}) } } }
    if (sub === 'approve') return { ok: false, reason: 'A wire that leaves the canvas is approved on the canvas, by you' }
    return { ok: false, reason: 'tc wire add | rm | list' }
  }
  if (head === 'agent') {
    if (sub !== 'signal') return { ok: false, reason: 'tc agent signal --panel <id> --event <event>' }
    const panel = str('panel')
    const event = str('event')
    if (!panel || !ID.test(panel) || !event || !/^[A-Za-z]{2,32}$/.test(event)) return { ok: false, reason: 'tc agent signal --panel <id> --event <event> [--message <text>]' }
    const message = str('message')
    return { ok: true, req: { verb: 'agent.signal', panel, event, ...(message !== undefined ? { message: message.slice(0, 500) } : {}) } }
  }
  if (head && kitSpaces.includes(head) && sub && /^[a-z][a-z-]{0,23}$/.test(sub)) {
    const panel = str('panel')
    return { ok: true, req: { verb: 'kit.verb', space: head, name: sub, ...(panel ? { panel } : {}), args: pos } }
  }
  return { ok: false, reason: head ? `tc ${head}: not a command` : 'Type a command' }
}
