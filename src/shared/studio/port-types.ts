/**
 * Stage 1 prototype (M702/M703). The types a wire can carry.
 *
 * A port declares one of these, and a wire joins an output to an input only
 * when `canFeed` says yes. The list is short on purpose: every type here has
 * a runtime guard (`checkValue`) so a kit that sends the wrong shape is
 * refused at the host, before anything downstream sees it.
 *
 * Pure and import-free, like the other modules in this folder, so the plain
 * node verify tier reads it directly.
 */

export const PORT_TYPES = ['number', 'series', 'event', 'text', 'time', 'frames', 'boxes', 'track', 'pcm', 'table'] as const
export type PortType = (typeof PORT_TYPES)[number]

/** What each type means, in the words the wire tag and the docs use. */
export const PORT_WORDS: Record<PortType, string> = {
  number: 'a number',
  series: 'a series of numbers',
  event: 'an event',
  text: 'text',
  time: 'a time in seconds',
  frames: 'video frames',
  boxes: 'boxes on a frame',
  track: 'a 3D track',
  pcm: 'audio',
  table: 'a table'
}

export function isPortType(v: unknown): v is PortType {
  return typeof v === 'string' && (PORT_TYPES as readonly string[]).includes(v)
}

/**
 * Whether an output of type `from` may feed an input of type `to`.
 * Equal types always may. One widening is allowed: a number feeds a series
 * (the input keeps the numbers as they arrive). Nothing narrows.
 */
export function canFeed(from: PortType, to: PortType): boolean {
  return from === to || (from === 'number' && to === 'series')
}

/** Why `from` cannot feed `to`, as the refusal says it. */
export function whyNot(from: PortType, to: PortType): string {
  return `${cap(PORT_WORDS[from])} can't feed ${PORT_WORDS[to]}`
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** Limits a value must keep to cross a wire. Generous for real use, small enough that a runaway kit is caught. */
export const VALUE_LIMITS = { series: 10_000, boxes: 500, track: 20_000, text: 65_536, tableRows: 5_000, tableCols: 64 } as const

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const unit = (n: unknown): boolean => finite(n) && n >= -0.001 && n <= 1.001

/**
 * The runtime guard: does `v` have the shape `type` promises? Frames and
 * audio are host objects (ImageBitmap, Float32Array) that only exist in a
 * browser, so the node tier checks their duck shape.
 */
export function checkValue(type: PortType, v: unknown): boolean {
  switch (type) {
    case 'number': return finite(v)
    case 'time': return finite(v) && v >= 0
    case 'series': return Array.isArray(v) && v.length <= VALUE_LIMITS.series && v.every(finite)
    case 'event': return v !== null && v !== undefined && (typeof v === 'string' ? v.length <= 1024 : typeof v === 'object' || typeof v === 'number' || typeof v === 'boolean')
    case 'text': return typeof v === 'string' && v.length <= VALUE_LIMITS.text
    case 'frames': return typeof v === 'object' && v !== null && finite((v as { width?: unknown }).width) && finite((v as { height?: unknown }).height)
    case 'pcm': return typeof v === 'object' && v !== null && finite((v as { length?: unknown }).length) && finite((v as { sampleRate?: unknown }).sampleRate ?? 48000)
    case 'boxes': return Array.isArray(v) && v.length <= VALUE_LIMITS.boxes && v.every((b) => b !== null && typeof b === 'object' && unit(b.x) && unit(b.y) && unit(b.w) && unit(b.h) && (b.label === undefined || (typeof b.label === 'string' && b.label.length <= 40)))
    case 'track': return Array.isArray(v) && v.length <= VALUE_LIMITS.track && v.every((p) => p !== null && typeof p === 'object' && finite(p.t) && finite(p.x) && finite(p.y) && finite(p.z))
    case 'table': return Array.isArray(v) && v.length <= VALUE_LIMITS.tableRows && v.every((r) => Array.isArray(r) && r.length <= VALUE_LIMITS.tableCols && r.every((c: unknown) => finite(c) || typeof c === 'string'))
  }
}
