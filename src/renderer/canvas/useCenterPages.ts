import { useState, useRef, useCallback, useEffect, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { CenterView, ShellChrome } from '@renderer/shell/useShellChrome'
import type { FocusSide } from '@renderer/focus/focus-model'
import { isWorkPanel, isReviewPanel, type Panel } from '@renderer/panels/panels'
import { REVIEW_COMMENTS_MAX, newReviewComment, commentPlace } from '@shared/review-comments'
import { carryWorkItem, type PersistedWorkItem } from '@shared/work-items'
import type { BoardVerbs } from './useBoardVerbs'
import type { PaletteController } from '@renderer/palette/usePalette'
import type { TaskMembership } from './task-members'

/**
 * The pages that take the canvas's place, the task held in focus, and the verbs
 * the board hands back to it.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseCenterPagesDeps {
  boardVerbsRef: RefObject<BoardVerbs>
  chrome: ShellChrome
  displayPanelsRef: RefObject<Panel[]>
  lastHostFocusRef: RefObject<HTMLElement | null>
  palette: PaletteController
  panelsRef: RefObject<Panel[]>
  selectedIdsRef: RefObject<ReadonlySet<string>>
  selectOnly: (id: string | null) => void
  setWorkItems: Dispatch<SetStateAction<PersistedWorkItem[]>>
  taskMembershipsRef: RefObject<(shown: readonly Panel[], items: readonly PersistedWorkItem[]) => TaskMembership[]>
  workItems: PersistedWorkItem[]
  workItemsRef: RefObject<PersistedWorkItem[]>
}

export function useCenterPages(deps: UseCenterPagesDeps) {
  const {
    boardVerbsRef, chrome, displayPanelsRef, lastHostFocusRef, palette, panelsRef, selectedIdsRef, selectOnly, setWorkItems, taskMembershipsRef, workItems, workItemsRef
  } = deps
  // M283. The palette mounts INSIDE the canvas host, which is opacity 0 and inert while
  // covered — opened over Orchestrate (Cmd+K, the top bar's search) it was an invisible
  // text field eating keystrokes. Its verbs are the canvas's, so opening it is a return
  // to the Canvas page. A palette `say()` does this too, which is why Orchestrate's own
  // refusals are said on Orchestrate, never through the palette.
  //
  // Navigation hierarchy: Canvas and Orchestrate are two VIEWS of the same work, so one
  // selection crosses the switch. Going in, Orchestrate seeds from the canvas's selection
  // (`initialSelectedId`); coming back, whatever Orchestrate had selected is selected here.
  // Handed over INSIDE the setter, synchronously — never an effect on centerView — so a
  // labelled jump (`leaveForCanvas(); goToPanel(id)`) still selects ITS target last.
  // Orchestrate having nothing selected leaves the canvas's selection alone: the canvas
  // may have held a note or terminal Orchestrate has no row for.
  const [orchSelectedId, setOrchSelectedId] = useState<string | null>(null)
  const orchSelectedRef = useRef<string | null>(null)
  orchSelectedRef.current = orchSelectedId
  const chromeSetCenterView = chrome.setCenterView
  const centerViewNow = chrome.centerView
  const setCenterView = useCallback((view: CenterView): void => {
    if (view === centerViewNow) return
    if (view === 'orchestration') {
      const cur = selectedIdsRef.current
      // One selected object carries itself; several carry their TASK when they
      // are all one task's (Orchestrate resolves a non-session member to the
      // task's session), so a lassoed task survives the switch too.
      const ids = [...cur]
      const shared = ids.length > 1 ? taskMembershipsRef.current(displayPanelsRef.current, workItemsRef.current).filter((m) => ids.every((id) => m.members.some((x) => x.panelId === id))) : []
      setOrchSelectedId(ids.length === 1 ? ids[0]! : shared.length === 1 ? ids[0]! : null)
    } else if (centerViewNow === 'orchestration') {
      // Only Orchestrate hands a selection back; a task's focus view returns
      // to the canvas exactly as it was left (M324).
      const id = orchSelectedRef.current
      const cur = selectedIdsRef.current
      if (id !== null && !(cur.size === 1 && cur.has(id)) && panelsRef.current.some((p) => p.rect.id === id)) {
        selectOnly(id)
        // The focus a plain return restores belongs to the OLD selection — typing would
        // land in a session that is no longer the selected one (the M284 hazard below).
        lastHostFocusRef.current = null
      }
    }
    chromeSetCenterView(view)
  }, [centerViewNow, chromeSetCenterView, selectOnly])
  // M284. Every labelled "Open on canvas" from Orchestrate names its OWN target, so the
  // focus a plain return would restore (above) belongs to a panel the user did not ask
  // for — typing would land in that session. The target's own selection decides instead.
  const leaveForCanvas = useCallback((): void => {
    lastHostFocusRef.current = null
    setCenterView('canvas')
  }, [setCenterView])
  useEffect(() => {
    if (palette.open && chrome.centerView !== 'canvas') setCenterView('canvas')
  }, [palette.open, chrome.centerView, setCenterView])
  // M324. A TASK'S FOCUS VIEW — the third center page. It remembers the page it
  // was opened from (the canvas, or Orchestrate) so Back returns there; the
  // canvas's camera is never touched, so "there" is exactly where it was.
  // M325. `side` opens the task on the side that answers what it needs (a
  // failing check, the changes to review); absent, the task's remembered side.
  const [focusTask, setFocusTask] = useState<{ itemId: string; from: 'canvas' | 'decisions' | 'orchestration'; side?: FocusSide; at: number } | null>(null)
  const openFocusTask = useCallback((itemId: string, side?: FocusSide): void => {
    // Sessions, Review, People, Lessons and Command are pages, not a task's origin. Back returns
    // to the canvas, the same way team already did. Decisions and Orchestrate are
    // origins (M911: a task opened from the list goes back to the list), and a task opened from focus keeps the one it was opened from.
    setFocusTask((cur) => ({ itemId, from: centerViewNow === 'focus' ? (cur?.from ?? 'canvas') : centerViewNow === 'team' || centerViewNow === 'sessions' || centerViewNow === 'review' || centerViewNow === 'learn' || centerViewNow === 'command' ? 'canvas' : centerViewNow, ...(side === undefined ? {} : { side }), at: Date.now() }))
    setCenterView('focus')
  }, [centerViewNow, setCenterView])
  const closeFocusTask = useCallback((): void => {
    const from = focusTask?.from ?? 'canvas'
    setFocusTask(null)
    setCenterView(from)
  }, [focusTask, setCenterView])
  const openFocusTaskRef = useRef(openFocusTask)
  openFocusTaskRef.current = openFocusTask
  // M324. The palette's door: a work card names its item; any other panel its
  // ONE task. Opened a task later — the palette row runs while the palette is
  // still open, and an open palette returns every covering page to the canvas.
  boardVerbsRef.current.focus = (panelId: string) => {
    const panel = panelsRef.current.find((p) => p.rect.id === panelId)
    if (panel === undefined) return { kind: 'refused', reason: `there is no panel ${panelId} on this canvas` }
    const owners = isWorkPanel(panel) ? [panel.work.itemId] : taskMembershipsRef.current(displayPanelsRef.current, workItemsRef.current).filter((m) => m.members.some((x) => x.panelId === panelId)).map((m) => m.itemId)
    if (owners.length === 0) return { kind: 'refused', reason: 'that panel is not part of a task; select a work card or one of its panels' }
    if (owners.length > 1) return { kind: 'refused', reason: `that panel is part of ${owners.length} tasks, so focus one from its card` }
    const itemId = owners[0]!
    window.setTimeout(() => openFocusTaskRef.current(itemId), 0)
    return { kind: 'ran' }
  }
  // M326. A task a PERSON just started opens in its workspace — the place it
  // is worked on — once the palette that started it has closed (an open
  // palette returns every covering page to the canvas, so the open waits a
  // beat). An agent's start (the agent line) and a canvas drop stay on the canvas.
  boardVerbsRef.current.focusItem = (itemId: string, side?: 'plan') => {
    window.setTimeout(() => { if (workItemsRef.current.some((w) => w.id === itemId)) openFocusTaskRef.current(itemId, side) }, 0)
  }
  // Decision queue. The same ownership rule as `focus` above: one task or none.
  boardVerbsRef.current.taskOfPanel = (panelId: string) => {
    const panel = panelsRef.current.find((p) => p.rect.id === panelId)
    if (panel === undefined) return undefined
    const owners = isWorkPanel(panel) ? [panel.work.itemId] : taskMembershipsRef.current(displayPanelsRef.current, workItemsRef.current).filter((m) => m.members.some((x) => x.panelId === panelId)).map((m) => m.itemId)
    return owners.length === 1 ? owners[0] : undefined
  }
  // M361. The review-comment verb's write. The task is the review's own
  // subject, else the ONE task the panel belongs to (taskOfPanel's rule).
  // A full list refuses rather than evicting: `parseReviewComments` keeps the
  // last REVIEW_COMMENTS_MAX, so an agent appending past it would silently
  // push the person's oldest comments out.
  boardVerbsRef.current.addReviewComment = (panelId, draft) => {
    const panel = panelsRef.current.find((p) => p.rect.id === panelId)
    if (panel === undefined) return { kind: 'refused', reason: `there is no panel ${panelId} on this canvas` }
    const itemId = isReviewPanel(panel) && panel.subject.workItemId !== undefined ? panel.subject.workItemId : boardVerbsRef.current.taskOfPanel?.(panelId)
    const item = itemId === undefined ? undefined : workItemsRef.current.find((w) => w.id === itemId)
    if (item === undefined) return { kind: 'refused', reason: `${panelId} is not part of one task; name its card, its review, or a panel only that task holds` }
    if ((item.comments ?? []).length >= REVIEW_COMMENTS_MAX) return { kind: 'refused', reason: `${item.title} already holds ${REVIEW_COMMENTS_MAX} comments; resolve or remove some first` }
    const comment = newReviewComment({ ...draft, quote: '', at: Date.now() })
    setWorkItems((current) => current.map((w) => (w.id === item.id ? carryWorkItem({ ...w, comments: [...(w.comments ?? []), comment], updatedAt: Date.now() }) : w)))
    return { kind: 'ran', note: `${draft.proposedBy === undefined ? 'commented' : 'proposed a comment'} on ${commentPlace(comment)} in ${item.title}` }
  }
  // A focus view with no task to show (deleted, or a workspace switch took it
  // away) is an empty page — it returns to the canvas instead.
  useEffect(() => {
    if (chrome.centerView !== 'focus') return
    if (focusTask === null || !workItems.some((w) => w.id === focusTask.itemId)) { setFocusTask(null); setCenterView('canvas') }
  }, [chrome.centerView, focusTask, workItems, setCenterView])

  return { orchSelectedId, setOrchSelectedId, setCenterView, leaveForCanvas, focusTask, setFocusTask, openFocusTask, closeFocusTask, openFocusTaskRef }
}
