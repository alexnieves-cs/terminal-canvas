# M748: A running agent off camera no longer reads "not started"

A terminal whose process exists but which this window has not attached to yet (a session that
outlived the last quit, off camera, reattaches only when tiering makes it live) has no status in
the renderer beyond the registry's birth status. `panelState` read that as "not started", even
while main was reporting the agent's state for it. So the rail listed an agent under Idle as "not
started" while the bell, the attention pill and the canvas edge pip said the same agent needed
you. The live demo showed it on its first screen: "3 agents need you" above a rail with one.

`panelState` now takes main's agent word for an unattached terminal: `needs you`, `working`,
`idle`, and `exited` when main saw the process end. With no word from main it is still "not
started", and `asleep` (a restored panel with no process) still outranks everything. The rail, the
cards, the minimap and the Sessions page read the same function, so they agree again.
`unattached.1` (verify:rail).
