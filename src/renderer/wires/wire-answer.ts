/**
 * M703. The canvas's answer to `tc wire list | add | rm`. Pure over what it
 * is handed, so verify:app-wires drives it without a window: the judging is
 * the same tryAdd a drag on the canvas uses (one undo step, wires.ts's
 * reasons), and the tag comes from the panel main resolved from the
 * request's token, never from a name the line carries.
 */
import type { PortRef, WireResult } from '@shared/studio/wires'
import { graphOf } from '@shared/studio/panel-wires'
import { portRefText, type WireAnswer, type WireAsk, type WireListRow } from '@shared/wire-ask'
import { isTerminalPanel, type Panel } from '@renderer/panels/panels'
import { engineLabel } from '@renderer/sessions/sessions-model'
import type { Ports } from './wire-ports'

export interface WireAnswerContext {
  panels: readonly Panel[]
  portsOf: (panelId: string) => Ports | null
  titleOf: (panelId: string) => string
  tryAdd: (from: PortRef, to: PortRef, opts: { by: string; replace?: boolean }) => WireResult
  remove: (id: string) => boolean
  /** Whether the receiving panel takes values right now (running, on screen, not paused). */
  takes: (panelId: string) => boolean
  /** The tag's first word for a caller panel (useWires' wiredBy). */
  by: (caller: Panel | undefined) => string
}

/** Every wire on the canvas, or the ones touching one panel, as `tc wire list` prints them. */
export function wireRows(panels: readonly Panel[], portsOf: WireAnswerContext['portsOf'], panel?: string): WireListRow[] {
  return graphOf(panels)
    .filter((w) => panel === undefined || w.from.panel === panel || w.to.panel === panel)
    .map((w) => ({
      id: w.id,
      from: portRefText(w.from),
      to: portRefText(w.to),
      type: portsOf(w.from.panel)?.outputs[w.from.port] ?? 'unknown',
      ...(w.by === undefined ? {} : { by: w.by })
    }))
}

export function answerWire(req: WireAsk, ctx: WireAnswerContext): WireAnswer {
  if (req.op === 'list') {
    if (req.panel !== undefined && !ctx.panels.some((p) => p.rect.id === req.panel)) return { kind: 'refused', reason: `no panel ${req.panel} on this canvas` }
    return { kind: 'ok', wires: wireRows(ctx.panels, ctx.portsOf, req.panel) }
  }
  if (req.op === 'rm') {
    const w = graphOf(ctx.panels).find((x) => x.id === req.id)
    if (w === undefined) return { kind: 'refused', reason: `no wire ${req.id}; tc wire list shows the ids` }
    if (!ctx.remove(req.id)) return { kind: 'refused', reason: `no wire ${req.id}; tc wire list shows the ids` }
    return { kind: 'ok', id: req.id, said: `Removed ${req.id} (${portRefText(w.from)} to ${portRefText(w.to)}); undo puts it back` }
  }
  const caller = req.caller === undefined ? undefined : ctx.panels.find((p) => p.rect.id === req.caller)
  const by = ctx.by(caller)
  const result = ctx.tryAdd(req.from, req.to, { by, ...(req.replace === true ? { replace: true } : {}) })
  if (!result.ok) return { kind: 'refused', reason: result.reason }
  const id = result.wire.id
  const swapped = result.replaced === undefined ? '' : `, in place of ${result.replaced.id} from ${portRefText(result.replaced.from)}`
  const waits = ctx.takes(req.to.panel) ? '' : `; ${ctx.titleOf(req.to.panel)} takes values once it is running and on screen`
  return { kind: 'ok', id, said: `${by} wired ${req.from.port} on ${ctx.titleOf(req.from.panel)} to ${req.to.port} on ${ctx.titleOf(req.to.panel)} (${id})${swapped}${waits}` }
}

/** M1303. A wire out of a terminal is a way to read it, and one into it a way to type, so both ends are asked about first. */
export async function answerWireAsk(req: WireAsk, ctx: () => WireAnswerContext, refuses: (panelIds: readonly string[]) => Promise<string | null>): Promise<WireAnswer> {
  const why = req.op === 'add' ? await refuses([req.from.panel, req.to.panel]) : null
  return why === null ? answerWire(req, ctx()) : { kind: 'refused', reason: why }
}

/** What a wire says about who made it, from the panel `tc wire` ran in. */
export function wiredBy(caller: Panel | undefined): string {
  if (caller === undefined) return 'A script'
  const word = isTerminalPanel(caller)
    ? engineLabel(caller.spec.agent, caller.spec.agent === undefined)
    : caller.kind === 'chat' ? engineLabel(caller.chat.backend ?? 'claude', false) : 'shell'
  if (word === 'shell') return 'A script'
  return word.charAt(0).toUpperCase() + word.slice(1)
}
