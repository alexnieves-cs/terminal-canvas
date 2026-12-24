/** M1230. How the lead says a time, a price and a list. `one/lead/words.ts` gives these on, so the lead has one way of saying them. */

/** Ends in one full stop, whoever wrote it. */
export const sentence = (s: string): string => `${s.trim().replace(/[.\s]+$/, '')}${/[!?]$/.test(s.trim()) ? '' : '.'}`
export const money = (usd: number): string => (usd > 0 && usd < 0.01 ? 'less than $0.01' : `$${usd.toFixed(2)}`)
export function ago(at: number, now: number): string {
  const m = Math.floor((now - at) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`
}
export const quoted = (title: string): string => `“${title}”`
/** Three names, then how many more: a sentence with twelve titles in it is not read. */
export function listed(xs: readonly string[], max = 3): string {
  const shown = xs.length > max + 1 ? [...xs.slice(0, max), `${xs.length - max} more`] : [...xs]
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
/** Somebody else's words inside a sentence: one line, and not all of a long one. The rest is at the source. */
export function brief(words: string, max = 160): string {
  const line = words.replace(/\s+/g, ' ').trim(), letters = [...line]
  return letters.length > max ? `${letters.slice(0, max - 1).join('').trimEnd()}…` : line
}
/** Why work is blocked, in a room that is stopped: nothing can be tried there, so a reason the app ended in "Try again" ends in what to press. */
export const whenStopped = (why: string, stopped: boolean): string => (stopped ? why.replace(/(^|[.!?]\s+)Try again\b[^.]*\.?$/, (_, end: string) => `${end}Press Go on before you try again`) : why)
