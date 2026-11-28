/**
 * M703. Wires on the canvas: the graph read off the panels, the ports each
 * panel offers, the running set, and the bus that moves values.
 *
 * Every change to the graph is a panel write through setPanels and ONE
 * commitHistory, so ⌘Z takes a wire back like any other edit, whoever made
 * it (the person dragging, or `tc wire add` from an agent). Nothing here
 * keeps a second history.
 *
 * The bus: a STATE source (a note, the agents table) sends its value to each
 * wire that has not yet carried that exact value to a panel taking values
 * now, so a kit that starts, restarts or wakes from a pause gets the current
 * value; a STREAM source (a terminal's lines, a kit's outputs) sends as it
 * happens to whoever takes values then, and nothing is held for later. A
 * value goes only along a flowing wire into a panel in the running set, and
 * is checked against the source's output type here and the input's type in
 * deliverToKit (wire-bus.ts).
 *
 * The running set (wires.ts runningSet): a kit is dormant on its own when it
 * is off screen or hard-paused (kit-host.ts); every built-in source is
 * dormant always, so it does work only while a running panel downstream
 * needs it. kit-host reads the same set to pause a kit that nothing live
 * needs.
 */
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { addWire, removeWire, runningSet, liveTargets, type PortRef, type Wire, type WireResult } from '@shared/studio/wires'
import { applyGraph, graphOf, pruneDeadWires, wireNodes, WIRE_PORT } from '@shared/studio/panel-wires'
import type { History } from '@renderer/panels/history'
import { isAgentsPanel, isKitPanel, isNotePanel, isTerminalPanel, makeAgentsPanel, nextZ, type Panel } from '@renderer/panels/panels'
import { screenToWorld, type Point, type Viewport } from '@renderer/canvas/viewport'
import type { PlaceFn } from '@renderer/canvas/place-new'
import { kitPanelId } from '@renderer/kits/useKitDoors'
import { panelName } from '@renderer/palette/panel-name'
import { engineLabel } from '@renderer/sessions/sessions-model'
import { kitsStore, kitRowOf } from '@renderer/kits/kit-store'
import { deliverToKit, onKitOutput } from '@renderer/kits/kit-bus'
import { kitDormant, kitTakes, onKitPauseChange, refreshKitPause, setWireRunning } from '@renderer/kits/kit-host'
import { portsOfPanel, type Ports } from './wire-ports'
import { LineGate, noteNumbers, noteText } from './wire-sources'
import { readAgentsTable, type TaskTitle } from './agents-source'
import { sendAlong, type Deliver } from './wire-bus'
import { markFlowed, setAgentsAdder, wireStore } from './wire-store'
import { answerWire } from './wire-answer'

export const AGENTS_EVERY_MS = 2_000
const TITLE_MAX = 32

export interface WiresDeps {
  panels: readonly Panel[]
  panelsRef: MutableRefObject<Panel[]>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  commitHistory: (next: Panel[]) => void
  setHistory: Dispatch<SetStateAction<History<Panel[]>>>
  nextIdRef: MutableRefObject<number>
  workItemsRef: MutableRefObject<readonly TaskTitle[]>
  activeWorkspaceId: string | undefined
  hostRef: MutableRefObject<HTMLDivElement | null>
  viewportRef: MutableRefObject<Viewport>
  selectOnly: (id: string | null) => void
  placer: (opts?: { exact?: boolean }) => PlaceFn
  centre: () => Point
}

export interface WiresApi {
  graph: readonly Wire[]
  portsOf: (panelId: string) => Ports | null
  titleOf: (panelId: string) => string
  /** Add a wire, or say why not. `dry` judges without writing. */
  tryAdd: (from: PortRef, to: PortRef, opts?: { by?: string; replace?: boolean; dry?: boolean }) => WireResult
  remove: (id: string) => boolean
  /** Client pixels to world coordinates. */
  toWorld: (clientX: number, clientY: number) => Point
}

/** What a wire says about who made it, from the panel `tc wire` ran in. */
export function wiredBy(caller: Panel | undefined): string {
  if (caller === undefined) return 'A script'
  const word = isTerminalPanel(caller)
    ? engineLabel(caller.spec.agent, caller.spec.agent === undefined)
    : caller.kind === 'chat' ? engineLabel(caller.chat.backend ?? 'claude', false) : 'shell'
  if (word === 'shell') return 'A script'
  return word.charAt(0).toUpperCase() + word.slice(1)
}

const kitPorts = {
  get loaded() { return kitsStore.get().loaded },
  manifest: (name: string) => kitRowOf(name)?.kit
}

function titleIn(panels: readonly Panel[], id: string): string {
  const p = panels.find((x) => x.rect.id === id)
  if (p === undefined) return id
  const t = isKitPanel(p) ? p.title ?? kitRowOf(p.kitName)?.kit?.title ?? p.kitName : isNotePanel(p) && p.title === undefined ? 'the note' : panelName(p)
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1)}…` : t
}

function portsIn(panels: readonly Panel[]): (id: string) => Ports | null {
  const byId = new Map(panels.map((p) => [p.rect.id, p]))
  return (id) => {
    const p = byId.get(id)
    return p === undefined ? null : portsOfPanel(p, kitPorts)
  }
}

/** The running set now: a kit by its own dormancy, every built-in source dormant always. */
function runningNow(panels: readonly Panel[], graph: readonly Wire[], dormant: (id: string) => boolean = kitDormant): Set<string> {
  const kinds = new Map(panels.map((p) => [p.rect.id, isKitPanel(p)]))
  const nodes = wireNodes(panels, portsIn(panels), (id) => id, (id) => (kinds.get(id) === true ? dormant(id) : true))
  return runningSet(graph, nodes)
}

const deliver: Deliver = (panel, port, v) => (kitTakes(panel) ? deliverToKit(panel, port, v) : 'not running')

export function useWires(deps: WiresDeps): WiresApi {
  const { panels, panelsRef, setPanels, commitHistory, setHistory, nextIdRef, workItemsRef, activeWorkspaceId, hostRef, viewportRef, selectOnly, placer, centre } = deps
  // Only the two reads the ports depend on: the rest of the kit store (run
  // states, status lines, the GPU budget) changes often and is no reason to
  // render the canvas.
  const kitRows = useSyncExternalStore(kitsStore.sub, () => kitsStore.get().rows)
  const kitsLoaded = useSyncExternalStore(kitsStore.sub, () => kitsStore.get().loaded)
  const graph = useMemo(() => graphOf(panels), [panels])
  const graphRef = useRef(graph)
  graphRef.current = graph

  // ── Ports and titles ───────────────────────────────────────────────────
  // kitRows and kitsLoaded stand for kitPorts' reads, so a kit list that
  // arrives re-judges every port.
  const portsOf = useMemo(() => { void kitRows; void kitsLoaded; return portsIn(panels) }, [panels, kitRows, kitsLoaded])
  const titleOf = useCallback((id: string) => titleIn(panelsRef.current, id), [panelsRef])

  const nodesFor = useCallback((list: readonly Panel[]) => wireNodes(list, portsIn(list), (id) => titleIn(list, id), () => false), [])

  const mintWireId = useCallback((): string => {
    const taken = new Set(graphOf(panelsRef.current).map((w) => w.id))
    let id: string
    do { id = `wr${nextIdRef.current++}` } while (taken.has(id))
    return id
  }, [panelsRef, nextIdRef])

  const tryAdd = useCallback<WiresApi['tryAdd']>((from, to, opts = {}) => {
    if (!WIRE_PORT.test(from.port) || !WIRE_PORT.test(to.port)) return { ok: false, reason: 'A port name is one short word, such as text or numbers' }
    const current = panelsRef.current
    const id = opts.dry === true ? 'dry' : mintWireId()
    const result = addWire(graphOf(current), nodesFor(current), from, to, { id, ...(opts.by === undefined ? {} : { by: opts.by }), ...(opts.replace === true ? { replace: true } : {}) })
    if (!result.ok || opts.dry === true) return result
    // The write: judged again inside the updater against the panels it
    // writes, so two adds in one tick cannot both take one input.
    setPanels((prev) => {
      const again = addWire(graphOf(prev), nodesFor(prev), from, to, { id, ...(opts.by === undefined ? {} : { by: opts.by }), ...(opts.replace === true ? { replace: true } : {}) })
      if (!again.ok) return prev
      const next = applyGraph(prev, again.wires)
      commitHistory(next)
      return next
    })
    return result
  }, [panelsRef, mintWireId, nodesFor, setPanels, commitHistory])

  const remove = useCallback((id: string): boolean => {
    if (!graphOf(panelsRef.current).some((w) => w.id === id)) return false
    setPanels((prev) => {
      const g = graphOf(prev)
      if (!g.some((w) => w.id === id)) return prev
      const next = applyGraph(prev, removeWire(g, id))
      commitHistory(next)
      return next
    })
    return true
  }, [panelsRef, setPanels, commitHistory])

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const b = hostRef.current?.getBoundingClientRect()
    return screenToWorld({ x: clientX - (b?.left ?? 0), y: clientY - (b?.top ?? 0) }, viewportRef.current)
  }, [hostRef, viewportRef])

  // The agents source's door (the palette's Agents table row): one more
  // panel, id `agents`, then `agents-2`, so `tc wire add agents.table …`
  // names what the person sees.
  useEffect(() => {
    setAgentsAdder(() => {
      const id = kitPanelId('agents', new Set(panelsRef.current.map((p) => p.rect.id)))
      const place = placer({ exact: false })
      setPanels((current) => {
        const next = [...current, place(current, makeAgentsPanel(id, centre(), nextZ(current)))]
        commitHistory(next)
        return next
      })
      selectOnly(id)
      return id
    })
    return () => setAgentsAdder(null)
  }, [panelsRef, placer, setPanels, centre, commitHistory, selectOnly])

  // ── `tc wire`, from the socket ─────────────────────────────────────────
  // Main parsed the line and named the caller from its token; the judging
  // and the write are tryAdd's and remove's, the same doors a drag uses.
  useEffect(() => {
    const bridge = window.canvas?.wires
    if (bridge === undefined) return
    return bridge.onAsk((req) => answerWire(req, {
      panels: panelsRef.current,
      portsOf: portsIn(panelsRef.current),
      titleOf: (id) => titleIn(panelsRef.current, id),
      tryAdd: (from, to, opts) => tryAdd(from, to, opts),
      remove,
      takes: kitTakes,
      by: wiredBy
    }))
  }, [panelsRef, tryAdd, remove])

  // ── The load-drop: wires whose ports are gone ──────────────────────────
  // Run once the kits have said their ports, again when they change, and on
  // every workspace. Written to the panels and to every history entry in
  // place (no new entry: the wire was never usable, so there is nothing to
  // take back), with the count logged.
  useEffect(() => {
    if (!kitsLoaded) return
    const reader = portsIn(panelsRef.current)
    const { panels: pruned, dropped } = pruneDeadWires(panelsRef.current, reader)
    if (dropped.length === 0) return
    console.warn(`[wires] dropped ${dropped.length} wire(s) on load: ${dropped.map((d) => `${d.wire} on ${d.panel} (${d.why})`).join('; ')}`)
    const drop = (list: Panel[]): Panel[] => pruneDeadWires(list, portsIn(list)).panels
    setPanels(pruned)
    setHistory((h) => ({ past: h.past.map(drop), present: pruned, future: h.future.map(drop) }))
  }, [kitsLoaded, kitRows, activeWorkspaceId, panelsRef, setPanels, setHistory])

  // ── The running set, for kit-host's pause ──────────────────────────────
  useEffect(() => {
    setWireRunning((dormant) => runningNow(panelsRef.current, graphRef.current, dormant))
    return () => setWireRunning(null)
  }, [panelsRef])
  useEffect(() => { refreshKitPause() }, [graph])

  // ── The bus ────────────────────────────────────────────────────────────
  const sent = useRef(new Map<string, string>())
  const agentsRows = useRef<ReturnType<typeof readAgentsTable>>([])

  const pump = useCallback((): void => {
    const list = panelsRef.current
    const g = graphRef.current
    if (g.length === 0) { sent.current.clear(); return }
    const ids = new Set(g.map((w) => w.id))
    for (const id of [...sent.current.keys()]) if (!ids.has(id)) sent.current.delete(id)
    // A receiver that does not take values now forgets what it was sent, so
    // it gets the current value the moment it does (started, woke, restarted).
    for (const w of g) if (!kitTakes(w.to.panel)) sent.current.delete(w.id)
    const running = runningNow(list, g)
    const byId = new Map(list.map((p) => [p.rect.id, p]))
    const reader = portsIn(list)
    const sources = new Map<string, Set<string>>()
    for (const w of g) {
      const s = sources.get(w.from.panel) ?? new Set<string>()
      s.add(w.from.port)
      sources.set(w.from.panel, s)
    }
    const now = Date.now()
    for (const [panelId, portSet] of sources) {
      const p = byId.get(panelId)
      if (p === undefined) continue
      for (const port of portSet) {
        let value: unknown
        if (isNotePanel(p) && port === 'text') value = noteText(p.note.text)
        else if (isNotePanel(p) && port === 'numbers') value = noteNumbers(p.note.text)
        else if (isAgentsPanel(p) && port === 'table') value = agentsRows.current
        else continue
        const key = typeof value === 'string' ? value : JSON.stringify(value)
        const from = { panel: panelId, port }
        const r = sendAlong(g, running, from, reader(panelId)?.outputs[port], value, deliver, (wid) => sent.current.get(wid) !== key)
        for (const wid of r.sent) sent.current.set(wid, key)
        markFlowed(r.sent, now)
      }
    }
  }, [panelsRef])

  useEffect(() => { pump() }, [panels, pump])
  useEffect(() => {
    const offKits = kitsStore.sub(pump)
    const offPause = onKitPauseChange(pump)
    return () => { offKits(); offPause() }
  }, [pump])

  // A kit's outputs: a stream, sent as it happens.
  useEffect(() => onKitOutput((o) => {
    const g = graphRef.current
    if (!g.some((w) => w.from.panel === o.panel && w.from.port === o.port)) return
    const list = panelsRef.current
    const r = sendAlong(g, runningNow(list, g), { panel: o.panel, port: o.port }, portsIn(list)(o.panel)?.outputs[o.port], o.v, deliver)
    markFlowed(r.sent, Date.now())
  }), [panelsRef])

  // The agents table: read while an agents panel is on the canvas (it shows
  // the rows too), every AGENTS_EVERY_MS, then pumped like any state source.
  const hasAgents = panels.some(isAgentsPanel)
  useEffect(() => {
    if (!hasAgents) { agentsRows.current = []; wireStore.set((s) => (s.agents.length === 0 ? s : { ...s, agents: [] })); return }
    const read = (): void => {
      const rows = readAgentsTable(panelsRef.current, workItemsRef.current)
      const same = JSON.stringify(rows) === JSON.stringify(agentsRows.current)
      agentsRows.current = rows
      if (!same) { wireStore.set((s) => ({ ...s, agents: rows })); pump() }
    }
    read()
    const t = window.setInterval(read, AGENTS_EVERY_MS)
    return () => window.clearInterval(t)
  }, [hasAgents, panelsRef, workItemsRef, pump])

  // A terminal's lines: subscribed only while a wire leaves a terminal.
  const terminalSources = useMemo(() => {
    const ids = new Set<string>()
    for (const w of graph) {
      const p = panels.find((x) => x.rect.id === w.from.panel)
      if (p !== undefined && isTerminalPanel(p) && w.from.port === 'lines') ids.add(p.rect.id)
    }
    return [...ids].sort().join(' ')
  }, [graph, panels])
  useEffect(() => {
    if (terminalSources === '') return
    const pty = window.canvas?.pty
    if (pty === undefined) return
    const wanted = new Set(terminalSources.split(' '))
    const gates = new Map<string, LineGate>()
    for (const id of wanted) gates.set(id, new LineGate(`panel ${id}`))
    const off = pty.onData((chunk) => { gates.get(chunk.panelId)?.push(chunk.data) })
    const t = window.setInterval(() => {
      const g = graphRef.current
      const list = panelsRef.current
      const running = runningNow(list, g)
      const now = Date.now()
      for (const [id, gate] of gates) {
        const from = { panel: id, port: 'lines' }
        // Nobody takes lines now: drop them rather than send stale ones later.
        if (liveTargets(g, running, from).every((w) => !kitTakes(w.to.panel))) { gate.clear(); continue }
        const text = gate.take(now)
        if (text === null) continue
        const r = sendAlong(g, running, from, 'text', text, deliver)
        markFlowed(r.sent, now)
      }
    }, 100)
    return () => { off(); window.clearInterval(t) }
  }, [terminalSources, panelsRef])

  return useMemo(() => ({ graph, portsOf, titleOf, tryAdd, remove, toWorld }), [graph, portsOf, titleOf, tryAdd, remove, toWorld])
}
