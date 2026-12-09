# M769: registerIpcHandlers takes named deps

Refactor audit finding 5. Holds the IPC lock (docs/user-ready/PLAN.md).

`registerIpcHandlers` (`src/main/ipc.ts`) took 49 positional parameters. Every collaborator added
since M5 was "appended last so no call site shifts", one slot (the pty relay, retired in M685) was
kept alive as a bare `undefined` so the two after it kept their places, and the harness entries
filled gaps with `undefined` and `...Array(8).fill(undefined)`. A skipped or swapped argument
re-bound every later one to the wrong collaborator, and the failure was a wrong answer on a
channel, not a type error.

It now takes one object, `IpcDeps`. The twelve collaborators main always wires are required; the
rest keep the inert defaults they had, applied in the function's destructuring.

- **A real slip, found by the move.** `scripts/verify-canvas.cjs` passed eight arguments where the
  list needed twelve, so its toolbox-cache stub sat in `reviewCommit`'s place and its diagnostics
  directory in `credentialStore`'s. Nothing went red because no check there drives either door.
  Named, they land on `toolboxCache` and `diagnosticsDir`.
- **The callers** (`src/main/index.ts`, `scripts/panels-harness.cjs`, `shot.cjs`,
  `verify-canvas.cjs`, `verify-ipc-surface.cjs`) were rewritten by a codemod that mapped each
  argument to its parameter name (spreads of `undefined` counted by length), dropped every
  `undefined`, and kept the comments that still say something true. The comments that only
  explained positions are gone.
- **`verify:meta ipc-deps.1`** parses `IpcDeps` and every call: each must pass exactly one object
  literal, and every key must be a member. The harnesses are plain JS, so without it a misspelled
  key would leave a door on its inert default with nothing red, which is the old trap in a new
  form. Checked by misspelling `getWindow` in one harness: red.
- `src/main/CLAUDE.md` rule 3 and the root `CLAUDE.md` pointer now describe the named object.
- Also removed: `ScrollbackSearchHit` in `ipc-contract.ts`, a dead export left from M765 because
  the contract is under the IPC lock, and the orphaned doc comment above it.
- Checked: `typecheck`, `build`, `verify:meta` (only the known shallow-clone `panels-split.2`
  red). The Electron suites that construct the call run on the Mac runner (`verify-full.yml`,
  dispatched on this branch before merge).
