# M861: an upgrade test (RL2)

Part of the user-ready run ([RUN.md](../user-ready/RUN.md), lane RL). The plan's test: saved data
from 6.0 through 6.4 loads in the current build with nothing lost, from fixtures cut from the
release tags, in the plain tier.

## What changed

- **`scripts/upgrade-fixtures.cjs`** cuts one fixture per `v6.*` tag. It extracts that tag's
  `src/shared` with `git archive`, bundles the release's own `parseLayout`, `serialiseLayout` and
  `SETTINGS`, and has it save a rich layout (`scripts/fixtures/upgrade/rich-layout.cjs`): two
  workspaces, every panel kind, groups, bookmarks, links, presets, prompts, a template, a teammate,
  a routine, the shelf, review baselines, sessions, worktrees, recent folders, and a non-default
  value for every setting that release had. Whatever a release did not know (6.0 to 6.2 never had
  `kit` or `agents` panels) is dropped by that release's code, so each fixture is what it really
  wrote. Run it by hand after tagging a release, and commit the new file.
- **`verify:upgrade`** (plain node, no git needed, so it runs in shallow CI clones) loads each fixture
  with the current code and checks, per release: no warning, nothing in the old file lost or
  changed (path by path, records keyed by id), every changed setting read back, and a second save
  that writes the same bytes.
- **Retired settings are named.** The first run was red on exactly four settings: `labs.jira` and
  `labs.sheets` (M683, M684), `labs.relay` (M685) and `labs.decks` (M724). Each was removed on
  purpose with its feature, so they are listed with their milestone and skipped; any other
  disappearance is red.

"6.4" is the current build: 6.4.0 is not tagged yet. When it is, `node scripts/upgrade-fixtures.cjs
--tags=v6.4.0` adds its fixture.

## Testing

Watched failing first (the four retired settings across five fixtures, 15 red checks), then 25/25
green with the retired list. Every fixture parses with the current code with no other warning.
