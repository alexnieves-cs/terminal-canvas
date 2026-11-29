/**
 * M702. A kit panel on the canvas: one sandboxed tc-kit:// frame under the
 * panel's ordinary header, supervised by kit-host.ts. The body says in plain
 * words what the frame is doing when it is not drawing: starting, crashed and
 * restarting, stopped, waiting for a GPU slot, or not available (the kit is
 * missing, failing its checks, or off). A panel whose kit is not available
 * keeps its place and its save; it comes back when the kit does.
 */
import { useEffect, useRef, useState, type JSX, type MouseEvent as ReactMouseEvent } from 'react'
import type { KitPanel } from '@renderer/panels/panels'
import type { DragState } from '@renderer/canvas/panel-interaction'
import { PanelFrame } from '@renderer/components/PanelFrame'
import { shellControl } from '@renderer/shell/shell-control'
import { OFF, runWords } from '@shared/studio/kit-supervisor'
import type { KitRow } from '@shared/panel-kits'
import { openKitsSheet, useKits } from './kit-store'
import { KitHost, holdKitPanel, setKitFocus, setKitVisible, wireKitHosts } from './kit-host'

export interface KitNodeProps {
  panel: KitPanel
  selected: boolean
  onSelect: (id: string, additive?: boolean) => void
  onFocus: (id: string) => void
  onBeginDrag: (state: DragState) => void
  onClose: (id: string) => void
  readOnly?: boolean
  onBeginLink: (panelId: string, event: ReactMouseEvent) => void
  linkTarget: boolean
}

/** Why a kit panel has no frame, in plain words; null when it can run. */
export function kitUnavailable(row: KitRow | undefined, name: string, loaded: boolean): string | null {
  if (!loaded) return 'Reading kits…'
  if (row === undefined) return `Kit not available: no kit named ${name} is installed.`
  if (row.kit === null || row.errors.length > 0) return `Kit not available: ${name} fails its checks (${row.errors.join('; ')}).`
  if (!row.on) return `Kit not available: ${row.kit.title} is off. Turning it on is yours, in its review.`
  return null
}

export function KitNode(props: KitNodeProps): JSX.Element {
  const { panel } = props
  const id = panel.rect.id
  const kits = useKits()
  const row = kits.rows.find((r) => r.name === panel.kitName)
  const why = kitUnavailable(row, panel.kitName, kits.loaded)
  const kit = why === null ? row?.kit ?? null : null
  const boxRef = useRef<HTMLDivElement | null>(null)
  const hostRef = useRef<KitHost | null>(null)
  // A version stamp so a kit that changed on disk (re-listed) remounts.
  const kitKey = kit === null ? null : `${kit.name}@${kit.version}`

  useEffect(() => {
    wireKitHosts()
    const box = boxRef.current
    if (kit === null || box === null) return
    const host = new KitHost(id, kit, box)
    hostRef.current = host
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) setKitVisible(id, e.isIntersecting)
    })
    io.observe(box)
    return () => {
      io.disconnect()
      host.dispose()
      if (hostRef.current === host) hostRef.current = null
    }
    // kitKey stands for `kit`: the manifest object is re-read on every list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, kitKey])

  useEffect(() => {
    if (props.selected) setKitFocus(id)
  }, [props.selected, id])

  const run = kits.runs[id] ?? OFF
  const status = kits.status[id]
  const waitingGpu = kit !== null && kit.asks.includes('gpu-heavy') && !kits.gpu.drawing.includes(id)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (run.state !== 'backoff') return
    const t = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(t)
  }, [run.state])
  const state = why !== null ? 'unavailable' : waitingGpu && run.state !== 'running' ? 'waiting-gpu' : run.state
  const title = panel.title ?? row?.kit?.title ?? panel.kitName
  const words = why ?? (waitingGpu && run.state !== 'running'
    ? 'Waiting for a GPU slot: more GPU-heavy panels are drawing than the canvas allows.'
    : run.state === 'running' ? null : `${runWords(run, now)}${run.reason === undefined ? '' : ` (${run.reason})`}`)

  return (
    <PanelFrame
      id={id}
      kind="kit"
      rect={panel.rect}
      z={panel.z}
      selected={props.selected}
      linkTarget={props.linkTarget}
      readOnly={props.readOnly === true}
      className="kit-node"
      rootAttrs={{ 'data-kit-node': '', 'data-kit-panel': id, 'data-kit-name': panel.kitName, 'data-kit-state': state }}
      title={title}
      chrome={props.readOnly === true ? undefined : (
        <>
          {why !== null && row !== undefined ? (
            <button type="button" className="pf__verb pf__verb--word" data-kit-review
              title="Open this kit's review" {...shellControl(() => openKitsSheet(panel.kitName))}>Review</button>
          ) : null}
          {why === null && run.state === 'stopped' ? (
            <button type="button" className="pf__verb pf__verb--word" data-kit-restart
              title="Start this kit panel again" {...shellControl(() => hostRef.current?.restart())}>Restart</button>
          ) : null}
          {why === null && waitingGpu ? (
            <button type="button" className="pf__verb pf__verb--word" data-kit-draw
              title="Give this panel a GPU slot first" {...shellControl(() => holdKitPanel(id))}>Draw this one</button>
          ) : null}
        </>
      )}
      onSelect={props.onSelect}
      onBeginDrag={props.onBeginDrag}
      onBeginLink={props.onBeginLink}
      close={props.readOnly === true ? null : { armed: false, title: 'Close', armedText: '', onMouseDown: (e) => { e.stopPropagation(); e.preventDefault(); props.onClose(id) } }}
    >
      <div className="pf__body kit-node__body" onMouseDown={(e) => { e.stopPropagation(); props.onFocus(id) }}>
        <div className="kit-node__box" ref={boxRef} data-kit-box="" />
        {words === null ? null : <p className="kit-node__words" data-kit-words="">{words}</p>}
        {status === undefined || status === '' || why !== null ? null : <p className="kit-node__status" data-kit-status="">{status}</p>}
      </div>
    </PanelFrame>
  )
}
