import { useState, useEffect, useRef, useCallback, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { type CardDetail, nextCardDetail } from './card-detail'
import { WORK_ITEM_STATES, type PersistedWorkItem } from '@shared/work-items'
import { applyPoolEvent } from '@renderer/workflow/pool-store'
import type { TemplateEdge } from '@shared/templates'
import type { PoolMintRequest, PoolMintReply } from '@shared/ipc-contract'
import { isWorkflowPanel, makeChatPanel, nextZ, type Panel, addLink, setLinkAutomation } from '@renderer/panels/panels'
import { viewCentre } from './safe-area'
import type { PaletteActions } from '@renderer/palette/commands'
import type { PlaceFn } from './place-new'
import type { Camera } from './camera'
import type { Viewport } from './viewport'

/**
 * The requests main sends the renderer because the renderer owns the workspace
 * it draws: flip, tidy, open an editor, change the board, mint a pool panel.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseMainRequestsDeps {
  camera: Camera
  commitHistory: (next: Panel[]) => void
  focusedIdRef: RefObject<string | null>
  hostRef: RefObject<HTMLDivElement | null>
  nextIdRef: RefObject<number>
  paletteActionsRef: RefObject<PaletteActions | null>
  panelsRef: RefObject<Panel[]>
  placer: (opts?: { quiet?: true | undefined; lit?: true | undefined; exact?: boolean | undefined; }) => PlaceFn
  setPanels: Dispatch<SetStateAction<Panel[]>>
  viewportRef: RefObject<Viewport>
  workItemsRef: RefObject<PersistedWorkItem[]>
}

export function useMainRequests(deps: UseMainRequestsDeps) {
  const {
    camera, commitHistory, focusedIdRef, hostRef, nextIdRef, paletteActionsRef, panelsRef, placer, setPanels, viewportRef, workItemsRef
  } = deps
  // M57. The RENDER tier every card draws at — one value for the canvas,
  // since the scale is global — advanced through nextCardDetail's hysteresis
  // so a pinch on a boundary cannot flip every card twice a frame. Below
  // tiering, never inside it: assignTiers rations contexts, this rations
  // typography.
  const [cardDetail, setCardDetail] = useState<CardDetail>('tail')
  // M106. FLIP: every terminal turned over to its far view — M57's summary tier
  // invoked deliberately rather than by camera distance, through the same
  // context and the same renderer (no second one is grown). A view state,
  // never persisted; a locked panel does not move (nothing moves), a
  // maximised one flips in place.
  const [flipped, setFlipped] = useState(false)
  useEffect(() => window.canvas.canvas.onFlip(() => setFlipped((v) => !v)), [])
  // `paletteActionsRef` is the existing ref, assigned after the actions are built; read inside the listener only.
  useEffect(() => window.canvas.canvas.onTidy(() => paletteActionsRef.current?.tidyPanels(panelsRef.current.map((p) => p.rect.id))), [])
  // M313. ⌘⇧E — the focused panel in the person's own editor (the palette
  // row's chord). Meta-only, so a terminal's own keys (all Ctrl/Alt) pass
  // through untouched; a field that owns its keys (Monaco, a draft) is left alone.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!e.metaKey || !e.shiftKey || e.altKey || e.ctrlKey || (e.key !== 'e' && e.key !== 'E')) return
      const t = e.target as HTMLElement | null
      if (t?.closest('.monaco-editor, [contenteditable="true"]') != null) return
      const id = focusedIdRef.current
      if (id === null || id === undefined) return
      e.preventDefault()
      paletteActionsRef.current?.openInEditor(undefined, id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // M113. `tc board add/done`: the renderer answers because it OWNS the
  // workspace it renders — a main-side write would be overwritten by the next
  // coalesced save. Answered synchronously from refs, like the model.
  useEffect(() => window.canvas.canvas.onBoard((req) => {
    const actions = paletteActionsRef.current
    if (actions === null || actions === undefined) return { kind: 'refused', reason: 'the canvas is still starting' }
    if (req.op === 'add') return { kind: 'ok', id: actions.addWorkItem({ source: 'typed', title: req.title, state: WORK_ITEM_STATES[0] as PersistedWorkItem['state'] }) }
    // M313. `tc task` / `terminal-canvas://task`: Start work opens FILLED IN,
    // and a person presses Start — nothing is added or run by the request
    // (control-protocol.ts's rule for the one verb the URL door may propose).
    if (req.op === 'propose') {
      actions.beginStartWork({
        title: req.title,
        ...(req.brief === undefined ? {} : { brief: req.brief }),
        ...(req.criteria === undefined ? {} : { criteria: req.criteria }),
        ...(req.recipe === undefined ? {} : { recipeId: req.recipe }),
        ...(req.cwd === undefined ? {} : { preferRoot: req.cwd }),
        // M370. The arrangement `tc task --swarm` named, chosen on the sheet.
        ...(req.swarm === undefined ? {} : { swarm: req.swarm })
      })
      return { kind: 'ok', id: 'start-work' }
    }
    const item = workItemsRef.current.find((i) => i.id === req.id)
    if (item === undefined) return { kind: 'refused', reason: `no work item is called ${req.id}; tc status lists the board` }
    actions.markDone(req.id)
    return { kind: 'ok', id: req.id }
  }), [])
  // M138. The pool's two doors. Events feed the per-block store (ONE
  // subscription for the canvas; the store fans out by address). A mint
  // request makes a WORKER: a chat panel minted here — the renderer owns the
  // workspace it renders — created through the ordinary `agent:create` (the
  // M100/M120 gates unchanged), placed beside the template's workflow panel,
  // titled by its block and item, and wired by handoff edge (a chat's `idle`
  // is its result) to every target the template's edges name from the pool
  // block, so a `collect` joins the workers M78's way. Main sends the item;
  // nothing is typed here.
  useEffect(() => window.canvas.agentSession.onPoolEvent(applyPoolEvent), [])
  /** M138. Per template, the edges out of its pool blocks and the ids the last Run minted for their targets. Declared ABOVE its reader (this file's create-then-assign rule). */
  const poolTargetsRef = useRef(new Map<string, { edges: TemplateEdge[]; minted: Map<string, string> }>())
  useEffect(() => window.canvas.canvas.onPoolMint(async (req: PoolMintRequest): Promise<PoolMintReply> => {
    const id = `c${nextIdRef.current++}`
    const sessionId = crypto.randomUUID()
    const result = await window.canvas.agentSession.create({ id, cwd: req.cwd, sessionId })
    if (result.kind === 'refused') return { kind: 'refused', reason: result.reason }
    const targets = poolTargetsRef.current.get(req.templateId)
    // M402. A pool's mint is the workflow's, not a person's press: placed by
    // the one rule when its workflow is not on this canvas, and QUIET — the
    // camera is not flown for a mint nobody asked for.
    const place = placer({ quiet: true })
    setPanels((current) => {
      const host = current.find((p) => isWorkflowPanel(p) && p.workflow.templateId === req.templateId)
      const made = { ...makeChatPanel(id, host === undefined
        ? viewCentre(hostRef.current, viewportRef.current)
        : { x: host.rect.x + host.rect.w + 40 + 280, y: host.rect.y + 180 + req.index * 400 }, nextZ(current), { cwd: req.cwd, sessionId }), title: `${req.key} · ${req.item}` }
      let next: Panel[] = [...current, host === undefined ? place(current, made) : made]
      for (const edge of targets?.edges ?? []) {
        if (edge.from !== req.key) continue
        const to = targets?.minted.get(edge.to)
        if (to === undefined) continue
        next = addLink(next, id, to)
        next = setLinkAutomation(next, id, to, { kind: 'handoff', enabled: true, trigger: 'idle' })
      }
      commitHistory(next)
      return next
    })
    return { kind: 'ok', id }
  }), [commitHistory, placer])
  /** M138. Stop a live pool: main's, through the one invoke. */
  const stopPool = useCallback((templateId: string, key: string) => { void window.canvas.agentSession.poolStop({ templateId, key }) }, [])
  // M1021. Asked on every camera frame, told to React only when the answer changes: a setState that
  // returns the same value can still render the canvas.
  const cardDetailRef = useRef(cardDetail)
  useEffect(() => {
    const read = (scale: number): void => {
      const next = nextCardDetail(cardDetailRef.current, scale)
      if (next === cardDetailRef.current) return
      cardDetailRef.current = next
      setCardDetail(next)
    }
    read(camera.view().scale)
    return camera.subscribe((view) => read(view.scale))
  }, [camera])

  return { cardDetail, flipped, setFlipped, poolTargetsRef, stopPool }
}
