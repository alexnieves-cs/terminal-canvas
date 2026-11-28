/**
 * M703. The wire layer's two reads of the kit side: a kit panel's ports
 * (its manifest, once main's rows are in) and the one door a value takes
 * into a kit, which gives nothing to a panel that is paused, off screen or
 * not yet running, and leaves the type check to deliverToKit.
 */
import { deliverToKit } from '@renderer/kits/kit-bus'
import { kitTakes } from '@renderer/kits/kit-host'
import { kitRowOf, kitsStore } from '@renderer/kits/kit-store'
import type { Deliver } from './wire-bus'
import type { KitPorts } from './wire-ports'

export const kitPorts: KitPorts = {
  get loaded() { return kitsStore.get().loaded },
  manifest: (name: string) => kitRowOf(name)?.kit
}

export const deliverToRunningKit: Deliver = (panel, port, v) => (kitTakes(panel) ? deliverToKit(panel, port, v) : 'not running')
