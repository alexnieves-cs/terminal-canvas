import { ANOTHER_WORKSPACE, sameWorkspace } from './same-workspace'
import { useCallback, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { AgentOptions } from '@shared/cost'
import type { AgentBackend } from '@shared/agent-session'
import { type Point, type ScreenRect, clearOfOverlays, worldToScreen, screenToWorld, type Viewport } from './viewport'
import type { SpawnResult } from '@shared/ipc-contract'
import { isTerminalPanel, isChatPanel, CHAT_W, CHAT_H, makeChatPanel, nextZ, type Panel } from '@renderer/panels/panels'
import { getLiveSession } from '@renderer/session/live-session-store'
import { BACKENDS, backendOf, carryBackend } from '@shared/agent-backends'
import { chromeObstacles, viewCentre } from './safe-area'
import { MINIMAP_W, MINIMAP_H } from './MinimapOverlay'
import { deliverToComposer } from '@renderer/chat/chat-store'
import type { useLateRefs } from './useLateRefs'
import type { PlaceFn } from './place-new'

/**
 * A new chat panel, with the backend, folder and prompt a caller gives it.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseNewChatDeps {
  beginNewChatRef: ReturnType<typeof useLateRefs>['beginNewChatRef']
  commitHistory: (next: Panel[]) => void
  switchesRef: RefObject<number>
  joinPanels: (change: (panels: Panel[]) => Panel[]) => void
  focusedIdRef: RefObject<string | null>
  hostRef: RefObject<HTMLDivElement | null>
  mergedRef: RefObject<boolean>
  nextIdRef: RefObject<number>
  panelsRef: RefObject<Panel[]>
  placer: (opts?: { quiet?: true | undefined; lit?: true | undefined; exact?: boolean | undefined; }) => PlaceFn
  selectOnly: (id: string | null) => void
  setPanels: Dispatch<SetStateAction<Panel[]>>
  viewportRef: RefObject<Viewport>
}

export function useNewChat(deps: UseNewChatDeps) {
  const {
    beginNewChatRef, commitHistory, joinPanels, switchesRef, focusedIdRef, hostRef, mergedRef, nextIdRef, panelsRef, placer, selectOnly, setPanels, viewportRef
  } = deps
  // M73. Mint a chat panel. The CLI session id is minted HERE so the panel
  // record is complete before any invoke resolves; main's agent:create is
  // asked FIRST so a refusal (no such directory, no claude) is answered by
  // name with no panel minted, and the hook's later create is idempotent.
  const beginNewChat = useCallback(async (opts?: { cwd?: string; title?: string; agentOptions?: AgentOptions; appendSystemPrompt?: string; message?: string; backend?: AgentBackend; teammateId?: string; sandbox?: true; routine?: true; at?: Point; /** M1408. Nobody asked for it just now: it takes no selection, and is not an edit to undo. */ quiet?: true }): Promise<SpawnResult> => {
    if (mergedRef.current) return { kind: 'refused', reason: 'the merged view is read-only' }
    const same = sameWorkspace(switchesRef)
    const focused = focusedIdRef.current
    const focusedPanel = focused === null ? undefined : panelsRef.current.find((p) => p.rect.id === focused)
    const fallback = focusedPanel !== undefined && isTerminalPanel(focusedPanel)
      ? (getLiveSession(focusedPanel.rect.id)?.cwd ?? focusedPanel.spec.cwd)
      : focusedPanel !== undefined && isChatPanel(focusedPanel) ? focusedPanel.chat.cwd : '~'
    const cwd = (opts?.cwd ?? '').trim() === '' ? fallback : (opts?.cwd ?? '').trim()
    const id = `c${nextIdRef.current++}`
    const sessionId = crypto.randomUUID()
    const agentOptions = opts?.agentOptions !== undefined && Object.keys(opts.agentOptions).length > 0 ? opts.agentOptions : undefined
    // M81. ONE supervisor per canvas, refused HERE as well as in the sheet's
    // disabled row: the row is the affordance, this is the rule.
    if (opts?.appendSystemPrompt !== undefined && opts.teammateId === undefined && panelsRef.current.some((p) => isChatPanel(p) && p.chat.supervisor === true)) {
      return { kind: 'refused', reason: 'this canvas already has a supervisor' }
    }
    // M118. A row that cannot carry an appended prompt refuses the three doors
    // that append one (supervisor, routine, dispatch) BY NAME: a copilot
    // supervisor would silently not be one.
    if (opts?.appendSystemPrompt !== undefined && !BACKENDS[backendOf(opts ?? {})].appendsPrompt) return { kind: 'refused', reason: BACKENDS[backendOf(opts ?? {})].reasons.noPrompt }
    // M90. The backend rides the create and the record; absent stays absent.
    const backend = carryBackend(opts ?? {})
    // M100. The identity rides the create (main reads the brief and checks the places) and the record.
    const identity = opts?.teammateId === undefined ? {} : { teammateId: opts.teammateId }
    // M120. The sandbox flag: main resolves the cwd to its own folder and ignores the one here; the record keeps the mark so a relaunch re-creates it the same way.
    // The record's cwd is the INTENDED one except for a sandbox chat: the snapshot's cwd is a live session's, and a recycled panel id answers with a STALE session's folder (verify:panels codex.1 found it).
    const sandbox = opts?.sandbox === true ? { sandbox: true as const } : {}
    const result = await window.canvas.agentSession.create({ id, cwd, sessionId, ...backend, ...identity, ...sandbox, ...(agentOptions === undefined ? {} : { agentOptions }), ...(opts?.appendSystemPrompt === undefined ? {} : { appendSystemPrompt: opts.appendSystemPrompt }) })
    if (result.kind === 'refused') return { kind: 'refused', reason: result.reason }
    if (!same()) { void window.canvas.agentSession.dispose({ id, drop: true }).catch(() => undefined); return { kind: 'refused', reason: ANOTHER_WORKSPACE } }
    const title = (opts?.title ?? '').trim()
    // The navigation cluster and the command pill float over the host's edges;
    // a chat cascaded beneath them put its Send under the minimap, a covered
    // door (onboarding.start.1). Measured at spawn, because which corner the
    // cluster sits in is a breakpoint the CSS owns, not a constant here.
    const clearOfChrome = (world: Point): Point => {
      const host = hostRef.current
      if (!host) return world
      const hb = host.getBoundingClientRect()
      const vp = viewportRef.current
      const local = (r: DOMRect): ScreenRect => ({ x: r.left - hb.left, y: r.top - hb.top, w: r.width, h: r.height })
      // M395: the one reader of the chrome (safe-area.ts) — the map by its
      // LAYOUT box, whether it is tucked aside or hidden with everything in
      // view (it returns), plus any drawer lying over the canvas.
      const obstacles = chromeObstacles(host, { minimap: 'always' })
      // The minimap renders NOTHING on an empty canvas and arrives one render
      // after this chat does — onto its Send. So when it is absent, reserve its
      // box where the CSS will put it: stacked above the zoom pill on a wide
      // window (styles.css, the navigation cluster), top-right otherwise, and
      // nowhere in the compact layout, which hides it.
      const hud = document.querySelector<HTMLElement>('.canvas-hud')
      if (document.querySelector('.minimap') === null && document.querySelector('.shell[data-bp="compact"]') === null && hud !== null) {
        const h = local(hud.getBoundingClientRect())
        const w = MINIMAP_W + 2
        const tall = MINIMAP_H + 2
        obstacles.push(window.matchMedia('(min-width: 1280px)').matches
          ? { x: h.x + h.w - w, y: h.y - 6 - tall, w, h: tall }
          : { x: hb.width - 12 - w, y: 12, w, h: tall })
      }
      const screen = clearOfOverlays(worldToScreen(world, vp), { width: CHAT_W * vp.scale, height: CHAT_H * vp.scale }, obstacles)
      return screenToWorld(screen, vp)
    }
    // M402. The one placement rule (placer) unless the caller gave a point.
    const place = opts?.at === undefined ? placer() : null
    setPanels((current) => {
      // M181. An EXACT placement when the caller asked for one (the starter,
      // which lays four examples out relative to this rect and so must know it
      // without waiting for a commit). M402: the one placement rule otherwise —
      // a free spot, never inside a group the chat is not in (a chat landed in
      // the starter's) — then kept clear of the chrome floating over the
      // canvas, whose minimap may not have rendered yet (clearOfChrome).
      const want = opts?.at ?? viewCentre(hostRef.current, viewportRef.current)
      const placed = place === null ? null : place(current, makeChatPanel(id, want, 0, { cwd, sessionId })).rect
      const centre = placed === null ? want : clearOfChrome({ x: placed.x + placed.w / 2, y: placed.y + placed.h / 2 })
      // M121. A routine's chat is MARKED, the way a lane is: the record is what
      // makes its next spawn carry ROUTINE_PROMPT again after a relaunch.
      const panel = makeChatPanel(id, centre, nextZ(current), { cwd: opts?.sandbox === true ? result.snapshot.cwd : cwd, sessionId, ...backend, ...identity, ...sandbox, ...(opts?.appendSystemPrompt === undefined || opts.teammateId !== undefined ? {} : { supervisor: true }), ...(opts?.routine === true ? { routine: true as const } : {}), ...(agentOptions === undefined ? {} : { agentOptions }) })
      const next = [...current, title === '' ? panel : { ...panel, title }]
      if (opts?.quiet === true) { const made = next[next.length - 1] as Panel; joinPanels((ps) => (ps.some((p) => p.rect.id === id) ? ps : [...ps, made])) } else commitHistory(next)
      return next
    })
    if (opts?.quiet !== true) selectOnly(id)
    // M81/M80's rule: a first message is INSERTED, never sent.
    if (opts?.message !== undefined && opts.message !== '') void deliverToComposer(id, opts.message)
    return { kind: 'spawned', id }
  }, [commitHistory, joinPanels, selectOnly, placer])
  beginNewChatRef.current = beginNewChat

  return { beginNewChat }
}
