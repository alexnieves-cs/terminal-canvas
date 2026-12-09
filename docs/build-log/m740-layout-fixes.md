# M740: four layout bugs a new user sees in the first minute

The first PR of the 2026-12-09 polish thread. Each bug was found by driving the browser build
(`npm run build:web`, Playwright on `out/web`) and fixed against a before/after screenshot.

## The selected strip painted over the next group's heading

The panels list (`.rail-list--panels`) is a flex column that scrolls. A strip sets its own
`min-height` (`--strip-h-sm`), which replaces the `auto` floor a flex item normally takes from its
content, so once the list was taller than the rail every strip shrank back to one line. The
selected strip's sheet (Folder, State, Hand off, Restart), an ask band and a last-line row then
painted over whatever came next: "State working" over the "Idle" heading, the bug noted in the
2026-12-09 gallery. `.rail-list--panels > * { flex-shrink: 0 }` (tokens.css).
`verify:rail strip-shrink.1`.

## Settings cut the top bar in half

`.rd-settings` started at `--titlebar-h` (38px, the traffic-light clearance) instead of under the
56px top bar. It now starts at `--shell-top-h`, which moved from `.shell` to `:root` because the
Settings host sits outside `#root`. With the whole bar showing, choosing Canvas, Sessions, Command
or Review closes Settings, so a click never changes a page nobody can see.

## Sessions outside a task looked like part of the task above

`groupRows` puts sessions with no task last, with no heading, so on the Sessions page they read as
members of the last task. The loose group now has a "No task" heading, unless it is the only group.

## A pip for a panel below the view hung under the zoom HUD

The edge-indicator layer filled the canvas, so a wants-you pip for a panel below the view put its
chip under the zoom HUD and the attention pill, unreadable and unclickable. The layer now stops
`--hud-clear` (60px) above the canvas's foot; it measures itself, so `edgeIndicator` clips against
the shorter box. `verify:panels` 58 reads the layer's own box for the size it recomputes against.

No goldens are re-taken here: `verify:visual` is hand-run and its baselines are being re-taken as a
set by another thread.
