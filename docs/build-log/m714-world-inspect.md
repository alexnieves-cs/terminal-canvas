# M714: inspect, find and read the World's lenses

Asked for by Alex on 2026-12-09: "make the 3d world look and feel more insanely detailed and
sophisticated and complex but ensure it has great utility". Built on M706–M713
([log](m706-m713-world-lenses.md)), in the same PR.

The reading taken: every new detail had to answer a question a person brings to the room, or
make one easier to answer. Detail that only decorates was left out.

## What changed

| Piece | Why it is useful | Where | Checks |
|---|---|---|---|
| **Pick.** Clicking a token in any lens selects it. A press that moved is a camera drag and never selects. The test runs in screen space, because the tokens are placed by the vertex shader (their instance matrices are identity), so a three.js raycast would hit nothing. | "What is that?" now has an answer for every token, not just the dozen that have labels. | `pickNearest` in `world-lens-inspect.ts`; pointer listeners and `tokens()` in `WorldLenses.tsx` | `wl.inspect.4`, `.9` |
| **Related lighting.** A picked agent lights the files it touched, what it finished and who it handed off to. A picked file lights the agents that touched it, and a finished task lights its members and their files. Everything else dims to 22% with its alpha at 35%, and the pick itself breathes and gets a white rim. The pick stays selected across lenses. | One question gets answered by the whole picture. For example: pick a file in the City, switch to the Web, and its agents are still lit. | `related`, `litKeys`, `litLevel`; the `aState` attribute and `MORPH_FRAGMENT` | `wl.inspect.1`, `.2`, `.8` |
| **Inspector card.** For an agent: its state word (the badge's), task, last action, files written or only read, files shared with others, model, context, spend against its cap, branch, and its most-written files as links. For a file: lines changed, writes and reads, the last writer, and each agent as a link. For a finished task: when it finished, the work, and its members. Agents also get **Show in the Studio**, which flies back and opens the close-up, and **Open**, which goes to the panel when one exists. Escape lets go of the pick without leaving the room. | It is a door onward, not just a label. The links walk the graph: agent → file → the other agent on it. | `inspect` (pure), `WorldLensInspector.tsx` (DOM) | `wl.inspect.5`, `.9` |
| **Find.** A field in the lens bar matches agent names, file paths and task titles. Everything else dims, the matches are named, and the bar says how many it found. | "Where is `auth`?" without hunting through the picture. | `findMatches`; `WorldLensBar.tsx` | `wl.inspect.2` |
| **A key for each lens.** It says what each mark means: height, lit windows, threads, gates. | The encodings were only in the build log. Now they are on screen. | `lensLegend` | `wl.inspect.6` |
| **Windows lit by heat.** A building's facade is a grid of windows, sized to the building. Each window is lit with a probability equal to how recently the file was written, and the heat halves every 10 minutes. Roofs are lighter slabs with a rim. | The City now shows where the work is happening now, not only where it happened this hour. | `heatOf`; `KIND == 1` in `MORPH_FRAGMENT` | `wl.inspect.3`, `.8` |
| **The dormant city.** Every file nobody touched this hour is a low block. Its height is the log of the lines it changed earlier, and its shade varies with its path. District labels count their touched files and changed lines. | It shows the shape of the repository around the work, and how much of each folder is in play. | `dormantHeight`, `districtLabel`; `cityScenery` | `wl.inspect.6`, `.7` |
| **The City frames the work.** It frames the busy blocks and the drones over them, not the whole repository. A real repository runs past what the room's camera can pull back to see. A pick that is out of frame (from a link or a find) is brought into view once, and never again on a refresh. | The first frame of the City is the part that matters. | `activeFrame`; the switch in `WorldLenses.tsx` | `wl.inspect.7`, `.9` |
| **Glints and glow.** Crystals get a hard facet highlight that walks around with the light. An agent's core pulses with how recently it acted. | Activity reads at a glance, even on tokens far from the camera. | `MORPH_FRAGMENT` | `wl.inspect.8` |
| **The lens floor.** A quiet grid with a major line every five units, fading out radially. Its alpha tops out at 0.16, so it stays a ruler and never becomes the subject. | Distances between districts and lanes read as measured space. | `GRID_VERTEX`, `GRID_FRAGMENT` | `wl.inspect.8` |
| River: the time ticks moved to the right bank (the left bank sat under the lens bar), and the agents are smaller. | The tick labels can be read. | `riverScenery`, `riverLayout` | — |

The new pure module `world-lens-inspect.ts` and the DOM card `WorldLensInspector.tsx` import no
three.js (`wl.door.1`). Neither spells a state colour or a state word: the card's word is
`cardBadge` → `agentWord`, and its colour comes from `[data-tone]` (`wl.tone.1`, `state.2`).

## Checked

- `verify:world-lens` (now 47 checks), `verify:world`, `verify:rail`, `verify:styles`,
  `verify:orchestration`, `verify:meta` and `verify:demo` are green locally. Typecheck passes.
- The browser demo was checked with Playwright on SwiftShader. Picking in the Web, the card,
  following a link in the City, a find for "src" (4 found, named and lit), and Escape keeping the
  room open were all confirmed by looking at the screenshots.
  Gallery: `/mnt/project-files/2026-12-08-3d-world-vision/gallery-m714/`.
- The first look found three bugs, all fixed before the commit. Escape with a pick left the whole
  room. The card covered the canvas map in the top-right corner. The City opened on empty
  dormant blocks with the work off-screen.

## Goldens re-taken (run 48222281947, macOS runner)

Alex asked for this thread to handle everything, including the merge (2026-12-09). The first run
(48218875624) was looked at and thrown away: it showed the Studio drawing a second, wider amber
column over each waiting robot's own beacon, and the bars poking out past the close-up sheet.
Both were fixed in `fix(m707)` before the second run. What each re-taken scene shows now:

- `rd-world-room`, `rd-world-night`, `rd-world-transition`, `rd-world-transition-rm`: the same
  room, plus the lens and Director bars under 2D | World, and one thin beacon per waiting robot.
- `rd-world-overview`: the same overview, with the bars.
- `rd-world-attention`: the attention close-up, with the bars folded under it.
- `rd-world-focus` and `rd-world-flat` were not re-taken, because they did not change.
