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
- **First launch** mints the key, wraps it, writes it atomically and durably (flushed to disk
  before and after the rename, `writeFileAtomicDurable`), then reads the file back and
  unwraps it before trusting it. A key that does not survive that round trip seals nothing, and
  its file is removed.
- **Locked means refused, as today.** In each of these cases the keyring stays locked:
  - the keychain is unavailable;
  - it cannot unwrap the stored key (a reset keychain, another Mac's folder);
  - the key file is malformed;
  - the key file is gone while credentials or transcript lines sealed under it remain
    (`missing`: a restore that left it out). Minting a new key there would orphan all of them.

  `available()` then answers false, and both stores take the refusal path they always had: a
  credential is not stored, and a transcript line is written plain (M382's no-cipher rule). A key
  file that will not open is never replaced. A keychain locked today may open it tomorrow, and a
  new key would orphan everything sealed under the old one.

`credential-crypto.ts` is still the one file that imports Electron for this. It now hands over
only the async calls: `isAsyncEncryptionAvailable`, `encryptStringAsync` and `decryptStringAsync`.
`src/host/electron-shim.ts` gains the same three, so the hosted build keeps working.

**When it unlocks.** `bootstrap/sealing.ts` (new) unlocks the key and then moves the old values.
`index.ts` starts it as the first act of `whenReady`, so the keychain works while the login
environment is probed. It awaits it before the agent runtime and the window, because until it
settles a locked keyring reads as empty: a relaunched chat's spend cap would start from zero, an
adopted thread would not resume, and chats would restore as unreadable lines. A Keychain prompt
is a system dialog that needs no window of ours, and Deny settles it (locked, refusal path); the
sync calls this replaces blocked main outright on the same prompt. A 60 second bound covers only a
prompt nobody will ever answer (a headless run on a real keychain). Past it the app starts
degraded as described, logs that it did, and the move finishes in the background behind the
guards below.

**The move, and why nothing can be lost.** Credentials without the new `enc2:` prefix and `enc1:`
transcript lines were sealed by the old sync call; `decryptStringAsync` still opens them, once.

- **Credentials** (`credentialStore.migrateLegacy`):
  1. Each old cipher is opened and sealed anew.
  2. The new cipher is proven in memory: it must open, in its own slot, to the same token.
  3. It is applied only if the entry still holds the old cipher, so a `set()` that landed during
     the awaits wins.
  4. The file is swapped atomically and durably (flushed before and after the rename).
  5. The swap is read back from disk through the launch parser. If any moved value does not open,
     the old entries are written back.

  One the keychain cannot open stays byte for byte, reported by id. Until it moves, `read()`
  refuses it by name instead of guessing.
- **Transcripts** (`agentTranscripts.migrateLegacy`):
  1. File by file, every `enc1:` line is opened and sealed at its own position. Older plaintext
     lines are sealed too.
  2. The rewrite goes to a temp file beside the old one (`<file>.enc2.tmp`), flushed to disk. It
     is read back and proven line by line.
  3. The file is re-read and compared with what was read before the awaits, with no await
     between that compare and the rename. A line appended during the move therefore makes that
     file wait for the next launch; it is never overwritten.

  A line the keychain cannot open stays as it is and is counted as `unreadable` on read, as
  M382 already did for a line under another key.
- **A crash or a power cut at any point** leaves either the old file or the whole new one. A
  stray temp file is never read (it does not end in `.jsonl`), is overwritten by the next attempt,
  and is removed when its chat is dropped or has no file left. The next launch finishes whatever
  is left.
- **Each store's move stands alone.** One that throws costs its own move this launch, never the
  other's, and runs again at the next launch.

The transcript's position counter is learned from the file on a session's first append. Only a
file that does not exist starts at 0; any other failed read writes nothing and is learned again
next time. If a crash cut the last line off without its newline, one is written first, so the cut
line stays its own (unreadable) line and every later line keeps the position `read` gives it.
**Load-bearing for any later rewriter** (a trim, a compaction): removing or inserting a line
shifts every later position, so a rewrite must open each line at its old position and seal it at
its new one, as the move does.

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
| `verify:credentials sealing.key.1`: minted once, wrapped on disk (0600; the key the keychain was handed is in the file in neither hex, base64, base64url nor raw bytes), reopened by the next launch, the keyring only four functions | the key written beside the wrapped one, in hex (FAIL) or base64 (FAIL) |
| `sealing.refuse.2`: a key file gone while credentials or transcript lines sealed under it remain stays locked and mints nothing; with nothing sealed, a missing file is a first launch | minting when values remain (FAIL) |
| `sealing.ordinal.1`: a transcript read that fails for a reason other than "no file" writes nothing, so later lines still open | treating every failed read as an empty file (FAIL, as a non-root user; root ignores the file mode the check uses, and the detail says so) |
| `sealing.refuse.1`: unavailable, unopenable or malformed key file leaves the keyring locked; credentials refused, no file written, sealing throws; the key file kept byte for byte; a refused wrap leaves no key file | minting a new key over an unopenable one (suite red: every later unlock re-mints) |
| `sealing.aead.1`: fresh nonce; tampered byte, cipher copied to another credential, line copied to another transcript, two lines swapped all refuse | no associated data (FAIL); a fixed nonce (FAIL); transcript AAD without the position (FAIL) |
| `sealing.migrate.1`: M14 ciphers move and read back after a relaunch with dates kept; unopenable kept by id; a second run moves nothing; a `set()` during the move wins; a swap that does not read back from disk is put back | no read-back (FAIL); no compare before replace (FAIL); an unopenable credential dropped (FAIL) |
| `sealing.migrate.2`: enc1 and plaintext lines move in place and read back; unopenable kept and counted; the next append takes the next position; a file appended to during the move waits, its line kept; no temp file or plaintext left | no compare before the rename (FAIL); an unopenable line dropped (FAIL) |
| `verify:upgrade upgrade.sealed.1`: a 6.4 data folder (M14 credentials, enc1 and pre-M382 transcripts, one value from another Mac) opens after one move with dates, marks, the meter and a drop intact; a second launch moves and loses nothing | credentials never moved (FAIL) |
| `verify:meta sealing.key.2`: the reach list above, counting imports, re-exports, `require()` and `import()` by any path or alias, and a `Stores` member holding a `Keyring` or `SealCrypto` by any name | the keyring added to the `Stores` record (FAIL); a member `sealer` typed `Keyring` (FAIL); a telemetry file importing the factory (FAIL) or requiring `data-key.ts` (FAIL) |

`transcript.seal.1` (M382) still passes with the new prefix; its fakes ignore the associated data,
which the checks above cover with the real cipher.

**Fresh-context review.** A reviewer given only the diff found:

1. A missing key file was re-minted over enc2 values. This is now `missing`.
2. Nothing was flushed to disk, so a power cut could leave an empty key file after credentials
   had moved. The key file and both moves now write durably.
3. The 8 second bound let a locked keyring read as empty (spend cap, resume, restored chats). The
   bound is now 60 seconds, waited for, with the reasons above.
4. A failed read other than "no file" reset a transcript's line count. Fixed, with
   `sealing.ordinal.1`.
5. Two checks proved less than their labels:
   - `key.1` looked for hex in a base64 file;
   - `key.2` saw only `from` imports.

   Both now catch what they claim, each watched red.
6. One store's error stopped the other's move. Each move now stands alone.
7. Stale temp files outlived their chat. They are now removed.
8. The log line named kept account ids. It now gives counts only.

The reviewer also confirmed the following hold: the cipher and nonce, the slot binding, the
refusal paths, that the key never reaches a warning, the races against `set`, `delete`, `drop`
and appends, crash-cut and blank lines, and `readers.1`. It noted the stand-in keychain: the
checks prove the move, not that `decryptStringAsync` opens the old sync output. That is the owed
hand check below.

A second look at the fixes closed the following:
- "Anything sealed?" now answers yes when it cannot tell: a transcript folder it cannot list, or a
  credentials file the parser could not read but which holds an `enc2:` value.
- A plain transcript line is written even when its file's read fails.

What it left open is below under Owed.

**What a person sees.** Nothing, on a Mac whose keychain opens: the first launch of 6.6 moves the
values once and logs one `[sealing]` line with counts only. On a Mac
whose keychain is locked or reset, the same refusal as today.

**Owed.**
- **A way out of `missing`.** Done in M894 (a notice and a start-over behind main's confirm). Before it, this was a console warning. Meanwhile credentials are refused and
  new transcript lines are written plain: the same refusal path as an unavailable keychain. A
  notice the person sees and a "start over with a new key" action they choose would end it; that
  is new UI and a new channel, so it is its own milestone.
- **Past the 60 second bound,** the app runs degraded until the unlock lands: the spend cap starts
  from zero, adopted threads do not resume, and chats restore as unreadable without a refresh. This
  happens only with a prompt nobody answers.
- Done in M893 for the move itself (`keychain-upgrade.yml`, a Mac runner, both real Electrons). What stays is a person at the update's keychain prompt. The original note: a real-Mac launch over a 6.5 data folder (credentials and a chat), to see the move with
the real keychain: the cloud runners have no login keychain, and the Mac runner's Electron suites
use Chromium's mock keychain. It is a step of hand check 12 (`npm run handcheck`), beside M382's keychain step.
