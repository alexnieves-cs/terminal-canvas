import { useSyncExternalStore } from 'react'
import { isCovered, onCoverChange } from '../covered'

/**
 * M1100. A surface that asked to stay mounted while closed does, except under the One zoom window.
 *
 * Radix gives Escape to the layer mounted last, open or not. Three closed menus of the current app are
 * always mounted, and one of them mounts again whenever a panel is selected, which starting a chat from
 * the new window does. Under the new window it took every Escape from then on, and nobody could leave a
 * room by the keyboard. A person cannot open anything under there, so nothing under there needs to be addressed.
 *
 * The third argument is for `renderToStaticMarkup`, which the plain checks draw these surfaces with: without
 * it React throws.
 */
export function useForceMount(asked: true | undefined, open: boolean): true | undefined {
  const covered = useSyncExternalStore(onCoverChange, isCovered, isCovered)
  return covered && !open ? undefined : asked
}
