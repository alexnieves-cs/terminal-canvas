# Kits: new panels without a core build

A kit is a folder that adds one kind of panel to the canvas. Its panel draws in a sandboxed frame, takes values from wires on its inputs, sends values on its outputs, and can add `tc` commands. It can't reach the network, other panels, your files or the person's agents.

Stage 1 (M702) runs kits in the Studio web demo. The app will load the same folder from `kits/<name>/`. This page is everything a kit author needs; the template in `docs/kits/template/` is a working kit to start from.

## Make one

1. Copy the template: `cp -r docs/kits/template src/web/studio/kits/<name>`. The name is 2 to 40 lowercase letters, digits and dashes, starting with a letter.
2. In `kit.json`, set `name` to the folder name, set `title`, and rename the verb space (`mykit` in `mykit.reset`).
3. Write `panel.ts`.
4. Try it: `npm run kit:try -- <name>`. It builds, opens a window, feeds the panel and prints pass or fail for each step (see [Checks](#checks)).
5. Run `npm run verify:kits`.
6. To use it yourself: `npm run serve:studio`, open http://127.0.0.1:5190/, press **Kits** in the top bar, pick your kit, read the review and press **Turn on**, then **Add panel**.

## The folder

| File | What it is |
|---|---|
| `kit.json` | What the kit is and everything it may touch. Required. |
| `panel.html` | The page the frame loads. Its name is `panel.entry` in kit.json. Copy the template's; change only the body. |
| `panel.ts` | The panel's code. Always this name. The build bundles it, with anything it imports, into `panel.js`. |
| `*.jpg`, `*.png`, `*.webp` | Images, copied beside the panel and loaded by relative URL. |
| `*.json`, `*.txt`, `*.csv`, `*.bin`, `*.glb` | Data. Import it in `panel.ts` (`import table from './cities.json'`); the build inlines it. `.bin` and `.glb` arrive as a `Uint8Array`, `.txt` and `.csv` as a string. |
| `*.frag`, `*.vert` | Shader source. `edges.frag` becomes the string `__EDGES__`; write `declare const __EDGES__: string` in `panel.ts`. |

The build adds `tc-kit.js` (the runtime) and `panel.css` (a dark page with no margins) to every kit. Folders whose names start with `_` are skipped. Don't copy `tc.d.ts` into your folder: the web typecheck already gives every kit the `tc` types from `src/web/studio/kits/_runtime/tc.d.ts`, and a second copy declares `tc` twice.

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
| `description` | Optional, up to 200 characters. Shown in the review. |
| `panel.entry` | An `.html` file inside the folder. |
| `panel.size` | `[width, height]` in whole pixels, from 160×120 to 1600×1200. The panel's size on the canvas, header included. |
| `inputs`, `outputs` | Port name to [type](#ports-and-types). A name is a lowercase letter then up to 23 letters or digits. At most 8 of each. A name is an input or an output, never both. |
| `asks` | Any of `microphone`, `camera`, `gpu-heavy`. See [Asks](#asks). |
| `verbs` | Up to 12 commands, `space.verb`, all in one space. The space is 2 to 16 lowercase letters or digits; the verb a letter then up to 23 lowercase letters or dashes. |

The parser is strict: any other key is an error, and so is a `network`, `permissions`, `hosts` or `fetch` field. These spaces belong to `tc` itself and can't be a kit's: kit, kits, panel, wire, agent, open, new, focus, canvas, task, plan, run, review, world, command, mcp, help, tc.

## Ports and types

Every value crossing a wire is checked against its port's type at the host. A value of the wrong shape, or one sent on a port kit.json doesn't declare, is refused before anything downstream sees it.

| Type | A value is | Limit |
|---|---|---|
| `number` | a finite number | |
| `series` | an array of finite numbers | 10,000 |
| `event` | an object, number, boolean, or a string | string up to 1,024 |
| `text` | a string | 65,536 characters |
| `time` | a number of seconds, 0 or more | |
| `frames` | an `ImageBitmap` (anything with a finite `width` and `height`) | |
| `boxes` | an array of `{ x, y, w, h, label? }`, each of x, y, w, h from 0 to 1 of the frame; label up to 40 characters | 500 boxes |
| `track` | an array of `{ t, x, y, z }`, all finite | 20,000 points |
| `pcm` | a `Float32Array` of samples (48 kHz unless it has a `sampleRate`) | |
| `table` | an array of rows, each an array of numbers or strings | 5,000 rows, 64 columns |

A wire joins an output to an input of the same type. One widening is allowed: a `number` output feeds a `series` input, which receives the numbers one at a time; keep them yourself. Your input handler should still check what it gets, because a series input receives both arrays and single numbers.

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

Return a short reply, up to 300 characters. With no return value the reply is "done". With no reply in 2 s the person sees "no answer in 2 s". A verb that throws replies `error: ...` and doesn't crash the panel. When the arguments are wrong, reply with how to call it, such as `tc chart label a|b <words>`.

## The life of a panel

A kit starts off for every person. Turning it on is theirs: **Turn on** in its review, which lists what it can do, what it asks for and what it can't do. `tc kit on <name>` only opens that review. Once on, each panel of the kit gets a frame and the host supervises it:

- **Start.** At most 2 frames start at once, and one panel per kit at a time, because a kit's panels share one process. A panel waiting its turn has no frame yet.
- **Ready.** The panel must call `tc.ready()` within 5 s of its frame mounting, or that is a crash ("never said it was ready").
- **Pings.** The host pings every second. Three missed pings is a crash ("stopped answering"), so never block the thread for 3 s. Split heavy setup into steps with `await` between them (for three.js, `renderer.compileAsync`).
- **Errors.** An uncaught error, an unhandled promise rejection, or an error thrown by an input handler is a crash. Catch what you can recover from.
- **Refusals.** 20 refused values in a row is a crash; one accepted value resets the count.
- **Restart.** After a crash the panel restarts after 1 s, then 2 s, then 4 s. The third crash within a minute stops it, and the panel shows **Restart**. Other kits never wait on a crashed one.

A restart is a fresh page: keep nothing you can't rebuild from the next values.

## Pausing and the GPU budget

The canvas pauses a panel that is off screen with nothing live downstream, and a `gpu-heavy` panel over the GPU budget. While paused, `tc.paused` is true, `onPause(true)` runs, and inputs deliver nothing; frames sent to a paused panel are closed for you. Stop drawing, keep your state, and redraw on `onPause(false)`.

At most 6 `gpu-heavy` panels draw at once (the terminals keep their own 8 WebGL contexts). A `gpu-heavy` panel without a slot waits unmounted, holding no context, until it gets one; one that loses its slot pauses on its last frame. The selected panel always gets a slot, and a waiting panel has a **Draw this one** button.

## Asks

- `gpu-heavy`: say so if the panel keeps a WebGL context or draws every frame. It is the first to pause when the canvas is busy.
- `camera`, `microphone`: the person grants each one in the review, once. Then `navigator.mediaDevices.getUserMedia` works while the panel is open. Without the grant it rejects; handle that and say so with `tc.status`.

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

`npm run kit:try -- <name> [--shots DIR] [--json FILE]` tries one kit in a real Electron window, in about 20 s. Run it with plain node; on a Linux machine with no display it uses `xvfb-run`. Each check prints PASS or FAIL with what it saw:

| Check | Passes when |
|---|---|
| `build.try` | The build takes the kit: kit.json parses, the CSP is exact, `panel.ts` bundles. A failure prints the build's message. |
| `ready.try` | The panel calls `tc.ready()` in time and runs. |
| `status.try` | It sets a status with `tc.status`. |
| `inputs.try` | Each input takes 20 values of its type and the kit keeps running. The values are synthetic: a sine, a gradient frame, a small table, a 440 Hz tone. |
| `verbs.try` | Each verb answers `tc <space> <verb>` with no arguments inside 2 s, without an error. |
| `outputs.try` | Each output sends at least one value of its type, and the host refuses none. |
| `steady.try` | No crash in 12 s. |
| `csp.try` | The page broke none of its CSP. |
| `draws.try` | The panel shows more than a flat fill. |

Camera and microphone are not granted in the trial, so a kit that needs one shows only that it copes without.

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
