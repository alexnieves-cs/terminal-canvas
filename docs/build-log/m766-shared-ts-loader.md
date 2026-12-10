# M766: one TS loader for the plain-node suites

Refactor audit finding 6.

The audit counted about 95 scripts that call esbuild's `buildSync`. Read closely, most of them
build in their own way (one bundle of many entries, a stdin entry, an iife for a kit), and only
nine carried the same nine-line `load(entry, name)`: bundle one `src` entry to
`out/verify/<suite>-<name>.cjs`, require it, and answer `{ mod }` or `{ error }` so each check
still reports when its module fails to load. Those nine (`borrow`, `cloud`, `demo`, `film`, `fork`,
`host`, `learn`, `tournament`, `vm`) now call `scripts/lib/load-ts.cjs`'s `createLoader(prefix)`.

- **Aliases stay per suite.** CLAUDE.md's rule is that whether a bundle needs `@renderer` is
  settled by deleting it and building, not by reading imports, so the loader takes the alias set
  as an option and defaults to the pair eight of the nine used. `verify:host` passes `@shared`
  only and its `.css` loader, exactly as before.
- **`check()` stays in each suite.** The nine copies differ (what they stringify, how they cut the
  detail), so merging them would change what each suite prints.
- All nine suites pass with the same counts as before, and `npm run affected` still maps their
  `src` entries (it reads the `load('src/...')` calls, which are unchanged).
