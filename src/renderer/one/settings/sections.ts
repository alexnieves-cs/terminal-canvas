import type { ComponentType } from 'react'
import type { PartProps } from '../contract'

/**
 * M1280. WHO FILLS WHICH PART OF THE SETTINGS SHEET.
 *
 * The sheet and its order are here. What stands in a section belongs to the lane whose feature it is, and
 * comes from that lane's own folder: once, at the top of its `index.tsx`, `fillSection('voice', VoiceSettings)`.
 * A section nobody has filled is not shown, because a heading with nothing under it reads as something broken.
 *
 * Use the lines of `parts.tsx` for what stands in one, and `useSetting` for what is kept, so that every section
 * looks and saves alike.
 */
export const SECTIONS = [
  { id: 'agents', title: 'Agents and plans' },
  { id: 'browser', title: 'Browser' },
  { id: 'voice', title: 'Voice' },
  { id: 'phone', title: 'Phone' }
] as const
export type SectionId = (typeof SECTIONS)[number]['id']
export type SectionProps = Pick<PartProps, 'engine' | 'place' | 'go'>

const filled = new Map<SectionId, ComponentType<SectionProps>>()

/** Called as the module loads, never while drawing: every part is imported with the window, before the sheet can open. */
export function fillSection(id: SectionId, Body: ComponentType<SectionProps>): void { filled.set(id, Body) }

export const filledSections = (): { id: SectionId; title: string; Body: ComponentType<SectionProps> }[] =>
  SECTIONS.flatMap((s) => { const Body = filled.get(s.id); return Body === undefined ? [] : [{ ...s, Body }] })
