import { Fragment, type JSX, type Ref } from 'react'

/** A name in what is being typed: where it stands in `value`, and what it is said as ("Payments, a room"). */
export interface PromptMark { from: number; to: number; kind: 'work' | 'agent' | 'room' | 'file'; label: string }

/** The mark the caret is in or touches, or -1. Between two that touch, the one it has just been typed into. */
export const markAt = (marks: readonly PromptMark[], caret: number): number => marks.findIndex((m) => m.from < m.to && caret >= m.from && caret <= m.to)

/** The mark under a point, from the boxes that are drawn: past the end of a line the caret says a word nobody pressed. */
export function markUnder(layer: Element | null, x: number, y: number): number {
  for (const el of layer?.querySelectorAll<HTMLElement>('[data-at]') ?? []) {
    if ([...el.getClientRects()].some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return Number(el.dataset.at)
  }
  return -1
}

/**
 * The same words behind the field, unseen, with the names on a tint and a line. A textarea cannot
 * colour a part of itself, and a rich field would bring back pasted styling and lose undo.
 * It must wrap exactly as the field does: one font, one padding, one width (prompt-bar.css).
 */
export function MarkLayer({ value, marks, ref }: { value: string; marks: readonly PromptMark[]; ref?: Ref<HTMLDivElement> }): JSX.Element {
  let end = 0
  return (
    <div ref={ref} className="z8-prompt__marks" aria-hidden="true">
      {marks.map((m, i) => {
        // One that no longer fits the words is the host a keystroke behind: it is not drawn on a word it does not name.
        if (m.from < end || m.to <= m.from || m.to > value.length) return null
        const before = value.slice(end, m.from)
        end = m.to
        return <Fragment key={i}>{before}<mark data-at={i} data-kind={m.kind}>{value.slice(m.from, m.to)}</mark></Fragment>
      })}
      {/* A last empty line has no height in a div, and has one in a textarea. */}
      {value.slice(end)}{'\u200b'}
    </div>
  )
}
