/* The few line icons the Studio uses, 14 px, drawn in currentColor. */
import type { JSX } from 'react'
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
export const Play = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M5 3.5v9l7-4.5z" /></svg>
export const Pause = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M5.5 3.5v9M10.5 3.5v9" /></svg>
export const Eye = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" /><circle {...P} cx="8" cy="8" r="2" /></svg>
export const Chart = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M2 13.5h12M3 11l3.5-4 3 2.5L14 4" /></svg>
export const Wave = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M1.5 9.5 4 6l3 5 3-8 2.5 6.5H14.5" /></svg>
export const Cube = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5zM2.5 5 8 8.2 13.5 5M8 8.2v6" /></svg>
export const File = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M4 1.8h5.2L12.5 5v9.2H4zM9 1.8V5.3h3.5" /></svg>
export const Rows = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M2.5 4h11M2.5 8h11M2.5 12h11" /></svg>
export const Out = () => <svg className="kg" viewBox="0 0 16 16"><path {...P} d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M12 10v3.5H2.5V4H6" /></svg>
export const Search = () => <svg viewBox="0 0 16 16"><circle {...P} cx="7" cy="7" r="4.5" /><path {...P} d="m10.5 10.5 3 3" /></svg>
export const Check = () => <svg viewBox="0 0 16 16"><path {...P} d="m3 8.5 3 3 7-7" /></svg>
export const Cross = () => <svg viewBox="0 0 16 16"><path {...P} d="m4 4 8 8M12 4l-8 8" /></svg>
export const Warn = () => <svg viewBox="0 0 16 16" style={{ width: 14, height: 14, color: 'var(--state-needs-text)' }}><path {...P} d="M8 2 14.5 13.5h-13zM8 6.5v3.2M8 11.6v.1" /></svg>
export const KIND_ICON: Record<string, () => JSX.Element> = { video: Play, vision: Eye, chart: Chart, shader: Wave, scene: Cube, file: File, log: Rows, outward: Out }
