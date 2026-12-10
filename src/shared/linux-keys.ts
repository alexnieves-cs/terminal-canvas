/**
 * M886 (IN6). THE MODIFIER ON LINUX. Every chord in the registry is written
 * with ⌘, and a Linux keyboard has no ⌘. The decision, and why:
 *
 *   - Outside a terminal or a text field, Ctrl does what ⌘ does on a Mac.
 *     Ctrl+K is Find or run anything, Ctrl+⇧N is New panel.
 *   - Inside one, Ctrl is not ours. Ctrl+C is SIGINT, Ctrl+R is the shell's
 *     history, Ctrl+A is the field's select-all. There Ctrl+Shift stands in
 *     for ⌘, the convention every Linux terminal already uses for its own
 *     copy and paste, and the Shift is spent on that: a chord that already
 *     holds ⇧ is reached from outside the field.
 *   - Copy and paste are Ctrl+Shift+C and Ctrl+Shift+V EVERYWHERE, as in every
 *     Linux terminal. Bare Ctrl+C and Ctrl+V keep their meaning in a field.
 *   - Super (the key Chromium reports as metaKey) is never used: GNOME, KDE and
 *     most tiling window managers keep it for themselves.
 *
 * It is the rule the hosted tab has used off a Mac since M610
 * (shared/hosted-keys.ts), minus the browser's: a desktop window keeps no ⌘N.
 *
 * HOW A KEY GETS THERE. Measured in Electron on Linux (docs/build-log/M886.md):
 * the page sees a keydown BEFORE the menu, and a key the page prevents never
 * reaches a menu accelerator. So the menu keeps its Ctrl accelerators (main's
 * menu.ts), the few chords only the menu answers are passed through untouched,
 * and every other Ctrl chord is put in ⌘ space here and sent on to the
 * renderer's listeners, which read `metaKey`. renderer/linux-keys.ts applies it.
 *
 * Pure, so verify:linux runs it in plain node.
 */

export interface KeyFacts {
  meta: boolean
  ctrl: boolean
  alt: boolean
  shift: boolean
  /** The physical key, lower case: 'n', '0', '[', 'arrowleft'. */
  key: string
}

/**
 * The chords main's menu answers and no renderer listener does (menu.ts and
 * shortcuts.ts HISTORICAL): Undo, Redo, New panel…, Flip. Outside a field
 * their Ctrl form is the menu's accelerator, so the key is left alone and the
 * menu takes it. New task and Tidy are answered by the canvas too
 * (useViewport), so they are not here: a translated ⌘N reaches New task from
 * inside a terminal as well.
 */
export const MENU_ONLY: readonly Omit<KeyFacts, 'meta' | 'ctrl'>[] = [
  { key: 'z', shift: false, alt: false },
  { key: 'z', shift: true, alt: false },
  { key: 'n', shift: true, alt: false },
  { key: 'f', shift: false, alt: true }
]

export type LinuxKeyAnswer =
  /** Leave the key alone: it is the shell's, the field's or the menu's. */
  | { kind: 'pass' }
  /** Stop the key and send this ⌘ chord on in its place. */
  | { kind: 'chord'; chord: KeyFacts }

const PASS: LinuxKeyAnswer = { kind: 'pass' }

/**
 * What a Linux keydown stands for. `inField` is a terminal, input, textarea,
 * select or contenteditable under the event.
 */
export function linuxChordOf(e: KeyFacts, inField: boolean): LinuxKeyAnswer {
  // A real Super chord, or no Ctrl at all: nothing to translate.
  if (e.meta || !e.ctrl) return PASS
  // Copy and paste are the menu's Ctrl+Shift+C/V, and the shell's or the
  // field's without the Shift. Never translated in either form.
  if (e.key === 'c' || e.key === 'v') return PASS
  if (inField) {
    // Bare Ctrl belongs to the shell or the field.
    if (!e.shift) return PASS
    // Ctrl+Shift+Z is a field's own redo; undo in a field is the field's.
    if (e.key === 'z') return PASS
    return { kind: 'chord', chord: { meta: true, ctrl: false, alt: e.alt, shift: false, key: e.key } }
  }
  if (MENU_ONLY.some((m) => m.key === e.key && m.shift === e.shift && m.alt === e.alt)) return PASS
  return { kind: 'chord', chord: { meta: true, ctrl: false, alt: e.alt, shift: e.shift, key: e.key } }
}

/** The physical key a KeyboardEvent's `code` names, lower case, as `KeyFacts.key` wants it. */
export function keyOfCode(code: string, key: string): string {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase()
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  return key.toLowerCase()
}

/**
 * A registry chord ('⌘⇧N') as it is pressed on Linux, outside a field, in a
 * PC keyboard's words: 'Ctrl+Shift+N'. Copy and paste print their Shift form.
 */
export function linuxChordLabel(chord: string, id?: string): string {
  const m = /^([⌘⌥⇧⌃]*)(.+)$/u.exec(chord)
  if (m === null) return chord
  const mods = m[1]
  const key = m[2]
  const words: string[] = []
  if (mods.includes('⌃') || mods.includes('⌘')) words.push('Ctrl')
  if (mods.includes('⌥')) words.push('Alt')
  if (mods.includes('⇧') || id === 'copy' || id === 'paste') words.push('Shift')
  return [...words, key].join('+')
}

/** The one sentence the Keyboard page shows on Linux, so the rule is said where the chords are. */
export const LINUX_KEYS_NOTE =
  'On Linux, Ctrl does what ⌘ does on a Mac. In a terminal or a text field, use Ctrl+Shift instead, because Ctrl there belongs to the shell. Copy and paste are Ctrl+Shift+C and Ctrl+Shift+V.'
