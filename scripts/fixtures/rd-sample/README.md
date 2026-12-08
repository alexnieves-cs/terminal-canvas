# rd-sample fixture

The demo workspace from the redesign mockups. Its names (Fernhill,
recipe-export, FH-412) are made up, live here and only here, and are not
product copy.

`workspace.json` is the cast: five tasks, the panels on them, and the state
each one is in. `world-sim.ts` turns the agents' `world` field into the
`AgentEvent` stream the World scenes read. `load.cjs` turns the cast into
a layout. `TC_FIXTURE=rd-sample` is the one switch, shared by `npm run dev`
and `scripts/shot.cjs`. Dev points userData at a throwaway directory first,
so the person's layout is not the file that changes.

The frame matches the World room (mockups 11 and 14): 3 waiting, 1 failed,
4 working. Claude on the photo upload task needs you, and the failure is
Codex on recipe search, so the feed and the canvas are one moment.
