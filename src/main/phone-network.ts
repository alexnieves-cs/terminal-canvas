import type { NetworkInterfaceInfo } from 'node:os'

/**
 * M1310. WHICH NETWORK THIS IS. The door answers only on the one it was turned
 * on for, so a Mac carried to a café does not offer it there.
 *
 * macOS gives a network's name only to an app allowed to know where you are, so
 * a network is known by its router instead: the router's address, its hardware
 * address, and the range of addresses it hands out. Somebody can copy those; it is a guard
 * against carrying the Mac somewhere else, and the certificate and the phone's
 * key are what stop a person who means harm.
 *
 * Only a real network card counts, with a private address and a router that
 * answered. A VPN reads as "no network", never as a guess. A phone's hotspot is a network like any other.
 */
export interface Network {
  /** Compared, never shown. */
  id: string
  /** `192.168.1.x`, for a person. */
  label: string
  /** The one address the door listens on. */
  address: string
  /** `192.168.1.0`, `24`: who may knock. */
  range: { base: string; prefix: number }
}

export interface NetworkDeps {
  platform: NodeJS.Platform
  interfaces: () => NodeJS.Dict<NetworkInterfaceInfo[]>
  /** Runs one program with fixed arguments; what it printed, or '' when it failed. */
  run: (file: string, args: string[]) => Promise<string>
  /** Linux only: `/proc/net/route` and `/proc/net/arp`. '' when it cannot be read. */
  readFile: (path: string) => string
}

const PRIVATE = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/
const CARD: Partial<Record<NodeJS.Platform, RegExp>> = { darwin: /^en\d+$/, linux: /^(?:en|eth|wl)[a-z0-9]*$/ }
const MAC = /\b[0-9a-f]{1,2}(?::[0-9a-f]{1,2}){5}\b/i

const numberOf = (ip: string): number => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
const dotted = (n: number): string => [24, 16, 8, 0].map((shift) => Math.floor(n / 2 ** shift) % 256).join('.')

export function rangeOf(cidr: string | null): Network['range'] | null {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(cidr ?? '')
  const prefix = Number(m?.[2])
  if (m === null || prefix < 8 || prefix > 30) return null
  const size = 2 ** (32 - prefix), at = numberOf(m[1]!)
  return { base: dotted(at - (at % size)), prefix }
}
const labelOf = (range: Network['range']): string => {
  const kept = Math.floor(range.prefix / 8)
  return [...range.base.split('.').slice(0, kept), 'x'].join('.')
}

/** The router's address and its hardware address on one card, or null. */
async function routerOn(deps: NetworkDeps, card: string): Promise<{ ip: string; mac: string } | null> {
  let ip: string | undefined, mac: string | undefined
  if (deps.platform === 'darwin') {
    ip = /^\s*gateway:\s*(\d+(?:\.\d+){3})\s*$/m.exec(await deps.run('/sbin/route', ['-n', 'get', '-ifscope', card, 'default']))?.[1]
    if (ip === undefined) return null
    mac = MAC.exec(await deps.run('/usr/sbin/arp', ['-n', '-i', card, ip]))?.[0]
  } else {
    const row = deps.readFile('/proc/net/route').split('\n').map((l) => l.split(/\s+/)).find((c) => c[0] === card && c[1] === '00000000' && /^[0-9A-F]{8}$/i.test(c[2] ?? ''))
    // The kernel writes it backwards, in hex.
    ip = row?.[2]!.match(/../g)!.reverse().map((h) => parseInt(h, 16)).join('.')
    if (ip === undefined) return null
    const seen = deps.readFile('/proc/net/arp').split('\n').map((l) => l.split(/\s+/)).find((c) => c[0] === ip && c[5] === card)
    mac = MAC.exec(seen?.[3] ?? '')?.[0]
  }
  // `arp` drops leading zeros on a Mac; an address of all zeros is a router that never answered.
  const full = mac?.toLowerCase().split(':').map((p) => p.padStart(2, '0')).join(':')
  return full === undefined || /^[0:]+$/.test(full) ? null : { ip, mac: full }
}

/** Every network this machine is on that the door could be turned on for. */
export async function networksOf(deps: NetworkDeps): Promise<Network[]> {
  const found: Network[] = []
  for (const [card, addresses] of Object.entries(deps.interfaces())) {
    if (CARD[deps.platform]?.test(card) !== true) continue
    const a = addresses?.find((x) => x.family === 'IPv4' && !x.internal && PRIVATE.test(x.address))
    const range = rangeOf(a?.cidr ?? null)
    if (a === undefined || range === null) continue
    const router = await routerOn(deps, card)
    if (router === null) continue
    found.push({ id: `${range.base}/${range.prefix} ${router.ip} ${router.mac}`, label: labelOf(range), address: a.address, range })
  }
  return found
}

/** Changes when an address does. Cheap, so it can be asked every few seconds; `networksOf` runs programs. */
export function addressesOf(deps: Pick<NetworkDeps, 'interfaces'>): string {
  return Object.entries(deps.interfaces()).flatMap(([card, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => `${card} ${a.cidr ?? a.address}`)).sort().join('|')
}

/** The Mac's own name on its network, which is the one mDNS answers for. `os.hostname()` can be whatever the router called it. */
export async function localHostOf(deps: Pick<NetworkDeps, 'platform' | 'run'>, hostname: string): Promise<string | null> {
  const said = deps.platform === 'darwin' ? (await deps.run('/usr/sbin/scutil', ['--get', 'LocalHostName'])).trim() : hostname.split('.')[0]!
  const host = `${said.toLowerCase()}.local`
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(host) ? host : null
}
