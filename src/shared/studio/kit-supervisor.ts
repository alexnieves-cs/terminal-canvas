/**
 * Stage 1 prototype (M702). Supervision: what happens when a kit dies or hangs.
 *
 * The host pings each kit frame once a second. A kit that throws past its
 * own handler, misses three pings in a row, or sends a value its port type
 * refuses too often is a crash. Panels on one site share a process (in the
 * app, every kit on the shared site), so pings missed while another panel on
 * the same site starts don't count: the start has its own deadline, and the
 * three-ping window begins again when it ends. A crashed kit restarts after
 * 1 s, then 2 s, then 4 s; the third crash inside a minute stops it, and it
 * stays stopped until the person restarts it from Kits. Restarting a kit
 * never touches the canvas, because each kit is its own frame.
 *
 * `move` is the host's answer to a stall in a shared process: the kits it
 * caught start again on their own sites, and the stall counts against none
 * of them, because the host can't tell which one blocked the thread.
 *
 * A pure state machine over explicit times, so the verify tier can drive it
 * through a minute in a few microseconds.
 */

export type KitRunState = 'off' | 'starting' | 'running' | 'backoff' | 'stopped'

export interface KitRun {
  state: KitRunState
  /** Crash times inside the window, oldest first. */
  crashes: number[]
  /** When a backoff ends, or when a start that never said ready counts as a crash. */
  until?: number
  /** The last ping the kit answered. */
  lastPong?: number
  /** Why it last crashed, in the panel's words. */
  reason?: string
  /** Refused values since the last good one. */
  refused: number
}

export const SUPERVISION = {
  pingMs: 1000,
  missedPings: 3,
  startMs: 5000,
  /** Kit frames allowed to start at once. More wait their turn, and their 5 s starts when they mount. */
  maxStarting: 2,
  backoffMs: [1000, 2000, 4000] as const,
  windowMs: 60_000,
  maxCrashes: 3,
  maxRefused: 20
} as const

export const OFF: KitRun = { state: 'off', crashes: [], refused: 0 }

/**
 * The host's ping clock came back late: the page that sends the pings was
 * itself blocked, so no ping went out for a while and no kit can be blamed for
 * the silence. The host then gives every kit a full ping window from now, the
 * way a start on its site does: a kit is judged only on pings it was sent.
 */
export function clockResumed(lastTickAt: number | undefined, now: number): boolean {
  return lastTickAt !== undefined && now - lastTickAt >= SUPERVISION.pingMs * 2
}

export type KitEvent =
  | { e: 'enable' }
  | { e: 'disable' }
  | { e: 'mounted' }
  | { e: 'ready' }
  | { e: 'pong' }
  | { e: 'error'; reason: string }
  | { e: 'refused' }
  | { e: 'accepted' }
  /** sharedAt: the last time another panel on the same site was starting. Panels on one site share a process, so a start blocks them all. */
  | { e: 'tick'; sharedAt?: number }
  /** A stall in a shared process caught this kit: start again (on its own site), counting no crash. */
  | { e: 'move'; reason: string }
  | { e: 'restart' }

/** What the host must do after a step: mount a fresh frame, drop the frame, or nothing. */
export type KitAction = 'mount' | 'unmount' | null

export function stepKit(run: KitRun, ev: KitEvent, now: number): { run: KitRun; action: KitAction } {
  const crash = (reason: string): { run: KitRun; action: KitAction } => {
    const crashes = [...run.crashes.filter((t) => now - t < SUPERVISION.windowMs), now]
    if (crashes.length >= SUPERVISION.maxCrashes) return { run: { state: 'stopped', crashes, reason, refused: 0 }, action: 'unmount' }
    const wait = SUPERVISION.backoffMs[Math.min(crashes.length - 1, SUPERVISION.backoffMs.length - 1)]
    return { run: { state: 'backoff', crashes, until: now + wait, reason, refused: 0 }, action: 'unmount' }
  }
  switch (ev.e) {
    case 'enable':
      if (run.state !== 'off') return { run, action: null }
      return { run: { state: 'starting', crashes: [], until: now + SUPERVISION.startMs, refused: 0 }, action: 'mount' }
    case 'disable':
      return { run: OFF, action: run.state === 'off' ? null : 'unmount' }
    case 'restart':
      if (run.state === 'off') return { run, action: null }
      return { run: { state: 'starting', crashes: run.state === 'stopped' ? [] : run.crashes, until: now + SUPERVISION.startMs, refused: 0 }, action: 'mount' }
    case 'move':
      if (run.state !== 'running' && run.state !== 'starting') return { run, action: null }
      return { run: { state: 'starting', crashes: run.crashes, until: now + SUPERVISION.startMs, reason: ev.reason, refused: 0 }, action: 'mount' }
    case 'mounted':
      // The host mounts a frame when a start slot is free, so the start clock begins here, not at the request.
      if (run.state !== 'starting') return { run, action: null }
      return { run: { ...run, until: now + SUPERVISION.startMs }, action: null }
    case 'ready':
      if (run.state !== 'starting') return { run, action: null }
      return { run: { ...run, state: 'running', until: undefined, lastPong: now }, action: null }
    case 'pong':
      if (run.state !== 'running') return { run, action: null }
      return { run: { ...run, lastPong: now }, action: null }
    case 'accepted':
      return run.refused === 0 ? { run, action: null } : { run: { ...run, refused: 0 }, action: null }
    case 'refused':
      if (run.state !== 'running') return { run, action: null }
      if (run.refused + 1 >= SUPERVISION.maxRefused) return crash(`sent ${SUPERVISION.maxRefused} values its ports refuse`)
      return { run: { ...run, refused: run.refused + 1 }, action: null }
    case 'error':
      if (run.state !== 'running' && run.state !== 'starting') return { run, action: null }
      return crash(ev.reason)
    case 'tick':
      if (run.state === 'starting' && run.until !== undefined && now >= run.until) return crash('never said it was ready')
      // Missed pings count from the later of the last answer and the last start of another panel on
      // the same site: that start blocks the shared process, and has its own 5 s deadline.
      if (run.state === 'running' && run.lastPong !== undefined && now - Math.max(run.lastPong, ev.sharedAt ?? 0) >= SUPERVISION.pingMs * SUPERVISION.missedPings) return crash('stopped answering')
      if (run.state === 'backoff' && run.until !== undefined && now >= run.until) return { run: { ...run, state: 'starting', until: now + SUPERVISION.startMs }, action: 'mount' }
      return { run, action: null }
  }
}

/** The panel's status line for a run. */
export function runWords(run: KitRun, now: number): string {
  switch (run.state) {
    case 'off': return 'off'
    case 'starting': return 'starting'
    case 'running': return 'live'
    case 'backoff': return `crashed, restarting in ${Math.max(1, Math.ceil(((run.until ?? now) - now) / 1000))} s`
    case 'stopped': return `stopped after ${SUPERVISION.maxCrashes} crashes`
  }
}

/**
 * Kits are off until the person turns them on. A kit that asks for
 * something needs the review sheet's "Turn on"; `enabled` is the persisted
 * set, and nothing else (a kit.json, a wire, an agent) adds to it.
 */
export interface KitSwitches { enabled: readonly string[]; granted: Record<string, readonly string[]> }
export const NO_SWITCHES: KitSwitches = { enabled: [], granted: {} }
export function isOn(sw: KitSwitches, name: string): boolean { return sw.enabled.includes(name) }
export function turnOn(sw: KitSwitches, name: string, grant: readonly string[] = []): KitSwitches {
  return { enabled: sw.enabled.includes(name) ? sw.enabled : [...sw.enabled, name], granted: { ...sw.granted, [name]: [...grant] } }
}
export function turnOff(sw: KitSwitches, name: string): KitSwitches {
  const granted = { ...sw.granted }
  delete granted[name]
  return { enabled: sw.enabled.filter((n) => n !== name), granted }
}
