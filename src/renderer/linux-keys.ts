import { isHosted } from './hosted'
import { keyOfCode, linuxChordOf, type KeyFacts } from '@shared/linux-keys'

/**
 * M886 (IN6). The Linux modifier, applied. The decision and the measurement
 * behind it are in shared/linux-keys.ts; this is the one listener that puts a
 * Linux keydown in ⌘ space, as host-chrome.ts does for a hosted tab.
 *
 * Capture phase on window, so a translated key never ALSO reaches xterm (which
 * would write Ctrl+Shift+K into the shell) or a renderer listener in its raw
 * form. The ⌘ chord it stands for is dispatched on the same target, so every
 * listener that reads `metaKey` answers it unchanged; that event is untrusted,
 * and this listener leaves untrusted events alone, so it never loops.
 *
 * Desktop Linux only: a Mac needs none of it, and a hosted tab has its own
 * (host-chrome.ts), which would otherwise translate the same key twice.
 */
const FIELD = '.xterm, input, textarea, select, [contenteditable=""], [contenteditable="true"]'

export function isDesktopLinux(): boolean {
  return typeof navigator !== 'undefined' && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) && !isHosted()
}

export function installLinuxKeys(): void {
  if (!isDesktopLinux()) return
  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.isComposing) return
    const raw: KeyFacts = { meta: event.metaKey, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, key: keyOfCode(event.code, event.key) }
    const inField = event.target instanceof Element && event.target.closest(FIELD) !== null
    const answer = linuxChordOf(raw, inField)
    if (answer.kind === 'pass') return
    const k = answer.chord
    event.preventDefault()
    event.stopImmediatePropagation()
    event.target?.dispatchEvent(new KeyboardEvent('keydown', {
      key: event.key, code: event.code, location: event.location, repeat: event.repeat,
      metaKey: k.meta, ctrlKey: k.ctrl, altKey: k.alt, shiftKey: k.shift, bubbles: true, cancelable: true, composed: true
    }))
  }, true)
}
