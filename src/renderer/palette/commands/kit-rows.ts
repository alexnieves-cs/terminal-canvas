import type { Command } from '../palette-model'
import type { PaletteContext } from './context'
import { openKitsSheet } from '@renderer/kits/kit-store'

/**
 * M702. The Kits review sheet's door. A row of its own file, beside the
 * Manage rows: it opens a sheet and acts on nothing, so it needs no action
 * on PaletteActions. Turning a kit on is the sheet's, pressed by the person.
 */
export function kitRows(_ctx: PaletteContext): Command[] {
  return [{
    id: 'kits.open',
    title: 'Kits…',
    subtitle: 'review kit panels: what each takes, sends and asks for; turn one on, add a panel',
    group: 'manage',
    searchText: 'kits kit panel chart scene shader vision review turn on add sandbox',
    run: () => openKitsSheet()
  }]
}
