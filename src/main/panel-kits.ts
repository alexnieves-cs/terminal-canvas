/**
 * M702. Kit panels, main's half: which kit folders exist, whether each one
 * passes the kit rules, and the person's on/off switches.
 *
 * Kit roots, in order (the first folder with a name wins; a second one with
 * the same name is listed with an error and never served):
 *   1. built: `<app>/out/web/studio/kits`, written by `npm run build:studio`
 *   2. user:  `<userData>/kits/<name>/`
 *
 * The switches live in `<userData>/kit-switches.json`, written only through
 * `setKit`, which only the review sheet's IPC reaches. The control socket can
 * list kits and ask the renderer to add a panel, never flip a switch. Not in
 * settings.json on purpose: settings:set takes any registered id from the
 * renderer, and a kit switch is the person's yes, written only by the sheet.
 *
 * Not to be confused with M311's `kit.ts` (the composition root's handler
 * kit). This file and kit-protocol.ts are the panel kits.
 */
import { ipcMain } from 'electron'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, relative, sep, isAbsolute } from 'node:path'
import { parseKitManifest } from '@shared/studio/kit-manifest'
import { kitCsp } from '@shared/studio/kit-sandbox'
import { NO_SWITCHES, turnOff, turnOn, type KitSwitches } from '@shared/studio/kit-supervisor'
import { IPC, IPC_EVENTS } from '@shared/ipc-contract'
import { isKitName, type KitListResult, type KitRootKind, type KitRow, type KitSetResult } from '@shared/panel-kits'
import { writeFileAtomic } from './atomic-file'

export interface KitRoot {
  kind: KitRootKind
  dir: string
}

/** The built kits first, then the person's own folder. */
export function kitRoots(appPath: string, userData: string): KitRoot[] {
  return [
    { kind: 'built', dir: join(appPath, 'out', 'web', 'studio', 'kits') },
    { kind: 'user', dir: join(userData, 'kits') }
  ]
}

/** True when `child` resolves to a path inside `parent` (both real paths). */
function inside(parent: string, child: string): boolean {
  const rel = relative(parent, child)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel) && !rel.split(sep).includes('..')
}

/**
 * The real path of `file` under `folder`, or null when it leaves the folder,
 * is a link, or is not a plain file. `rel` must already be an inside path.
 */
export function realFileIn(folder: string, rel: string): string | null {
  let realFolder: string
  try {
    realFolder = realpathSync(folder)
  } catch {
    return null
  }
  const target = join(realFolder, ...rel.split('/'))
  if (!inside(realFolder, target)) return null
  // A link anywhere on the way is refused, not followed: lstat each step.
  let walk = realFolder
  for (const seg of rel.split('/')) {
    walk = join(walk, seg)
    let st
    try {
      st = lstatSync(walk)
    } catch {
      return null
    }
    if (st.isSymbolicLink()) return null
  }
  try {
    if (!lstatSync(target).isFile()) return null
    const real = realpathSync(target)
    return inside(realFolder, real) ? real : null
  } catch {
    return null
  }
}

/** The kit's entry page must carry the kit CSP word for word, and load scripts only from its own folder. */
function entryErrors(folder: string, entry: string): string[] {
  const file = realFileIn(folder, entry)
  if (file === null) return [`its page ${entry} is missing`]
  if (!/\.html?$/i.test(entry)) return [`its page ${entry} is not an .html file`]
  let html: string
  try {
    html = readFileSync(file, 'utf8')
  } catch {
    return [`its page ${entry} can't be read`]
  }
  const errors: string[] = []
  const meta = /<meta\s+http-equiv=["']Content-Security-Policy["']\s+content=["']([^"']*)["']/i.exec(html)
  if (meta === null || meta[1] !== kitCsp()) errors.push('its page does not carry the kit CSP word for word')
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    const src = /\bsrc=["']([^"']+)["']/i.exec(m[1] ?? '')?.[1]
    if (src === undefined) { errors.push('its page has an inline script'); continue }
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/') || src.includes('..') || realFileIn(folder, src) === null) errors.push(`its page loads ${src}, which is not a file in its own folder`)
  }
  return errors
}

/** One kit folder, checked: kit.json parses, its name is the folder's, its page passes. */
export function readKitFolder(root: KitRoot, name: string, sw: KitSwitches): KitRow {
  const folder = join(root.dir, name)
  const row = (kit: KitRow['kit'], errors: string[]): KitRow => ({
    name, root: root.kind, kit, errors,
    on: errors.length === 0 && sw.enabled.includes(name),
    granted: errors.length === 0 ? [...(sw.granted[name] ?? [])] : []
  })
  if (!isKitName(name)) return row(null, ['its folder name is not a kit name (lowercase letters, digits and dashes)'])
  const manifestFile = realFileIn(folder, 'kit.json')
  if (manifestFile === null) return row(null, ['it has no kit.json'])
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(manifestFile, 'utf8'))
  } catch {
    return row(null, ['its kit.json is not JSON'])
  }
  const parsed = parseKitManifest(raw)
  if (!parsed.ok) return row(null, parsed.errors)
  const errors: string[] = []
  if (parsed.kit.name !== name) errors.push(`its kit.json is named ${parsed.kit.name}, but its folder is ${name}`)
  errors.push(...entryErrors(folder, parsed.kit.panel.entry))
  return row(parsed.kit, errors)
}

function folderNames(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
      .map((d) => d.name)
      .sort()
  } catch {
    return []
  }
}

/** Every kit folder in every root. A name already found in an earlier root is listed as a duplicate. */
export function listKits(roots: readonly KitRoot[], sw: KitSwitches): KitRow[] {
  const out: KitRow[] = []
  const seen = new Set<string>()
  for (const root of roots) {
    for (const name of folderNames(root.dir)) {
      if (seen.has(name)) {
        out.push({ name, root: root.kind, kit: null, errors: [`a kit named ${name} is already installed with the app`], on: false, granted: [] })
        continue
      }
      seen.add(name)
      out.push(readKitFolder(root, name, sw))
    }
  }
  return out
}

/** The switches file: tolerant on read (anything odd reads as all off), atomic on write. */
export function readSwitches(file: string): KitSwitches {
  try {
    const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (typeof raw !== 'object' || raw === null) return NO_SWITCHES
    const r = raw as { enabled?: unknown; granted?: unknown }
    const enabled = Array.isArray(r.enabled) ? r.enabled.filter(isKitName) : []
    const granted: Record<string, string[]> = {}
    if (typeof r.granted === 'object' && r.granted !== null) {
      for (const [k, v] of Object.entries(r.granted as Record<string, unknown>)) {
        if (isKitName(k) && Array.isArray(v)) granted[k] = v.filter((a): a is string => typeof a === 'string')
      }
    }
    return { enabled: [...new Set(enabled)], granted }
  } catch {
    return NO_SWITCHES
  }
}

export interface PanelKits {
  roots(): KitRoot[]
  list(): KitRow[]
  /** The row for one kit, or undefined when no folder has that name. */
  find(name: string): KitRow | undefined
  /** The folder a served kit's files come from, or null when the kit is missing, failing or off. */
  servingFolder(name: string): string | null
  /** The review sheet's write: turn a kit on (with its asks granted) or off. */
  set(name: string, on: boolean): KitSetResult
}

export interface PanelKitsOptions {
  appPath: () => string
  userData: () => string
  /** Told after every switch, so the renderer can re-list and start or stop panels. */
  changed?: () => void
}

/**
 * The asks a Turn on grants. gpu-heavy is a budget class, granted by
 * turning the kit on. Camera and microphone are NOT granted to kit frames in
 * this build: the frame's `allow` attribute stays "camera 'none';
 * microphone 'none'", because the default session has no permission handler
 * to hand a device to exactly one tc-kit frame (see the M702 report).
 */
const GRANTABLE = new Set(['gpu-heavy'])

export function createPanelKits(opts: PanelKitsOptions): PanelKits {
  const switchesFile = (): string => join(opts.userData(), 'kit-switches.json')
  const roots = (): KitRoot[] => kitRoots(opts.appPath(), opts.userData())
  const list = (): KitRow[] => listKits(roots(), readSwitches(switchesFile()))
  const find = (name: string): KitRow | undefined => list().find((r) => r.name === name)
  return {
    roots,
    list,
    find,
    servingFolder: (name) => {
      if (!isKitName(name)) return null
      const row = find(name)
      if (row === undefined || !row.on || row.kit === null || row.errors.length > 0) return null
      const root = roots().find((r) => r.kind === row.root)
      return root === undefined ? null : join(root.dir, name)
    },
    set: (name, on) => {
      if (!isKitName(name)) return { ok: false, reason: 'not a kit name' }
      const row = find(name)
      if (row === undefined) return { ok: false, reason: `no kit named ${name}` }
      if (on && (row.kit === null || row.errors.length > 0)) return { ok: false, reason: `${name} can't be turned on: ${row.errors.join('; ')}` }
      const sw = readSwitches(switchesFile())
      const next = on ? turnOn(sw, name, (row.kit?.asks ?? []).filter((a) => GRANTABLE.has(a))) : turnOff(sw, name)
      const dir = opts.userData()
      if (!existsSync(dir)) return { ok: false, reason: 'the app has no settings folder yet' }
      writeFileAtomic(switchesFile(), `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 })
      opts.changed?.()
      const after = find(name)
      return after === undefined ? { ok: false, reason: `no kit named ${name}` } : { ok: true, row: after }
    }
  }
}

/** The two renderer doors, registered from registerIpcHandlers (appended last there). */
export interface PanelKitHandlers {
  list(): KitListResult
  set(name: string, on: boolean): KitSetResult
}

export const INERT_PANEL_KITS: PanelKitHandlers = {
  list: () => ({ kits: [] }),
  set: () => ({ ok: false, reason: 'kits are not available in this build' })
}

export function registerPanelKitIpc(handlers: PanelKitHandlers): void {
  ipcMain.handle(IPC.KITS_LIST, (): KitListResult => handlers.list())
  ipcMain.handle(IPC.KITS_SET, (_event, raw: unknown): KitSetResult => {
    const r = (typeof raw === 'object' && raw !== null ? raw : {}) as { name?: unknown; on?: unknown }
    if (!isKitName(r.name) || typeof r.on !== 'boolean') return { ok: false, reason: 'not a kit switch' }
    return handlers.set(r.name, r.on)
  })
}

/** The event main sends after a switch, so every kit panel re-reads its kit. */
export const KITS_CHANGED_EVENT = IPC_EVENTS.KITS_CHANGED
