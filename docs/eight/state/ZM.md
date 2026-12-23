# ZM state

Lane ZM, the material. Only this lane writes here.

**Done**
- M1040: the switch, tokens, palette and faces.
- M1041: the ground, the agent shape, the lead orb.
- M1042: prompt bar, buttons, chips, choice, card, sheet, brought-to-you card, headline, lead line; the CSS rules.
- M1043: the gallery, shot scenes, `verify:eight:gallery`.

**Next**
- Nothing.

**Blocked**
- Nothing.

## How to use it (for the other lanes)

```tsx
import { useLab } from '@renderer/labs/useLabs'
const Surface = lazy(() => import('./Surface'))   // Surface imports from '@renderer/eight'
{useLab('oneZoom') && <div data-eight><Surface /></div>}
```

- CSS goes beside your component, every rule under `[data-eight]`, every value a `--z-` token.
- `markOf(tone, job)` says which mark an agent paints in. Text uses `--z-<mark>-ink`, never `--z-<mark>`.
- On the bare ground only `--z-ink` and `--z-ink-2` are readable. Everything else needs a paper.
- See every part with `npm run dev:web`, then `/eight/`. `src/web/eight/gallery.tsx` is also the example code.
- A color, size or token of your own goes in `tokens.css` first (ask ZM), or `eight.css.*` goes red.
- `<Ground>` once per window, under everything. Give each light an `id` so it glides, and call `setCamera`
  from the camera's own frame. On the floor put a light at its room's edge, not under the paper.
- `<PromptBar pasteboard={appPasteboard()}>`, with the pasteboard made once and outside render. Text paste
  needs `serveDraftEdit` mounted, as the canvas has it today.
- Give `<AgentShape>` its `size`. Under 40px it moves one layer, which is what keeps thirty of them fast.
- `progress={null}` when no amount was recorded. Never make one up.
