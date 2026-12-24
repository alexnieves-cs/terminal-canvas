# YD state

Lane YD, one control for how much you see. Only this lane writes here.

**Done**
- M1220: `<Depth>`, the pinch and its hand over, the keys, what is remembered, one control for a room.
- M1221: short forms of words, runs, changes and plans, by rule, and the full view of a change.

**Next**
- M1222: the agent's screen (`ChatWork.tsx`).
- Then the room, the plan and the proof, with YM, YA, YB and YR.

**Blocked**
- Nothing.

## How to use it (for the other lanes)

```tsx
import { Depth, WordsDepth, RunDepth, ChangeDepth, readPatch, planForms } from '@renderer/one/depth'

<Depth id={`work:${itemId}`} name={title} line={whatHappened} short={<Few />} full={<All />} more="3 more findings" />
<WordsDepth id={id} name="What Ada said" text={markdown} />
<RunDepth id={id} command="npm test" output={text} state="error" />
<ChangeDepth id={id} files={readPatch(gitDiff)} />
```

- `line` says what happened, not what kind of thing it is, and is enough to decide whether to open it.
- `id` is the same for the same thing wherever it is drawn. It is the key of what is remembered.
- Leave out `short` or `full` when there is no such form. Never give the same thing twice.
- `more` says what the short form leaves out. Count it; never write "more".
- Give a part that is in two forms the same `data-at`: that is what stays under the pointer.
- Your list scrolls (`overflow-y: auto`) and the card is somewhere inside it. Do nothing else.
- `<DepthRoom id={roomId}>` goes round everything of a room. It is mounted once, in `OneZoom.tsx`.

## By hand

`node_modules/electron/dist/electron scripts/verify-one-depth.cjs` builds `out/one-depth-page/index.html`. Open it in Chrome
and pinch over a card with the trackpad. `?theme=dark`, `?big=5000`, `?lists=30`.
