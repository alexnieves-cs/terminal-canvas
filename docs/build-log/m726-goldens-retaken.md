# M726: the panels column stops squeezing its rows, and every golden is re-taken

The unfinished-features run (2026-12-09) found 99 of the 101 visual goldens stale: verify:visual
has been hand-run since #113, and the restyles since #89 (the unslop passes M646/M647, the Strip
bay M700, the terminal strip M648) never re-baselined them. Alex delegated looking at the gallery
and merging ("handle everything for me ... auto merge and do whatever you need to", 2026-12-09).

## The fix

In chat-copilot the selected strip's sheet ("State working") painted over the next group's
"Idle" heading, and the filter row painted over the Resume card. Both were flex shrink: a strip
sets `min-height` and the filter row scrolls sideways, so neither kept its content-sized minimum,
and a full panels column squeezed them below their content. `tokens.css` now sets
`flex-shrink: 0` on the column's children, the filter row and the rail's Resume card; the list
scrolls instead. Checked with a minimal Chromium repro (the strip measured 32px squeezed, 56px
with the fix) and in the new gallery (chat-copilot, kinds, watcher, first-guide).

## The look

Gallery: shots run 48223021674 on 524dea4f (branch `shots-gallery`), 101 scenes, 0 failed. Each
scene was compared with its old golden side by side. Every difference traces to a restyle that
landed on purpose; no scene lost content, and none shows an overlap or a clipped control beyond
what the old golden had. The goldens were then written by shots run 48228375576 (`goldens=true`); a scene still inside verify:visual's tolerance kept its old file, so the table's "keep" is the verdict on the picture, not a promise that its file changed.

| Scene | What changed against the old golden | Verdict |
|---|---|---|
| `launcher` | Same launcher and verbs; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647). | keep |
| `kinds` | Every kind still present with one rest state; the panels rail is the Strip bay (M700): strips grouped Needs you / Working / Idle instead of a flat Agents list; the selected strip's sheet sits inside its strip (M726). | keep |
| `kinds-dark` | Dark theme follows the same restyle as `kinds`; terminal well still dark on dark, hierarchy kept. | keep |
| `trail` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `skills` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `chat` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `integrations` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `github` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `across` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `vault` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `watcher` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `browser` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `teammate` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `routine` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `board` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `chat-copilot` | Copilot now says images are taken (M725); the selected strip's State line no longer paints over the Idle heading (M726). | keep |
| `memory` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `supervisor` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `templates` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `runs` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `graph` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `edge-firing` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `edge-waiting` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `composer` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `tool-objects` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `approval` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `verbs` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `auto` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `subagents` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `palette` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `palette-query` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `lineup` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `header` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `flip` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `spawn-sheet` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `start-work` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `palette-dark` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `search` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `search-empty` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `inspector-detail` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `inspector-work` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `inspector-tools` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `inspector-activity` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `navigator-panels` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `navigator-workspaces` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `navigator-files` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `attention` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `overview` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `group` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `group-collapsed` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `merged` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `zoomed-out` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `zoomed-out-dark` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `compact` | Compact width: the inspector's Restart is black not teal and the bottom bar reads the same; nothing clipped that was not before. | keep |
| `workflow` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `workflow-edit` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `wide` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `reduced-motion` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `ink` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `orchestration` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `orchestration-dark` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `orchestration-working` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `orchestration-watch` | Watch lens lit the same; the neutral chrome around it is the only change. | keep |
| `file-missing` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `starter` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `account-menu` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `share-dialog` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `shared-canvas` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `share-members` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `shared-offline` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `inspector-caps` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `queue-hold` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `plan-approval` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `team-ask` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `replay` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `flowchart` | Chart and the rail's empty state unchanged; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647). | keep |
| `flowchart-dark` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `flowchart-far` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-splash` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-onboarding` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-empty` | Blank canvas card unchanged; the rail shows the one idle Shell as a strip. | keep |
| `rd-workspace` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-arrange` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-plan-palette` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-map` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-sessions` | Sessions table rows and the three Needs-you cards unchanged in content; the workspace name in the fixture reads Fernhill. | keep |
| `rd-settings-keys` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-recovery` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-night` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-transition` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-transition-rm` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-room` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-overview` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-focus` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-attention` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `rd-world-flat` | The flat room is unchanged in layout; only the shell chrome around it moved to the neutral palette. | keep |
| `ui-review` | Review empty state unchanged; workspace name in the top bar follows the fixture (Fernhill). | keep |
| `ui-lessons` | Lessons empty state unchanged; same fixture rename as ui-review. | keep |
| `ui-settings` | Settings General unchanged in rows; toggles are neutral grey instead of teal. | keep |
| `ui-topbar-1024` | Same content and layout as the golden; neutral grey surfaces and black primary buttons replace the teal tint (M646/M647), rail headings in sentence case, the Resume card grey. | keep |
| `first-guide` | The guide card and the Start an agent step unchanged; the rail's selected strip unfolds inside its own box. | keep |
