/* M894. THE WAY OUT OF `missing`.

   M805 seals credentials and agent transcripts under one data key that the
   system keychain wraps, kept in its own key file. When that file is gone while
   values sealed under it remain (a restore that left it out, a copied data
   folder), the keyring stays LOCKED, every credential is refused and no new
   key is made: a new key would open none of those values and would hide that
   they are lost. 6.5 had no key file, so this is a state 6.6 introduces, and
   until M894 it was only a console warning.

   So the person is told, in the reopen notice's place, and offered one
   choice: start over with a new key. Main asks first in its own dialog, and
   only a yes there mints the key. The old values are NOT removed: they stay in
   their files exactly as they are, unreadable, as they already were, so a key
   file found later is still a key to something. Nothing changes until they
   choose; until then the refusal path is the one it always was.

   Pure, so verify:credentials pins the words and the decision. */

/** What main reports. Mirrors the keyring's state words without importing main. */
export type SealingState = 'unlocked' | 'created' | 'unavailable' | 'unreadable' | 'malformed' | 'missing'

const STATES: readonly SealingState[] = ['unlocked', 'created', 'unavailable', 'unreadable', 'malformed', 'missing']

/** An answer from the bridge, or null when it is not one. */
export function parseSealingState(raw: unknown): SealingState | null {
  return typeof raw === 'string' && (STATES as readonly string[]).includes(raw) ? (raw as SealingState) : null
}

export interface SealingNotice {
  kicker: string
  line: string
  action: string
}

/** Only `missing` has a notice. Every other state is either working, or the keychain's to answer. */
export function sealingNotice(state: SealingState | null): SealingNotice | null {
  if (state !== 'missing') return null
  return {
    kicker: 'Saved sign-ins locked',
    line: 'The key that opens your saved sign-ins and chat histories is missing from the app\'s data folder, so they cannot be read and new sign-ins cannot be saved. If you have a backup of the data folder, restore it and restart. Otherwise, start over with a new key and sign in again.',
    action: 'Start over with a new key…'
  }
}

export interface SealingDialog {
  type: 'warning'
  message: string
  detail: string
  buttons: [string, string]
  defaultId: 0
  cancelId: 0
}

/** Main's confirmation. Cancel is the default, so Return dismisses. */
export function startOverDialog(): SealingDialog {
  return {
    type: 'warning',
    message: 'Start over with a new key?',
    detail: [
      'A new key is made and new sign-ins and chats are saved under it. Sign in again to each service afterwards.',
      'Chat histories saved under the missing key stay in the data folder as they are, and this key will never open them. Signing in again to a service replaces its old saved sign-in for good. If you can still restore the data folder from a backup, cancel and do that first.'
    ].join('\n\n'),
    buttons: ['Cancel', 'Start Over'],
    defaultId: 0,
    cancelId: 0
  }
}

/** What `sealing:start-over` answers. */
export type StartOverResult =
  | { outcome: 'cancelled'; state: SealingState }
  | { outcome: 'started-over'; state: SealingState }
  | { outcome: 'not-needed'; state: SealingState }
