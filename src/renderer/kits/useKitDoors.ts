/**
 * M702. The canvas's kit doors, in one hook so Canvas.tsx gains one call:
 * - add a kit panel (the review sheet's Add panel, and `tc kit add`);
 * - run a kit verb (`tc <space> <verb>`), answered by the host;
 * - wire the kit list and the hosts' one clock.
 * A panel is added only for a kit that is on; the id is the kit's name, then
 * `-2`, `-3` (docs/kits.md), so `--panel chart-2` names what the person sees.
 */
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { makeKitPanel, nextZ, type Panel } from '@renderer/panels/panels'
import type { Point } from '@renderer/canvas/viewport'
import type { PlaceFn } from '@renderer/canvas/place-new'
import type { KitAddReply } from '@shared/panel-kits'
import { kitRowOf, refreshKits, setKitAdder, wireKits } from './kit-store'
import { runKitVerb, wireKitHosts } from './kit-host'

export interface KitDoorDeps {
  panels: () => readonly Panel[]
  setPanels: Dispatch<SetStateAction<Panel[]>>
  commitHistory: (next: Panel[]) => void
  selectOnly: (id: string | null) => void
  placer: (opts?: { exact?: boolean }) => PlaceFn
  centre: () => Point
}

/** The first free id of a kit's panels: its name, then name-2, name-3. */
export function kitPanelId(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name
  for (let n = 2; ; n += 1) if (!taken.has(`${name}-${n}`)) return `${name}-${n}`
}

export function useKitDoors(deps: KitDoorDeps): void {
  const ref = useRef(deps)
  ref.current = deps
  useEffect(() => {
    wireKits()
    wireKitHosts()
    const add = (name: string): KitAddReply => {
      const row = kitRowOf(name)
      if (row === undefined) return { kind: 'refused', reason: `no kit named ${name}` }
      if (!row.on || row.kit === null) return { kind: 'refused', reason: `${name} is off; turning it on is yours, in its review` }
      const kit = row.kit
      const d = ref.current
      const id = kitPanelId(name, new Set(d.panels().map((p) => p.rect.id)))
      const place = d.placer({ exact: false })
      d.setPanels((current) => {
        const next = [...current, place(current, makeKitPanel(id, d.centre(), nextZ(current), name, kit.title, kit.panel.size))]
        d.commitHistory(next)
        return next
      })
      d.selectOnly(id)
      return { kind: 'ok', id }
    }
    setKitAdder(add)
    const offAdd = window.canvas?.kits?.onAdd((req) => add(req.name))
    const offVerb = window.canvas?.kits?.onVerb((req) => runKitVerb(req))
    void refreshKits()
    return () => {
      setKitAdder(null)
      offAdd?.()
      offVerb?.()
    }
  }, [])
}
