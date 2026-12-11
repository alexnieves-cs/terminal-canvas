# M894: a way out when the sealed-data key goes missing

Owed by M805. Since M805 the keychain wraps one data key, kept in `data-key.json` in the data
folder. If that file is gone while `enc2:` values remain (a restore that skipped it, a hand
clean-up), the keyring state is `missing`: saved sign-ins are refused and new transcript lines
are written plain, the same refusal as a locked keychain. Until now the only sign was one
console line.

## What a person sees

A notice in the reopen-notice slot, only in the `missing` state:

- **Saved sign-ins locked.** The key that opens saved sign-ins and chat histories is missing
  from the data folder. If there is a backup of the folder, restore it and restart. Otherwise,
  start over with a new key and sign in again.
- **Start over with a new key…** opens main's native confirm. Cancel is the default and the
  cancel button. Only "Start Over" goes on.
- After it: "A new key is in place. Sign in again to each service; chats from now on are saved
  under it." Or a sentence saying it didn't work.

Until the person presses and confirms, nothing changes: the refusal path is the same as before.

## How

- `data-key.ts`: `Keyring.startOver()`. It mints a new key only when no key file exists, skipping
  the "sealed values remain" guard that makes a plain unlock refuse. An existing key file,
  readable or not, is never replaced. Old sealed bytes stay on disk, still unreadable; nothing is
  deleted at start-over. Signing in again to a service later replaces that service's old value,
  and the dialog says so.
- `bootstrap/sealing.ts`: `state()` and `startOver()`. `startOver()` does nothing unless the
  state is `missing`, then runs the same unlock-then-move sequence with the new key. If the
  keychain refuses the new key, the state stays `missing`, so the notice and a second try stay.
- `bootstrap/sealing-door.ts`: the dialog lives here, in main. `sealing:start-over` takes no
  argument, so the renderer can ask, never decide. One ask at a time: a second call while the
  dialog is open shares the first one's answer.
- `sealing:status` and `sealing:start-over` carry a state word and an outcome word. No key and
  no plaintext cross the bridge.
- `shared/sealing-notice.ts` holds the copy and the dialog options; `shell/SealingNotice.tsx`
  renders them.

## Checks

- `verify:credentials sealing.over.1`: from `missing`, start-over mints a key, the old bytes stay
  and are still refused, a new credential seals, and the next launch unlocks.
- `sealing.over.2`: an unreadable key file is never replaced.
- `sealing.over.3`: the sealing step starts over only from `missing`, in the order unlock,
  moves, start-over, moves; a refused start-over leaves it `missing`.
- `sealing.over.4`: the notice shows only for `missing`, points at the backup, and never names
  the key file. Cancel is the dialog's default. No em dash.
- `verify:meta sealing.door.1`: the door shows the dialog before it calls `startOver`, it is the
  only caller in main, the handler takes no argument, and nothing else calls the keyring's
  `startOver`.
- `scripts/keychain-upgrade.cjs` step 5 (`ku.missing.1`, `ku.missing.2`, M893's Mac run): with
  the key file removed, a real launch logs `keyring missing`, changes no sealed byte, and the
  window shows the notice with its button. The button is not pressed there, because the native
  dialog can't be answered from the harness.

## Review

A fresh-context review of the key boundary found no blocker. It found that signing in again
after a start-over replaces the old value for that service, which the first dialog wording
contradicted (the dialog now says so); that main had no in-flight guard (added); and that a
refused start-over hid the notice for the session (fixed).

## Owed

- Pressing the button on a real Mac and answering the dialog. It is a hand check. The path
  behind the dialog is covered by `sealing.over.1`.
