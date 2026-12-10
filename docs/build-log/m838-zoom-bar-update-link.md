# M838 · The zoom bar's update link is gone (Q-012)

**Lane:** FR wrote it, the lead landed it (CanvasHud.tsx is lane E's and the
`.canvas-hud__notice` rule sits outside every fence, so the edit hook refused them to FR).

## What changed

M883 made one update notice, `session/UpdateNotice.tsx`, and passed `updateNewer={null}` to
the zoom bar so its own link (M123) stopped drawing. The prop stayed, so the link was dead
code one caller away from coming back as a second update line.

- `src/renderer/canvas/CanvasHud.tsx`: the `updateNewer` prop, its destructure and the
  `canvas-hud__notice` span are removed. A one-line comment says where the notice lives now.
- `src/renderer/canvas/HostOverlays.tsx`: the `updateNewer={null}` pass-through is removed.
- `src/renderer/styles.css`: the `.canvas-hud__notice` rule is removed. Nothing else used it.

## Checks

- `verify:onboarding` `hud.update.1`: no `updateNewer` in CanvasHud or HostOverlays, no
  `canvas-hud__notice` or `data-hud-update` in CanvasHud, no `.canvas-hud__notice` rule.
  Watched red first (all four clauses) against dev, then green.
- `update.notice.3` no longer asks for the `updateNewer={null}` pass-through; the rest of it
  (one notice in the overlays, none in the launcher, the action through main's link door) is
  unchanged.
