# M762: shipped advisories and one unused dependency

First PR of the 2026-12-09 refactor audit (findings 1 and 4, the dependency half). The audit's
findings and the PR sequence (M762–M770) live in the project library, not the repo.

- **Advisories.** `npm audit --omit=dev` reported three packages that ship inside the app, all
  pulled in by `@modelcontextprotocol/sdk` (the `tc mcp` server): `cross-spawn` 7.0.0–7.1.0
  (critical, but Windows only), `hono` ≤4.13.15 and `@hono/node-server` 2.0–2.1.5 (moderate). Each
  has a fix inside the range the SDK asks for, so `npm audit fix --package-lock-only` moved them
  (hono 4.13.24, @hono/node-server 2.1.11, cross-spawn 7.1.2) with no `package.json` change.
  `npm audit --omit=dev` now reports 0. Dependabot opens grouped version updates weekly, which
  would not have reached these quickly.
- **`@react-three/postprocessing` removed.** It was in `dependencies` with no importer:
  both blooms use the raw `postprocessing` library, and `verify:world world.bloom.door.1` already
  pins that nobody imports the wrapper. Removing it also drops its `n8ao` dependency.
  `@react-three/fiber` stays at ^9.8.1, the version the wrapper's peer range once forced, because
  the scenes were judged against it. `src/renderer/CLAUDE.md`'s note says the wrapper is not
  installed now.
- **Left:** the dev-only advisories (`esbuild` ≤0.24 under vite 5, `tar`/`glob`/`minimatch` under
  electronegativity and electron-builder) need major upgrades. They are the audit's finding 11
  (the EL lock), not this PR.
