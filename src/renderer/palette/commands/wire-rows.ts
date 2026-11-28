import type { Command } from '../palette-model'
import type { PaletteContext } from './context'
import { addAgentsPanel } from '@renderer/wires/wire-store'

/**
 * M703. The agents source's door, a row of its own file beside the kits'
 * (it needs no action on PaletteActions: useWires registers the canvas's
 * adder). The panel lists every agent, one row each, and sends that table
 * along any wire drawn from its `table` output.
 */
export function wireRows(_ctx: PaletteContext): Command[] {
  return [{
    id: 'wires.agents',
    title: 'Agents table',
    subtitle: 'a panel listing every agent (kind, task, folder, state, for how long) that a wire can carry to a kit',
    group: 'canvas',
    searchText: 'agents table wire source kinds tasks folders states airspace',
    run: () => { addAgentsPanel() }
  }]
}
