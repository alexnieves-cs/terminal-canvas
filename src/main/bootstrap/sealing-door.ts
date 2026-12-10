import { dialog } from 'electron'
import { startOverDialog, type SealingState, type StartOverResult } from '../../shared/sealing-notice'
import type { MainState } from './context'
import type { Sealing } from './sealing'

/**
 * M894. The renderer's two doors onto sealing: what state the keyring is in,
 * and the person's "start over with a new key". The renderer only ASKS; the
 * yes is given in main's own dialog (shared/sealing-notice.ts has its words),
 * so no message from a page can mint a key over sealed values by itself.
 *
 * Neither door carries a key, a value or a path: a state word, and an outcome.
 */
export interface SealingDoor {
  status(): Promise<SealingState>
  startOver(): Promise<StartOverResult>
}

export function createSealingDoor(state: MainState, sealing: Sealing): SealingDoor {
  // One ask at a time: a second press (or a second message) while the dialog
  // is open shares the first one's answer instead of opening another dialog.
  let asking: Promise<StartOverResult> | null = null
  return {
    status: () => sealing.state(),
    startOver() {
      asking ??= ask().finally(() => { asking = null })
      return asking
    }
  }
  async function ask(): Promise<StartOverResult> {
    const now = await sealing.state()
    if (now !== 'missing') return { outcome: 'not-needed', state: now }
    const options = startOverDialog()
    const window = state.window
    const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
    if (response !== 1) return { outcome: 'cancelled', state: now }
    return { outcome: 'started-over', state: await sealing.startOver() }
  }
}
