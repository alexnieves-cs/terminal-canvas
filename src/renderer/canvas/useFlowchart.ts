import { useCallback, useRef, useMemo, type MouseEvent, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { useFlowchartVerbs, editNewShape } from './useFlowchartVerbs'
import { useRosterNames } from '@renderer/presence/useRosterNames'
import { isShapePanel, findConnector, type Panel } from '@renderer/panels/panels'
import { type PeerFlow, buildPeerFlow } from '@renderer/flowchart/shared-shapes'
import { useConnectors, type Connectors } from './useConnectors'
import { useShapeKeys } from './useShapeKeys'
import { useFlowchartIO } from './useFlowchartIO'
import { prefersReducedMotion } from './useViewport'
import { railLabel } from '@renderer/shell/rail-rows'
import { panelLabel } from './canvas-constants'
import { labOn } from '@renderer/labs/useLabs'
import { screenToWorld, type WorldRect, type Viewport, type Point } from './viewport'
import type { LinkDraw } from './useLinkDraw'
import type { DragState } from './panel-interaction'
import type { SharedPanel } from '@shared/canvas-ops'
import type { PaletteActions } from '@renderer/palette/commands'
import type { PlaceFn } from './place-new'
import type { PersistedGroup } from '@shared/groups'
import type { SharedCanvas } from '@renderer/shared-canvas/useSharedCanvas'

/**
 * The flowchart on the canvas: a shape and a connector, the keys that build
 * one, a teammate's shapes, and the clipboard both travel through.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseFlowchartDeps {
  activeWorkspaceId: string | undefined
  addToSelection: (id: string) => void
  annotating: boolean
  commitHistory: (next: Panel[]) => void
  connectorsRef: RefObject<Connectors | null>
  displayPanels: Panel[]
  frameRects: (rects: WorldRect[]) => void
  hitOrderRef: RefObject<WorldRect[]>
  hostRef: RefObject<HTMLDivElement | null>
  linkDraw: LinkDraw
  merged: boolean
  mergedRef: RefObject<boolean>
  nextGroupIdRef: RefObject<number>
  nextIdRef: RefObject<number>
  objectClipboardRef: RefObject<{ copy: () => boolean; paste: (text: string) => boolean; } | null>
  onBeginDrag: (state: DragState) => void
  onBeginPlaceholderDrag: (p: SharedPanel, event: { clientX: number; clientY: number; }) => void
  onRemovePlaceholder: (p: SharedPanel) => void
  paletteActionsRef: RefObject<PaletteActions | null>
  panels: Panel[]
  panelsRef: RefObject<Panel[]>
  placer: (opts?: { quiet?: true | undefined; lit?: true | undefined; exact?: boolean | undefined; }) => PlaceFn
  selectedConnectorId: string | null
  selectedIds: ReadonlySet<string>
  selectedIdsRef: RefObject<ReadonlySet<string>>
  selectOnly: (id: string | null) => void
  setFocusedId: Dispatch<SetStateAction<string | null>>
  setGroups: Dispatch<SetStateAction<PersistedGroup[]>>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  setSelectedConnectorId: Dispatch<SetStateAction<string | null>>
  shared: SharedCanvas
  sharedRef: RefObject<SharedCanvas>
  shouldIgnoreKeys: () => boolean
  viewportRef: RefObject<Viewport>
  worldCentre: () => Point
}

/** Here and not inline: a new function each render rebuilt the export verb, and every palette verb after it (M1021). */
const flowchartName = (p: Panel): string => (isShapePanel(p) ? railLabel(p, undefined) : panelLabel(p))

export function useFlowchart(deps: UseFlowchartDeps) {
  const {
    activeWorkspaceId, addToSelection, annotating, commitHistory, connectorsRef, displayPanels, frameRects, hitOrderRef, hostRef, linkDraw, merged, mergedRef, nextGroupIdRef, nextIdRef, objectClipboardRef, onBeginDrag, onBeginPlaceholderDrag, onRemovePlaceholder, paletteActionsRef, panels, panelsRef, placer, selectedConnectorId, selectedIds, selectedIdsRef, selectOnly, setFocusedId, setGroups, setPanels, setSelectedConnectorId, shared, sharedRef, shouldIgnoreKeys, viewportRef, worldCentre
  } = deps
  // M388. The flowchart's verbs (useFlowchartVerbs.ts). Called HERE, below
  // everything it reads (onBeginDrag, the selection helpers, worldCentre) and
  // above usePaletteActions, which takes its verbs as deps.
  // ⌘Esc's hand-back, for a press on a shape: a terminal that held the
  // keyboard must not receive the Enter or Tab meant for the diagram.
  const releaseKeyboard = useCallback(() => {
    const active = document.activeElement as HTMLElement | null
    if (active !== null && active !== hostRef.current && hostRef.current?.contains(active) === true) active.blur()
    setFocusedId(null)
    hostRef.current?.focus({ preventScroll: true })
  }, [])
  const visibleWorld = useCallback(() => {
    const vp = viewportRef.current
    const host = hostRef.current
    const w = host?.clientWidth ?? window.innerWidth
    const h = host?.clientHeight ?? window.innerHeight
    return { x: -vp.x / vp.scale, y: -vp.y / vp.scale, w: w / vp.scale, h: h / vp.scale }
  }, [])
  const shapeStepRef = useRef<{ nextStep: (id: string) => void; previousStep: (id: string) => void } | null>(null)
  // M395. The chrome and the world in view, read when a new object needs a free spot (safe-area.ts).
  const flowchart = useFlowchartVerbs({ setPanels, commitHistory, panelsRef, nextIdRef, mergedRef, selectedIdsRef, selectOnly, addToSelection, onBeginDrag, worldCentre, releaseKeyboard, visibleWorld, stepRef: shapeStepRef, placer })
  // M392. A teammate's shape's owner mark names people from this workspace's
  // presence roster, not by the first eight characters of a uuid.
  const rosterNames = useRosterNames(activeWorkspaceId)
  // The shapes, in their own array for the ShapeLayer: a new array only when
  // `displayPanels` is (a panel changed) — never on a camera frame.
  const shapePanels = useMemo(() => displayPanels.filter(isShapePanel), [displayPanels])
  // M392. A shared canvas's placeholders as the flowchart layers draw them
  // (shared-shapes.ts): a teammate's shape as the real shape, read-only; every
  // placeholder as an arrow's end; the rest still cards. None while merged —
  // the placeholders are not drawn there either. `previous` keeps an unchanged
  // shape the same object, so a view that moved one repaints one.
  const peerFlowRef = useRef<PeerFlow | null>(null)
  const peerFlow = useMemo(() => {
    const next = buildPeerFlow(merged ? [] : shared.placeholders, (userId) => rosterNames.get(userId), peerFlowRef.current)
    peerFlowRef.current = next
    return next
  }, [merged, shared.placeholders, rosterNames])
  // The role table's delete row, per drawn shape: the placeholder's ×.
  const peerRemovable = useMemo(() => {
    const byId = new Map(shared.placeholders.map((p) => [p.id, p]))
    return new Set(peerFlow.shapes.map((s) => s.rect.id).filter((id) => { const p = byId.get(id); return p !== undefined && shared.mayRemove(p) }))
  }, [peerFlow, shared.placeholders, shared.mayRemove])
  const onPeerShapePress = useCallback((id: string, event: { clientX: number; clientY: number }) => {
    const p = sharedRef.current.placeholders.find((x) => x.id === id)
    if (p !== undefined) onBeginPlaceholderDrag(p, event)
  }, [onBeginPlaceholderDrag])
  const onPeerShapeRemove = useCallback((id: string) => {
    const p = sharedRef.current.placeholders.find((x) => x.id === id)
    if (p !== undefined) onRemovePlaceholder(p)
  }, [onRemovePlaceholder])
  // The minimap's set: its identity changes only when a shape is added or removed.
  const shapeIdKey = shapePanels.map((p) => p.rect.id).join(',')
  const shapeIdSet = useMemo(() => new Set(shapeIdKey === '' ? [] : shapeIdKey.split(',')), [shapeIdKey])
  // M389. Connectors: their views, the draw from a shape's port, their verbs.
  const connectors = useConnectors({
    setPanels, commitHistory, panelsRef, displayPanels, peers: peerFlow.endpoints, hitOrderRef, nextIdRef, hostRef, viewportRef, mergedRef,
    selectedIds, selectOnly, selectedId: selectedConnectorId, setSelectedId: setSelectedConnectorId, shouldIgnoreKeys
  })
  connectorsRef.current = connectors
  // M390. The diagram's bare keys (useShapeKeys' header: why they are safe).
  shapeStepRef.current = useShapeKeys({ hostRef, panelsRef, selectedIdsRef, shouldIgnoreKeys, mergedRef, flowchart, connectors, selectOnly })
  // M391. Mermaid in and out, and auto-layout.
  const flowchartIO = useFlowchartIO({
    setPanels, commitHistory, panelsRef, nextIdRef, setGroups, nextGroupIdRef, mergedRef, selectedIdsRef, selectOnly, addToSelection,
    worldCentre, frameRects, reducedMotion: prefersReducedMotion,
    nameOf: flowchartName
  })
  // The palette slice reaches the connector verbs through the ref — the hook's
  // own object is new with every route, and a dep that changes per drag frame
  // would rebuild every verb in the palette (usePaletteActions.ts's header).
  const connectorVerbs = useMemo(() => ({
    connect: (...a: Parameters<Connectors['connect']>) => connectorsRef.current?.connect(...a) ?? { kind: 'refused' as const, reason: 'the canvas is not ready' },
    patch: (...a: Parameters<Connectors['patch']>) => connectorsRef.current?.patch(...a) ?? { kind: 'refused' as const, reason: 'the canvas is not ready' },
    remove: (...a: Parameters<Connectors['remove']>) => connectorsRef.current?.remove(...a) ?? { kind: 'refused' as const, reason: 'the canvas is not ready' }
  }), [])
  objectClipboardRef.current = {
    copy: () => flowchart.copyObjects().kind === 'ran',
    paste: (text) => {
      if (flowchart.pasteObjects(text)) return true
      // M391. A pasted diagram SAYS what it made and what it left out — the
      // same sentence the file and agent doors return (useFlowchartIO).
      const imported = flowchartIO.importPasted(text)
      if (imported === null) return false
      paletteActionsRef.current?.say(imported.kind === 'ran' ? (imported.note ?? 'diagram imported') : imported.reason)
      return true
    }
  }
  const onConnectorSelect = useCallback((id: string) => { connectors.select(id) }, [connectors.select])
  const selectedConnectorDetail = useMemo(() => {
    if (selectedConnectorId === null) return null
    const found = findConnector(panels, selectedConnectorId)
    if (found === null) return null
    const target = panels.find((p) => p.rect.id === found.connector.to)
    const name = (p: Panel | undefined): string => (p === undefined ? 'nothing' : isShapePanel(p) ? railLabel(p, undefined) : panelLabel(p))
    return { connector: found.connector, fromName: name(found.holder), toName: name(target) }
  }, [selectedConnectorId, panels])
  // M388. THE CANVAS DOOR FOR A SHAPE: a double-click on the GROUND — the
  // host, the world layer or the aura, never a panel, a shape, a control or
  // an annotation — places a process step there with its label open. Typing
  // names it; Escape or a click away with nothing typed leaves an empty step,
  // which ⌘Z takes back like any other add.
  const onCanvasDoubleClick = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || mergedRef.current || annotating || linkDraw.state !== null) return
    const target = event.target as HTMLElement
    const host = hostRef.current
    if (host === null) return
    const ground = target === host || target.classList.contains('world') || target.classList.contains('canvas__aura')
    if (!ground) return
    // M642. Simple hides the doors that MINT a flowchart shape, and a stray
    // double-click on the ground was the easiest of them to hit by accident.
    if (!labOn('flowcharts')) return
    const bounds = host.getBoundingClientRect()
    const world = screenToWorld({ x: event.clientX - bounds.left, y: event.clientY - bounds.top }, viewportRef.current)
    const made = flowchart.addShape('process', '', world)
    if (made.kind === 'ran' && made.id !== undefined) editNewShape(made.id)
  }, [flowchart, annotating, linkDraw.state])

  return { flowchart, shapePanels, peerFlow, peerRemovable, onPeerShapePress, onPeerShapeRemove, shapeIdSet, connectors, flowchartIO, connectorVerbs, onConnectorSelect, selectedConnectorDetail, onCanvasDoubleClick }
}
