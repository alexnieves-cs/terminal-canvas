import { useRef, useState, useCallback, useMemo, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { PresetTemplate } from '@shared/ipc-contract'
import type { TaskCluster } from './task-clusters'
import { type PlaceFn, type PlaceHow, placePanel } from './place-new'
import { type Panel, makePanel, nextZ, setLinkAutomation, addLink, makeGithubPanel, makeWorkPanel } from '@renderer/panels/panels'
import { placementRoom as readPlacementRoom, viewCentre } from './safe-area'
import { placementQuiet } from './place-quiet'
import type { Point, Viewport } from './viewport'
import { takeArmedSpawn, spawnCursor, spawnSize } from '@renderer/panels/spawn-cursor'
import type { WorkItem } from '@shared/work-item'
import type { PersistedGroup } from '@shared/groups'
import type { PersistedWorkItem } from '@shared/work-items'

/**
 * Every way a new panel arrives from a verb: placement, the spawn itself, and
 * the panels a task, a GitHub item or a board card opens.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseSpawnVerbsDeps {
  commitHistory: (next: Panel[]) => void
  defaultTemplate: PresetTemplate | undefined
  groupsRef: RefObject<PersistedGroup[]>
  hostRef: RefObject<HTMLDivElement | null>
  nextIdRef: RefObject<number>
  panelsRef: RefObject<Panel[]>
  selectedIdsRef: RefObject<ReadonlySet<string>>
  setEnteringPanelIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  viewportRef: RefObject<Viewport>
  workItems: PersistedWorkItem[]
}

export function useSpawnVerbs(deps: UseSpawnVerbsDeps) {
  const {
    commitHistory, defaultTemplate, groupsRef, hostRef, nextIdRef, panelsRef, selectedIdsRef, setEnteringPanelIds, setPanels, viewportRef, workItems
  } = deps
  // The template Cmd+N spawns. A ref, not state: it is read inside onSpawn's
  // callback and a re-render is pointless — nothing on screen depends on it.
  //
  // SEEDED from the prop, not from undefined. main pushes PRESET_DEFAULT at
  // did-finish-load, which is over before this component's effects run, so the
  // subscription below never sees the boot push — renderer/main.tsx catches it
  // at module scope and it arrives here as a prop. Seeding from undefined
  // instead reads as harmless (makePanel falls back to a login shell) and is
  // exactly the silent inertness that made every configured default do
  // nothing; verify:panels 32 is the check that fails if this goes back.
  // The subscription stays for the re-push case: a runtime change to the
  // presets or the default still has to land after mount.
  const defaultTemplateRef = useRef<PresetTemplate | undefined>(defaultTemplate)

  // M65. A sheet spawn is a USER-initiated one: it is focused on arrival, and
  // focus is what promotes it live regardless of the budget — which is why a
  // typed command needs no "spawn at a stated grid" door. The id is queued
  // here and selected once the panel exists in state (the effect below).
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null)
  // M402 (B4). ONE PLACEMENT RULE FOR EVERY CREATE DOOR: a free spot near the
  // parent or where the person is looking, never inside a group the object
  // does not belong to, then a flight to it at a readable zoom (place-new.ts's
  // placePanel, placement.ts's placeNew, useViewport's reveal). `placer()` is
  // called OUTSIDE the door's setPanels updater — it reads the DOM (the
  // chrome, the view) and the groups once — and what it returns runs INSIDE
  // the updater over `current`: the cascade's batching rule, kept. It queues
  // the made object for the reveal effect (below jumpAnywhere), which flies
  // once the object is rendered; `quiet` is for a mint no person asked for
  // (a workflow's pool), where a camera that moved by itself would be taken
  // from them. `lit` lands with the attention jump's arrival glow.
  // Every object made since the last reveal (M402 follow-up: a list — one
  // slot showed only the last of N creates batched into one tick).
  const pendingRevealRef = useRef<{ id: string; lit?: true }[]>([])
  const clusterHullsRef = useRef<readonly TaskCluster[]>([])
  const placer = useCallback((opts: { quiet?: true; lit?: true; exact?: boolean } = {}): PlaceFn => {
    // A point the person GAVE (a double-click, a drop, the starter's layout)
    // is kept exactly, as M395 kept it.
    if (opts.exact === true) return <T extends Panel>(_current: readonly Panel[], made: T): T => made
    const room = readPlacementRoom(hostRef.current, viewportRef.current)
    const groupsNow = groupsRef.current
    // The task regions as they are drawn (clusterHulls, read once like the
    // groups). An ANCHORED object goes beside its parent and joins the
    // parent's task, so the regions are obstacles only for the others.
    const regions = clusterHullsRef.current.filter((c) => c.kind === 'task').map((c) => c.rect)
    // QUIET too when an agent's line or a workflow node made it (place-quiet.ts):
    // no reveal follows, so an anchored object takes a spot in view first.
    const quiet = opts.quiet === true || placementQuiet()
    return <T extends Panel>(current: readonly Panel[], made: T, how?: PlaceHow): T => {
      // The updater may run twice (StrictMode): queue the id once.
      if (!quiet && !pendingRevealRef.current.some((p) => p.id === made.rect.id)) pendingRevealRef.current.push({ id: made.rect.id, ...(opts.lit === true ? { lit: true as const } : {}) })
      return placePanel(made, current, room, groupsNow, { ...(how?.anchored === true ? how : { ...how, regions }), ...(quiet ? { preferView: true } : {}) })
    }
  }, [])
  const onSpawn = useCallback(
    (centre: Point, template?: PresetTemplate, opening?: { title?: string; context?: string; focus?: true; exact?: true; atCursor?: true }) => {
      // M443. A connected drop is exact: the panel lands on the release and
      // links back with a handoff-on-exit. A bare Cmd+N (no template, no
      // opening) uses the cursor when the mouse has moved, and still runs
      // place() so two presses with no further move keep cascading.
      const armed = takeArmedSpawn()
      const bare = template === undefined && opening === undefined
      const cursorPoint = bare ? spawnCursor() : null
      const asked = armed?.at ?? cursorPoint ?? centre
      const atCursor = opening?.atCursor === true || cursorPoint !== null || armed !== null
      const chosen = template ?? defaultTemplateRef.current
      const presetSized = chosen?.w !== undefined || chosen?.h !== undefined
      const size = atCursor && !presetSized ? spawnSize(panelsRef.current, selectedIdsRef.current) : (chosen ? { w: chosen.w, h: chosen.h } : undefined)
      const id = `n${nextIdRef.current++}`
      if (opening?.focus) setPendingFocusId(id)
      setEnteringPanelIds((current) => new Set(current).add(id))
      // M402. The one placement rule (placer, above) unless the caller gave an EXACT point.
      // An armed connected spawn is exact too: the person dropped on that point.
      const place = opening?.exact === true || armed !== null ? null : placer()
      setPanels((current) => {
        // Where the panel ACTUALLY goes. Without this, N presses at an
        // unmoved camera produce N byte-identical rects and the canvas looks
        // like it holds one panel — see cascadeCentre for the whole argument.
        // M402: the free spot nearest the view's centre (placePanel), with
        // the cascade as its last resort.
        //
        // `current` — this updater's own argument — and never a panelsRef.
        // React applies queued updaters sequentially, so two spawns batched
        // into one tick each see the previous one's array; a ref (written a
        // render later) would hand both presses the same array and both would
        // pick the same slot, which is the stacking bug resurrected through a
        // door that only opens under batching.
        //
        // The placer being PURE is also what keeps this line clear of the
        // hazard the note above describes: called twice with the same
        // `current` it returns the same point, so a StrictMode double-invoke
        // could not place the panel somewhere else.
        const made: Panel = { ...makePanel(
            id,
            asked,
            nextZ(current),
            chosen
              ? {
                  panelId: id,
                  cwd: chosen.cwd,
                  args: [...chosen.args],
                  ...(chosen.command !== undefined ? { command: chosen.command } : {}),
                  ...(chosen.agent !== undefined ? { agent: chosen.agent } : {})
                  ,
                  // M20. The knobs, same absent-stays-absent rule as the two
                  // fields above it — this is the copy verify:panels 156
                  // exists to catch, because a key dropped here is legal
                  // TypeScript and produces a panel with no knobs, which
                  // looks exactly like a user who never asked for any.
                  ...(chosen.agentOptions !== undefined ? { agentOptions: chosen.agentOptions } : {}),
                  // M37. The same rule, a fifth time.
                  ...(chosen.worktree !== undefined ? { worktree: chosen.worktree } : {}),
                  // M147/M149. A sixth time, and the one the Act II critic
                  // caught: without this line a preset's env — and the
                  // sheet's Env field, which main merges into this same
                  // template — was dropped here, after the parser and before
                  // buildPtyEnv, so the form did nothing (core env.spawn.1).
                  ...(chosen.env !== undefined ? { env: { ...chosen.env } } : {})
                }
              : undefined,
            size
          ), ...(opening?.title === undefined ? {} : { title: opening.title }) }
        let next = [...current, place === null ? made : place(current, made)]
        if (armed !== null) {
          next = setLinkAutomation(addLink(next, armed.from, id), armed.from, id, { kind: 'handoff', enabled: true, trigger: 'exit' })
        }
        commitHistory(next)
        return next
      })
    },
    [commitHistory, placer]
  )
  const [openingContexts, setOpeningContexts] = useState<Map<string, string>>(() => new Map())
  // A STABLE identity, and the reason is TerminalPanel's memo. This was an
  // inline arrow on every terminal panel — a new function on every Canvas
  // render, and Canvas renders on every mousemove — so every panel's memo
  // re-rendered at 60Hz regardless of `version`, `title`, `glow` and M35's
  // `onBeginLink`/`linkTarget` discipline, all of which exist to protect it.
  // Nothing threw and nothing looked wrong; the app just got heavy while a
  // panel was dragged. Closes over a setter only, so the list is empty.
  // verify:panels memo-stable.1 pins the JSX.
  const onContextPasted = useCallback((id: string) => {
    setOpeningContexts((current) => { const next = new Map(current); next.delete(id); return next })
  }, [])
  /**
   * M88. ONE verb for both work panels: the item's id, title and body become
   * the new panel's opening context and its title. `source` is the word the
   * context leads with (`Jira ticket`, `GitHub issue`), because the agent
   * reading it should know which system the id belongs to.
   */
  const spawnWorkItem = useCallback((item: WorkItem, source: string) => {
    const id = `n${nextIdRef.current}`
    setOpeningContexts((current) => new Map(current).set(id, `${source} ${item.id}: ${item.title}\n\n${item.description}`))
    onSpawn(viewCentre(hostRef.current, viewportRef.current), undefined, { title: `${item.id}: ${item.title}` })
  }, [onSpawn])
  // M113. `Add to board` on a work panel's row. The key is the provider's own
  // id (`owner/repo#N`, `PROJ-12`) — the identity the dedupe reads, so a
  // second press updates rather than duplicates. Declared after the palette
  // memo exists (it calls addWorkItem), which is why these are functions of
  // a ref rather than closures over paletteActions.
  const addToBoardRef = useRef<(item: WorkItem, source: 'github' | 'jira') => void>(() => undefined)
  const addGithubToBoard = useCallback((item: WorkItem) => addToBoardRef.current(item, 'github'), [])
  // M113. The keys already on the board, so a row reads `On board` (still pressable — a second press updates).
  const boardKeys = useMemo(() => new Set(workItems.flatMap((i) => (i.key === undefined ? [] : [i.key]))), [workItems])
  const spawnGithubItem = useCallback((item: WorkItem) => spawnWorkItem(item, item.state === 'review requested' || item.state === 'pull request' ? 'GitHub pull request' : 'GitHub issue'), [spawnWorkItem])
  const openGithubPanel = useCallback(() => {
    const id = `g${nextIdRef.current++}`
    const place = placer()
    setPanels((current) => { const centre = viewCentre(hostRef.current, viewportRef.current); const next = [...current, place(current, makeGithubPanel(id, centre, nextZ(current)))]; commitHistory(next); return next })
  }, [commitHistory, placer])
  // M116. A work card for an item, at the viewport's centre. The title is
  // the item's at mint (the rail's `work · <title>`); a card for an item the
  // board does not hold is refused by name — it would render "no longer on
  // the board" from its first frame.
  const spawnWorkCard = useCallback((itemId: string): void => {
    const item = workItems.find((i) => i.id === itemId)
    if (item === undefined) return
    const id = `k${nextIdRef.current++}`
    const place = placer()
    setPanels((current) => { const centre = viewCentre(hostRef.current, viewportRef.current); const next = [...current, place(current, makeWorkPanel(id, centre, nextZ(current), item.id, item.title))]; commitHistory(next); return next })
  }, [commitHistory, workItems, placer])

  return { defaultTemplateRef, pendingFocusId, setPendingFocusId, pendingRevealRef, clusterHullsRef, placer, onSpawn, openingContexts, onContextPasted, addToBoardRef, addGithubToBoard, boardKeys, spawnGithubItem, openGithubPanel, spawnWorkCard }
}
