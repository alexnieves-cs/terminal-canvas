/**
 * M1041. Which shape, which colour and which letter an agent wears. Plain data, so a
 * list that is not React (a film, a receipt) can draw the same agent.
 */

/** Lobes and how deep they go: a soft square, a flower, a rounded star, a pebble. */
const FORMS: readonly (readonly [number, number])[] = [[6, 0.085], [4, 0.15], [9, 0.055], [5, 0.1]]
export const FORM_COUNT = FORMS.length

/** The outline of a form in a 100 by 100 box, centred, about 70 across. */
export const FORM_PATHS: readonly string[] = FORMS.map(([lobes, depth]) => {
  const points = Array.from({ length: 90 }, (_, i) => {
    const angle = i / 90 * Math.PI * 2
    const r = 35 * (1 + depth * Math.cos(angle * lobes))
    return `${(50 + r * Math.sin(angle)).toFixed(1)} ${(50 - r * Math.cos(angle)).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
})

/**
 * Who, never what they are doing: none of these is ever read as a state, because the
 * ring says the state. The letter is a graphic beside a written name; it clears 3:1
 * on the middle of its shape (`eight.agent.2`).
 */
export const HUES: readonly { fill: string; letter: string }[] = [
  { fill: '#e2523d', letter: '#ffffff' },
  { fill: '#2f7bf6', letter: '#ffffff' },
  { fill: '#ffb02e', letter: '#3a2400' },
  { fill: '#12905f', letter: '#ffffff' },
  { fill: '#8453f2', letter: '#ffffff' },
  { fill: '#dd4684', letter: '#ffffff' },
  { fill: '#078fb0', letter: '#ffffff' },
  { fill: '#5e6ad2', letter: '#ffffff' }
]

export interface AgentLook { form: number; hue: number }

/**
 * The same id always looks the same, on every canvas and after a restart. Agents
 * hired together have ids that differ by the number at the end, and stand side by
 * side: that number picks the next colour and shape, so no two of eight match.
 */
export function lookOf(whole: string): AgentLook {
  const [, id = whole, end = '0'] = /^(.*\D)(\d{1,3})$/.exec(whole) ?? []
  const nth = Number(end)
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  // FNV's low bits move together for ids that differ by one letter; these two shifts part them.
  const mixed = (h ^ (h >>> 15)) >>> 0
  return { form: (mixed + nth + (nth >>> 3)) % FORMS.length, hue: ((mixed >>> 8) + nth * 3) % HUES.length }
}

/** The first thing in a name a person would read as a letter, or a dot for a name with none. */
export function letterOf(name: string): string {
  const found = name.match(/\p{L}|\p{N}/u)
  if (found === null) return '•'
  const big = found[0].toLocaleUpperCase()
  // ß becomes SS, which is two letters on a shape with room for one.
  return [...big].length === 1 ? big : found[0]
}

/** The ring as a dash pattern on a path of length 100. `null` is an amount nobody recorded. */
export function ringDash(mark: 'build' | 'check' | 'need' | 'done' | 'fail' | 'idle', progress: number | null): string {
  if (mark === 'need' || mark === 'done') return '100 0'
  if (mark === 'fail') return '38 12'
  if (mark === 'idle') return '0 100'
  if (progress === null) return mark === 'check' ? '1 5.25' : '14 11'
  const p = Math.min(1, Math.max(0.03, Number.isFinite(progress) ? progress : 0)) * 100
  if (mark === 'build') return `${p.toFixed(1)} 100`
  // Checking is a dotted ring, so it reads apart from building without its violet.
  const beads = Math.max(1, Math.round(p / 6.25))
  return `${Array.from({ length: beads }, () => '1 5.25').join(' ')} 0 100`
}
