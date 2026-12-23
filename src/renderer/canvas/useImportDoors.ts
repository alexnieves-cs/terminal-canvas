import { useCallback, useState, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { Point, Viewport } from './viewport'
import { viewCentre } from './safe-area'
import { makeImagePanel, nextZ, isImagePanel, type Panel } from '@renderer/panels/panels'
import { displayPath } from '@shared/display-path'
import { useKitDoors } from '@renderer/kits/useKitDoors'
import { useWires } from '@renderer/wires/useWires'
import type { ChecklistView } from '@shared/checklist'
import type { ImportedNote } from '@shared/imported-note'
import type { PlaceFn } from './place-new'
import type { History } from '@renderer/panels/history'
import type { PersistedWorkItem } from '@shared/work-items'

/**
 * The doors a picture, a kit panel, a wire and a Word file arrive through.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseImportDoorsDeps {
  activeWorkspaceId: string | undefined
  addImageRef: RefObject<((path: string, world?: Point | undefined) => Promise<unknown>) | null>
  commitHistory: (next: Panel[]) => void
  hostRef: RefObject<HTMLDivElement | null>
  importDocxRef: RefObject<((path: string, world?: Point | undefined) => Promise<unknown>) | null>
  nextIdRef: RefObject<number>
  openFilePanel: (path: string, centre: Point, opts?: { prose?: true | undefined; checklist?: ChecklistView | undefined; imported?: ImportedNote | undefined; exact?: true | undefined; } | undefined) => void
  panels: Panel[]
  panelsRef: RefObject<Panel[]>
  placer: (opts?: { quiet?: true | undefined; lit?: true | undefined; exact?: boolean | undefined; }) => PlaceFn
  selectOnly: (id: string | null) => void
  setHistory: Dispatch<SetStateAction<History<Panel[]>>>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  viewportRef: RefObject<Viewport>
  workItemsRef: RefObject<PersistedWorkItem[]>
}

export function useImportDoors(deps: UseImportDoorsDeps) {
  const {
    activeWorkspaceId, addImageRef, commitHistory, hostRef, importDocxRef, nextIdRef, openFilePanel, panels, panelsRef, placer, selectOnly, setHistory, setPanels, viewportRef, workItemsRef
  } = deps
  /**
   * M186. A PICTURE INTO THE STORE AND ONTO THE CANVAS, the one door every
   * gesture takes: a drop on empty canvas, a paste with no agent to take it,
   * the palette row, the agent's verb and the node's Replace. The bytes go
   * into the content-addressed store first (so the panel names an identity a
   * later export can carry), and the panel is minted from the store's own
   * path — never from the source, which the person may move or delete.
   */
  const addImageFromPath = useCallback(async (path: string, world?: Point): Promise<{ kind: 'ran'; note?: string } | { kind: 'refused'; reason: string }> => {
    const stored = await window.canvas.asset.put({ path })
    if (stored.kind === 'refused') return { kind: 'refused', reason: stored.reason }
    const at = world ?? viewCentre(hostRef.current, viewportRef.current)
    const imageId = `img${nextIdRef.current++}`
    // M395. With no place of its own (the palette row, the agent's verb) a
    // picture lands in the free spot nearest the centre; a drop keeps its point.
    const place = placer({ exact: world !== undefined })
    setPanels((current) => {
      const next = [...current, place(current, makeImagePanel(imageId, at, nextZ(current), stored.path, displayPath(path).short, stored.id))]
      commitHistory(next)
      return next
    })
    selectOnly(imageId)
    return { kind: 'ran', note: `${displayPath(path).short}${stored.wrote ? '' : ' (already in this canvas\'s pictures)'}` }
  }, [commitHistory, selectOnly])
  addImageRef.current = addImageFromPath
  // M702. Kit panels: the sheet's Add panel, `tc kit add` and `tc <space> <verb>`.
  useKitDoors({ panels: () => panelsRef.current, setPanels, commitHistory, selectOnly, placer, centre: () => viewCentre(hostRef.current, viewportRef.current) })
  // M703. Wires between panels: the graph on the panels, the bus, the agents source.
  const wireCentre = useCallback(() => viewCentre(hostRef.current, viewportRef.current), [])
  const wires = useWires({ panels, panelsRef, setPanels, commitHistory, setHistory, nextIdRef, workItemsRef, activeWorkspaceId, hostRef, viewportRef, selectOnly, placer, centre: wireCentre })
  /**
   * M250. A .docx into a NEW note, the one door all four gestures take (the
   * drop, the palette row, the agent's verb, an action node). Main converts
   * and writes; this only opens what main answered, as a note behind the
   * import gate (`imported` without `reviewed`). The loss report is the
   * result's note, so every door says what was dropped in the same words.
   */
  const importDocxFile = useCallback(async (path?: string, world?: Point): Promise<{ kind: 'ran'; note?: string } | { kind: 'refused'; reason: string }> => {
    const result = await window.canvas.docx.import(path === undefined ? {} : { path })
    if (result.kind === 'cancelled') return { kind: 'refused', reason: 'no document chosen' }
    if (result.kind === 'exists') return { kind: 'refused', reason: `${displayPath(result.path).short} already exists; rename or move it, then import again` }
    if (result.kind === 'refused') return result
    const at = world ?? viewCentre(hostRef.current, viewportRef.current)
    openFilePanel(result.path, at, { prose: true, exact: true, imported: { from: result.source, dropped: result.dropped } })
    return { kind: 'ran', note: `${displayPath(result.path).short} — ${result.dropped || 'nothing was dropped'}` }
  }, [openFilePanel])
  importDocxRef.current = importDocxFile
  /**
   * M186. Replace: the SAME store door, pointed at an existing panel. A
   * picture whose bytes are gone is an object a person can repair — the arm
   * that says `missing` keeps the panel, and this is the verb beside it.
   */
  const [imageReloads, setImageReloads] = useState<Record<string, number>>({})
  const replaceImage = useCallback(async (panelId: string, path?: string): Promise<{ kind: 'ran'; note?: string } | { kind: 'refused'; reason: string }> => {
    const target = panelsRef.current.find((p) => p.rect.id === panelId)
    if (target === undefined || !isImagePanel(target)) return { kind: 'refused', reason: 'that panel is not a picture' }
    // No path given: the SYSTEM's own chooser. A cancel is not a refusal and
    // says nothing — a sentence about a dialog the person closed on purpose
    // is noise.
    const chosen = path ?? await window.canvas.asset.choose()
    if (chosen === null || chosen === undefined) return { kind: 'ran', note: 'nothing chosen' }
    const stored = await window.canvas.asset.put({ path: chosen })
    if (stored.kind === 'refused') return { kind: 'refused', reason: stored.reason }
    setPanels((current) => {
      const next = current.map((p) => (p.rect.id === panelId && isImagePanel(p) ? { ...p, image: { path: stored.path, asset: stored.id }, title: displayPath(chosen).short } : p))
      commitHistory(next)
      return next
    })
    setImageReloads((current) => ({ ...current, [panelId]: (current[panelId] ?? 0) + 1 }))
    return { kind: 'ran', note: `${displayPath(chosen).short} is this picture now` }
  }, [commitHistory])

  return { addImageFromPath, wires, importDocxFile, imageReloads, replaceImage }
}
