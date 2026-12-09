# M810 — A setup page per agent CLI (GD1)

**Lane:** GD (the guide), user-ready plan. **Status:** finished 2026-12-09.

## What landed

- Nine pages in `docs/guide/`: `agent-claude-code.md`, `agent-codex.md`, `agent-copilot.md`,
  `agent-gemini.md`, `agent-opencode.md`, `agent-cursor.md`, `agent-amp.md`, `agent-kimi.md`,
  `agent-your-own.md`. Each has the install line, sign-in, a first check, what the app gives
  that CLI, and known limits with fixes.
- `agents.md` links each name in its table to its page, and the Codex row's permission cell
  says the app server row asks.
- Flat file names, not `docs/guide/agents/`, because the site builder reads one folder.

## How the facts were checked

- In-app facts come from `shared/agent-backends.ts` (capabilities and the reasons' words),
  `main/presets.ts` (preset names and commands), `main/sign-in-evidence.ts` (where sign-in is
  looked for) and `shared/onboarding.ts` (the lines the setup copies).
- Install and sign-in lines were checked by web search against each vendor's own page on
  2026-12-09. Two corrections against older guides: Amp's npm package is now `@ampcode/cli`
  (`@sourcegraph/amp` was retired), and Cursor's binary is now `agent`, with `cursor-agent`
  kept as a second name, which the app's preset still runs.
- The Claude Code page was walked for real in the cloud: `claude --version` printed
  2.1.341, `claude auth status` exists, and `claude -p "Reply with exactly: ready"` answered
  `ready`.

## Owed

- The other eight CLIs were not run (none is installed in the cloud). Each page says the date it
  was checked against the vendor's docs.
- Refresh after AG1 changes the table.
