/**
 * M703. The agents source on the canvas: the table its `table` output
 * sends, shown as it is sent, under the panel's ordinary header. One row per
 * agent: kind, task, folder, state, and how long it has been in that state.
 * Nothing here reads spend or tokens, and there is no column for either.
 */
import type { JSX, MouseEvent as ReactMouseEvent } from 'react'
import type { AgentsPanel } from '@renderer/panels/panels'
import type { DragState } from '@renderer/canvas/panel-interaction'
import { PanelFrame } from '@renderer/components/PanelFrame'
import { useWireView } from './wire-store'
import { AGENTS_COLUMNS } from './wire-sources'

export interface AgentsNodeProps {
  panel: AgentsPanel
  selected: boolean
  onSelect: (id: string, additive?: boolean) => void
  onFocus: (id: string) => void
  onBeginDrag: (state: DragState) => void
  onClose: (id: string) => void
  readOnly?: boolean
  onBeginLink: (panelId: string, event: ReactMouseEvent) => void
  linkTarget: boolean
}

/** Seconds as the board says an age: 40s, 3m, 2h. */
export function ageWords(s: number): string {
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  return `${Math.floor(s / 3600)}h`
}

const HEAD: Record<(typeof AGENTS_COLUMNS)[number], string> = { kind: 'Kind', task: 'Task', folder: 'Folder', state: 'State', waited: 'For' }

export function AgentsNode(props: AgentsNodeProps): JSX.Element {
  const { panel } = props
  const id = panel.rect.id
  const rows = useWireView().agents
  return (
    <PanelFrame
      id={id}
      kind="agents"
      rect={panel.rect}
      z={panel.z}
      selected={props.selected}
      linkTarget={props.linkTarget}
      readOnly={props.readOnly === true}
      className="agents-node"
      rootAttrs={{ 'data-agents-node': '', 'data-agents-panel': id, 'data-agents-rows': String(rows.length) }}
      title={panel.title ?? 'Agents'}
      onSelect={props.onSelect}
      onBeginDrag={props.onBeginDrag}
      onBeginLink={props.onBeginLink}
      close={props.readOnly === true ? null : { armed: false, title: 'Close', armedText: '', onMouseDown: (e) => { e.stopPropagation(); e.preventDefault(); props.onClose(id) } }}
    >
      <div className="pf__body agents-node__body" onMouseDown={(e) => { e.stopPropagation(); props.onFocus(id) }}>
        {rows.length === 0 ? (
          <p className="agents-node__empty" data-agents-empty="">No agents on this canvas yet. Each one gets a row here, and the table goes along any wire from this panel.</p>
        ) : (
          <table className="agents-node__table">
            <thead><tr>{AGENTS_COLUMNS.map((c) => <th key={c} scope="col">{HEAD[c]}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${i}:${r[0]}:${r[1]}`} data-agents-state={r[3]}>
                  <td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td><td>{r[3]}</td><td>{ageWords(r[4])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </PanelFrame>
  )
}
