# M841: sign-in evidence for every built-in CLI (AG2)

Lane AG of the user-ready run (`docs/user-ready/PLAN.md`). **Held until after the 15 Dec launch**:
it changes what the app shows.

**Before.** M643 taught main to look for a sign-in for three CLIs: Claude Code, Codex and Gemini.
The other five in the support table (GitHub Copilot CLI, OpenCode, Cursor Agent, Amp, Kimi Code)
were never judged, and Copilot was not even probed, so its preset could say neither installed nor
signed in. The Environment scope said `found` for every CLI, signed in or not.

**Now.**

- `src/main/sign-in-evidence.ts` has a row for every CLI in `agent-support.ts`. Each row is still
  existence only: a variable's NAME, a credentials file, a keychain item asked for its attributes.
- Two new kinds of place. `dirs` is a folder where any `.json` is a sign-in (Kimi keeps one file per
  account); main hands it `listNames`, a `readdirSync`, never a read of a file inside. `opaque` is a
  file that may or may not hold a key among other things (OpenCode's SQLite database, Kimi's
  `config.toml`): when nothing else was found and one exists, the answer is silence, because the
  card must not tell a signed-in person to sign in, and opening the file to tell would be reading a
  secret.
- `copilot` joins `AGENT_CLIS`, so it is probed like the others.
- The Environment scope's CLI rows say `installed and signed in`, `installed, no sign-in found`, or
  plain `found` when main could not tell.

**Where each CLI keeps a sign-in** (checked 2026-12-10):

| CLI | Variables | Files and folders | Keychain | Source |
|---|---|---|---|---|
| Copilot | `COPILOT_GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN` | `$GH_CONFIG_DIR/hosts.yml` (Copilot falls back to `gh auth token`) | `copilot-cli` | GitHub's "Authenticating GitHub Copilot CLI" page |
| OpenCode | provider keys (`ANTHROPIC_API_KEY` and others) | `$XDG_DATA_HOME/opencode/auth.json`; `opencode.db` is opaque (V2 stores there) | none | opencode.ai providers page |
| Cursor Agent | `CURSOR_API_KEY` | `~/.cursor/auth.json`, `$XDG_CONFIG_HOME/cursor/auth.json` (the file store) | `cursor-access-token` | Cursor's CLI auth page and changelog; the keychain name and file paths are from Cursor forum reports, not the docs |
| Amp | `AMP_API_KEY` | `$XDG_DATA_HOME/amp/secrets.json` | none | third-party docs; Amp's manual does not say |
| Kimi Code | none (it reads no key from the shell) | `$KIMI_CODE_HOME/credentials/*.json`; `config.toml` is opaque | none | Kimi Code's "Data locations" and "Environment variables" pages |

The Cursor and Amp places are the least certain. A wrong place reads as "no sign-in found" beside a
toggle that still works, never as a refusal, and the first real message stays the proof (M180).
Checking them against a real Mac is a hand step for after the launch.

**Checks** (`verify:onboarding`, plain tier). `sign-in.1` every support-table CLI is probed and has
a place to look; `sign-in.2` each new place is found, and an opaque file or an unlistable folder is
silence; `sign-in.3` the folder fact is a readdir and the module still reads nothing; `sign-in.4`
the Environment scope's words. All four were watched failing before the change (32/36). `doctor.1`
no longer names `amp` as a CLI the table does not know, and `verify:tmux` 23's fixture lists
`copilot`.

**Not done here.** The guide's agent pages (lane GD's files) still say "Installed does not mean
signed in", which stays true. The first-run card still offers three agents; giving each row a
button is FR2 (M832).
