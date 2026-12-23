# ZM: Build the material (M1040–M1049)

The parts every new surface is made of, in `src/renderer/eight/`. The reference is
[the prototype](../prototype/). Match it, then make it better.

**First pull request: the switch** `labs.oneZoom` (off by default, with its Settings row) and the token
file. Other lanes wait on that.

**Done when** each of these is a reusable part, in light and dark, with Reduce Motion:
- **Tokens:** color, type, radius, spacing, motion. Scoped under one root attribute, so the old app cannot
  change by a pixel.
- **Type:** Google Sans Flex and Google Sans Code, bundled in the app with their license files. The app
  loads nothing from the network. Read the license before you add the files.
- **The canvas ground:** dots and drifting color driven by a list of `{x, y, state, weight}`. It must stay
  cheap with 30 screens above it, and it stops drawing when nothing moves or the window is hidden.
- **Agent shape:** letter, lobed form, state ring, progress, and a place to stand for "handing over".
- **Lead orb, prompt bar, buttons, chips, card, sheet, the brought-to-you card.** The prompt bar grows with its
  text, takes a paste and a dropped file, and works fully from the keyboard.
- A gallery page in `npm run dev:web` showing every part in every state, and shot scenes for it.
- A fresh critic compares the gallery with the prototype, and its list is worked through.

**Watch for**
- State color comes from the state the app already derives (`panel-state.ts`, `state-palette.ts`). Add a
  mapping, not a second set of states.
- Text contrast meets WCAG AA on top of the moving color, at its worst moment.
- The content security policy is `default-src 'self'`. No new graphics library; the app has three.js if
  you need WebGL, behind the door in `src/renderer/CLAUDE.md`.
- The prototype was only ever drawn in software. Measure frame time here on the Mac runner.
