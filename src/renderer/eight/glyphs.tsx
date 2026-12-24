import type { JSX, ReactNode } from 'react'

const Glyph = ({ children, size = 20 }: { children: ReactNode; size?: number }): JSX.Element => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
/** The handful of marks these parts need, drawn at one weight with round ends to sit beside the type. */
export const PlusGlyph = (): JSX.Element => <Glyph><path d="M12 5v14M5 12h14" /></Glyph>
export const CloseGlyph = ({ size }: { size?: number }): JSX.Element => <Glyph size={size}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></Glyph>
export const VoiceGlyph = (): JSX.Element => <Glyph size={22}><path d="M4 10v4M8 6.5v11M12 3.5v17M16 7v10M20 10v4" /></Glyph>
export const SendGlyph = (): JSX.Element => <Glyph><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" /></Glyph>
export const StopGlyph = (): JSX.Element => <Glyph><rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" /></Glyph>
export const FileGlyph = (): JSX.Element => <Glyph size={16}><path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4" /></Glyph>
export const PictureGlyph = (): JSX.Element => <Glyph size={16}><rect x="4" y="5" width="16" height="14" rx="3" /><path d="M5 17l5-5 4 4 2.5-2.5L20 17" /></Glyph>
export const GearGlyph = (): JSX.Element => <Glyph><circle cx="12" cy="12" r="3.2" /><path d="M10.4 3.6h3.2l.6 2.4 1.7 1 2.4-.7 1.6 2.8-1.8 1.7v2.4l1.8 1.7-1.6 2.8-2.4-.7-1.7 1-.6 2.4h-3.2l-.6-2.4-1.7-1-2.4.7-1.6-2.8 1.8-1.7v-2.4L4.1 9.1l1.6-2.8 2.4.7 1.7-1z" /></Glyph>
