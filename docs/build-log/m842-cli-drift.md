# M842: the weekly agent-CLI drift watch (AG3)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane AG). The plan's test: the M723 kind
of break (codex refusing a flag the app passed) is found by a job, not a user.

## What changed

- **`scripts/cli-drift.cjs`** (`npm run cli-drift`). For each row of `AGENT_SUPPORT`
  (`src/shared/agent-support.ts`, M840) whose install line is `npm install -g <package>`, it reads the
  newest release from the npm registry, installs it into a throwaway prefix with a throwaway HOME,
  and checks:
  1. the release still installs the binary the preset runs (`command`), and is not deprecated;
  2. `<command> --help` still runs;
  3. every flag the app passes is still in the help text. The flags come from the argv builders the
     app calls (`headlessArgs`, `codexArgs`, `copilotArgs`, each backend's `sandboxArgs`, plus
     copilot's `--acp` and codex's `app-server` doors), bundled with esbuild as handcheck's flag arms
     do, so a flag added to a builder is covered without touching this script.
  A row installed by a vendor script (OpenCode, Cursor Agent, Amp, Kimi) is reported as "not
  watched": running a remote install script every week on a schedule is a bigger door than this
  check is worth.
- **`.github/workflows/cli-drift.yml`**, Mondays 06:30 UTC (half an hour before handcheck), on
  Ubuntu: the CLIs are node packages with the same help text everywhere, and `--help` needs no
  sign-in, so no Mac and no secret. `npm ci --ignore-scripts` (esbuild only, no Electron).
- **`.github/scripts/cli-drift-issue.cjs`** turns the report into ONE issue labelled `cli-drift`,
  opened or updated on drift and closed by the next clean week, the same shape as M860's
  `nightly-red`. The report also lands in the job summary and as an artifact.

## Testing

- `node scripts/cli-drift.cjs --self-test` (package parsing, the help matcher, the flag plan per CLI,
  the report).
- A real run from a cloud session on 2026-12-09: claude 2.1.337 (13 flags), codex 0.175.0 (6 flags
  plus `app-server`), copilot 1.0.124 (10 flags) and gemini 0.73.0 all OK; four rows not watched.
- The issue step in dry run, with a canned drift report and with the real clean one.

## Known drift, for the first report rather than a fix now

The plan thread found two drifts the watch cannot see, because both rows install by script:
Cursor's newer docs call the binary `agent` where the preset runs `cursor-agent`, and Amp's npm
package is now `@ampcode/cli`. Changing a preset's command is app behaviour, so both wait for the
launch freeze to lift (then Amp's row can move to npm, which puts it under this watch).
