# src/renderer/canvas — the layering rule

The canvas is layered so the math is testable without a browser, and a layer may only import
downward: `viewport.ts` / `canvas-input.ts` / `lod.ts` (pure, plain node) → `camera.ts` (the store) → `useViewport.ts`
(where gestures and the camera meet) → `Canvas.tsx` (clipping host,
one transformed world layer, the registry, tier assignment, the one Cmd+C/Cmd+V subscription).
`palette/` and `groups/` follow the same shape. The hooks split out of `Canvas.tsx` each
replace a CONTIGUOUS run of hook calls at exactly their old position — several refs are
created above a block and assigned below it, so re-ordering a call makes a ref read null for
the life of an effect, silently. Each takes one `Deps` object, destructures on entry, and
names the DESTRUCTURED members in dependency arrays — never `deps`, which the caller rebuilds
every render.

A ref a hook must be handed above the line that fills it is created in `useLateRefs.ts` and filled
where it always was; other late refs live in the hook that owns them. A check that wants `Canvas.tsx`
as text calls `scripts/lib/canvas-source.cjs`, which puts the lifted hooks back in place.

**The camera is a store outside React (M1021).** `camera.ts` holds it and documents how to fly, interrupt
and subscribe; `camera-paint.ts` is the only writer of the world's transform. React reads it through
`useCamera(camera, selector)`, which renders when the ANSWER changes: a selector that returns the viewport
belongs in a leaf (`CameraView`), never in `Canvas`, where it would render the canvas on every frame of a
pan. A panel's element is reused until something it reads changes (`createPanelNodes`), so a hook's
result that goes into `PanelNodeContext` must keep its identity while nothing in it changed.
