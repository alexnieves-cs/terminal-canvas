import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { lookup } from 'node:dns/promises'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, session } from 'electron'
import { actRow, createBrowserDoors, itemOf, type BrowserDoors } from '../browser-doors'
import { createBrowserEngine, type BrowserEngine } from '../browser-engine'
import { createServerFinder } from '../browser-servers'
import { ROOM_PROMPT, type Room } from '../../shared/rooms'
import type { BrowserAnswer, BrowserCommand } from '../../shared/browser-agent'
import type { MainState, PanelTokens } from './context'
import type { Stores } from './stores'

/**
 * M1201. The agents' browsers over main's real stores. Built once, and nothing runs until an agent asks: no window, no
 * proxy, no look at the system. `state.agents` is read at use (context.ts's rule).
 */
export interface BrowserWiring extends Pick<BrowserDoors, 'heard' | 'interrupted' | 'forbid'> {
  run(panelId: string, command: BrowserCommand): Promise<BrowserAnswer>
  /** Where this agent's pictures go, when it is to be told that it has a browser. */
  dirFor(panelId: string, cwd: string, order: string | undefined): string | undefined
  open: BrowserEngine['open']
  stopAll(): Promise<void>
}

const LOOK_MS = 5000

/** `lsof` ends with 1 when nothing listens, or when one of many processes was gone by the time it looked. That is an answer. */
function say(state: MainState, command: string, args: readonly string[]): Promise<string> {
  // A window app on a Mac is started with a short PATH, and `lsof` lives in /usr/sbin.
  const path = [state.loginEnv['PATH'], '/usr/sbin', '/usr/bin', '/sbin', '/bin'].filter((p) => p !== undefined && p !== '').join(':')
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: LOOK_MS, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8', env: { PATH: path, LC_ALL: 'C' } }, (error, out) => {
      if (error === null || error.code === 1) resolve(out)
      else reject(error)
    })
  })
}

/** What each of these processes was started with. Only the person's own can be read, and a room's servers are. */
async function environments(state: MainState, pids: readonly number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  if (pids.length === 0) return out
  if (process.platform === 'linux') {
    for (const pid of pids) try { out.set(pid, readFileSync(`/proc/${pid}/environ`, 'utf8')) } catch { /* another user's, or gone */ }
    return out
  }
  const text = await say(state, 'ps', ['eww', '-o', 'pid=,command=', '-p', pids.join(',')])
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s(.*)$/.exec(line)
    if (m !== null) out.set(Number(m[1]), m[2]!)
  }
  return out
}

export function createBrowserWiring(state: MainState, stores: Stores, tokens: PanelTokens): BrowserWiring {
  const { layoutStore, runLedger } = stores
  const home = join(app.getPath('userData'), 'browser')
  const on = (): boolean => layoutStore.getSetting('labs.oneZoom') === true
  const rooms = (): readonly Room[] => layoutStore.workspaces().flatMap((w) => layoutStore.rooms(w.id))
  // The name of a panel is the window's to choose, so it is never a part of a path.
  const dir = (panelId: string): string => join(home, createHash('sha256').update(panelId).digest('hex').slice(0, 24))
  const find = createServerFinder({ now: Date.now, run: (c, a) => say(state, c, a), environmentOf: (pids) => environments(state, pids) })

  const doors = createBrowserDoors({
    on, rooms,
    agent: (panelId) => state.agents?.get(panelId),
    askExternal: (panelId, tool, input, description, signal, onDropped) => {
      if (state.agents === null) throw new Error('the app is still starting')
      return state.agents.askExternal(panelId, tool, input, description, signal, onDropped)
    },
    sitesFile: join(app.getPath('userData'), 'browser-sites.json'),
    warn: (why) => console.warn(`[browser] ${why}`)
  })
  const engine = createBrowserEngine({
    app, BrowserWindow, dir, ...doors.rules, now: Date.now,
    sessionOf: (partition) => session.fromPartition(partition),
    lookup: async (host) => (await lookup(host, { all: true })).map((a) => a.address),
    servers: (roomId) => {
      const team = (rooms().find((r) => r.id === roomId)?.team ?? []).flatMap((s) => s.panelId ?? [])
      return find({ pids: team.flatMap((id) => state.agents?.get(id)?.pid ?? []), tokens: team.map((id) => tokens.of(id)) })
    },
    listening: (port) => find.listening(port),
    record: (act) => { void runLedger.append(actRow(act, `browser:${act.panelId}`, itemOf(doors.roomOf(act.panelId), act.panelId))) }
  })
  doors.start(engine)

  return {
    run: (panelId, command) => doors.run(panelId, command),
    heard: (event) => doors.heard(event),
    interrupted: (panelId, why) => doors.interrupted(panelId, why),
    forbid: (roomId, site) => doors.forbid(roomId, site),
    dirFor: (panelId, cwd, order) => {
      // A room's first builder is started a moment before it has its seat. Its folder says it: a lane is a room's.
      if (!on() || (order?.includes(ROOM_PROMPT) !== true && doors.roomOf(panelId) === undefined && !layoutStore.worktrees().some((w) => w.path === cwd))) return undefined
      const place = dir(panelId)
      try { mkdirSync(place, { recursive: true, mode: 0o700 }) } catch (e) { console.warn(`[browser] no folder for its pictures: ${String(e)}`); return undefined }
      return place
    },
    open: () => engine.open(),
    stopAll: () => engine.stopAll()
  }
}
