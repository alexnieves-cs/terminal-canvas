# YD state

Lane YD, one control for how much you see. Only this lane writes here.

**Done**
- M1220: `<Depth>`, the pinch and its hand over, the keys, what is remembered, one control for a room.
- M1221: short forms of words, runs, changes and plans, by rule, and the full view of a change.
- M1222: they are in an agent's own screen.

**Paused by Alex on 2026-12-24. Pick up here when Alex says to resume.**
1. Pull request 343 (M1220 to M1222) is open and not merged. `line` is green, `verify` is red for two reasons, neither fixed yet:
   - `verify:rail` `state.2`: `one/depth/forms.ts` and `kinds.tsx` spell the state word `'needs you'`. Give that value of
     `PlanStep['is']` another name (`'waiting'`), also in `kinds.css`, `scripts/one-depth-page.tsx`, the forms suite and below.
   - `verify:meta` `affected.1`: `scripts/affected.cjs` cannot see what `verify-one-depth-forms.cjs` reads. Name the two files
     as `'src/renderer/one/depth/forms.ts'` and `'src/renderer/one/depth/change.ts'` in it.
2. In the same commit: a command with no result says "Nothing came back yet"; drop the "yet", in the forms suite too.
3. Both reviewers must look at that commit again (the `line` rule), then put it in the pull request's two review lines. Merge when
   `verify` and `line` are green.
4. Then send YS the edit: in `OneZoom.tsx`, `part={(p, shown) => ...}` returns its part inside
   `<DepthRoom id={p.level === 'floor' ? '' : p.roomId}>`. Thirty lists writing cost about 3.5 ms of layout a frame, 5.5 with a card moving.
5. Ask the lead for `<DepthPart {...props} />` in `extras.tsx`. Tell YR, YA, YM and YB how to use it (below).
6. Ask YB to pass the panel id to `MomentView` in `FullScreen.tsx`, and put it in the key: two agents that use one step number
   share a depth until then.

**Next**
- Asked for: `<DepthRoom>` in `OneZoom.tsx` (YS), and the control for everything in `extras.tsx` (the lead).
- Then the room, the plan and the proof, with YM, YA, YB and YR.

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
- `RunDepth`: `state` is `'running'`, `'done'`, `'error'` or `'no result'`. `ChangeDepth`: `problem` when it was not made.
- `PlanDepth`: `is` is `'done'`, `'needs you'`, `'under way'`, `'to come'` or `'dropped'`.
- `<DepthRoom id={roomId}>` goes round each of a room's layers. Until it is in `OneZoom.tsx`, put your own round your part, or
  what is open is remembered only while your cards are on the page.
- `setEverything(roomId, 'short')` sets a whole room. The default export is the control that does it.

## By hand

`node_modules/electron/dist/electron scripts/verify-one-depth.cjs` builds `out/one-depth-page/index.html`. Open it in Chrome
and pinch over a card with the trackpad. `?theme=dark`, `?big=5000`, `?lists=30`.
With a mouse on a Mac: hold ctrl and turn the wheel one click. It should go one whole form.
