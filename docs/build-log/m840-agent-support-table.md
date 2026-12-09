# M840: one support table for agent CLIs (AG1)

The first item of lane AG in the user-ready run (`docs/user-ready/PLAN.md`).

**Before.** What each agent CLI gets was written in five places that agreed only by hand: the
guide's table (`docs/guide/agents.md`), the first-run card's install and sign-in lines
(`onboarding.ts`), the built-in presets (`main/presets.ts`), the optional-CLI probe list
(`env-report.ts`) and the backend registry (`agent-backends.ts`). The website's "works with"
strip (ST1) would have been a sixth.

**Now.** `src/shared/agent-support.ts` holds one row per CLI: name, binary, install line, sign-in
line, the vendor's page, and whether it shows subagent nodes. The chat, permission and cost cells
are not in the row. They are derived from `BACKENDS`, so the guide cannot promise a door the
registry does not have. An opt-in door counts only once it has been seen working against the real
CLI: `copilot --acp` has (M119), `codex app-server` (M722) has not, so Codex still reads "No".

- `npm run agents:table` writes the guide's table between two markers from `supportTable()`. The
  first generated table is cell for cell the hand-written one.
- The first-run card's `INSTALL_COMMANDS` and `SIGN_IN_COMMANDS` are picked from the rows for the
  three agents the card offers. Their values are unchanged, so the app behaves as before.
- `supportedAgentNames()` is there for the website's strip.

**Checks** (`verify:meta`, plain tier). `agent-support.1`: the guide's block is exactly what the
generator writes, and no row claims cost or permission requests without a chat door. It was watched
failing with one cell of the guide changed. `agent-support.2`: every row has a built-in preset,
every probed or offered CLI has a row, and the card takes its lines from the rows.

**Install lines checked on 2026-12-09** against each vendor's page: Copilot
(`npm install -g @github/copilot`), OpenCode (the install script; the npm package is
`opencode-ai`), Cursor (the install script) and Amp (the install script; its npm package was
renamed to `@ampcode/cli`). Claude Code, Codex and Gemini keep the lines the card already used.
Kimi's line was first the one the old `kimi-cli` README gave. The product is Kimi Code CLI now and
installs by script (`curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash`, or
`npm install -g @moonshot-ai/kimi-code`); the binary is still `kimi`, and signing in is `/login`
inside it. The row was corrected the same day, in the pull request after this one.

**Found while checking, for later items.** Cursor's newer docs call the binary `agent`, where the
built-in preset runs `cursor-agent`. Changing a preset's command is app behaviour, so it waits for
the launch freeze to lift, and it is exactly what the weekly drift watch (AG3) is for.

Nothing owed.
