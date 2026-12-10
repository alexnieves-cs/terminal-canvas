# M805: sealing off the keychain's sync calls

**Part of RL7**, right after M802 (lane RL, EL lock). Electron 45 deprecated `safeStorage`'s
synchronous calls and Electron 46 removes them. Two stores seal at rest with them: the credential
store (M14) and the agent transcript log (M382). Both are synchronous by contract.
`credentialStore.read()` answers inside one IPC turn. A transcript line is appended inside the
event that produced it. Both keep a refusal path (nothing is written when the keychain is
unavailable) that a pending promise would blur. So the contracts stay synchronous. The keychain
is asked once, asynchronously, after ready, and what it holds changes.

**The data key.** `src/main/data-key.ts` (new, plain node) keeps one random 256-bit key:

- **On disk, wrapped only.** `data-key.json` (0600) holds the key sealed by `encryptStringAsync`. A
  copied data folder without the keychain still opens nothing, exactly as before.
- **In memory, in one closure.** The keyring's members are `unlock`, `available`, `encrypt` and
  `decrypt`; none returns the key, and nothing logs it.
- **Sealing** is AES-256-GCM in this process, with a fresh random 96-bit nonce per value. Each
  value is bound, as associated data, to what it is:
  - a credential to its id (`credential:<service>`);
  - a transcript line to its file's name and its position among the file's lines
    (`transcript:<file>:<n>`).

  A sealed value moved into another slot, another transcript or another position does not open.
- **First launch** mints the key, wraps it, writes it atomically, then reads the file back and
  unwraps it before trusting it. A key that does not survive that round trip seals nothing, and
  its file is removed.
- **Locked means refused, as today.** In each of these cases the keyring stays locked:
  - the keychain is unavailable;
  - it cannot unwrap the stored key (a reset keychain, another Mac's folder);
  - the key file is malformed.

  `available()` then answers false, and both stores take the refusal path they always had: a
  credential is not stored, and a transcript line is written plain (M382's no-cipher rule). A key
  file that will not open is never replaced. A keychain locked today may open it tomorrow, and a
  new key would orphan everything sealed under the old one.

`credential-crypto.ts` is still the one file that imports Electron for this. It now hands over
only the async calls: `isAsyncEncryptionAvailable`, `encryptStringAsync` and `decryptStringAsync`.
`src/host/electron-shim.ts` gains the same three, so the hosted build keeps working.

**When it unlocks.** `bootstrap/sealing.ts` (new) unlocks the key and then moves the old values.
`index.ts` starts it as the first act of `whenReady`, so the keychain works while the login
environment is probed. It awaits it before the agent runtime and the window, with an 8 second
bound: a Keychain prompt nobody answers (an unsigned build's first launch) must not hold the
window. Past the bound, both stores stay on their refusal path until the unlock lands, and the
move finishes in the background behind the guards below.

**The move, and why nothing can be lost.** Credentials without the new `enc2:` prefix and `enc1:`
transcript lines were sealed by the old sync call; `decryptStringAsync` still opens them, once.

- **Credentials** (`credentialStore.migrateLegacy`):
  1. Each old cipher is opened and sealed anew.
  2. The new cipher is proven in memory: it must open, in its own slot, to the same token.
  3. It is applied only if the entry still holds the old cipher, so a `set()` that landed during
     the awaits wins.
  4. The file is swapped atomically (temp and rename, as every credential write already was).
  5. The swap is read back from disk through the launch parser. If any moved value does not open,
     the old entries are written back.

  One the keychain cannot open stays byte for byte, reported by id. Until it moves, `read()`
  refuses it by name instead of guessing.
- **Transcripts** (`agentTranscripts.migrateLegacy`):
  1. File by file, every `enc1:` line is opened and sealed at its own position. Older plaintext
     lines are sealed too.
  2. The rewrite goes to a temp file beside the old one (`<file>.enc2.tmp`). It is read back and
     proven line by line.
  3. The file is re-read and compared with what was read before the awaits, with no await
     between that compare and the rename. A line appended during the move therefore makes that
     file wait for the next launch; it is never overwritten.

  A line the keychain cannot open stays as it is and is counted as `unreadable` on read, as
  M382 already did for a line under another key.
- **A crash at any point** leaves either the old file or the whole new one. A stray temp file is
  never read (it does not end in `.jsonl`) and is overwritten by the next attempt. The next launch
  finishes whatever is left.

The transcript's position counter is learned from the file on a session's first append. If a crash
cut the last line off without its newline, one is written first, so the cut line stays its own
(unreadable) line and every later line keeps the position `read` gives it.

**The key's reach, pinned.** `verify:meta sealing.key.2` sits beside `readers.1` and checks:

- exactly five files import `data-key.ts`;
- only the stores name `data-key.json` or build a keyring;
- the `Stores` record has no keyring member (the stores expose `sealing.ready()` only), so no
  handler reaches the sealer through `stores`;
- no handler, IPC, export, diagnostics, telemetry, feedback, crash-report, preload or renderer
  file mentions the module.

`readers.1` and check 21 are unchanged and still pass. There is still no `credential:get`.

**Checks** (each watched red against a mutation of the code it guards; the mutation and its
result are listed):

| Check | Red under |
|---|---|
| `verify:credentials sealing.key.1`: minted once, wrapped on disk (0600, no key hex), reopened by the next launch, held by no member | the unwrapped key written beside the wrapped one (FAIL) |
| `sealing.refuse.1`: unavailable, unopenable or malformed key file leaves the keyring locked; credentials refused, no file written, sealing throws; the key file kept byte for byte; a refused wrap leaves no key file | minting a new key over an unopenable one (suite red: every later unlock re-mints) |
| `sealing.aead.1`: fresh nonce; tampered byte, cipher copied to another credential, line copied to another transcript, two lines swapped all refuse | no associated data (FAIL); a fixed nonce (FAIL); transcript AAD without the position (FAIL) |
| `sealing.migrate.1`: M14 ciphers move and read back after a relaunch with dates kept; unopenable kept by id; a second run moves nothing; a `set()` during the move wins; a swap that does not read back from disk is put back | no read-back (FAIL); no compare before replace (FAIL); an unopenable credential dropped (FAIL) |
| `sealing.migrate.2`: enc1 and plaintext lines move in place and read back; unopenable kept and counted; the next append takes the next position; a file appended to during the move waits, its line kept; no temp file or plaintext left | no compare before the rename (FAIL); an unopenable line dropped (FAIL) |
| `verify:upgrade upgrade.sealed.1`: a 6.4 data folder (M14 credentials, enc1 and pre-M382 transcripts, one value from another Mac) opens after one move with dates, marks, the meter and a drop intact; a second launch moves and loses nothing | credentials never moved (FAIL) |
| `verify:meta sealing.key.2`: the reach list above | the keyring added to the `Stores` record (FAIL); a telemetry file importing the factory (FAIL) |

`transcript.seal.1` (M382) still passes with the new prefix; its fakes ignore the associated data,
which the checks above cover with the real cipher.

**What a person sees.** Nothing, on a Mac whose keychain opens: the first launch of 6.6 moves the
values once and logs one `[sealing]` line with counts (never a value or an id's token). On a Mac
whose keychain is locked or reset, the same refusal as today.

**Owed.** A real-Mac launch over a 6.5 data folder (credentials and a chat), to see the move with
the real keychain: the cloud runners have no login keychain, and the Mac runner's Electron suites
use Chromium's mock keychain. It is a step of hand check 12 (`npm run handcheck`), beside M382's keychain step.
