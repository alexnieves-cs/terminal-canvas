import { useCallback, useEffect, useMemo, useRef, type CSSProperties, type JSX } from 'react'
import { TournamentBracket } from '@renderer/tournament/TournamentBracket'
import { useHistoryVerbs } from './useHistoryVerbs'
import { useRunningSessions } from './useRunningSessions'
import { useSnapAndAgentLinks } from './useSnapAndAgentLinks'
import { useMainRows } from './useMainRows'
import { useShellSettings } from './useShellSettings'
import { useShellReads } from './useShellReads'
import { usePanelGestures } from './usePanelGestures'
import { useShellTail } from './useShellTail'
import { renderWorldLayers } from './WorldLayers'
import { renderShellChrome } from './ShellChrome'
import { useForkVerb } from './useForkVerb'
import { renderInspector } from './InspectorPane'
import { renderHostOverlays } from './HostOverlays'
import { useDropVerbs } from './useDropVerbs'
import { useTestDoors } from './useTestDoors'
import { useRestartVerbs } from './useRestartVerbs'
import { useReviewVerbs } from './useReviewVerbs'
import { useAnnotations } from './useAnnotations'
import { useTaskLens } from './useTaskLens'
import { useRunRows } from './useRunRows'
import { useAttentionModels } from './useAttentionModels'
import { useNavigatorModels } from './useNavigatorModels'
import { useChatSwapVerbs } from './useChatSwapVerbs'
import { useObjectVerbs } from './useObjectVerbs'
import { useCreationVerbs } from './useCreationVerbs'
import { usePreviewVerbs } from './usePreviewVerbs'
import { useWorkflowVerbs } from './useWorkflowVerbs'
import { RulesRunner } from '@renderer/rules/RulesRunner'
import { CenterPages } from './CenterPages'
import { useSkillsPane } from './useSkillsPane'
import { useDiagnostics } from './useDiagnostics'
import { useHandoff } from './useHandoff'
import { CardDetailContext } from '@renderer/components/card-detail-context'
import { useSpaceHeld } from './useSpaceHeld'
import { useCanvasTestHooks } from './useCanvasTestHooks'
import { usePaletteActions } from './usePaletteActions'
import { useWorkspaceVerbs } from './useWorkspaceVerbs'
import { useCanvasPointer } from './useCanvasPointer'
import { useLateRefs } from './useLateRefs'
import { useCanvasRecords } from './useCanvasRecords'
import { useDisplayPanels } from './useDisplayPanels'
import { useCanvasHistory } from './useCanvasHistory'
import { useSpawnVerbs } from './useSpawnVerbs'
import { useSelection } from './useSelection'
import { useDormancy } from './useDormancy'
import { useCanvasMirrors } from './useCanvasMirrors'
import { useWheelOwner } from './useWheelOwner'
import { useKeyboardOwner } from './useKeyboardOwner'
import { useMainRequests } from './useMainRequests'
import { useSessionFeeds } from './useSessionFeeds'
import { useLinkDoors } from './useLinkDoors'
import { useDragVerbs } from './useDragVerbs'
import { usePersistLayout } from './usePersistLayout'
import { useRoster } from './useRoster'
import { useColumnResize } from './useColumnResize'
import { useShellFrame } from './useShellFrame'
import { useCenterPages } from './useCenterPages'
import { useAttentionFacts } from './useAttentionFacts'
import { useLinkSelection } from './useLinkSelection'
import { useWorkSearch } from './useWorkSearch'
import { useInstantiateTemplate } from './useInstantiateTemplate'
import { useNewChat } from './useNewChat'
import { useFlowchart } from './useFlowchart'
import { useImportDoors } from './useImportDoors'
import { useLiveShapes } from './useLiveShapes'
import { useViewport } from './useViewport'
import { type StartupInput } from './splash'
import { isCorrectedEvent } from '@renderer/components/xterm-pointer'
import { noteSpawnCursor } from '@renderer/panels/spawn-cursor'
import { useCanvasClipboard } from './useCanvasClipboard'
import { useCanvasContextMenu } from './useCanvasContextMenu'
import { useTiering } from './useTiering'
import { screenToWorld, type Point } from './viewport'
import { PORT_MIN_SCALE } from '@renderer/components/PanelPorts'
import { orchestratorTarget } from './command-pill'
import { CommandPill, orchestratorCandidates } from './CommandPill'
import { useNavGrid } from '@renderer/navgrid/useNavGrid'
import { createRegistry } from '@renderer/session/session-registry'
import { useRegistryVersion } from '@renderer/session/useRegistry'
import { createSessionFactory } from '@renderer/terminal/session-factory'
import type { CanvasState } from '@shared/layout-schema'
import type { PresetTemplate } from '@shared/ipc-contract'
import { cascadeCentre, isBrowserPanel, isChatPanel, makeSkillPanel, nextZ, rimCoveredIds, terminalRimAt } from '@renderer/panels/panels'
import { KitsSheet } from '@renderer/kits/KitsSheet'
import { sendRefusalSentence } from '@shared/agent-session'
import type { AgentPlanCaller } from '@shared/plan'
import { onboardingReadiness } from '@shared/onboarding'
import { useRuns } from './useRuns'
import type { ToolScope } from '@shared/toolbox'
import { WORK_ITEM_STATES, type PersistedWorkItem } from '@shared/work-items'
import { useBoardVerbs } from './useBoardVerbs'
import { PanelMarksContext } from '@renderer/components/PanelFrame'
// M8a. The frame is rendered here rather than in App.tsx because every verb it
// will eventually need (paletteActions, the camera verbs, presetRows) is state
// that lives inside Canvas — an App-owned frame would mean lifting all of it up
// or threading it back through a callback, making App a state owner in exchange
// for a tidier diagram.
import { dismissLost } from '@renderer/shell/useTaskQueue'
import { MovementStage } from '../movement/MovementStage'
import { isTurned, setTurned, useTurned } from '../movement/turn-toggle'
import { useSharedCanvas } from '../shared-canvas/useSharedCanvas'

// How long an attention landing stays lit. Matches `.landing-halo`'s
// animation in styles.css: the timer only unmounts what the CSS has already
// faded, and under reduced motion (animation forced off) it is the whole
// signal — a still ring shown for this long, then gone.
const LANDING_LIT_MS = 900

const registry = createRegistry({
  bridge: window.canvas,
  factory: createSessionFactory()
})

// THERE IS DELIBERATELY NO `beforeunload` TEARDOWN HERE, and adding one back
// silently deletes M4c's headline feature.
//
// Until M4c this file called registry.disposeAll() on beforeunload, because
// "the renderer is going away" and "these processes should die" were the same
// statement. M4c split them: a teardown detaches the tmux CLIENT while the
// SESSION keeps running, so the next page's pty:create lands back in the same
// process. disposeAll() sends pty:kill for every panel, and pty:kill means
// `tmux kill-session` — the opposite of a detach.
//
// It also WINS the race. beforeunload runs before the navigation starts, so on
// Cmd+R main receives every pty:kill first and window-lifecycle.ts's
// did-start-navigation detachAll() then walks an already-empty map. Measured
// under this repo's own Electron: pty:kill(n1) arrived first, detachAll second.
//
// Renderer teardown is main's job in all three of its shapes
// (did-start-navigation, render-process-gone, closed) and quitting is
// before-quit's (killAll + backend.shutdown()), so nothing here is left
// unhandled. What this loses is freeing xterm/WebGL from the renderer side on
// an orderly reload — which costs nothing, since the page is being destroyed
// and the browser reclaims both anyway.
//
// verify:panels check 26 reloads a real renderer against a real PtyManager on
// a tmux backend and asserts the session survives; that is what fails if this
// listener comes back.

export function Canvas({
  initial,
  liveSessionIds,
  defaultTemplate,
  allPanelIds,
  startup
}: {
  /** The startup splash's boot inputs; absent (a harness mount) means no splash. */
  startup?: StartupInput
  initial: CanvasState
  /** Panels that already have a process; see renderer/main.tsx for the rule. */
  liveSessionIds: Set<string>
  /**
   * Cmd+N's template, as of the moment React mounted. A PROP rather than
   * something this component subscribes for, because main's push arrives
   * before any effect here runs — see renderer/main.tsx.
   */
  defaultTemplate?: PresetTemplate
  /**
   * Every panel id in every workspace, not just this one's — see
   * renderer/main.tsx for why nextIdRef needs the whole set rather than
   * `initial.panels` alone. A prop, and re-derived on every switch (below,
   * from ActivateResult.allPanelIds) rather than fetched here again: main
   * already answers with the up-to-date set as part of the switch itself.
   */
  allPanelIds: readonly string[]
}): JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  // M1020. THE LATE REFS: every ref a block below reads from inside a callback
  // before the line that fills it. Created here, together, so a run of hooks
  // can be lifted out and still be handed them (a ref named above its own
  // `const` is a TDZ error the moment it is a hook's argument rather than a
  // closure). Only the CREATION moved: each is still assigned where it always was.
  const { viewportRef, paletteActionsRef, addImageRef, beginNewChatRef, runNodeRef, openRequestOfRef, chromeRef, chromeTransientRef, canvasCoveredRef, shellRef, taskMembershipsRef, selectedIdsRef } = useLateRefs(initial.camera)

  // M1020. What the workspace's record holds (panels, groups, bookmarks, runs, captions, tasks) and the ref beside each, lifted into useCanvasRecords.ts at exactly this position.
  const { panels, setPanels, panelsRef, restoredTerminals, groups, setGroups, groupsRef, bookmarks, setBookmarks, runs, setRuns, runsCutOff, annotations, setAnnotations, starter, setStarter, orchestrate, setOrchestrate, orchestrateRef, starterRef, annotationsRef, workItems, setWorkItems, workItemsRef, retainedOutcomes, setRetainedOutcomes, retainedOutcomesRef, resumeDismissed, setResumeDismissed, resumeSummary, setResumeSummary, resumedNext, setResumedNext, boardVerbsRef, markLaneClosed, annotating, setAnnotating, selectedAnnotation, setSelectedAnnotation, editingAnnotation, setEditingAnnotation, editingAnnotationRef, annotationSeq, placeAnnotationRef, annotateTool, setAnnotateTool, inkDraft, setInkDraft, inkToolRef, commitInkRef, runsRef, forgetOpenRunsRef, forgetOpenRuns, instantiateTemplateRef, instantiateTemplateStable, instantiateCountRef, runTick, setRunTick, bookmarksRef, bookmarkRows, nextGroupIdRef } = useCanvasRecords({
    initial
  })
  // M1020. The panels on SCREEN: the merged view, the anchored cards, the hit and pick orders, lifted into useDisplayPanels.ts at exactly this position.
  const { merged, setMerged, setMergedData, mergedRef, mergedView, displayPanels, terminalNameOf, enteringPanelIds, setEnteringPanelIds, demotingPanelIds, setDemotingPanelIds, wakingPanelIds, setWakingPanelIds, rects, terminalPanels, terminalRects, terminalRectsRef, collapsedPanelIds, pickOrder, hitOrderRef, linkMode } = useDisplayPanels({
    groups, panels, workItems
  })
  // M1020. The id counter and the undo stack, lifted into useCanvasHistory.ts at exactly this position.
  const { nextIdRef, history, historyRef, captionUndoRef, captionRedoRef, setHistory, commitHistory } = useCanvasHistory({
    allPanelIds, panels
  })

  // M1020. Placing and spawning a panel, and the cards a work item opens, lifted into useSpawnVerbs.ts at exactly this position.
  const { defaultTemplateRef, pendingFocusId, setPendingFocusId, pendingRevealRef, clusterHullsRef, placer, onSpawn, openingContexts, onContextPasted, addToBoardRef, addGithubToBoard, boardKeys, spawnGithubItem, openGithubPanel, spawnWorkCard } = useSpawnVerbs({
    commitHistory, defaultTemplate, groupsRef, hostRef, nextIdRef, panelsRef, selectedIdsRef, setEnteringPanelIds, setPanels, viewportRef, workItems
  })
  // M1020. Selection, focus and the marquee, lifted into useSelection.ts at exactly this position.
  const { selectedIds, setSelectedIds, broadcastInput, setBroadcastInput, retireCaptionsOf, stepCaptionHistory, selectedId, selectedPanelIds, selectedLink, setSelectedLink, selectedConnectorId, setSelectedConnectorId, selectOnly, addToSelection, onPanelEntryEnd, focusedId, setFocusedId, marquee, setMarquee, marqueeFromRef, marqueeEndRef } = useSelection({
    annotations, annotationsRef, captionRedoRef, captionUndoRef, history, initial, mergedRef, selectedIdsRef, setAnnotations, setDemotingPanelIds, setEnteringPanelIds, setWakingPanelIds
  })

  // M1020. The session backend, the dormant set, and applying a history step, lifted into useDormancy.ts at exactly this position.
  const { backendInfo, dormantIds, setDormantIds, dormantIdsRef, applyHistory } = useDormancy({
    initial, liveSessionIds, setDemotingPanelIds, setFocusedId, setGroups, setPanels, setSelectedIds, setWakingPanelIds, registry
  })

  // M1020. The mirror refs listeners read, and the group repair, lifted into useCanvasMirrors.ts at exactly this position.
  const { focusedIdRef, selectedIdRef, lastFocusedAtRef, noteRootRef, preMergeRef, displayPanelsRef, transitionRef } = useCanvasMirrors({
    displayPanels, focusedId, panels, selectedId, setGroups, registry
  })

  // M1020. Who a wheel event belongs to, lifted into useWheelOwner.ts at exactly this position.
  const { navGridIsOpenRef, shouldYieldWheel } = useWheelOwner({
    focusedIdRef
  })

  // M1020. The palette, and who owns the keyboard, lifted into useKeyboardOwner.ts at exactly this position.
  const { restoreFocus, palette, inputMode, setInputMode, jumpAttentionImplRef, landingTargetRef, jumpToWaiting, onJumpAttention, stepWorkspaceImplRef, onStepWorkspace, toggleMergedImplRef, onToggleMerged, shouldIgnoreKeysButLock, shouldIgnoreKeys, openNewTask } = useKeyboardOwner({
    canvasCoveredRef, chromeTransientRef, focusedIdRef, navGridIsOpenRef, paletteActionsRef, registry
  })
  const {
    viewport, resetViewport, worldCentre, centreOn, restoreCamera, zoomBy, fitAll, fitSelection, frameRects, frameReadable,
    beginPanDrag, panning,
    goToViewport, cameraBack, cameraForward, trail, flying, landing, reveal
  } = useViewport(
    hostRef, rects, onSpawn, shouldYieldWheel, initial.camera, shouldIgnoreKeys, onJumpAttention,
    onStepWorkspace, onToggleMerged, openNewTask
  )
  // M410. The terminals whose rim name a neighbour above would cover draw it
  // inside their frame instead (panels.ts's `rimCoveredIds`). The rim's WORLD
  // height follows the zoom (terminalRimAt); a boolean per panel, so a memo'd
  // TerminalPanel re-renders only when its own answer flips.
  const rimWorld = terminalRimAt(viewport.scale)
  const rimCovered = useMemo(() => rimCoveredIds(displayPanels, rimWorld), [displayPanels, rimWorld])
  // M1020. What main asks this canvas to do: flip, tidy, the editor, the board, the pool, lifted into useMainRequests.ts at exactly this position.
  const { cardDetail, flipped, setFlipped, poolTargetsRef, stopPool } = useMainRequests({
    commitHistory, focusedIdRef, hostRef, nextIdRef, paletteActionsRef, panelsRef, placer, setPanels, viewport, viewportRef, workItemsRef
  })
  // Backlog #68: space-drag and middle-drag pan for the mouse-only user. See
  // useSpaceHeld.ts for why this is gated on real DOM focus rather than the
  // app's own focusedId/palette/draft state.
  const spaceHeld = useSpaceHeld()
  const version = useRegistryVersion(registry)

  // M507. Machine cost, the link banner's name, session tiers and the broadcast targets, lifted into useRunningSessions.ts at exactly this position.
  const { broadcastReady, broadcastTargetIds, linkSourceName } = useRunningSessions({
    broadcastInput, dormantIds, linkMode, merged, panels, selectedIds, setBroadcastInput, terminalPanels, version, registry
  })

  // Menu-driven clipboard stays at this exact hook position: `focusedIdRef`
  // exists above it, while addImageRef is assigned below it. The hook reads
  // the latter lazily, once an edit event arrives after this render completes.
  // M390/M391. The canvas's own ⌘C/⌘V for authored objects and pasted
  // Mermaid, reached lazily for the same reason as getAddImage (the verbs are
  // defined far below this hook).
  const objectClipboardRef = useRef<{ copy: () => boolean; paste: (text: string) => boolean } | null>(null)
  const { sayRef, editRef: canvasEditRef } = useCanvasClipboard({
    registry, focusedIdRef, panelsRef, shouldIgnoreKeys,
    getAddImage: () => addImageRef.current,
    getObjects: () => objectClipboardRef.current,
    getStartTask: () => (seed) => paletteActionsRef.current?.beginStartWork(seed)
  })

  // M1020. The sessions' feeds: agent state, trails, live sessions, files, usage and the vault, lifted into useSessionFeeds.ts at exactly this position.
  const { jumpToAttention, goToPanelOrRequest, landingLit, attentionJumpRef, vaultReady, vault, vaultRootRef } = useSessionFeeds({
    chromeRef, displayPanelsRef, jumpAttentionImplRef, landing, LANDING_LIT_MS, landingTargetRef, openRequestOfRef, paletteActionsRef, terminalPanels
  })

  // M507. The preset menu's events, undo/redo and the reset, lifted into useHistoryVerbs.ts at exactly this position (paletteActionsRef is created with the late refs).
  const { redoCanvas, resetCanvas, undoCanvas, undoCanvasRef } = useHistoryVerbs({
    paletteActionsRef, applyHistory, commitHistory, defaultTemplateRef, dormantIdsRef, focusedIdRef, markLaneClosed, nextIdRef, onSpawn, panelsRef, resetViewport, runsRef, selectOnly, setAnnotating, setAnnotations, setDormantIds, setEditingAnnotation, setEnteringPanelIds, setFocusedId, setGroups, setHistory, setPanels, setSelectedAnnotation, setStarter, shouldIgnoreKeys, stepCaptionHistory, worldCentre, registry
  })

  // Same mirror-into-a-ref pattern, for the listeners below that need the
  // current scale but must not resubscribe: `viewport` changes on every wheel
  // event, and a document-level listener reinstalled at 60Hz mid-gesture would
  // drop the drag state it is holding.
  viewportRef.current = viewport

  // M1020. Drawing a link between two objects, lifted into useLinkDoors.ts at exactly this position.
  const { connectorsRef, linkDraw, onBeginLink } = useLinkDoors({
    commitHistory, hitOrderRef, hostRef, mergedRef, panelsRef, setPanels, viewportRef
  })

  // Switching workspaces, the merged view, and moving panels between
  // workspaces, lifted into useWorkspaceVerbs.ts. Called from exactly the
  // position those verbs used to occupy — both refs it returns are assigned
  // further down this component, and the await-before-commit orderings inside
  // it are load-bearing (see the hook's own doc comment).
  const {
    switchWorkspace, resolveDormant, toggleMerged, movePanelsToWorkspace,
    deleteWorkspaceRef, reloadWorkspacesRef
  } = useWorkspaceVerbs({
    registry, transitionRef, mergedRef, preMergeRef, panelsRef, groupsRef, bookmarksRef, runsRef, annotationsRef, setAnnotations, starterRef, setStarter, orchestrateRef, setOrchestrate, retainedOutcomesRef, setRetainedOutcomes, workItemsRef, setWorkItems,
    viewportRef, nextIdRef, toggleMergedImplRef, restoreCamera, selectedId,
    focusedId, selectOnly, linkDraw, setPanels, setGroups, setBookmarks, setRuns, forgetOpenRuns,
    setDormantIds, setFocusedId, setSelectedIds, setHistory, setMerged,
    setMergedData, setFlipped
  })

  // The `window.__m4a*` surface verify:panels drives the renderer through,
  // lifted into useCanvasTestHooks.ts. Called from exactly the position the
  // effect used to occupy: deleteWorkspaceRef is created above and assigned
  // below, and moving this call would break that order silently.
  useCanvasTestHooks({
    instantiateCountRef,
    setSelectedIds,
    registry,
    viewportRef,
    focusedIdRef,
    panelsRef,
    defaultTemplateRef,
    deleteWorkspaceRef,
    setHistory,
    applyHistory,
    resetCanvas,
    switchWorkspace,
    movePanelsToWorkspace
  })

  // One gesture at a time, driven by document listeners installed once. Moves
  // rewrite the rect on every frame; only a resize commits anything to the PTY,
  // and only on release.
  // M507. Snapping and the agent links, lifted into useSnapAndAgentLinks.ts at exactly this position.
  const { agentLinksOn, openDraftReview, setSnapGuides, snapGuides, snapNow, toggleAgentLinks } = useSnapAndAgentLinks({
    paletteActionsRef, panels, panelsRef, viewportRef
  })

  // The shared canvas (presence/canvas-sync.ts in main): a peer's move lands
  // in `panels` here without a history entry, a teammate's panels are inert
  // placeholders, and every gesture below writes through as it happens.
  const shared = useSharedCanvas({ setPanels, setGroups, refit: (id) => registry.refit(id) })
  const sharedRef = useRef(shared)
  sharedRef.current = shared

  // M1020. Moving and resizing panels, lifted into useDragVerbs.ts at exactly this position.
  const { beginDrag } = useDragVerbs({
    commitHistory, hostRef, panelsRef, setPanels, setSnapGuides, setWorkItems, shared, sharedRef, snapNow, viewportRef, registry
  })

  // M507. The panel gestures (drag, close, select, focus, the attention jump), lifted into usePanelGestures.ts at exactly this position.
  const { docFocusId, inboxRef, onBeginDrag, onBeginGroupDrag, onBeginPlaceholderDrag, onClosePanel, onDocFocus, onFocusPanel, onRemoveGroup, onRemovePlaceholder, onSelectPanel, onSlotMount, onSlotUnmount, openPill, pillJump, pillOpenRef, readyReviewRef, selectAndRaise, toggleGroupCollapsed } = usePanelGestures({
    addToSelection, beginDrag, boardVerbsRef, cameraBack, centreOn, commitHistory, displayPanelsRef, frameRects, hostRef, jumpAttentionImplRef, jumpToAttention, landingTargetRef, markLaneClosed, mergedRef, openRequestOfRef, panels, panelsRef, pendingFocusId, retireCaptionsOf, selectOnly, selectedIds, selectedIdsRef, setDormantIds, setFocusedId, setGroups, setPanels, setPendingFocusId, setSelectedIds, setSnapGuides, sharedRef, snapNow, viewportRef, registry
  })

  // This remains after registry.ensure and at the former tiering-hook position.
  // The hook owns only card/live presentation; it never disposes a session.
  const tieringDiagnosticsRef = useTiering({
    registry, hostRef, terminalRects, viewport, focusedId, version, dormantIds,
    collapsedPanelIds, panels, flying
  })

  // M1020. Saving the layout, lifted into usePersistLayout.ts at exactly this position.
  usePersistLayout({
    annotations, bookmarks, focusedId, groups, merged, orchestrate, panels, preMergeRef, retainedOutcomes, runs, selectedId, shared, starter, viewport, workItems
  })

  // Every mouse gesture the canvas host owns, lifted into useCanvasPointer.ts.
  // Four of the returned handlers are plain functions rather than useCallbacks
  // — see the hook's doc comment for why memoizing them would be a behaviour
  // change rather than a cleanup.
  const {
    onCanvasMouseDownCapture, onMouseDown, onMouseDownCapture
  } = useCanvasPointer({
    hostRef, viewport, viewportRef, panelsRef, marqueeFromRef, marqueeEndRef,
    // M395. pickOrder, not hitOrder: a frame's middle is ground to a press.
    navGridIsOpenRef, hitOrder: pickOrder, palette, linkMode, merged, spaceHeld,
    beginPanDrag, commitHistory, selectAndRaise, selectOnly, onSelectPanel,
    setPanels, setSelectedIds, setFocusedId, setMarquee,
    annotate: (world) => placeAnnotationRef.current(world),
    // M155. The draw tool, through refs: the hook is installed once.
    inkTool: () => inkToolRef.current(),
    inkPreview: (points) => setInkDraft(points),
    ink: (points, scale) => commitInkRef.current(points, scale)
  })

  // M1020. The preset rows, the teammates and the routines, lifted into useRoster.ts at exactly this position.
  const { presetRows, setPresetRows, presetRowsRef, teammates, teammatesRef, selectedTeammateId, setSelectedTeammateId, reloadTeammates, teammateNameOf, routines, reloadRoutines } = useRoster({
    beginNewChatRef
  })
  // M507. The rows main owns (templates, worktrees, accounts, credentials, workspaces), lifted into useMainRows.ts at exactly this position.
  const { accounts, credentialRows, jumpAnywhere, promptBodiesRef, promptRows, reloadCredentials, reloadPresets, reloadPrompts, reloadSettings, reloadTemplates, reloadWorkspaces, reloadWorktrees, setTemplateRows, settingRows, templateRows, templateRowsRef, workspaceListSignature, workspaceRows, worktreeRows } = useMainRows({
    attentionJumpRef, displayPanels, displayPanelsRef, jumpToAttention, palette, panelsRef, reloadWorkspacesRef, setPresetRows, switchWorkspace
  })
  // M507. The shell's settings (reveal, glow, overview, theme, font size, the column widths), lifted into useShellSettings.ts at exactly this position.
  const { globalFontSize, glowEnabled, inspectorPinned, inspectorWidth, minimapEnabled, navWidth, pipsEnabled, setInspectorPinned, setInspectorWidth, setNavWidth} = useShellSettings({
    displayPanels, landingTargetRef, merged, palette, panels, pendingRevealRef, reloadWorkspaces, resolveDormant, reveal, setDormantIds, setMergedData, settingRows, stepWorkspaceImplRef, switchWorkspace, viewportRef, workspaceListSignature, workspaceRows, registry
  })
  // M1020. Dragging the width of the two side columns, lifted into useColumnResize.ts at exactly this position.
  const { onInspectorResizeDown, onNavResizeDown } = useColumnResize({
    inspectorWidth, navWidth, setInspectorWidth, setNavWidth, shellRef
  })
  // M507. What the shell reads once or on a settings change (font sizes, environment, update check, hints, recents), lifted into useShellReads.ts at exactly this position.
  const { adoptable, attemptedHint, clusterArrival, envBannerDismissed, envReport, envReportRef, firstTask, hintsLoaded, hintsSeen, hintsSeenRef, launcherPutAway, launcherRecentUsed, launcherRecents, markHint, onToggleInspectorPinned, recheckEnvironment, scrollbackPersist, scrollbackPersistRef, setAdoptable, setClusterArrival, setEnvBannerDismissed, setFirstTask, setLauncherPutAway, setSplash, splash, updateState } = useShellReads({
    globalFontSize, hostRef, initial, merged, palette, panels, panelsRef, setInspectorPinned, settingRows, startup, viewport, registry
  })

  // M1020. The shell's frame around the canvas: its breakpoint, its columns, and where focus goes when a page covers it, lifted into useShellFrame.ts at exactly this position.
  const { chrome, dock, ctxResident, ctxFloatShown, heldScale, canvasCovered, lastHostFocusRef } = useShellFrame({
    canvasCoveredRef, chromeRef, chromeTransientRef, hostRef, inspectorPinned, inspectorWidth, merged, navWidth, palette, panels, restoreCamera, selectedConnectorId, selectedIds, settingRows, shellRef, splash, viewport, workItems
  })
  // M1020. The pages that open over the canvas, and the focused task, lifted into useCenterPages.ts at exactly this position.
  const { orchSelectedId, setOrchSelectedId, setCenterView, leaveForCanvas, focusTask, setFocusTask, openFocusTask, closeFocusTask, openFocusTaskRef } = useCenterPages({
    boardVerbsRef, chrome, displayPanelsRef, lastHostFocusRef, palette, panelsRef, selectedIdsRef, selectOnly, setWorkItems, taskMembershipsRef, workItems, workItemsRef
  })

  // Backlog #75's diagnostics overlay toggle. Ephemeral, unlike chrome above:
  // this is a debug view, not a persisted preference.
  const diagnostics = useDiagnostics({ paletteIsOpen: palette.isOpen })
  // Stable identity, for the same reason resetViewport/centreOn must stay
  // useCallbacks: the overlay's own poll effect depends on this, and Canvas
  // re-renders on many state changes (on every mousemove until backlog #87) —
  // an unstable identity would restart that effect's interval on each one
  // while the overlay is open.
  const getDiagnosticsInput = useCallback(
    () => ({
      panels: registry.all(),
      budget: tieringDiagnosticsRef.current.budget,
      liveCount: tieringDiagnosticsRef.current.liveCount,
      heldCount: tieringDiagnosticsRef.current.heldCount,
      backend: backendInfo
    }),
    [backendInfo]
  )

  // M1020. What is waiting, what is running, and the resume summary, lifted into useAttentionFacts.ts at exactly this position.
  const { waitingIds, canvasActivity, pendingApprovals, liveRunFacts, taskHandoffOf, taskLaneOf, taskPathsOf, refreshTaskHandoffs, handoffsVersion, radar, activeWorkspaceId, paletteTemplates, orchTemplates, paletteApprovals } = useAttentionFacts({
    panels, panelsRef, presetRows, resumeDismissed, retainedOutcomes, runs, setResumeDismissed, setResumeSummary, templateRows, workItems, workspaceRows
  })

  // Cell 8's door. The palette's own workspaces drill-in, never a second list:
  // the grid holds eight cells and the ninth is how you reach a ninth
  // workspace, which is a surface that already exists.
  const openWorkspaceScope = useCallback(
    () => palette.openPalette('workspaces'), [palette.openPalette])

  /**
   * M11's Cmd+G grid. Declared HERE rather than beside shouldYieldWheel
   * because it needs `workspaceRows` and `waitingIds`, neither of which exists
   * that far up; the two consumers that DO live up there read it back through
   * navGridIsOpenRef (see that ref's own comment).
   *
   * onCommit is switchWorkspace itself, not a second switching path: the grid
   * is a GESTURE onto M7's existing transaction, the same way the rail's
   * workspace row is.
   */
  const navGrid = useNavGrid({
    workspaces: workspaceRows,
    attentionIds: waitingIds,
    onCommit: switchWorkspace,
    onMore: openWorkspaceScope,
    // The palette owns the keyboard while it is open; two surfaces both
    // claiming Cmd is the one arrangement rule 3 of "who owns the keyboard"
    // exists to prevent.
    // M283. And never over Orchestrate: the grid mounts inside the covered canvas host,
    // so it would be invisible, and its release commits a workspace switch.
    enabled: !palette.open && chrome.centerView === 'canvas' && !isTurned()
  })
  // Publishes the predicate to the two consumers declared above it — see
  // navGridIsOpenRef's own comment. In an effect rather than a render-time
  // assignment because navGrid.isOpen is a stable useCallback: this runs once.
  useEffect(() => { navGridIsOpenRef.current = navGrid.isOpen }, [navGrid.isOpen])

  // M507. The review verbs and the toolbox doors, lifted into useReviewVerbs.ts at exactly this position.
  const { onDragOver, openFileAtCentre, openFilePanel, openReview, openReviewAcross, openToolboxPanel, reviewTaskLane } = useReviewVerbs({
    commitHistory, hostRef, jumpToAttention, nextIdRef, panelsRef, placer, selectOnly, setPanels, taskLaneOf, viewportRef, workItemsRef, worldCentre, registry
  })
  // M507. The drop and the refs its later verbs fill, lifted into useDropVerbs.ts at exactly this position.
  const { dropPath, importDocxRef, onDrop, openAsChatRef, openInTerminalRef } = useDropVerbs({
    addImageRef, hitOrderRef, navGridIsOpenRef, openFilePanel, palette, paletteActionsRef, panelsRef, viewportRef, registry
  })
  // M507. The window doors the Electron suites drive, lifted into useTestDoors.ts at exactly this position.
  useTestDoors({
    beginNewChatRef, commitHistory, dropPath, historyRef, hostRef, lastHostFocusRef, nextIdRef, onClosePanel, openAsChatRef, openFilePanel, openInTerminalRef, openToolboxPanel, paletteActionsRef, panelsRef, placer, selectOnly, setPanels, spawnWorkCard, undoCanvasRef, viewportRef, workItemsRef, worldCentre
  })

  // M507. The review commit, the restart sequence and the automation rows, lifted into useRestartVerbs.ts at exactly this position.
  const { automationResult, automationRows, automationRowsBuilt, automationRowsSignature, onReviewCommitted, restartWithSpec, setAutomationResult } = useRestartVerbs({
    panels, panelsRef, setPanels, registry
  })
  // M1020. The links' words and the selected link, lifted into useLinkSelection.ts at exactly this position.
  const { edgeLabels, selectLink, selectedEdge, setHandoffResult, scrollbackEnabled } = useLinkSelection({
    automationResult, automationRowsBuilt, automationRowsSignature, merged, paletteActionsRef, panels, panelsRef, restartWithSpec, scrollbackPersistRef, selectedIdsRef, selectedLink, setAutomationResult, setSelectedConnectorId, setSelectedIds, setSelectedLink, shouldIgnoreKeys, registry
  })

  // M1020. Searching panels, tasks and tools, lifted into useWorkSearch.ts at exactly this position.
  const { searchResults, onSearchQuery, capability, onCapabilityQuery, workSearch } = useWorkSearch({
    palette, panels, panelsRef, retainedOutcomes, workItems
  })
  // The wake half of onSelectPanel WITHOUT the select/raise: a handoff must
  // start its target but must not steal the selection or the camera. Clears
  // Canvas's dormantIds (assignTiers reads it) alongside the registry flag,
  // so a framed target actually promotes and spawns.
  const wakeTarget = useCallback((id: string) => {
    setDormantIds((current) => {
      if (!current.has(id)) return current
      const next = new Set(current)
      next.delete(id)
      return next
    })
    registry.wake(id)
  }, [registry])
  // M79. The recorder observes the handoff hook; Run again restarts the roots.
  const runsApi = useRuns({ panelsRef, runsRef, setRuns, restartWithSpec })
  useHandoff({ registry, panelsRef, restartWithSpec, wakeTarget, setResult: setHandoffResult, scrollbackEnabled, onRunEvent: runsApi.onRunEvent })
  // M507. The run rows and the link automation setters, lifted into useRunRows.ts at exactly this position.
  const { onRunAgain, onSetLinkAutomation, onSetRestartOnExit, panelRun, railRuns, runFrames } = useRunRows({
    commitHistory, focusedIdRef, forgetOpenRunsRef, panels, runTick, runs, runsApi, runsRef, selectedId, setAutomationResult, setPanels, setRunTick
  })
  // M1020. Running a workflow template, lifted into useInstantiateTemplate.ts at exactly this position.
  useInstantiateTemplate({
    addToSelection, commitHistory, hostRef, instantiateCountRef, instantiateTemplateRef, mergedRef, nextIdRef, poolTargetsRef, runNodeRef, runsApi, sayRef, selectOnly, setPanels, viewportRef
  })

  // M507. The layout marks, task membership and the related-item lens, lifted into useTaskLens.ts at exactly this position.
  const { approvalTaskOf, clusterHulls, lens, lockPanel, maximisePanel, navTask, panelMarks, pinPanel, relatedItemId, restorePanel, setRelatedItemId, taskMemberships, taskMenuRef, unlockPanel, unpinPanel } = useTaskLens({
    activeWorkspaceId, annotating, cardDetail, chrome, clusterHullsRef, commitHistory, displayPanels, displayPanelsRef, dormantIds, focusedId, focusedIdRef, goToViewport, groups, hostRef, merged, mergedRef, onFocusPanel, openFocusTaskRef, palette, paletteActionsRef, panels, panelsRef, runs, selectedId, selectedPanelIds, setPanels, setResumedNext, shouldIgnoreKeys, taskLaneOf, version, viewport, viewportRef, workItems, workItemsRef, worktreeRows, registry
  })
  taskMembershipsRef.current = taskMemberships
  // M507. Annotations, ink and the time machine's rows, lifted into useAnnotations.ts at exactly this position.
  const { annotationMarks, beginAnnotate, commitAnnotation, endAnnotate, restoreSnapshot, snapshots } = useAnnotations({
    annotateTool, annotating, annotationSeq, annotations, chrome, commitInkRef, editingAnnotationRef, inkToolRef, merged, mergedRef, nextIdRef, panels, placeAnnotationRef, reloadWorkspacesRef, selectedAnnotation, setAnnotating, setAnnotations, setEditingAnnotation, setInkDraft, setSelectedAnnotation, shouldIgnoreKeys, switchWorkspace, panelsRef
  })
  // M1020. Starting a chat, lifted into useNewChat.ts at exactly this position.
  const { beginNewChat } = useNewChat({
    beginNewChatRef, commitHistory, focusedIdRef, hostRef, mergedRef, nextIdRef, panelsRef, placer, selectOnly, setPanels, viewportRef
  })
  /**
   * M114/M115/M202/M204. The board's verbs — dispatch a work item into a lane,
   * start a swarm arrangement over that lane, open and comment its PR, mark it
   * done, and the four camera verbs that show, frame and arrange a task.
   *
   * Called at exactly the position the contiguous run it replaces occupied,
   * and that position is load-bearing twice over. It must stay BELOW
   * `reviewTaskLane` and `taskMemberships`, which it takes; and ten of its
   * verbs are installed into `boardVerbsRef` DURING RENDER rather than
   * returned, so it must stay above every reader of that filled ref —
   * `usePaletteActions` and the JSX.
   */
  const {
    patchWorkItem, taskContextFor, markDone, frameItem, arrangeItem, fitTaskContext
  } = useBoardVerbs({
    panels, setPanels, panelsRef, displayPanelsRef, groups, setWorkItems, workItemsRef,
    boardVerbsRef, mergedRef, nextIdRef, commitHistory,
    selectedIds, selectedIdsRef, selectOnly, focusedId, focusedIdRef, onFocusPanel,
    viewportRef, hostRef, placer, frameRects, palette, setInputMode,
    presetRowsRef, teammatesRef, credentialRows,
    taskHandoffOf, taskLaneOf, taskPathsOf, refreshTaskHandoffs, taskMemberships, reviewTaskLane,
    startWorkRef: paletteActionsRef, relatedItemId, setRelatedItemId, closePanel: onClosePanel
  })
  // M504. Terminal ↔ chat, watcher and vault verbs, lifted into useChatSwapVerbs.ts at exactly this position.
  const { beginCreateVaultNote, beginWatcher, onFrontEnd, openAsChat, openAsChatVoid, openInTerminal, openVaultNote, setWatcherArmed } = useChatSwapVerbs({
    commitHistory, hostRef, mergedRef, nextIdRef, noteRootRef, onClosePanel, openAsChatRef, openFilePanel, openInTerminalRef, palette, panelsRef, placer, selectOnly, selectedIdRef, setEnteringPanelIds, setFocusedId, setInputMode, setPanels, setPendingFocusId, setSelectedIds, vaultRootRef, viewportRef, worldCentre
  })
  // M558 (lane K). Replay's "Branch from here": the fork placed beside its original.
  useForkVerb({ commitHistory, mergedRef, nextIdRef, panelsRef, placer, selectOnly, setPanels })

  // M500. The workflow panel's verbs (M133–M184), lifted into useWorkflowVerbs.ts at exactly this position.
  const { beginWorkflowTrigger, buildWorkflowWithAi, deleteWorkflowTemplate, openWorkflowPanel, reloadWorkflowDraft, runWorkflow, saveWorkflowCopy, saveWorkflowDraft, stopWorkflowRun } = useWorkflowVerbs({
    beginNewChatRef, commitHistory, hostRef, instantiateTemplateRef, mergedRef, nextIdRef, paletteActionsRef, panelsRef, placer, presetRowsRef, reloadTemplates, runsRef, selectOnly, setInputMode, setPanels, setTemplateRows, stopPool, templateRowsRef, viewportRef
  })

  // M503. The object verbs (notes, memory, browser, packs, node runs), lifted into useObjectVerbs.ts at exactly this position.
  const { addNote, addPack, beginNewNote, exportCanvas, exportPack, feedbackSheet, importCanvas, importPack, importSamplePack, markPresetRead, openBrowserPanel, openMemoryPanel, packPreview, prepareFeedback, setNoteText, setNoteTint, setPackPreview, testNode } = useObjectVerbs({
    runNodeRef, commitHistory, focusedIdRef, hostRef, nextIdRef, noteRootRef, openFilePanel, palette, paletteActionsRef, panelsRef, placer, reloadPresets, reloadTemplates, reloadWorkspacesRef, selectOnly, setDormantIds, setInputMode, setPanels, switchWorkspace, templateRowsRef, viewportRef, worldCentre
  })

  // M1020. The flowchart: shapes, connectors, and copying either, lifted into useFlowchart.ts at exactly this position.
  const { flowchart, shapePanels, peerFlow, peerRemovable, onPeerShapePress, onPeerShapeRemove, shapeIdSet, connectors, flowchartIO, connectorVerbs, onConnectorSelect, selectedConnectorDetail, onCanvasDoubleClick } = useFlowchart({
    activeWorkspaceId, addToSelection, annotating, commitHistory, connectorsRef, displayPanels, frameRects, hitOrderRef, hostRef, linkDraw, merged, mergedRef, nextGroupIdRef, nextIdRef, objectClipboardRef, onBeginDrag, onBeginPlaceholderDrag, onRemovePlaceholder, paletteActionsRef, panels, panelsRef, placer, selectedConnectorId, selectedIds, selectedIdsRef, selectOnly, setFocusedId, setGroups, setPanels, setSelectedConnectorId, shared, sharedRef, shouldIgnoreKeys, viewportRef, worldCentre
  })

  // M1020. Pictures, kits, wires and Word files arriving, lifted into useImportDoors.ts at exactly this position.
  const { addImageFromPath, wires, importDocxFile, imageReloads, replaceImage } = useImportDoors({
    activeWorkspaceId, addImageRef, commitHistory, hostRef, importDocxRef, nextIdRef, openFilePanel, panels, panelsRef, placer, selectOnly, setHistory, setPanels, viewportRef, workItemsRef
  })

  // M501. The preview's verbs (M185 onward), lifted into usePreviewVerbs.ts at exactly this position.
  const { bindPreview, capturePreviewNow, discoverProject, openPreview, previewSubjectReason, setPreviewWidth, startDevServer } = usePreviewVerbs({
    commitHistory, displayPanelsRef, focusedIdRef, nextIdRef, openBrowserPanel, panelsRef, placer, registry, selectedIdsRef, selectOnly, setPanels, workItemsRef
  })

  /**
   * M128. The skill panel's mint — the ONE door, called by the Skills pane's
   * drop, a click on a card, and (through the palette's action object) by
   * anything later. The world point is the drop's own, so the panel lands
   * under the cursor at every zoom; one history entry, like every other mint.
   * The record is the pair and NOTHING else: everything the panel shows is
   * read live from the inventory.
   */
  const openSkillPanel = useCallback((scope: ToolScope, name: string, world: Point): void => {
    const skillId = `s${nextIdRef.current++}`
    setPanels((current) => {
      const next = [...current, makeSkillPanel(skillId, cascadeCentre(world, current), nextZ(current), scope, name)]
      commitHistory(next)
      return next
    })
    selectOnly(skillId)
  }, [commitHistory, selectOnly])
  /**
   * M103. The guest navigated: the record follows, with NO history entry
   * (M90's thread-id rule — a Cmd+Z that un-navigated a page would remove a
   * panel two presses later with nothing on screen explaining why). The
   * url written is the guest's own `getURL()`, never the page's word for it.
   * Same array back when nothing changed, so a reload to the same page
   * writes nothing.
   */
  const onBrowserNavigated = useCallback((id: string, url: string): void => {
    setPanels((current) => {
      const panel = current.find((p) => p.rect.id === id)
      if (!panel || !isBrowserPanel(panel) || panel.url === url) return current
      return current.map((p) => (p === panel ? { ...panel, url } : p))
    })
  }, [])

  // M502. The creation verbs (the starter, createObject, the first-run work doors), lifted into useCreationVerbs.ts at exactly this position.
  const { applyStarter, askWithoutFolder, chatInFolder, createObject, markPreviewRead, markTemplateRead, setChecklistView, setImportReviewed, startFirstWork } = useCreationVerbs({
    addImageFromPath, annotationSeq, beginNewChat, boardVerbsRef, commitHistory, envReportRef, fitAll, fitSelection, frameReadable, hintsSeenRef, hostRef, mergedRef, nextGroupIdRef, nextIdRef, noteRootRef, onSpawn, openBrowserPanel, openFilePanel, openWorkflowPanel, palette, paletteActionsRef, panelsRef, placer, reloadTeammates, setAnnotations, setClusterArrival, setDormantIds, setFirstTask, setGroups, setInputMode, setPanels, setStarter, setTemplateRows, starterRef, teammatesRef, templateRowsRef, transitionRef, viewportRef, workItemsRef, workspaceRows, worldCentre
  })
  // M246. The plan door's run: `runWorkflow`'s second parameter is the SOURCE
  // (click | fire), so passing it straight through would hand the caller in as
  // a source. Stable, so the palette actions do not re-memo every render.
  const runWorkflowFromPlan = useCallback((templateId: string, caller?: AgentPlanCaller) => runWorkflow(templateId, 'click', caller), [runWorkflow])
  const paletteActions = usePaletteActions({
    createObjectNow: createObject,
    applyStarter,
    saveWorkflowDraft,
    saveWorkflowCopyDraft: saveWorkflowCopy,
    addImageFromPath,
    replaceImagePanel: replaceImage,
    testNodeNow: testNode,
    exportCanvasFile: exportCanvas,
    prepareFeedbackNow: prepareFeedback,
    openFeedbackSheetNow: feedbackSheet.show,
    importCanvasFile: importCanvas,
    importDocxFile,
    exportPackFile: exportPack,
    importPackFile: importPack,
    importSamplePackFile: importSamplePack,
    markPresetReadNow: markPresetRead,
    addNote,
    setNoteText,
    setNoteTint,
    flowchartVerbs: flowchart,
    connectorVerbs,
    flowchartIO,
    openPreviewNow: openPreview,
    bindPreviewNow: bindPreview,
    setPreviewWidthNow: setPreviewWidth,
    capturePreviewNow,
    startDevServerNow: startDevServer,
    discoverProject,
    stopWorkflowRun,
    runWorkflowNow: runWorkflowFromPlan,
    templateRowsRef,
    reloadTemplates,
    recheckEnvironment,
    registry, palette, linkMode, panelsRef, displayPanelsRef, mergedRef,
    promptBodiesRef, nextGroupIdRef, presetRows, promptRows, settingRows,
    broadcastInput, broadcastReady, resetViewport, fitAll, fitSelection, selectedIdsRef, centreOn, worldCentre,
    goToViewport, cameraBack, cameraForward, undoCanvas, redoCanvas, bookmarksRef, setBookmarks, viewportRef,
    selectAndRaise, selectOnly, onSelectPanel, onClosePanel, openReview, openReviewAcross,
    openFilePanel, openToolboxPanel, openMemoryPanel, openWorkflowPanel, openGithubPanel, beginWatcher, beginNewNote, beginNewChat, openAsChat, openInTerminal,
    lockPanel, unlockPanel, pinPanel, unpinPanel, maximisePanel, restorePanel, beginAnnotate,
    instantiateTemplate: instantiateTemplateStable,
    restartWithSpec, commitHistory, switchWorkspace,
    movePanelsToWorkspace, toggleMerged, reloadPresets, reloadPrompts,
    reloadSettings, reloadCredentials, reloadWorkspaces, reloadWorktrees, worktreeRows, setPanels, setGroups,
    setInputMode, setBroadcastInput, openBrowserPanel, openSkillPanel,
    teammatesRef, chooseNavigator: chrome.chooseNavigator, setCenterView, toggleFlip: () => setFlipped((v) => !v),
    workItemsRef, setWorkItems, boardVerbsRef
  })
  sayRef.current = paletteActions.say
  addToBoardRef.current = (item, source) => {
    paletteActions.addWorkItem({ source, key: item.id, title: item.title, url: item.url, state: WORK_ITEM_STATES[0] as PersistedWorkItem['state'], ...(item.description === '' ? {} : { description: item.description }), ...(item.state === null ? {} : { remoteState: item.state }) })
  }
  // The link layer's remover, with an identity that outlives the palette's
  // captured id. `paletteActions` is rebuilt whenever `palette.capturedId`
  // changes, so handing `paletteActions.removeLink` straight to LinkLayer
  // re-rendered the whole layer on every palette open — the exact case its
  // own memo comment names as one it stops. Read through a ref so the wrapper
  // never goes stale and never changes. verify:panels memo-stable.1.
  paletteActionsRef.current = paletteActions
  // M408 (D1). The right-click menu. Every input is a ref or a stable
  // callback, so its listener is one identity for the life of the canvas.
  const panelMarksRef = useRef(panelMarks)
  panelMarksRef.current = panelMarks
  const contextMenu = useCanvasContextMenu({
    hostRef, panelsRef, selectedIdsRef, marksRef: panelMarksRef, paletteActionsRef, editRef: canvasEditRef, registry, mergedRef,
    // selectAndRaise, never onSelectPanel (M408 follow-up): a right-click is
    // inspecting, and onSelectPanel's registry.wake would spawn a dormant panel.
    selectPanel: selectAndRaise,
    focusPanel: useCallback((id: string | null) => {
      if (id === null) { setFocusedId(null); focusedIdRef.current = null; return }
      onFocusPanel(id)
      // Set now as well: the Copy or Paste this precedes reads the ref in the same task.
      focusedIdRef.current = id
    }, [onFocusPanel])
  })
  const removeLinkStable = useCallback((from: string, to: string) => {
    paletteActionsRef.current?.removeLink(from, to)
  }, [])
  // M505. The navigator's models (rail, tree, vault, integrations, Board pane), lifted into useNavigatorModels.ts at exactly this position.
  const { boardPaneProps, frameTaskOf, goToPanelStable, goToWorkItem, insertPath, inspectorContextBand, inspectorModel, integrationsPaneProps, noteRoot, noteVault, onBroadcastStopMouseDown, openCredentials, openSettingsScope, panelRows, railAttention, railElsewhere, railRows, railWorkspaces, refreshTree, releaseFocusStable, selectedIsSessionless, selectedPanel, sendFromPill, toggleBroadcastStable, toggleDir, treeContextReason, treeRoot, treeRootLabel, treeRootPending, treeRows, vaultFilterRequest, vaultSelectedPath } = useNavigatorModels({
    beginCreateVaultNote, beginNewChatRef, centreOn, chrome, credentialRows, deleteWorkspaceRef, displayPanels, displayPanelsRef, dormantIds, focusedIdRef, frameRects, globalFontSize, hostRef, lastFocusedAtRef, liveRunFacts, markDone, noteRootRef, onFocusPanel, openFocusTask, openPill, openVaultNote, palette, paletteActions, paletteActionsRef, panels, panelsRef, pendingApprovals, reloadCredentials, selectedId, selectedIdRef, setFocusedId, setRelatedItemId, setWorkItems, settingRows, shouldIgnoreKeys, spawnWorkCard, taskHandoffOf, taskMemberships, teammateNameOf, teammates, templateRows, terminalNameOf, terminalRectsRef, vault, viewportRef, waitingIds, workItems, workItemsRef, workspaceRows, worktreeRows, registry
  })
  /* M499. The Skills pane (M127–M256), lifted into useSkillsPane.ts at
   * exactly this position: the shelf, its rename door and the pane's props. */
  const { shelf, skillSources, renameSkillEverywhere, skillsPaneProps } = useSkillsPane({
    panels, panelsRef, setPanels, commitHistory, selectedId, railRows, teammates, reloadTeammates,
    toggleNavigator: chrome.toggleNavigator, worktreeRows, paletteActionsRef, worldCentre
  })

  // M506. The attention models (inbox, briefing, task queue, resume) and the panes beside them, lifted into useAttentionModels.tsx at exactly this position.
  const { attentionAnnouncement, branchLine, briefing, hasSelection, inbox, inspectorSummary, jobRecovery, planViewsFor, reopen, repository, resumeBanner, resumeStrip, reviewModel, runResumeAction, taskQueue, teammatesPaneProps, toolboxModel, vaultPaneProps } = useAttentionModels({
    approvalTaskOf, backendInfo, beginNewChat, boardVerbsRef, centreOn, chrome, chromeRef, credentialRows, displayPanels, dormantIds, frameItem, handoffsVersion, inboxRef, jumpToAttention, liveSessionIds, openVaultNote, palette, paletteActions, paletteActionsRef, panels, panelsRef, railAttention, readyReviewRef, reloadRoutines, reloadTeammates, restoredTerminals, resumeSummary, routines, runs, runsApi, runsCutOff, runsRef, selectAndRaise, selectedId, selectedIsSessionless, selectedPanel, selectedTeammateId, setRelatedItemId, setResumeDismissed, setResumedNext, setSelectedTeammateId, taskHandoffOf, taskMemberships, teammates, teammatesRef, vault, vaultFilterRequest, vaultSelectedPath, waitingIds, workItems, workItemsRef, registry
  })
  // M1020. The live panel a shape stands for, and the small panel verbs beside it, lifted into useLiveShapes.tsx at exactly this position.
  const { shapeLive, nameChat, onRuleAccepted, firstTaskStrip } = useLiveShapes({
    boardVerbsRef, displayPanels, firstTask, hintsSeen, markHint, paletteActionsRef, panels, patchWorkItem, planViewsFor, railRows, setFirstTask, setPanels, taskHandoffOf, taskLaneOf, taskQueue, workItems
  })

  // M442. Appended hooks. Nothing above this point moves: a hook inserted
  // earlier would shift every later hook's state for the life of the canvas.
  // M507. The hooks M442 appended, lifted into useShellTail.ts at exactly this position; append new hooks BELOW this call.
  const { completeOnboarding, connectedSpawn, finishOnboarding, makeTaskRef, moveSessionsToTask, onHandOffPanel, onPausePanel, onboardingDone, onboardingProbes, restoreFacts, restoreOpen, setConnectedSpawn, setRestoreLeft, showOnboarding, taskCriteria, taskRegions } = useShellTail({
    commitHistory, displayPanels, envReport, inspectorModel, mergedRef, nextIdRef, onJumpAttention, onSpawn, paletteActionsRef, panelsRef, pendingApprovals, presetRows, reloadPresets, reloadWorkspaces, selectedIdsRef, setPanels, setWorkItems, shouldIgnoreKeys, shouldIgnoreKeysButLock, startup, taskMemberships, waitingIds, workItems, workItemsRef, workspaceRows, worldCentre
  })
  // M920. The back of the window. Anything that shows the front (the palette, another page) turns it back.
  const turned = useTurned()
  const turnedPage = useRef(chrome.centerView)
  useEffect(() => {
    if (turned && (palette.open || turnedPage.current !== chrome.centerView)) setTurned(false)
    turnedPage.current = chrome.centerView
  }, [turned, palette.open, chrome.centerView])
  return (
    <>
    <div
      ref={shellRef}
      // M46. `shell--rail-collapsed` / `shell--inspector-collapsed` /
      // `shell--tree-collapsed` keep their M8a/M20 meanings (the region is
      // not on screen); the drawer classes say a transient overlay is up at
      // Compact; data-bp is what the stylesheet keys its columns on.
      className={`shell${chrome.navVisible ? '' : ' shell--rail-collapsed'}${
        ctxResident || ctxFloatShown ? '' : ' shell--inspector-collapsed'}${
        ctxFloatShown ? ' shell--inspector-float' : ''}${
        chrome.navVisible && chrome.navigator === 'files' ? '' : ' shell--tree-collapsed'}${
        chrome.navDrawer ? ' shell--nav-drawer' : ''}${chrome.ctxDrawer ? ' shell--ctx-drawer' : ''}${
        inspectorPinned ? ' shell--inspector-pinned' : ''}${
        chrome.centerView !== 'canvas' ? ' shell--center-orch' : ''}${
        resumeStrip !== null ? ' shell--strip' : ''}`}
      // (this redesign) The resize handle sets this same custom property live, imperatively,
      // during a drag; this inline value is only what REACT last committed —
      // the source of truth between drags, not during one. Set ONLY outside
      // Compact (or when pinned): an inline style beats every stylesheet
      // rule including `.shell[data-bp="compact"]`'s own zeroing, so setting
      // it unconditionally would silently defeat the compact collapse for
      // every user, not only a pinned one.
      // Also withheld while the pane is hidden outside Compact, for the same
      // reason: set there, it beat `.shell--inspector-collapsed`'s zero, so
      // the Context pane toggle (⇧⌘\) flipped the class and the column stayed.
      style={{
        ...(((chrome.bp !== 'compact' && ctxResident) || (chrome.bp === 'compact' && inspectorPinned)) ? { '--shell-ctx-w': `${inspectorWidth}px` } : {}),
        // M279. The navigator's width, by the same rule: only while it is a resident column.
        ...((chrome.bp !== 'compact' && chrome.navVisible) ? { '--shell-nav-w': `${navWidth}px` } : {})
      } as CSSProperties}
      data-bp={chrome.bp}
      data-dock={dock.expanded ? 'expanded' : 'icons'}
      onMouseDownCapture={(event) => {
        onMouseDownCapture(event)
        // A transient surface is dismissed by a mousedown OUTSIDE it — the
        // palette's own rule, on the drawers and the popover. The dock is
        // excluded because its icons toggle these surfaces themselves.
        if (!chromeTransientRef.current) return
        const t = event.target as HTMLElement | null
        if (t?.closest('.shell__dock, .dock__popover, .shell--nav-drawer .shell__rail, .shell--ctx-drawer .shell__inspector')) return
        chromeRef.current.dismissTransient()
      }}
    >
      {/* M109. The ground's light, under every region (the chrome is glass).
          M229: it answers activity too. It MUST — the two aura layers light
          the same ground, and a gate critic reading the first cut found a
          cool corner wash and a warm centre wash meeting in a muddy seam
          around x 600–700. If the ground's colour is a statement about state,
          a patch of ground still saying the old thing is a contradictory
          statement, and it undercuts the whole premise. Same attribute, same
          value, one source. */}
      <div className="shell__aura" aria-hidden="true" data-activity={canvasActivity} />
      {/* M256 (spec §19). The polite live region for "a panel just started
          wanting you" — see useAttentionAnnouncer's own comment for why this
          is not the dock badge's aria-live (a count, not a sentence). */}
      <div className="sr-only" aria-live="polite">{attentionAnnouncement}</div>
      {/* M256 (spec §18). A genuine scrim under a Compact drawer: the panels
          under it are still there in world space (the column is 0 width, not
          display:none — see the frame comment above), so the scrim is purely
          visual and takes no pointer handler of its own. The dismissal is the
          existing outside-mousedown-capture listener above, which already
          fires on any target that is not the drawer or the dock; the scrim
          just needs to not be in that exclusion list, and it isn't. */}
      {(chrome.navDrawer || chrome.ctxDrawer) && <div className="shell__scrim" aria-hidden="true" />}
      {/* M507. The dock, top bar, share dialog, replay sheet, resume strip and navigator, in ShellChrome.tsx: a plain function called here. */}
      {renderShellChrome({
        accounts, approvalTaskOf, attemptedHint, boardPaneProps, boardVerbsRef, chrome, dock, frameTaskOf, goToPanelOrRequest, hintsLoaded, hintsSeen, inbox, insertPath, inspectorPinned, inspectorSummary, integrationsPaneProps, jumpAnywhere, jumpToWaiting, leaveForCanvas, merged, navTask, noteRoot, onNavResizeDown, onRunAgain, onToggleInspectorPinned, openFocusTask, openSettingsScope, orchSelectedId, palette, paletteActions, panels, presetRows, railAttention, railElsewhere, railRows, railRuns, railWorkspaces, refreshTree, reloadWorkspaces, restoreSnapshot, resumeBanner, resumeStrip, selectedId, selectedPanel, setCenterView, settingRows, shapePanels, shared, skillsPaneProps, snapshots, switchWorkspace, taskMenuRef, taskQueue, teammatesPaneProps, toggleDir, toggleMerged, treeContextReason, treeRoot, treeRootLabel, treeRootPending, treeRows, vaultPaneProps, workspaceRows
      })}
      {/* M35 (Fix round 1). `canvas--ports-hidden` is a CLASS on the canvas
          host, never a `scale` prop threaded into every TerminalPanel. Ports
          are hidden below PORT_MIN_SCALE — a 14px dot is under two screen
          pixels at MIN_SCALE (0.1) — but `viewport.scale` changes on every
          frame of a zoom (`zoomAt`), and a `scale` prop on a memoized panel
          component would be a changed prop on every one of those frames,
          defeating `memo` for every panel on every zoom gesture. See
          PanelPorts.tsx's own comment. */}
      {/* M268/M272. Orchestration shares the canvas grid cell; the canvas host
          stays mounted (visually behind, never unmounted) so PTYs and agents
          keep running. The overlay animates in; prefers-reduced-motion snaps. */}
      {/* M962. Draws nothing: asks main whether a rule the person wrote accepts a finished task. */}
      <RulesRunner panels={panels} workItems={workItems} handoffOf={taskHandoffOf} contextFor={taskContextFor}
        membersOf={(item) => taskMemberships(panels, [item])[0]?.members.map((m) => m.panelId) ?? []} onRefresh={refreshTaskHandoffs} onAccepted={onRuleAccepted} />
      {/* M498. Orchestrate, Team, a task's focus view, Sessions and Review:
          the pages over the canvas cell, laid out in CenterPages.tsx. */}
      <CenterPages
        centerView={chrome.centerView} chooseNavigator={chrome.chooseNavigator} setCenterView={setCenterView} leaveForCanvas={leaveForCanvas}
        panels={panels} panelsRef={panelsRef} displayPanelsRef={displayPanelsRef} workItems={workItems} workItemsRef={workItemsRef}
        taskMemberships={taskMemberships} orchTemplates={orchTemplates}
        goToPanelOrRequest={goToPanelOrRequest} goToWorkItem={goToWorkItem} frameTaskOf={frameTaskOf} openFileAtCentre={openFileAtCentre}
        openReview={openReview} markDone={markDone} paletteActions={paletteActions} paletteActionsRef={paletteActionsRef}
        orchestrate={orchestrate} setOrchestrate={setOrchestrate} patchWorkItem={patchWorkItem}
        taskHandoffOf={taskHandoffOf} refreshTaskHandoffs={refreshTaskHandoffs} automationResult={automationResult}
        presetRows={presetRows} beginNewChat={beginNewChat} workspaceRows={workspaceRows}
        selectedId={selectedId} setOrchSelectedId={setOrchSelectedId} taskQueue={taskQueue}
        openFocusTask={openFocusTask} closeFocusTask={closeFocusTask} planViewsFor={planViewsFor}
        accounts={accounts} focusTask={focusTask} setFocusTask={setFocusTask} taskContextFor={taskContextFor}
        teammates={teammates} reloadTeammates={reloadTeammates} moveSessionsToTask={moveSessionsToTask} pendingApprovals={pendingApprovals}
        backendInfo={backendInfo} registry={registry} focusPanel={onFocusPanel}
      />
      <div
        // `panning` and `spaceHeld.held` are real React state, each flipping
        // only at its edge (drag begin/end, Space down/up), so no 60Hz cost.
        // Before backlog #87 this read the ref and relied on Canvas
        // re-rendering on every mousemove to catch up. Cursor feedback only;
        // the gesture itself reads `isHeld()`, never this className.
        // M121. The flip as a readable FACT on the host (verify:panels flip.1),
        // never inferred from which panels happen to render summaries.
        data-flipped={flipped ? '' : undefined}
        data-cluster-arrival={clusterArrival ? '' : undefined}
        className={`canvas${annotating ? ' canvas--annotating' : ''}${panning ? ' canvas--panning' : spaceHeld.held ? ' canvas--space-armed' : ''}${linkDraw.state !== null ? ' canvas--linking' : ''}${viewport.scale < PORT_MIN_SCALE ? ' canvas--ports-hidden' : ''}${docFocusId !== null ? ' canvas--doc-focus' : ''}${chrome.centerView !== 'canvas' ? ' canvas--behind-orch' : ''}`}
        ref={hostRef}
        aria-hidden={canvasCovered ? true : undefined}
        // M283. Covered means out of the tab order and deaf to clicks and keys, not only
        // invisible: an opacity-0 host still takes Tab into a terminal's textarea, and
        // typing there reached the PTY. `inert`, not display:none — a collapsed host
        // refits every xterm and SIGWINCHes each running agent (orch-page.2).
        inert={canvasCovered}
        // M44. Focusable so Cmd+Escape can land DOM focus here and Tab from
        // here walks the chrome. role=application because the canvas owns its
        // own keyboard model (a screen reader must pass keys through, not
        // intercept them), with a spoken name and a role description.
        tabIndex={0}
        role="application"
        aria-label="Canvas"
        aria-roledescription="infinite canvas of terminal panels"
        onMouseDownCapture={onCanvasMouseDownCapture}
        onMouseDown={onMouseDown}
        onContextMenu={contextMenu.onContextMenu}
        onMouseMove={(event) => {
          // The corrected clones xterm-pointer dispatches during a selection
          // drag carry slot-relative coordinates; converting one to world
          // space would put the spawn cursor in the wrong place.
          if (isCorrectedEvent(event.nativeEvent)) return
          const host = hostRef.current
          if (host !== null) {
            const box = host.getBoundingClientRect()
            noteSpawnCursor(screenToWorld({ x: event.clientX - box.left, y: event.clientY - box.top }, viewportRef.current))
          }
        }}
        onDoubleClick={onCanvasDoubleClick}
        onDragOver={onDragOver}
        onDrop={onDrop}
        // M395. The canvas never SCROLLS — the camera is the only thing that
        // moves the world. `overflow: hidden` still lets a focus() without
        // preventScroll, or a scrollIntoView, scroll it: that slid every
        // overlay (the HUD, the map, Create) up under the top bar in the
        // `group` and `overview` shots, and every host-local measurement with
        // them. Put it back the moment it happens (React's onScroll does not
        // bubble, so this is the host's own scroll only).
        onScroll={(event) => { const el = event.currentTarget; if (el.scrollTop !== 0 || el.scrollLeft !== 0) { el.scrollTop = 0; el.scrollLeft = 0 } }}
      >
        {/* M249. A SIBLING of .world, never inside it: outside the transformed
            layer it cannot change a panel's size, and it is absolutely
            positioned so expanding it pushes nothing (pill.rects.1). The
            pill reads its own queue (R-030). */}
        <CommandPill actions={paletteActions} panels={panels}
          {...(lens !== null ? { taskTitle: workItems.find((i) => i.id === lens.itemId)?.title ?? lens.itemId } : {})}
          selectedIds={[...selectedIds]} orchestratorId={orchestratorTarget(orchestratorCandidates(panels))}
          engineReason={onboardingReadiness(envReport).preferred === undefined ? 'no conversation engine available; check readiness' : undefined}
          onJump={pillJump} onSend={sendFromPill} openRef={pillOpenRef} />
        {/* M548. The live tournament's bracket, in screen space; nothing at all until one has run. */}
        <TournamentBracket run={paletteActions.runTournament} say={paletteActions.say} />
        {/* M408 (D1). The right-click menu, in screen space beside the pill. */}
        {contextMenu.element}
        {/* M69. The far-view tier, provided once for every kind's frame. */}
        <CardDetailContext.Provider value={cardDetail}>
        {/* M92. The marks every frame paints, keyed by id, provided ONCE like the tier. */}
        <PanelMarksContext.Provider value={panelMarks}>
        {/* M109. The camera's light, under the world: a sibling BEFORE .world so
            the world paints over it, moved at 0.12 of the viewport's translation
            (parallax — the ground is far away). Never a click target. */}
        {/* M229. data-activity is the ENTIRE cost of the responsive aura: one
            attribute on the layer that was already here, re-valuing the one
            gradient already painting on it. No second layer, no per-panel
            element, no layout read per frame — a light that cost frames
            during a drag would be a net loss whatever it looked like. */}
        <div className="canvas__aura" data-screen-control="" aria-hidden="true" data-activity={canvasActivity} style={{ transform: `translate(${viewport.x * 0.09}px, ${viewport.y * 0.09}px)` }} />
        <div
          className="world"
          data-detail={cardDetail}
          // M144. `--chrome-scale`: the counter-scale every frame's chrome bar
          // and resize handles read (backlog #60), clamped to [1, 2.5] — 1× at
          // the working zoom and above, so nothing changes there; 2.5× at 0.4
          // and below, where the panels are cards. ONE variable on the world,
          // so no panel re-renders for a zoom; and a CSS transform on the
          // chrome only, so no layout box moves and no agent is reflowed.
          // M395. `--far-scale`: the UNCLAMPED 1/scale the far tiers set a
          // card's name in (styles.css), so it holds a minimum SCREEN size
          // where --chrome-scale has stopped growing; read only under
          // .world[data-detail="summary"|"block"], never by a live body.
          // M940. Both from heldScale, not the live zoom: writing them restyles every panel (held-scale.ts).
          style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`, '--chrome-scale': String(Math.min(2.5, Math.max(1, 1 / heldScale))), '--far-scale': String(1 / heldScale) } as CSSProperties}
        >
          {/* M507. What the world layer holds, in WorldLayers.tsx: a plain function called here, so the tree is unchanged. */}
          {renderWorldLayers({
            activeWorkspaceId, addGithubToBoard, agentLinksOn, annotating, annotations, annotationsRef, beginNewChatRef, beginWorkflowTrigger, bindPreview, boardKeys, buildWorkflowWithAi, capturePreviewNow, cardDetail, clusterHulls, collapsedPanelIds, commitAnnotation, connectors, credentialRows, deleteWorkflowTemplate, demotingPanelIds, discoverProject, displayPanels, docFocusId, edgeLabels, editingAnnotation, enteringPanelIds, firstTaskStrip, flipped, flowchart, focusedId, glowEnabled, goToPanelOrRequest, groups, hostRef, imageReloads, inkDraft, landingLit, linkDraw, liveRunFacts, markPreviewRead, markTemplateRead, merged, mergedView, nameChat, noteVault, onBeginDrag, onBeginGroupDrag, onBeginLink, onBeginPlaceholderDrag, onBrowserNavigated, onClosePanel, onConnectorSelect, onContextPasted, onDocFocus, onFocusPanel, onPanelEntryEnd, onPeerShapePress, onPeerShapeRemove, onRemoveGroup, onRemovePlaceholder, onReviewCommitted, onSelectPanel, onSlotMount, onSlotUnmount, openAsChatVoid, openCredentials, openDraftReview, openFileAtCentre, openFocusTask, openInTerminal, openPreview, openSkillPanel, openingContexts, palette, paletteActions, paletteActionsRef, panels, panelsRef, patchWorkItem, peerFlow, peerRemovable, pendingApprovals, presetRows, previewSubjectReason, railRows, registry, releaseFocusStable, reloadWorkflowDraft, removeLinkStable, renameSkillEverywhere, replaceImage, restoreFocus, retainedOutcomes, reviewTaskLane, rimCovered, runFrames, runWorkflow, runs, saveWorkflowCopy, saveWorkflowDraft, selectAndRaise, selectLink, selectOnly, selectedAnnotation, selectedIds, selectedLink, setChecklistView, setEditingAnnotation, setImportReviewed, setNoteText, setNoteTint, setPreviewWidth, setRetainedOutcomes, setSelectedAnnotation, setWatcherArmed, shapeLive, shapePanels, shared, shelf, skillSources, snapGuides, spawnGithubItem, startDevServer, stopWorkflowRun, radar, taskContextFor, taskHandoffOf, taskRegions, teammates, templateRows, terminalNameOf, terminalPanels, toggleGroupCollapsed, vaultReady, version, viewport, wakingPanelIds, wires, workItems, workItemsRef
          })}
        </div>
        </PanelMarksContext.Provider>
        </CardDetailContext.Provider>
        {/* M507. What the host draws over the world (HUD, launcher, onboarding, palette…), in HostOverlays.tsx: a plain function called here. */}
        {renderHostOverlays({
          activeWorkspaceId, addPack, adoptable, agentLinksOn, annotateTool, annotating, annotationMarks, annotations, arrangeItem, askWithoutFolder, backendInfo, boardVerbsRef, bookmarkRows, briefing, broadcastInput, broadcastReady, broadcastTargetIds, canvasCoveredRef, capability, captionRedoRef, captionUndoRef, chatInFolder, chrome, commitHistory, completeOnboarding, connectedSpawn, createObject, credentialRows, diagnostics, endAnnotate, feedbackSheet, envBannerDismissed, envReport, finishOnboarding, fitAll, fitTaskContext, flying, frameItem, getDiagnosticsInput, globalFontSize, goToPanelStable, goToViewport, groups, hasSelection, hintsLoaded, hintsSeen, importCanvas, inputMode, jobRecovery, launcherPutAway, launcherRecentUsed, launcherRecents, lens, linkMode, linkSourceName, makeTaskRef, markHint, marquee, merged, mergedView, minimapEnabled, navGrid, noteRoot, onBroadcastStopMouseDown, onCapabilityQuery, onSearchQuery, onSpawn, onboardingDone, onboardingProbes, packPreview, palette, paletteActions, paletteActionsRef, paletteApprovals, paletteTemplates, panelRows, panels, panelsRef, pipsEnabled, presetRows, promptRows, railRows, rects, reopen, restoreFacts, restoreOpen, restoreSnapshot, resumeBanner, resumedNext, runResumeAction, scrollbackPersist, searchResults, selectedIds, selectedIdsRef, selectedPanelIds, setAdoptable, setAnnotateTool, setConnectedSpawn, setEnvBannerDismissed, setLauncherPutAway, setPackPreview, setPanels, setRelatedItemId, setRestoreLeft, setSplash, settingRows, shapeIdSet, shared, showOnboarding, splash, startFirstWork, starter, taskRegions, teammates, terminalNameOf, toggleAgentLinks, toggleBroadcastStable, trail, updateState, viewport, waitingIds, wakeTarget, workItems, workSearch, workspaceRows, worktreeRows, worldCentre, zoomBy, history
        })}
        {/* M702. The Kits review sheet, in screen space beside the palette. */}
        <KitsSheet />
      </div>
      {/* M507. The inspector column, in InspectorPane.tsx: a plain function called here. */}
      {renderInspector({
        automationResult, automationRows, boardVerbsRef, branchLine, chrome, connectors, flowchart, flowchartIO, frameItem, inspectorContextBand, inspectorModel, inspectorSummary, onFrontEnd, onHandOffPanel, onInspectorResizeDown, onPausePanel, onRunAgain, onSetLinkAutomation, onSetRestartOnExit, paletteActions, paletteActionsRef, panelRun, panels, repository, reviewModel, selectedConnectorDetail, selectedEdge, selectedIdRef, setRelatedItemId, taskCriteria, templateRows, testNode, toolboxModel
      })}
    </div>
      {/* M920. Beside the shell, never in it: the shell is what turns, and it is inert while it does. */}
      <MovementStage
        on={turned} shellRef={shellRef} workspaceId={activeWorkspaceId ?? ''} workspaceName={workspaceRows.find((w) => w.active)?.name ?? 'Workspace'}
        panels={panels} workItems={workItems} groups={taskQueue.groups}
        membersOf={(item) => taskMemberships(panels, [item])[0]?.members.map((m) => m.panelId) ?? []}
        stepsOf={(itemId) => planViewsFor(itemId) ?? []} handoffOf={taskHandoffOf} contextFor={taskContextFor}
        statusOf={(id) => registry.get(id)?.status} dormantIds={dormantIds} teammateNameOf={teammateNameOf}
        onAnswer={paletteActions.answerApproval}
        onReply={async (id, text) => sendRefusalSentence(await window.canvas.agentSession.send(id, text, []))}
        canReply={(id) => panels.some((q) => q.rect.id === id && isChatPanel(q))}
        onDismiss={dismissLost}
        onOpenPanel={(id) => {
          setTurned(false)
          leaveForCanvas()
          goToPanelOrRequest(id)
          requestAnimationFrame(() => onFocusPanel(id))
        }}
        onOpenTask={(itemId) => { setTurned(false); openFocusTask(itemId) }}
        onStartWork={(itemId) => { setTurned(false); leaveForCanvas(); paletteActions.beginStartWork({ itemId }) }}
      />
    </>
  )
}
