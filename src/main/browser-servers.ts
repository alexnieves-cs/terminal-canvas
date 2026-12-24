import { descendantsOf } from './machine-cost'
import type { OwnServer } from '../shared/browser-agent'

/**
 * M1200. WHICH SERVERS DID THIS ROOM START?
 *
 * An agent's browser may open the exact address and port of a server its own room started, and no other address on
 * this machine: a database, another project's site and the phone view listen there too. Main works it out from the
 * system, never from what an agent says.
 *
 * A socket is the room's when the process holding it was started by one of the room's agents: it is below the agent's
 * process, or it still carries that agent's own secret in its environment. The second covers `npm run dev &`, whose
 * parent is gone. An agent that starts a program to pass traffic on to another port has started a server, and this
 * calls it one; the same agent could have reached that port with `curl`. The limit is on the browser, not the shell.
 */
export interface ServerFinderDeps {
  /** What it printed. Throws only when it could not be run: `lsof` ends with 1 when nobody listens. */
  run: (command: string, args: readonly string[]) => Promise<string>
  /** The environment of one of the person's own processes as text, or '' when it cannot be read. */
  environmentOf: (pids: readonly number[]) => Promise<ReadonlyMap<number, string>>
  now: () => number
}

export interface RoomProcesses { pids: readonly number[]; tokens: readonly string[] }

interface Socket { pid: number; address: string; port: number; six: boolean }

/** `lsof -F pnt`: `p<pid>`, then `t<IPv4|IPv6>` and `n<address>` for each socket. */
export function parseListeners(text: string): Socket[] {
  const out: Socket[] = []
  let pid = 0
  let six = false
  for (const line of text.split('\n')) {
    const rest = line.slice(1).trim()
    if (line[0] === 'p') { pid = Number(rest); six = false }
    else if (line[0] === 't') six = rest === 'IPv6'
    else if (line[0] === 'n' && pid > 0) {
      const cut = rest.lastIndexOf(':')
      const port = Number(rest.slice(cut + 1))
      if (cut < 1 || !Number.isInteger(port) || port <= 0 || port > 65535) continue
      out.push({ pid, address: rest.slice(0, cut).replace(/^\[|\]$/g, ''), port, six })
    }
  }
  return out
}

/**
 * The loopback addresses only the room answers on. A server on every address (`*:5173`) is reached at 127.0.0.1, unless
 * somebody else holds 127.0.0.1:5173 itself, because then they are the one who answers.
 */
export function ownAddresses(sockets: readonly Socket[], mine: ReadonlySet<number>): OwnServer[] {
  const out: OwnServer[] = []
  for (const port of new Set(sockets.filter((s) => mine.has(s.pid)).map((s) => s.port))) {
    const here = sockets.filter((s) => s.port === port)
    const named = new Set(here.map((s) => s.address).filter((a) => /^127\./.test(a) || a === '::1'))
    for (const address of new Set(['127.0.0.1', '::1', ...named])) {
      const exact = here.filter((s) => s.address === address)
      const every = here.filter((s) => (s.address === '*' || s.address === '0.0.0.0' || s.address === '::') && (address !== '::1' || s.six))
      const answers = exact.length > 0 ? exact : every
      if (answers.length > 0 && answers.every((s) => mine.has(s.pid))) out.push({ address, port })
    }
  }
  return out
}

/** One look at the system answers every browser that asks within a second. */
const FRESH_MS = 1000

export interface ServerFinder {
  (room: RoomProcesses): Promise<OwnServer[]>
  /** Does any program of this person's listen on this port? Null when the system could not be asked. */
  listening(port: number): Promise<boolean | null>
}

export function createServerFinder(deps: ServerFinderDeps): ServerFinder {
  let last: { at: number; look: Promise<{ asked: boolean; sockets: Socket[]; rows: { pid: number; ppid: number }[]; environments: ReadonlyMap<number, string> }> } | null = null
  const look = async () => {
    const [lsof, ps] = await Promise.all([
      deps.run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pnt']).catch(() => null),
      deps.run('ps', ['-axo', 'pid=,ppid=']).catch(() => '')
    ])
    const sockets = parseListeners(lsof ?? '')
    const rows = ps.split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter((r) => r.length === 2 && r.every(Number.isInteger)).map(([pid, ppid]) => ({ pid, ppid }))
    const environments = await deps.environmentOf([...new Set(sockets.map((s) => s.pid))]).catch(() => new Map<number, string>())
    return { asked: lsof !== null, sockets, rows, environments }
  }
  const fresh = () => {
    if (last === null || deps.now() - last.at > FRESH_MS) last = { at: deps.now(), look: look() }
    return last.look
  }
  const own = async (room: RoomProcesses): Promise<OwnServer[]> => {
    if (room.pids.length === 0 && room.tokens.length === 0) return []
    const { sockets, rows, environments } = await fresh()
    const mine = new Set(descendantsOf(room.pids.filter((p) => p > 1), rows))
    for (const [pid, text] of environments) {
      if (room.tokens.some((t) => t.length >= 16 && carries(text, `TC_PANEL_TOKEN=${t}`))) mine.add(pid)
    }
    return ownAddresses(sockets, mine)
  }
  return Object.assign(own, {
    listening: async (port: number): Promise<boolean | null> => {
      const { asked, sockets } = await fresh()
      return asked ? sockets.some((s) => s.port === port) : null
    }
  })
}

/** The whole value, not the start of a longer one. */
function carries(text: string, pair: string): boolean {
  for (let at = text.indexOf(pair); at >= 0; at = text.indexOf(pair, at + 1)) {
    const after = text[at + pair.length]
    if (after === undefined || after === '\0' || /\s/.test(after)) return true
  }
  return false
}
