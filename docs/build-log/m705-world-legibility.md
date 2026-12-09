# M705: the World, easier to read

Asked for by Alex on 2026-12-08 ("propose next steps for the 3D view", then "yes do those" to
Tier 1 of the plan). One PR, scoped to the World.

## What a first look at the goldens showed

`rd-world-room`, `rd-world-overview` and `rd-world-focus` before this run:

1. Name pills and ask chips piled on each other from the Plan and Map tiers.
2. The robots were a few pixels tall: the opening shot framed the slab, not the robots.
3. Task signs were grey letters with a pale halo, drawn for the day studio's pale floor; on the
   night room's dark terraces (M448) they read at about 2:1.
4. Amber ask text on the frosted chip read at about 1.4:1 in the dark room.
5. The close-up sheet covered the robot it was about, and the camera panel showed through it.
6. A keyboard could not move from one robot to the next.

## What changed

| Piece | Where | Check |
|---|---|---|
| Pills fold to their dot when they would land on one already standing. Rank: pick, waiting, stopped, rest; nearer first inside a rank; the picked card takes room too; 8px hysteresis. | `world-declutter.ts` (pure), `TagDeclutter` in `WorldCard.tsx`, CSS `[data-crowded]` | `world.declutter.1`, `.2` |
| Opening and Fit framed on the robots, by the perspective closed form, never farther than the slab framing nor nearer than 14 units. Fit aims at the robots' middle. The camera panel's Fit asks the rig instead of pushing a plan-view pose. | `frameDistance`, `framedPose` in `world-set.ts`; `WorldView`, `WorldCameraPanel` | `world.frame.1`, `world.rig.1` (re-pinned) |
| A glide while the close-up is open lands its look point beside the sheet (left sheet 412px; a shell card stands right). | `besideSheet` | `world.focus.side.1` |
| Everything that looks for a robot asks `standsAt` (home, else seat). Since M448 nobody walks to the table, but focus, the minimap, ⌘J's flight and the file tiles still used `goalOf`, so focusing a WAITING robot aimed at an empty seat. This is why `rd-world-focus` had its robot at the right edge. | `world-scene.ts` | `world.stands.1` |
| `]` and `[` step the pick through the room, wrapping; a polite live region says name, state and place in the list. | `stepPick`, `pickAnnouncement` in `world-select.ts`; `WorldChrome`; two rows in `shortcuts.ts` | `world.keys.1`, `guide.keys.1` |
| The camera panel opens folded to one row with the tier word, and hides while the close-up is open. | `WorldCameraPanel`, CSS | `world.camera.fold.1` |
| Ask chips and card leads: ink on the solid pill colour, the tone as a 3px edge bar. | CSS | `world.chip.1` |
| Task signs on a near-white plate in ink, and a sprite that grows to hold 22px on screen (at most 3x). | `paintSign`, `Sign` in `WorldStructure.tsx` | `world.critic.label.1` (rule changed on purpose) |
| A World page in the user guide, published with the site. | `docs/guide/world.md`, `build-site.cjs` | `demo.docs.1` |

## How it was looked at

The cloud container cannot build node-pty, so the Electron tier and the shot harness do not run
here. The browser demo (`npm run build:web`) is the same renderer over a fake bridge, and the
World runs in it under headless Chromium with SwiftShader. Every change above was looked at
there, and the picked robot's tag was measured landing at the middle of the area the sheet
leaves (x 1102 of 772–1440) for four picks in a row, waiting and not. The shots workflow on
the Mac runner paints the real scenes for the before/after gallery.

## Owed

- Goldens for the `rd-world-*` scenes, re-taken on the Mac runner only after Alex has looked.
- The Electron tier on CI.

## Follow-up: the opening move re-frames as it runs

The first Mac shots of `rd-world-room` landed with a front-row robot below the frame, though the
same room in the browser build framed every robot. The opening pose was computed once at mount;
it is now re-taken from the live stations on every frame of the opening move (`world.frame.2`),
so the camera lands on the room as it is when the move ends, with no second move after it.

## Goldens

Re-taken on the macOS runner (shots.yml goldens run 48198340855) for the eight `rd-world-*`
scenes after Alex looked at the before/after gallery and approved (2026-12-09). Critic's line per
scene: room and overview, no stacked pills, readable asks, robots larger; focus, the picked robot
beside the sheet; attention, the shell console card still lands; night and transitions, the same
room through the move; flat, unchanged room with the new chip style. The bottom ~190px of every
CI capture is outside the shot (1440x679 of an 865-tall layout), so a front-row robot sitting
there is the harness, not the framing.
