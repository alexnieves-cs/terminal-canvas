import { useState, useRef, useMemo, useLayoutEffect } from 'react'
import type { MergedWorkspace } from '@shared/ipc-contract'
import { mergedLayout } from './merged-layout'
import { workCardItemId, type TerminalPanel as TerminalPanelModel, isTerminalPanel, pickRects, type Panel } from '@renderer/panels/panels'
import { terminalNames, ordinalBook, publishTerminalNames } from '@renderer/palette/panel-name'
import { useLinkMode } from './useLinkMode'
import type { PersistedGroup } from '@shared/groups'
import type { PersistedWorkItem } from '@shared/work-items'

/**
 * What is on screen, which is not what is saved: the merged view's lanes, a
 * card anchored to its lane, and the orders a press is tested in.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseDisplayPanelsDeps {
  groups: PersistedGroup[]
  panels: Panel[]
  workItems: PersistedWorkItem[]
}

export function useDisplayPanels(deps: UseDisplayPanelsDeps) {
  const {
    groups, panels, workItems
  } = deps
  /**
   * M14's merged view: every workspace's panels on one canvas, in lanes.
   *
   * TRANSIENT view state, deliberately not a persisted setting. It is the
   * palette being open, not the rail being collapsed: persisting it would
   * mean a launch that reads every workspace's panels and mints a session for
   * each before the user has done anything at all.
   *
   * `mergedData` is main's answer (workspace:merged) and `merged` is whether
   * the user is looking at it; they are separate because leaving must not
   * throw away what was fetched mid-flight, and because a null `mergedData`
   * with `merged` true is the moment between the toggle and the answer.
   */
  const [merged, setMerged] = useState(false)
  const [mergedData, setMergedData] = useState<MergedWorkspace[] | null>(null)
  // Selection and drag handlers need the merged boundary before their own
  // declarations below; the stable ref also keeps memo'd panel callbacks from
  // changing identity when this transient view toggles.
  const mergedRef = useRef(merged)
  mergedRef.current = merged
  const mergedView = useMemo(
    () => (mergedData ? mergedLayout(mergedData) : null),
    [mergedData]
  )
  /**
   * What is RENDERED and TIERED — never what is SAVED.
   *
   * `panels` stays the active workspace's real array and remains the ONLY
   * thing the layout.save effect reads, which is what keeps the number of
   * writers to a workspace record at one. That split is the entire reason
   * geometry is read-only while merged: a rect here carries mergedLayout's
   * lane offset, so a drag would have to un-offset it and write it into
   * ANOTHER workspace's record while the coalesced save is writing this
   * one's — producing a well-formed layout.json with wrong coordinates in
   * it, found launches later with nothing naming the drag that caused it.
   */
  // M114. A dispatched card FOLLOWS its lane: its rect is re-derived from the
  // lane chat's every render (an M93 panel anchor, reached from the other
  // side) and never written back — the record keeps the offset, the panel
  // keeps the rect it had, and a drag of the card clears the anchor.
  const anchoredPanels = useMemo(() => {
    if (workItems.every((i) => i.anchor === undefined)) return panels
    return panels.map((p) => {
      const itemId = workCardItemId(p)
      if (itemId === undefined) return p
      const item = workItems.find((i) => i.anchor !== undefined && i.id === itemId)
      const lane = item?.anchor === undefined ? undefined : panels.find((q) => q.rect.id === item.anchor?.panelId)
      if (item?.anchor === undefined || lane === undefined) return p
      return { ...p, rect: { ...p.rect, x: lane.rect.x + item.anchor.dx, y: lane.rect.y + item.anchor.dy } }
    })
  }, [panels, workItems])
  const displayPanels = merged && mergedView ? mergedView.panels : anchoredPanels
  // M405 (D2). Untitled terminals' names, ordinals included, over the same list the rail names.
  // M407: computed ONCE here and handed to the rail and the Go-to rows, and
  // published for every label that holds one panel and no list (railLabel's
  // ~20 single-panel callers), so the rim's `home 2` is `home 2` everywhere.
  // M407 follow-up: the merged view numbers in its own book (`ordinalBook`'s
  // reason), and `~/x` is the same place as `<home>/x`.
  const inMergedView = merged && mergedView !== null
  const terminalNameOf = useMemo(
    () => terminalNames(displayPanels, ordinalBook(inMergedView ? 'merged' : 'workspace'), window.canvas?.home),
    [displayPanels, inMergedView])
  // Published in a LAYOUT effect, not during render: a render React throws
  // away would otherwise leave its names behind. The cost is the one M407
  // recorded, one render later: a single-panel caller rendered in this pass
  // reads the previous map (a new terminal's place without its ordinal).
  useLayoutEffect(() => { publishTerminalNames(terminalNameOf) }, [terminalNameOf])
  // Entry motion belongs to a panel's creation, not its mount. TerminalPanel
  // deliberately unmounts as it crosses LOD tiers, and replaying an entrance
  // after a pan would turn ordinary navigation into motion. The id is removed
  // when the wrapper animation ends, so its one-time render cost cannot join
  // the canvas's 60Hz path either.
  const [enteringPanelIds, setEnteringPanelIds] = useState<ReadonlySet<string>>(() => new Set())
  const [demotingPanelIds, setDemotingPanelIds] = useState<ReadonlySet<string>>(() => new Set())
  const [wakingPanelIds, setWakingPanelIds] = useState<ReadonlySet<string>>(() => new Set())
  // Hit testing and the pip layer keep the WHOLE array: a review node is a
  // real, clickable panel and an off-screen one is a real thing to point at.
  const rects = useMemo(() => displayPanels.map((p) => p.rect), [displayPanels])

  /**
   * Tiering's input, and the reason a sessionless panel cannot take a
   * LIVE_BUDGET slot or a WebGL context: it is not in the array assignTiers is
   * given, so the guarantee is structural rather than a rule assignTiers has
   * to obey. The same filter gates registry.ensure below — a review node and a
   * file panel each have no spec to ensure with, and minting a PanelSession
   * for one would put a terminal in the map with nothing to run in it.
   *
   * `isTerminalPanel`, never `!isReviewPanel`. That spelling was correct while
   * `review` was the only sessionless kind and is wrong in the DANGEROUS
   * direction with two: a file panel satisfies !isReviewPanel, lands here,
   * reaches registry.ensure with no spec, and burns a budget slot and a WebGL
   * context on a <pre>. See isTerminalPanel's own comment in panels.ts.
   */
  const terminalPanels = useMemo(
    // displayPanels, so the merged view tiers foreign panels too — and
    // isTerminalPanel, main's POSITIVE predicate, never !isReviewPanel: with a
    // third kind on the canvas the negative test admits a file panel here,
    // which reaches registry.ensure with no spec and burns a budget slot and a
    // WebGL context on a <pre>.
    () => displayPanels.filter((p): p is TerminalPanelModel => isTerminalPanel(p)),
    [displayPanels]
  )
  const terminalRects = useMemo(() => terminalPanels.map((p) => p.rect), [terminalPanels])
  // M44. A ref mirror for the keyboard-nav listener, which reads the current
  // rects without re-subscribing every time a drag moves one.
  const terminalRectsRef = useRef(terminalRects)
  terminalRectsRef.current = terminalRects
  // A collapsed group is a presentation request, never a lifecycle command:
  // its panels remain in the registry and merely receive lod.ts's cheap card.
  const collapsedPanelIds = useMemo(() => new Set(
    groups.filter((group) => group.collapsed).flatMap((group) => group.panelIds)
  ), [groups])
  // hitTest returns the LAST match, so paint order and pick order agree only
  // if the array it receives is in paint order. Paint order is z now, not
  // array position — see the note on Panel.z.
  const hitOrder = useMemo(
    () => [...displayPanels].sort((a, b) => a.z - b.z).map((p) => p.rect),
    [displayPanels]
  )
  // M395. What a press on the canvas's own ground picks: hitOrder, except that
  // a frame's MIDDLE is ground (panels.ts's `pickRects`) — so a sweep that
  // starts inside a region is a marquee over its contents, never a click on
  // the region. Only the background press and link mode read it; everything
  // that looks a panel's rect up by id keeps hitOrder's one rect per panel.
  const pickOrder = useMemo(
    () => pickRects([...displayPanels].sort((a, b) => a.z - b.z)),
    [displayPanels]
  )
  // M35. Read through a ref because hitOrder is a fresh array on every frame
  // of a panel drag, and useLinkDraw's document listeners are installed once.
  // Declared here, immediately after hitOrder itself, rather than beside the
  // other display-time refs further down (displayPanelsRef's neighbourhood):
  // useLinkDraw is constructed further below, once viewportRef exists (see
  // its own comment there for why THAT is deferred), and this ref has to
  // exist before that construction reads it.
  const hitOrderRef = useRef(hitOrder)
  hitOrderRef.current = hitOrder

  // M13. Armed by the palette's `panel.link` row and the inspector's Link
  // button; resolved by the next mousedown on the canvas (see
  // onLinkModeMouseDownCapture). Declared up here because the mousedown
  // handler and the render both read it.
  const linkMode = useLinkMode()

  return { merged, setMerged, setMergedData, mergedRef, mergedView, displayPanels, terminalNameOf, enteringPanelIds, setEnteringPanelIds, demotingPanelIds, setDemotingPanelIds, wakingPanelIds, setWakingPanelIds, rects, terminalPanels, terminalRects, terminalRectsRef, collapsedPanelIds, pickOrder, hitOrderRef, linkMode }
}
