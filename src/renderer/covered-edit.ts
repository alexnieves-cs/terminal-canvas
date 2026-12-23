import { serveDraftEdit } from '@renderer/canvas/draft-focus'
import { shellQuote } from '@renderer/shell/file-tree-model'
import type { Registry } from '@renderer/session/session-registry'
import { isCovered } from './covered'

/**
 * M1100. Copy, paste, undo and redo while the One zoom window covers the
 * canvas. They arrive from the menu as `edit:*`, not as keys, so the canvas's
 * listeners are the only ones there are (draft-focus.ts), and they aim at the
 * canvas's own focused panel: one nobody can see. While covered, an edit goes
 * to what HAS the keyboard, and to nothing else.
 *
 * True means it is answered and the canvas must not have it. Undo in a terminal
 * is nobody's: the canvas's would close a panel.
 */
export function serveCoveredEdit(registry: Pick<Registry, 'get' | 'pasteByHand'>, verb: 'copy' | 'paste' | 'undo' | 'redo', text?: string): boolean {
  if (!isCovered()) return false
  if (serveDraftEdit(verb, text)) return true
  if (verb === 'undo' || verb === 'redo') return true
  // The element that has the keyboard says which terminal it is. The canvas's `focusedId` does not know this window.
  const id = document.activeElement?.closest('.xterm')?.closest<HTMLElement>('[data-panel-id]')?.dataset['panelId']
  const session = id === undefined ? undefined : registry.get(id)
  if (verb === 'copy') {
    const chosen = session?.handle.getSelection() || window.getSelection()?.toString() || ''
    if (chosen !== '') void navigator.clipboard.writeText(chosen)
    return true
  }
  if (id === undefined || session === undefined || !session.spawned) return true
  // By hand: `handle.paste` is the app's own door, and waits while a person has the terminal (hands.ts).
  if (text) { registry.pasteByHand(id, text); return true }
  // No text: a picture on the clipboard is handed over as its path, as on the canvas (useCanvasClipboard).
  void window.canvas.agentSession.clipboardFile().then((file) => {
    if (file.kind === 'ok') registry.pasteByHand(id, shellQuote(file.path))
  })
  return true
}
