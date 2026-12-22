import { PORT_TYPES, isPortType, type PortType } from './port-types'

/**
 * Stage 1 prototype (M702). kit.json: what a kit is and everything it may touch.
 *
 * A kit is a folder with a kit.json and the panel it draws. The manifest is
 * the whole of its reach: the ports it reads and writes, the few things it
 * may ask for, and the `tc` verbs it adds. There is no field for the network,
 * for files outside its folder, or for other panels, so there is nothing to
 * grant. The parser is strict: an unknown key is an error, not a key ignored,
 * so a manifest cannot carry a promise the host never reads.
 */

export interface KitManifest {
  /** The kit's id: lowercase letters, digits and dashes. Also its origin in the app (`tc-kit://<name>`). */
  name: string
  title: string
  /** x.y.z */
  version: string
  panel: { entry: string; size: [number, number] }
  inputs: Record<string, PortType>
  outputs: Record<string, PortType>
  asks: KitAsk[]
  /** Each becomes `tc <space> <verb>`, routed to the kit's open panels. */
  verbs: string[]
  description?: string
}

/** The only things a kit may ask for. Each is granted by the person, once, in the review sheet. */
export const KIT_ASKS = ['microphone', 'camera', 'gpu-heavy'] as const
export type KitAsk = (typeof KIT_ASKS)[number]

/** Words the app's own `tc` already owns. A kit verb space may not take one. */
export const RESERVED_SPACES = ['kit', 'kits', 'panel', 'wire', 'agent', 'open', 'new', 'focus', 'canvas', 'task', 'plan', 'run', 'review', 'world', 'command', 'mcp', 'help', 'tc', 'verify', 'proof'] as const

const NAME = /^[a-z][a-z0-9-]{1,39}$/
const PORT = /^[a-z][a-zA-Z0-9]{0,23}$/
const SEMVER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/
const VERB = /^([a-z][a-z0-9]{1,15})\.([a-z][a-z-]{0,23})$/
const KEYS = new Set(['name', 'title', 'version', 'panel', 'inputs', 'outputs', 'asks', 'verbs', 'description'])
export const PANEL_MIN: [number, number] = [160, 120]
export const PANEL_MAX: [number, number] = [1600, 1200]
export const MAX_PORTS = 8
export const MAX_VERBS = 12

export type ParseResult = { ok: true; kit: KitManifest } | { ok: false; errors: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A relative path inside the kit's folder: no scheme, no leading slash, no `..`, no backslash. */
export function isInsidePath(p: unknown): p is string {
  if (typeof p !== 'string' || p.length === 0 || p.length > 120) return false
  if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('/') || p.includes('\\') || p.startsWith('//')) return false
  return p.split('/').every((seg) => seg !== '..' && seg !== '' && seg !== '.')
}

function ports(raw: unknown, label: 'inputs' | 'outputs', errors: string[]): Record<string, PortType> {
  const out: Record<string, PortType> = {}
  if (raw === undefined) return out
  if (!isObj(raw)) { errors.push(`${label} must be an object of port name to type`); return out }
  const names = Object.keys(raw)
  if (names.length > MAX_PORTS) errors.push(`${label} has ${names.length} ports; the most is ${MAX_PORTS}`)
  for (const n of names) {
    const t = raw[n]
    if (!PORT.test(n)) errors.push(`${label}.${n}: a port name is a letter then up to 23 letters or digits`)
    else if (!isPortType(t)) errors.push(`${label}.${n}: "${String(t)}" is not a port type (${PORT_TYPES.join(', ')})`)
    else out[n] = t
  }
  return out
}

export function parseKitManifest(raw: unknown): ParseResult {
  const errors: string[] = []
  if (!isObj(raw)) return { ok: false, errors: ['kit.json must be a JSON object'] }
  for (const k of Object.keys(raw)) {
    if (k === 'network' || k === 'permissions' || k === 'hosts' || k === 'fetch') errors.push(`${k}: kits can't reach the network, so there is nothing to declare`)
    else if (!KEYS.has(k)) errors.push(`${k}: not a kit.json field`)
  }
  const { name, title, version, panel, asks, verbs, description } = raw
  if (typeof name !== 'string' || !NAME.test(name)) errors.push('name: lowercase letters, digits and dashes, 2 to 40, starting with a letter')
  if (typeof title !== 'string' || title.trim().length === 0 || title.length > 40) errors.push('title: 1 to 40 characters')
  if (typeof version !== 'string' || !SEMVER.test(version)) errors.push('version: x.y.z')
  if (description !== undefined && (typeof description !== 'string' || description.length > 200)) errors.push('description: up to 200 characters')
  let entry = ''
  let size: [number, number] = [PANEL_MIN[0], PANEL_MIN[1]]
  if (!isObj(panel)) errors.push('panel: { "entry": "panel.html", "size": [w, h] }')
  else {
    for (const k of Object.keys(panel)) if (k !== 'entry' && k !== 'size') errors.push(`panel.${k}: not a panel field`)
    if (!isInsidePath(panel.entry) || !String(panel.entry).endsWith('.html')) errors.push('panel.entry: an .html file inside the kit folder')
    else entry = panel.entry
    const s = panel.size
    if (!Array.isArray(s) || s.length !== 2 || !s.every((n) => Number.isInteger(n))) errors.push('panel.size: [width, height] in whole pixels')
    else if (s[0] < PANEL_MIN[0] || s[1] < PANEL_MIN[1] || s[0] > PANEL_MAX[0] || s[1] > PANEL_MAX[1]) errors.push(`panel.size: between ${PANEL_MIN.join('x')} and ${PANEL_MAX.join('x')}`)
    else size = [s[0], s[1]]
  }
  const inputs = ports(raw.inputs, 'inputs', errors)
  const outputs = ports(raw.outputs, 'outputs', errors)
  for (const n of Object.keys(inputs)) if (n in outputs) errors.push(`${n}: a port name is either an input or an output, not both`)
  const askList: KitAsk[] = []
  if (asks !== undefined) {
    if (!Array.isArray(asks)) errors.push('asks: a list')
    else for (const a of asks) {
      if (a === 'network') errors.push('asks: kits can\'t reach the network')
      else if (!(KIT_ASKS as readonly unknown[]).includes(a)) errors.push(`asks: "${String(a)}" is not something a kit can ask for (${KIT_ASKS.join(', ')})`)
      else if (!askList.includes(a as KitAsk)) askList.push(a as KitAsk)
    }
  }
  const verbList: string[] = []
  if (verbs !== undefined) {
    if (!Array.isArray(verbs)) errors.push('verbs: a list like ["scope.freeze"]')
    else {
      if (verbs.length > MAX_VERBS) errors.push(`verbs: the most is ${MAX_VERBS}`)
      const spaces = new Set<string>()
      for (const v of verbs) {
        const m = typeof v === 'string' ? VERB.exec(v) : null
        if (!m) { errors.push(`verbs: "${String(v)}" should be space.verb, like scope.freeze`); continue }
        if ((RESERVED_SPACES as readonly string[]).includes(m[1])) errors.push(`verbs: "${m[1]}" belongs to tc itself`)
        spaces.add(m[1])
        verbList.push(v as string)
      }
      if (spaces.size > 1) errors.push('verbs: one space per kit')
    }
  }
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, kit: { name: name as string, title: (title as string).trim(), version: version as string, panel: { entry, size }, inputs, outputs, asks: askList, verbs: verbList, ...(description ? { description: description as string } : {}) } }
}

/** The review sheet's three lists, said plainly. */
export function reachOf(kit: KitManifest): { can: string[]; asks: string[]; cant: string[] } {
  const ins = Object.entries(kit.inputs).map(([n, t]) => `${n} (${t})`)
  const outs = Object.entries(kit.outputs).map(([n, t]) => `${n} (${t})`)
  const can = ['Draw one panel on your canvas. It can\'t see other panels or the text in them.']
  if (ins.length || outs.length) can.push(`Take ${ins.length ? ins.join(', ') : 'nothing'} from wires, and send ${outs.length ? outs.join(', ') : 'nothing'} you can wire anywhere.`)
  if (kit.verbs.length) can.push(`Add ${kit.verbs.length === 1 ? 'one command' : `${kit.verbs.length} commands`}: ${kit.verbs.map((v) => `tc ${v.replace('.', ' ')}`).join(', ')}.`)
  const asks = kit.asks.map((a) => ASK_WORDS[a])
  const cant = ['Reach the network', 'Read or write files outside its own folder', 'Start agents, run commands or press Allow for you']
  return { can, asks, cant }
}

export const ASK_WORDS: Record<KitAsk, string> = {
  microphone: 'Your microphone, only while its panel is open.',
  camera: 'Your camera, only while its panel is open.',
  'gpu-heavy': 'More GPU time than a normal panel. It is the first to pause when the canvas is busy.'
}
