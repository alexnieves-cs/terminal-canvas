# ZM state

Lane ZM, the material. Only this lane writes here.

**Done**
- M1040: the switch, tokens, palette and faces.

**Next**
- The ground (dots and drifting color), the agent shape, the lead orb.
- The prompt bar, buttons, chips, card, sheet, brought-to-you card.
- The gallery page, shot scenes, a fresh critic against the prototype, frame time on the Mac runner.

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
