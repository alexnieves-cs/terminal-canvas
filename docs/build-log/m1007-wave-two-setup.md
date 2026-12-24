# M1007: wave two, set up for twelve lanes

Alex tried the practice room and opened the second wave on 2026-12-24. This is what twelve lanes need before they
start: a brief each (`docs/eight/lanes/Y*.md`), who owns which file, and empty parts mounted in the window.

- **Wave 1's files have new owners,** because its lanes are finished and somebody must keep each surface: the room
  is YM's, the lead YA's, the proof YR's, the frame, floor and camera YS's, the material YL's, an agent's screen YB's.
- **`one/extras.tsx` mounts a part for each lane that has something at every level.** Without it, they would
  each edit `OneZoom.tsx` on their first day.
- **Files with no owner stay that way on purpose:** the bridge contract and the settings are added to by nearly every lane, and
  one owner would be a queue. The rule is small pull requests that only add.
- `package.json` is the lead's now: twelve lanes adding dependencies would conflict in the lockfile every time.

Nothing else changes on the screen.

**Also here:** a room you stopped is no longer asked whether its rule accepts (`one/proof/record.ts`, `one-proof.ask.1`). It was asked every
minute and refused, and after five minutes that was written down as a block that Go on did not clear. ZB found and fixed it in a finished
lane's file, so it comes through the lead.
