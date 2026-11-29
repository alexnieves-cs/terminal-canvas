# M702–M704: Stage 1 in the app (kits, wires, Command)

Step 5 of the plan Alex approved on 2026-11-27. The three capabilities came from the week of
evidence (M701) and the opportunity tree, were prototyped in the Studio web demo
(`src/web/studio`, `npm run serve:studio`) and shown to Alex, and he picked all three for the app.
Built on the local branch `stage1-app`, then merged into main through a pull request on Alex's yes.

## M702: kits, new panels without a core build

- **`tc-kit://`**: a privileged scheme registered at module scope before ready
  (`src/main/kit-protocol.ts`). It serves only kits that are turned on and pass `parseKitManifest`,
  from the dev build (`out/web/studio/kits`) or `<userData>/kits/<name>/`. Every path is checked
  (no `..`, `.`, encoded separators, backslashes, absolute paths, symlinks, ports or users), kit
  pages get `kitCsp()` as a header, images get `Access-Control-Allow-Origin: *` so WebGL can load
  them from the frame's opaque origin.
- **Renderer CSP**: the old value plus `frame-src tc-kit:`. `default-src 'self'` is unchanged.
  `src/renderer/CLAUDE.md` names the one exception to "no iframes" and why.
- **The `kit` panel kind** (`{ kind: 'kit', kitName }`) through every kind list; `isTerminalPanel`
  excludes it. A saved kit panel whose kit is off or gone stays and reads "Kit not available".
- **KitNode**: `<iframe sandbox="allow-scripts">`, never same-origin, with the prototype host
  ported (`src/renderer/kits/kit-host.ts`): start slots, ready deadline, pings, crash backoff,
  verbs with a 2 s answer, pause off screen, and `KIT_GPU_BUDGET` (6) for gpu-heavy kits.
  Camera and microphone are denied: granting one frame a device needs a session-wide permission
  handler, which would change the whole app.
- **The Kits sheet** (palette, Kits…): what each kit takes, sends, asks for and adds, with
  Turn on / Keep off / Add panel. Only the sheet writes `kit-switches.json`.
- **`tc kit list | add`** and **`tc <space> <verb>`** on the socket and CLI. `tc kit on|off` is
  refused and opens that kit's review instead: turning a kit on is the person's choice.
- A command that gets no answer is a refusal, not an ok (found by a planted fault in the live check).
- **One process for all kits.** Kit pages load from `tc-kit://shared.kits/<name>/<file>`, so every
  kit panel shares one renderer process instead of one each. The header CSP narrows `'self'` to the
  kit's own folder, so one kit still can't load another's files, and a kit frame can only reload
  itself. Starts on the shared process go one at a time. The cost: a kit that blocks its thread
  stalls the others with it. When kits of two or more names stop answering together, each restarts
  in its own process (`tc-kit://<name>/<file>`) with no crash counted, and stays there until the
  app reloads, so a kit that stalls again stalls alone.
- **Only pings that were sent count.** The 30-panel run found the window itself frozen for 3.8 s
  under software rendering: it sent no pings, and two seconds after it woke every kit looked silent
  and moved to its own process. When the window's ping clock comes back two pings late, every kit
  now gets a full window from then (`clockResumed`, for the shared stall and the crash alike).

## M703: wires, typed data between panels

- A wire is plain data on its INPUT panel (`id`, `port`, `from`, optional `by`), parsed beside the
  connectors, so undo, redo, paste and save come from the snapshot history. Deleting a panel prunes
  its wires in the same step; a wire whose source is gone is dropped on load with a count.
- The bus checks each value against the output's type and `VALUE_LIMITS`, then `deliverToKit`
  checks it against the input's. Only panels in `runningSet` receive anything.
- Built-in sources: a note's `text` (text) and `numbers` (series); a terminal's `lines` (text,
  escape-stripped, at most one every 250 ms); the Agents panel's `table` (kind, task, folder,
  state, waited; no spend). A single number widens into a series at the kit door.
- Dragging from an output dot to an input dot wires them; a refused drag shows the reason from
  `wires.ts` where it was dropped. `tc wire list | add | rm` tags a wire with who made it.

## M704: Command, and agents other than Claude can say "needs you"

- `scanChunk` reads OSC 9 (notify), 9;4 (progress), 99 (kitty, chunked) and 777 through
  `agent-signal.ts`. Notify makes wants-you only while `agent.bell` is on, the gate BEL already
  has; progress is state, not an alert, so it is not gated. OSC 133, BEL-ends-an-OSC and the flush
  gate are unchanged, and the event log still sees only the five states.
- wants-you stays sticky exactly as the bell's does: only typing into the panel or focusing it
  clears it.
- **The Command page** (⌘⇧K, palette "Show Command", a TopBar segment): Needs you, Ready for
  review, Working, Queued, in `command-lanes.ts` order, every word from `deckWords`. ⌘↵ answers the
  ask in focus with its default (Allow once; Open for a high-risk approval; never always-allow),
  or opens a terminal's panel; ⌘] next ask; Space peeks.
- On the tmux backend tmux swallows these OSCs, so the signals arrive only on the direct backend.
- **Airspace, as a kit** (`src/web/studio/kits/airspace`). The prototype's lens is a kit in the app,
  so it needed no change to the canvas or the Command page: wire the Agents panel's `table` into
  `airspace.agents`. Each folder in the table is a block of towers (made up from the folder's name,
  so it always looks the same), each agent a craft over it: amber with a beam when it wants you,
  cyan while it works, grey and landed when idle. Its `needs` output sends how many want you, and
  `tc airspace view all|needs|top` moves the camera. three.js draws it where the panel gets WebGL 2;
  without it a flat map from above draws the same plan. It asks for `gpu-heavy`, so it waits for a
  GPU slot like Scene and Shader. The table has no review column, so there is no review lane, and
  the prototype's repo city (from `git ls-files`) is not here: a kit reads no files.

## Checks

| Suite | Checks | Tier |
| --- | --- | --- |
| `verify:app-kits` | 23 | plain |
| `verify:app-kits:electron` | 10 | Electron, the built app |
| `verify:app-wires` | 17 | plain |
| `app-wires:live` | 6 | hand-run, the built app |
| `verify:app-command` | 26 | plain |
| `app-command:live` | 7 | hand-run, the built app |

Each check was planted once to prove it fails. The prototype suites (`verify:kits`,
`verify:wires`, `verify:command`) stay green.

## The 30-panel limit

`npm run perf:stage1` (hand-run) launches main's build and this one through `real-app.cjs`.
The limits were written into the script before its first run: frame time p95 ≤ 16.7 ms and ≤ 10%
above main, memory ≤ 10% above main. First run, Linux under xvfb with no GPU (so frames are not
judged), median of three:

| Scenario | Memory vs main |
| --- | --- |
| A: 30 printing terminals | +4.0%, pass |
| B: 20 terminals and 10 kit panels | +15.0%, fail |
| C: A with the Command page open | -4.0% to +3.6%, pass |

B failed because each kit got its own renderer process: about 85 to 95 MB for the first panel of
a kit and a few MB for each one after. So every kit now shares one process, and B ran again,
paired with main, three runs each:

| B run | Kit processes | Memory vs main |
| --- | --- | --- |
| Shared process | 1, or 2 to 3 after a split | +14.2%, fail |
| Shared, with the window's clock recorded | 1 in two runs, 2 in one | not paired |
| Shared, only pings that were sent count | 1 in all three | +8.8%, pass |

The split runs were the window's fault, not a kit's: its clock showed a 3.8 s freeze, and the kits
moved two seconds after it ended. With the fix, a 3.5 s freeze moved nothing. The shared process
holds about 100 MB for ten panels. B now records which process each kit frame ended in and the
window's longest clock gap (`kitSitesAtEnd`, `windowClockAtEnd` in the JSON). Frame numbers,
and B with Scene and Shader (they need WebGL, which this machine has not got), are owed from a Mac.

## Owed

- Frame times on a Mac (`npm run perf:stage1 -- --main <main build>`).
- The before and after numbers (Needs you to answered, app switches an hour) from a week of use.
- Airspace's 3D view seen running: this machine has no WebGL 2, so only its flat map was seen.
