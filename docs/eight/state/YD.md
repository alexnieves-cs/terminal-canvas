# YD state

Lane YD, one control for how much you see. Only this lane writes here.

**Done**
- M1220: `<Depth>`, the pinch and its hand over, the keys, what is remembered, one control for a room.
- M1221: short forms of words, runs, changes and plans, by rule, and the full view of a change.
- M1222: they are in an agent's own screen.
- M1223: they are in what a room's agents say to each other, and four short forms that could mislead do not.

**Next**
- Asked for, with their owners: `<DepthRoom>` in `OneZoom.tsx` (YS) and the control for everything in `extras.tsx` (the lead). Until both are in, what is open is forgotten when you leave.
- The plan is YA's to put in, in its next pull request. The proof is YR's.

**Blocked**
- Nothing.

## How to use it (for the other lanes)

```tsx
import { Depth, WordsDepth, RunDepth, ChangeDepth, PlanDepth, readPatch } from '@renderer/one/depth'

<Depth id={`work:${itemId}`} name={title} line={whatHappened} short={<Few />} full={<All />} more="3 more findings" />
<WordsDepth id={id} name="What Ada said" text={markdown} />
<RunDepth id={id} command="npm test" output={text} state="error" />
<ChangeDepth id={id} files={readPatch(gitDiff)} />
<PlanDepth id={id} steps={[{ id, title, says: 'Bram is trying to break it', is: 'under way' }]} />
```

- `line` says what happened, not what kind of thing it is, and is enough to decide whether to open it.
- `id` is the same for the same thing wherever it is drawn. It is the key of what is remembered.
- Leave out `short` or `full` when there is no such form. Never give the same thing twice.
- `more` says what the short form leaves out. Count it; never write "more".
- Give a part that is in two forms the same `data-at`: that is what stays under the pointer.
- Your list scrolls (`overflow-y: auto`) and the card is somewhere inside it. Do nothing else.
- `title={false}` for words, whose first sentence is in the other forms too. Otherwise the line stays on top as a title.
- `start` is how deep it is until somebody says otherwise: `'line'`, `'short'` or `'full'`.
- `WordsDepth`: `live` while it is still being written, `after` for something said under every form.
- `RunDepth`: `state` is `'running'`, `'done'`, `'error'`, `'no result'` or `'waits'` (for the person's yes). `ChangeDepth`: `problem` when it was not made.
- `PlanDepth`: `is` is `'done'`, `'waiting'` (for the person), `'under way'`, `'to come'` or `'dropped'`.
- `<DepthRoom id={roomId}>` goes round each of a room's layers. Until it is in `OneZoom.tsx`, put your own round your part, or
  what is open is remembered only while your cards are on the page.
- `setEverything(roomId, 'short')` sets a whole room. The default export is the control that does it.

## By hand

`node_modules/electron/dist/electron scripts/verify-one-depth.cjs` builds `out/one-depth-page/index.html`. Open it in Chrome
and pinch over a card with the trackpad. `?theme=dark`, `?big=5000`, `?lists=30`.
With a mouse on a Mac: hold ctrl and turn the wheel one click. It should go one whole form.
