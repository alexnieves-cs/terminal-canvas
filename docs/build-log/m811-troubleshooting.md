# M811 — Troubleshooting by exact message (GD2)

**Lane:** GD (the guide), user-ready plan. **Status:** finished 2026-12-09.

## What landed

`docs/guide/troubleshooting.md`: each heading is a sentence the app shows, quoted, with its
cause and fix, grouped by where it appears (first-run setup, Start work, the Environment report,
a terminal that ended, after a crash). A person can search the page for the words on screen.

## Sources

`shared/onboarding.ts` (the doctor's sentences, Start work's refusals, the tmux line),
`shared/env-report.ts` (the three probe outcomes), `shared/exit-explain.ts` (exit statuses and
the session host line), `shared/persistence.ts` (the reopen notice), `main/index.ts` (the
error box before the first window) and `shared/agent-backends.ts` (`noCli`).

## Owed

GD7's truth check should pin these sentences so a reworded message turns a check red.
