# M1041: the ground, the agents and the lead

Three moving parts of [lane ZM](../eight/lanes/ZM.md), in `src/renderer/eight/`. Nothing in the app shows them yet.

**The ground.** `<Ground lights>` takes `{ id, x, y, state, weight, radius }` in world coordinates and a
camera through its handle, so a pan never renders React. It is the prototype's shader in two passes: the
color at an eighth of the size, then the dots at full size. The drift is so slow that 24 frames a second
look the same as 60. With no light, or Reduce Motion, or a hidden window, it draws nothing at all, and
`eight.ground.1`, `.3` and `.4` count frames to prove it. With no WebGL it is dotted paper in CSS.

The dots are two grids an octave apart that fade into each other, so a zoom never makes them pop.

**The agent.** A form, a hue and a letter, always the same for the same id. The ring says the state and
the shape never does. Building fills a solid arc and checking fills a dotted one; needing you, finished and
failed close the ring and add a sign, so no state is told by color alone (`eight.agent.3`). `progress={null}`
means nobody recorded an amount, and is drawn as moving dashes and not as a made-up arc. `away` leaves an
outline: the place an agent keeps while it carries work to somebody.

**The lead.** `<LeadOrb energy awake>`. All orbs share one GL context and copy from it, because the browser
allows about sixteen and every live terminal wants one (`eight.gl.1`).

**Changed from the prototype.** Several hues are deeper, because a white letter was under 3 to 1 on them.
The light on an agent stays at the upper left while its outline turns; in the prototype it turned with it.

**Two files called ground.** `Ground.tsx` beside `ground.ts` built on Linux and failed on a Mac, whose disk
calls them one name. The painter is `ground-painter.ts`, and `eight.case.1` keeps it so.
