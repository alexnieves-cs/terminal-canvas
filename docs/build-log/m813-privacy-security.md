# M813 — Privacy and security page (GD8)

**Lane:** GD (the guide), user-ready plan. **Status:** finished 2026-12-09.

## What landed

`docs/guide/privacy.md`: what an agent can reach (everything you can; a worktree is not a
sandbox), what the app adds (permission requests, the plan-mode default, refusing the home
folder, inert imports), what is stored where, how sign-in is detected without reading a secret,
what leaves the Mac (the CLI's own traffic, the opt-in update check, crash reports that are off
and whose maintainer address does not exist yet), the scrubber and the PNG exception, MCP
writes, and why the build is unsigned. The FAQ's safety answers stay short and this is their
long home.

## Sources

`docs/guide/faq.md`, `docs/reliability.md`, `main/sign-in-evidence.ts`, `docs/guide/mcp.md` and
the product rules in `CLAUDE.md`.
