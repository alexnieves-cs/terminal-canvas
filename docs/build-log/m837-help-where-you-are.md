# M837: help where you are (FR6)

Lane FR of the user-ready run. It changes what the app shows, so it is held for the launch freeze
in draft #203.

**The check came first.** `verify:guide-help` (plain tier) was written before the code and
watched red at 0/5. `rows.2` was added after `verify:palette` caught the problem described below,
and it was watched red with the fix turned off.

## What it does

- **Help for this view:** a palette row that opens the guide page for the centre view on screen,
  at the section that explains it (`src/shared/guide-help.ts`, `VIEW_GUIDE`). Canvas goes to
  Your first task, Review to Review, Learn to Review#lessons, Command to Kits, wires and the
  Command page, Sessions to Your first task#notice-who-needs-you, and Orchestrate, a task's focus
  view and Team to Concepts. The World goes to its own page. A view with no entry gets the
  overview.
- **The guide in the palette:** every page of docs/guide is a row, "Guide: <its first heading>".
  The rows are hidden at rest and found by typing. They open through the link door that already
  exists (http(s) only, through main's browser hand-off).
- **Found by their own words:** the first version let "undo" light up "Guide: Kits, wires and the
  Command page" (a scattered subsequence of the title), which pushed the Undo query past its row
  budget (`palette.undo.1`). A row can now carry `wordsOnly`. Such a row shows only when every
  typed word starts one of its words, so "uninst" and "kits command" find their pages and "undo"
  finds none.
- **The address:** the published site, as build-site.cjs lays it out: the overview at `docs/`,
  every other page at `docs/<name>.html`. The site builds from main, so it is the guide for the
  released app.

**Not here: the bare `?` key.** The key needs a row in `src/shared/shortcuts.ts`, which is frozen
at rd-foundations, and the edit hook refuses it. The ask is Q-013 in docs/streams/requests.md. It
is one registry row plus a handler beside ⌘/'s, reusing `helpFor`. Until then, the palette row is
the door to the same page.

## Checks

- `map.1`: every member of `CenterView` (read from useShellChrome.ts) and the World maps to a file
  in docs/guide, at a heading slug that page has (the site's own slug function). A view added
  without a page turns this red.
- `titles.1`: the palette's page list is exactly docs/guide, by each file's first heading.
- `url.1`: the addresses match build-site's layout.
- `rows.1`: the help row opens the current view's page, there is one page row per file, and all
  of them are hidden at rest.
- `rows.2`: the rows match by words, never by a scattered subsequence.
- `wire.1`: the palette passes the view on screen, and the rows use the link door.
