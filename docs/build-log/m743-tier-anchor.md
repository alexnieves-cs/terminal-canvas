# M743: Plan and Map from the HUD zoom about the work, not the HUD

A tier flight keeps the world point under its anchor fixed: the cursor, else the selection's
centre, else the canvas centre (`tierAnchor`, M444). The cursor was tracked anywhere inside the
canvas host, and the zoom HUD sits inside it, so pressing Plan or Map in the HUD anchored the
flight at the HUD button in the bottom corner and swept every panel into that corner (at Map, all
of it under the HUD and the attention pill).

`useViewport`'s pointer tracker now treats a pointer over any `[data-screen-control]` element (the
HUD, the minimap, the command pill and the other screen chrome that already carries the marker) as
no canvas point, so a HUD press anchors on the selection or the centre. The keyboard chords still
anchor on a cursor resting over the canvas. `rd-l-c.flight.3`.
