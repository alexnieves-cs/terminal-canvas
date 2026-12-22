# Kits: new panels without a core build

A kit is a folder that adds one kind of panel to the canvas. Its panel draws in a sandboxed frame, takes values from wires on its inputs, sends values on its outputs, and can add `tc` commands. It can't reach the network, other panels, your files or the person's agents.

Kits run in the Studio web demo and in the app, from the same built folder. This page is everything a kit author needs; the template in `docs/kits/template/` is a working kit to start from.

## Make one

1. Copy the template: `cp -r docs/kits/template src/web/studio/kits/<name>`. The name is 2 to 40 lowercase letters, digits and dashes, starting with a letter.
2. In `kit.json`, set `name` to the folder name, set `title`, and rename the verb space (`mykit` in `mykit.reset`).
3. Write `panel.ts`, then typecheck it with `npm run typecheck:web`.
4. Try it: `npm run kit:try -- <name>`. It builds, opens a window, feeds the panel and prints pass or fail for each step (see [Checks](#checks)). `npm run build:studio` builds without a window.
5. Run `npm run verify:kits`.
6. To use it yourself: `npm run serve:studio`, open http://127.0.0.1:5190/, press **Kits** in the top bar, pick your kit, read the review and press **Turn on**, then **Add panel**. If port 5190 is taken, pass another: `npm run serve:studio -- --port 5191`.
7. To use it in the app: `npm run build:studio`, then start the app from this checkout (`npm run dev`, or a build). The app finds built kits in `out/web/studio/kits/`, and also in a `kits/<name>/` folder inside its user data folder, where you can copy a built kit folder. The packaged app ships Airspace, Chart, Scene, Shader and Vision inside it, so a kit of your own goes in that user data folder. Open the palette, choose **Kits…**, read the review, press **Turn on**, then **Add panel**.

## The folder

| File | What it is |
|---|---|
| `kit.json` | What the kit is and everything it may touch. Required. |
| `panel.html` | The page the frame loads. Its name is `panel.entry` in kit.json. Copy the template's; change only the body. |
| `panel.ts` | The panel's code. Always this name. The build bundles it, with anything it imports, into `panel.js`. |
| `*.jpg`, `*.png`, `*.webp` | Images, copied beside the panel and loaded by relative URL. |
| `*.json`, `*.txt`, `*.csv`, `*.bin`, `*.glb` | Data. Import it in `panel.ts` (`import table from './cities.json'`); the build inlines it. `.bin` and `.glb` arrive as a `Uint8Array`, `.txt` and `.csv` as a string. |
| `*.frag`, `*.vert` | Shader source. `edges.frag` becomes the string `__EDGES__`; write `declare const __EDGES__: string` in `panel.ts`. |

The build adds `tc-kit.js` (the runtime) and `panel.css` (a dark page with no margins) to every kit. Folders whose names start with `_` are skipped. Don't copy `tc.d.ts` into your folder: `npm run typecheck:web` already gives every kit the `tc` types from `src/web/studio/kits/_runtime/tc.d.ts`, and a second copy declares `tc` twice.

npm packages already in the repo can be imported (the Scene kit bundles `three`). They count toward the panel's start time, so keep the first frame light.

## kit.json

```json
{
  "name": "my-kit",
  "title": "My kit",
  "version": "0.1.0",
  "description": "Shows the last number that arrived and the highest so far.",
  "panel": { "entry": "panel.html", "size": [360, 220] },
  "inputs": { "value": "number" },
  "outputs": { "peak": "number" },
  "asks": [],
  "verbs": ["mykit.reset"]
}
```

| Field | Rule |
|---|---|
| `name` | Same as the folder. `^[a-z][a-z0-9-]{1,39}$`. |
| `title` | 1 to 40 characters. Shown on the panel and in Kits. |
| `version` | `x.y.z`. |
| `description` | Up to 200 characters. Shown in the review. |
| `panel.entry` | An `.html` file inside the folder. |
| `panel.size` | `[width, height]` in whole pixels, from 160×120 to 1600×1200. The panel's size on the canvas at zoom 1, header included; the canvas scales it with its zoom, and `tc.size` tells you what you have now. |
| `inputs`, `outputs` | Port name to [type](#ports-and-types). A name is a lowercase letter then up to 23 letters or digits. At most 8 of each. A name is an input or an output, never both. |
| `asks` | Any of `microphone`, `camera`, `gpu-heavy`. See [Asks](#asks). |
| `verbs` | Up to 12 commands, `space.verb`, all in one space. The space is 2 to 16 lowercase letters or digits; the verb a letter then up to 23 lowercase letters or dashes. |

`name`, `title`, `version` and `panel` are required. `description`, `inputs`, `outputs`, `asks` and `verbs` are optional; leaving one out means none.

The parser is strict: any other key is an error, and so is a `network`, `permissions`, `hosts` or `fetch` field. These spaces belong to `tc` itself and can't be a kit's: kit, kits, panel, wire, agent, open, new, focus, canvas, task, plan, run, review, world, command, mcp, help, tc, verify, proof.

## Ports and types

Every value crossing a wire is checked against its port's type at the host. A value of the wrong shape, or one sent on a port kit.json doesn't declare, is refused before anything downstream sees it.

| Type | A value is | Limit |
|---|---|---|
| `number` | a finite number | |
| `series` | an array of finite numbers; each value is the whole series | 10,000 |
| `event` | an object, number, boolean, or a string. It has no time of its own: put one in the object if you need it | string up to 1,024 |
| `text` | a string | 65,536 characters |
| `time` | a number of seconds, 0 or more: a playhead. `video.time` sends one on each new video frame, and it jumps back when the footage is scrubbed or loops | |
| `frames` | an `ImageBitmap` (anything with a finite `width` and `height`) | |
| `boxes` | an array of `{ x, y, w, h, label? }`, each of x, y, w, h from 0 to 1 of the frame; label up to 40 characters | 500 boxes |
| `track` | an array of `{ t, x, y, z }`, all finite: `t` in seconds, position in metres with x east, y up (altitude) and z south. `log.track` and the Scene kit use these axes | 20,000 points |
| `pcm` | a `Float32Array` of mono samples at 48 kHz, in chunks of any length | |
| `table` | an array of rows, each an array of numbers or strings. Rows may differ in length, and an empty table is fine | 5,000 rows, 64 columns |

A wire joins an output to an input of the same type. One widening is allowed: a `number` output feeds a `series` input, which receives the numbers one at a time; keep them yourself. Your input handler should still check what it gets, because a series input receives both arrays and single numbers.

A track can hold more points than a series. To send a track's altitudes (its `y` values) on a `series` output, thin them to 10,000 first.

Send a frame by transferring it: `tc.send('frames', bmp, [bmp])`. A frame that arrives on an input is yours: `close()` it when you are done.

In the demo, these built-in panels have outputs to wire from: `video.frames` and `video.time` (the flight footage), `log.track` and `log.alt` (series) from the flight log, and `edges.code` (text). `outward.boxes` is an input that writes outside the canvas, so a wire into it waits for the person's OK.

## The tc object

The runtime puts `tc` on the page before `panel.js` runs.

| | |
|---|---|
| `tc.input(port, fn)` | `fn(value)` runs for each value a wire delivers to `port`. |
| `tc.send(port, value, transfer?)` | Sends on an output. Transfer `ImageBitmap`s and buffers. |
| `tc.verb(name, fn)` | `fn(args)` answers `tc <space> <name> ...`; return the reply line. |
| `tc.status(text)` | Up to 80 characters in the panel header, such as "live" or "waiting for frames". |
| `tc.size` | `{ w, h }`: the panel body you draw in, in CSS pixels, kept current. |
| `tc.onResize(fn)` | `fn(w, h)` when the body changes size. |
| `tc.paused`, `tc.onPause(fn)` | True while the canvas has paused the panel. See [Pausing](#pausing-and-the-gpu-budget). |
| `tc.ready()` | Call once, after your inputs and verbs are registered. |
| `tc.kit` | This kit's name. |

Draw with a 2D canvas, WebGL or the DOM. Scale a canvas by `devicePixelRatio`, as the template does. Draw only when something changed and never while paused.

## Commands

Each verb in kit.json, such as `mykit.reset`, is registered in `panel.ts` without its space: `tc.verb('reset', fn)`. A person or an agent runs `tc mykit reset a b` in the console (⌘K); `fn` gets `['a', 'b']` (words starting with `--` are not passed). The command goes to the first open panel of the kit, or to one panel with `--panel <id>`.

Return a short reply, up to 300 characters, or a promise of one. With no return value the reply is "done". With no reply in 2 s the person sees "no answer in 2 s". A verb that throws, or whose promise rejects, replies `error: ...` and doesn't crash the panel. When the arguments are wrong, reply with how to call it, such as `tc chart label a|b <words>`. A verb that needs arguments still answers when called with none: give its current setting and how to call it, such as `zoom is 1x; tc topdown zoom <factor>`. `kit:try` calls every verb that way.

## The life of a panel

A kit starts off for every person. Turning it on is theirs: **Turn on** in its review, which lists what it can do, what it asks for and what it can't do. `tc kit on <name>` only opens that review. Once on, each panel of the kit gets a frame and the host supervises it:

- **Start.** At most 2 frames start at once, and one at a time per process. A panel waiting its turn has no frame yet. In the web demo a kit's panels share one process. In the app every kit shares one process, to save memory.
- **Ready.** The panel must call `tc.ready()` within 5 s of its frame mounting, or that is a crash ("never said it was ready").
- **Pings.** The host pings every second. Three missed pings is a crash ("stopped answering"), so never block the thread for 3 s. Only pings that were sent count: if the app's own window is busy and pings go out late, your kit gets a full three seconds from when they start again. Split heavy setup into steps with `await` between them (for three.js, `renderer.compileAsync`).
- **Errors.** An uncaught error, an unhandled promise rejection, or an error thrown by an input handler is a crash. Catch what you can recover from.
- **Refusals.** 20 refused values in a row is a crash; one accepted value resets the count.
- **Restart.** After a crash the panel restarts after 1 s, then 2 s, then 4 s. The third crash within a minute stops it, and the panel shows **Restart**. Other kits never wait on a crashed one.
- **A stall in the app.** Because kits share one process in the app, a kit that blocks its thread stalls the others with it, never the app. When kits of two or more names stop answering together, each restarts in its own process and none of them counts a crash. From then until the app reloads, those kits keep their own processes, so a kit that stalls again stalls alone and crashes as usual.

A restart is a fresh page: keep nothing you can't rebuild from the next values.

## Pausing and the GPU budget

The canvas pauses a panel that is off screen with nothing live downstream, and a `gpu-heavy` panel over the GPU budget. While paused, `tc.paused` is true, `onPause(true)` runs, and inputs deliver nothing; frames sent to a paused panel are closed for you. Stop drawing, keep your state, and redraw on `onPause(false)`.

At most 6 `gpu-heavy` panels draw at once (the terminals keep their own 8 WebGL contexts). A `gpu-heavy` panel without a slot waits unmounted, holding no context, until it gets one; one that loses its slot pauses on its last frame. The selected panel always gets a slot, and a waiting panel has a **Draw this one** button.

## Asks

- `gpu-heavy`: say so if the panel keeps a WebGL context or draws every frame. It is the first to pause when the canvas is busy.
- `camera`, `microphone`: in the web demo the person grants each one in the review, once. Then `navigator.mediaDevices.getUserMedia` works while the panel is open. The app does not grant either yet, so there it always rejects. Without the grant it rejects; handle that and say so with `tc.status`.

Nothing else can be asked for.

## What a kit can't do

The frame is `sandbox="allow-scripts"` with an opaque origin, on a site of its own, and its page carries this CSP word for word (the build refuses any other, and refuses one placed after anything the page loads):

```
default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'none'; worker-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'
```

So, and what to do instead:

| A kit can't | Instead |
|---|---|
| fetch, XHR, WebSocket, EventSource, beacons, WebRTC, even to its own folder | Import data so the build inlines it; take live data from an input. |
| name those APIs in `panel.ts` at all | `verify:kits` fails a kit whose code mentions `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `importScripts` or `RTCPeerConnection`, comments aside. |
| run inline scripts, `eval` or `new Function` | All code in `panel.ts`. Avoid libraries that compile code at run time. |
| use workers or nested frames | Work in steps on the main thread. |
| use localStorage, sessionStorage, IndexedDB or cookies (they throw, and an uncaught throw is a crash) | Keep state in memory; take settings from verbs. |
| load images, fonts or styles from anywhere but its folder | Ship images in the folder. Fonts: use `system-ui`. Inline styles and `<style>` are allowed. |
| show alert, confirm or prompt, open popups, submit forms, navigate the page | Say it in the panel or with `tc.status`. |
| see other panels, the canvas or the text in terminals | Ask for what you need as an input. |

Images used in WebGL, or read back with `getImageData`, need `img.crossOrigin = 'anonymous'` (three.js's loaders do this already). The server marks kit files as readable by any origin.

## Checks

`npm run kit:try -- <name> [--shots DIR] [--json FILE]` tries one kit in a real Electron window, in about 20 s. It starts Electron itself (under `xvfb-run` on a Linux machine with no display), so run it from an ordinary shell. Each check prints PASS or FAIL with what it saw:

| Check | Passes when |
|---|---|
| `build.try` | The build takes the kit: kit.json parses, the CSP is exact, `panel.ts` bundles. A failure prints the build's message. |
| `ready.try` | The panel calls `tc.ready()` in time and runs. |
| `status.try` | It sets a status with `tc.status`. |
| `inputs.try` | Each input takes 20 values of its type, one every 100 ms, and the kit keeps running. See [Trial values](#trial-values). |
| `verbs.try` | Each verb answers `tc <space> <verb>` with no arguments inside 2 s, without an error. |
| `outputs.try` | Each output sends at least one value of its type, and the host refuses none. Any value sent during the trial counts, wired or not, including one sent at start. |
| `steady.try` | No crash in 12 s. |
| `csp.try` | The page broke none of its CSP. |
| `draws.try` | The panel shows more than a flat fill. |

Camera and microphone are not granted in the trial, so a kit that needs one shows only that it copes without.

### Trial values

| Type | What `kit:try` sends, the i-th time |
|---|---|
| `number` | a sine between 10 and 90 |
| `series` | 60 points of a sine |
| `event` | `{ name: "tick", n: i }` |
| `text` | a CSV: `name,value` then three rows |
| `time` | `i × 0.5` seconds |
| `frames` | a 320×180 gradient that slides each time |
| `boxes` | two boxes, `car` and `roof`, the first moving right |
| `track` | 200 points of a circle 40 m across, climbing from 10 m |
| `pcm` | 4,800 samples of a 440 Hz tone at half scale |
| `table` | a header row and three rows |

`npm run typecheck:web` typechecks every kit against the `tc` types. `npm run build:studio` builds the demo and every kit without opening a window; `kit:try` runs it first.

`npm run verify:kits` checks the kit rules over every kit folder: the exact CSP, and no network APIs in code. In the demo's console, `tc kit verify <name>` checks a built kit the way the review does.

## Colours

The canvas is dark. The demo kits use these, and a kit that matches them sits well beside the terminals:

| | |
|---|---|
| page | `#0F0F11` (set by `panel.css`) |
| text | `#EDEDEE`, quieter `#A0A0A6`, faint `#717177` |
| lines | `#232326` |
| accents | amber `#F5A524`, teal `#34C3C9` |

## Wiring

`tc wire add <panel>.<port> <panel>.<port>` joins an output to an input of a type it can feed, for example `tc wire add log.alt chart.a` (the flight log's altitude series into the Chart kit). A wire that can't carry the type is refused with the reason, such as "A series of numbers can't feed a number". `tc wire list` shows the wires, `tc wire rm <id>` removes one, and ⌘Z puts it back. A panel's id is its kit name, then `-2`, `-3` for more panels of the same kit.

In the app, a wire can also be drawn on the canvas, from an output's dot to an input's; a wire that can't be made shows its reason where the drag ended. One made with `tc wire add` from a panel the app opened names who made it ("Claude wired numbers to a on Chart"), and ⌘Z takes it away like any other canvas change. Besides kit ports, three built-in panels have outputs: a note's `text` (text) and `numbers` (series, the numbers written in it), a terminal's `lines` (text: one line at a time with escapes stripped, at most one every 250 ms), and the agents panel's `table` (one row per agent: kind, task, folder, state, how long it has waited). The Airspace kit reads that table: `tc wire add agents.table airspace.agents`. Kit panels are named as above; a note, a terminal or the agents panel keeps the id the canvas gave it.
