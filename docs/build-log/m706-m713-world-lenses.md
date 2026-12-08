# M706–M713: the World, seen six ways

Asked for by Alex on 2026-12-08: "i want the 3D world part of it to be truly something
spectacular to look at …", then, on the proposal (`/mnt/project-files/2026-12-08-3d-world-vision/`),
"amazing, implement all of them". Alex's answers to the proposal's open questions, read from that
reply: P0 then P1 first; sound allowed but off by default; TV mode inside the main window; a
read-only repo-shape channel is fine. Built on M705 (the legibility pass).

## What changed

| Milestone | Piece | Where | Checks |
|---|---|---|---|
| M706 | Five lenses over ONE token set. A lens is only a new `aTo`; the flight is one uniform on the GPU (`MORPH_VERTEX`), so a hundred tokens morph for one draw per kind. The ripple starts at the middle and reaches the edge 300 ms later; every token lands by 900 ms. Reduced motion: a jump and a 120 ms fade. | `world-lens.ts` (pure, the store), `world-lens-layout.ts` (pure), `WorldLenses.tsx`, `world-shaders.ts` | `wl.lens.1`, `wl.morph.*`, `wl.store.1`, `wl.pose.1` |
| M706 | The bar under 2D / World, a radio group; `L` and `Shift+L`; the lens's question said politely; "Show as a list" opens the twin, the same facts in rows. | `WorldLensBar.tsx`, `shortcuts.ts` | `wl.keys.1`, `guide.keys.1` |
| M706 | The idle governor: a room with no event, touch, morph or replay for 5 s draws at 15 fps on `demand`; a hidden window draws nothing. The quality governor skips idle frames: a slow-on-purpose frame read as a slow GPU would step the tier down for the session. | `world-idle.ts`, `IdleGovernor` + `QualityGovernor` in `WorldView.tsx` | `wl.idle.1`, `.2` |
| M707 | The Studio's moments: beacon, hologram atlas, drones, test ring, motes, sparks, arrival column, handoff packet, backpack, fuel ring. | `world-moments.ts` (pure), `WorldMoments.tsx` | `wl.moments.*`, `wl.dispose.1` |
| M708 | Web: force layout (seeded, warm-started, O(n²) under the 300-token budget), flow lines, task shells, conflict rings. | `webLayout`, `webEdges`, `webScenery` | `wl.web.*` |
| M709 | City: squarified districts, buildings by change, footprints, drone routes, storms; `git:shape` (ls-files + diff --numstat HEAD, cached per HEAD for 5 s, capped at 20k files, never contents). The demo's fake bridge answers a made-up repository. | `cityLayout`, `squarify`, `shared/repo-shape.ts`, `main/repo-shape.ts`, `WorldActions.repoShape` | `wl.city.*`, `wl.shape.1`, `meta 14` |
| M710 | River (lanes, glyphs bucketed per 10 s, gates for waits) and Hall (crystals, plinths, newest at the front). | `riverLayout`, `riverGlyphs`, `riverGates`, `hallLayout`, `crystalOf` | `wl.river.*`, `wl.hall.1` |
| M711 | Director: beats, a held shot, cuts through `CameraApi.focus`, the lower third; TV; Replay hour. | `world-director.ts` (pure), `WorldDirectorBar.tsx` | `wl.director.*` |
| M712 | Sky, arena, terrariums, dock, teammate halos; four read-only polls (tournament, Tonight, VM lanes, cloud lanes) published as `ctx.stage`. | `world-sets.ts` (pure), `WorldSets.tsx`, `useWorldContextPublisher.ts` | `wl.sets.*` |
| M713 | Sound off by default, WebAudio sines, capped gain. | `world-sound.ts` | `wl.sound.1` |

`world.door.1` and `orch-zoom.3` list the three new scene files (`WorldMoments`, `WorldLenses`,
`WorldSets`); every other new file is pure or DOM and imports no three.js (`wl.door.1`).

## Decisions worth keeping

- **No video export of the night.** The proposal had a "3D night film". Recording the WebGL canvas
  would be a second binary export with no gate, and CLAUDE.md says the canvas PNG's exemption does
  not generalise. So the night is a REPLAY inside the room (Replay hour, 60×), and the existing
  scrubbed 2D night film stays the one export.
- **Labels are DOM, not drei `<Html>`.** One span pool, placed by projection each frame. An `<Html>`
  per label would be a React root per label per refresh.
- **A state colour is a tone.** `wl.tone.1` caught the hologram cyan and the dock's glow sitting
  exactly on two state-palette values; both moved off them.
- **Tokens are lamps.** The darkest robot tints (`#2a2e37`, `#1e222a`) read as holes on the night
  floor as spheres, so a lens lifts every tint to at least 62% lightness. The robots keep theirs.
- **The arena's entrants are agents.** A tournament entrant's `panelId` is the agent id, so the
  podium over the table tethers to the robot racing.

## The WebGPU trial (M713)

three r186 ships `WebGPURenderer`, but the room cannot move to it as it stands: every custom
material here is a `ShaderMaterial` in GLSL (holograms, morph, flow, sky), and the bloom is the
raw `postprocessing` library, which is WebGL-only. Porting means rewriting those shaders in TSL
and the bloom as a TSL pass, then measuring on the Mac runner. Not done here; recorded as the next
step if the frame budget ever needs it.

## What this cannot see

The look of each lens. It was judged in the browser demo (`npm run build:web`, SwiftShader in
Playwright): screenshots of each lens are in the thread's gallery. No golden is written for the new
lenses until Alex has looked.
