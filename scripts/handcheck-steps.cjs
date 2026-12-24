/**
 * M723. EVERY owed check lives here now, not only M136's: the fork's resume
 * (M557), the CLI facts load-bearing.md lists as manual-only, codex's app
 * server (M722), the idle gap (agent.idleAfterMs), the kits' frame times
 * (M702), the VM lanes' Mac check (M555), the back of the window (M920) and the
 * two-Mac multiplayer run (M583). Each has a GROUP, which decides who can pay
 * it: `runner` (any Mac, no login — the weekly handcheck workflow), `cli` (a
 * signed-in claude or codex; the workflow runs them when the repository has
 * the CLAUDE_CODE_OAUTH_TOKEN secret, and each one SKIPS, never fails, when
 * the CLI says it is not signed in), and `person` (a human on a Mac —
 * docs/manual/owed-checks.md is rendered from this file by `renderPage`, and
 * verify:meta handcheck.2 keeps the two the same).
 *
 * M136. The ELEVEN owed hand checks from the M126–M133 act
 * (docs/build-log/m126-m133-act3-skills-and-workflows.md §Owed hand checks),
 * in that order, as ONE source: `npm run handcheck` runs the `auto` arms and
 * prints the `hand` ones' steps, and docs/load-bearing.md's manual-only block
 * carries every `hand` title verbatim (verify:meta handcheck.1 pins that).
 *
 * An `auto` arm returns { pass, detail } or { skip, detail }; it receives a
 * ctx with the production functions (bundled by scripts/handcheck.cjs) and
 * a few helpers. A `hand` entry is a title plus the exact numbered steps a
 * person performs and what they must see — a step a script cannot take is
 * written down rather than pretended.
 */
'use strict'
const { mkdtempSync, existsSync, readFileSync, realpathSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { execFile } = require('node:child_process')

const STEPS = [
  {
    n: 1, group: 'person', arm: 'hand',
    title: 'The trail against a real agent (M130)',
    steps: [
      'Open the app and spawn a terminal panel from the Claude preset in a repository that has at least two skills (`ls ~/.claude/skills` or `.claude/skills`).',
      'In the running claude, invoke two skills by name in two prompts (e.g. `/commit` then a second one); wait for each to finish.',
      'Select the panel; in the Skills pane (dock → Skills) the trail lane under the panel lists BOTH skills, in the order invoked, each with its time.',
      'Expected: two cards in order. A lane that stays empty means the CLI changed how it writes the `Skill` tool_use record — the parser reads it as an empty trail, not an error.'
    ]
  },
  {
    n: 2, group: 'cli', arm: 'auto',
    title: '`claude plugin list --json` on another machine and another version (M128)',
    run: async (ctx) => {
      const claude = ctx.which('claude')
      if (claude === null) return { skip: true, detail: 'no `claude` on the login shell PATH — install it to cover this' }
      const version = await ctx.exec(claude, ['--version'])
      const res = await ctx.listPlugins(() => ctx.exec(claude, ['plugin', 'list', '--json']).then((out) => ({ stdout: out, code: 0 }), (e) => ({ stdout: String(e), code: 1 })))
      const detail = `claude ${version.trim()} → ${res.kind}${res.kind === 'ok' ? `, ${res.plugins.length} enabled plugin(s)${res.plugins.length ? ': ' + res.plugins.map((p) => p.id).join(', ') : ''}` : ` (${res.why})`}`
      // The `unknown` arm is what protects the pane, so it is NOT a failure —
      // it is the shape reported. A failure here is the parser THROWING or
      // answering neither arm.
      return { pass: res.kind === 'ok' || res.kind === 'unknown', detail }
    }
  },
  {
    n: 3, group: 'person', arm: 'hand',
    title: 'A pool of N against a real budget, and a real AgentSessionManager (M132)',
    steps: [
      'Settings → agents.budgetUsd = 0.05 (deliberately low); agents.maxConcurrent = 2.',
      'Save a template holding a `pool` block of width 4 over a list file with 6 short items; open it as a workflow panel and press Run.',
      'Expected: two workers start, four items read `queued (concurrency)` in the Runs tab; as workers finish, the next items start; when the CLI\'s cumulative cost passes $0.05 every worker in flight is INTERRUPTED (its turn ends, its process is not killed) and the run reads `stopped — budget`; raising the budget clears the latch.',
      'This spends real money by design — the fake runner in `verify:agent-session pool.1/pool.2` cannot.'
    ]
  },
  {
    n: 4, group: 'person', arm: 'hand',
    title: 'A saved SKILL.md still loading in the CLI (M129)',
    steps: [
      'Open a user skill in the skill panel (Skills pane → a card → Open); change its description and one body line; Save.',
      'In a terminal panel running claude, type `/` and confirm the skill is still listed with the NEW description; invoke it and confirm the new body line is what the agent follows.',
      'Expected: the CLI accepts the spliced file. `verify:toolbox edit.1` proves the bytes round-trip; only the CLI can prove it still loads them.'
    ]
  },
  {
    n: 5, group: 'runner', arm: 'auto',
    title: '`shell.trashItem` on this machine (M129)',
    run: async (ctx) => {
      const out = await ctx.electronNode(join(__dirname, 'handcheck-trash.cjs'))
      if (out === null) return { skip: true, detail: 'no Electron binary under node_modules — `node node_modules/electron/install.js`' }
      let parsed
      try { parsed = JSON.parse(out.trim().split('\n').pop()) } catch { return { pass: false, detail: 'the trash arm printed no JSON: ' + out.slice(-200) } }
      return { pass: parsed.ok === true, detail: parsed.ok ? `trashed ${parsed.path} — it is in the Trash now; empty it when you like` : String(parsed.error || 'the file did not leave its directory') }
    }
  },
  {
    n: 6, group: 'person', arm: 'hand',
    title: 'The >40-skill truncation notice (M130)',
    steps: [
      'In a terminal panel running claude, invoke more than 40 skills across the session (a loop prompt such as "run /a, then /b, …" over a folder of 41 stub skills is the fastest way).',
      'Select the panel; in the Skills pane the trail lane shows the newest 40 cards and a `… and N more` capsule at its head.',
      'Expected: the capsule names the true excess. No run before the M130 fix wave ever produced one (the scanner pre-sliced at the cap), so the sentence has been seen only in `verify:file trail.more`\'s fixture.'
    ]
  },
  {
    n: 7, group: 'runner', arm: 'auto',
    title: 'A first-ever skill on a machine with no ~/.claude/skills (M129)',
    run: async (ctx) => {
      // A genuinely fresh temp HOME, never the real one: `createSkill` takes
      // the skills ROOT it writes under, so the fence is the root itself (no
      // environment variable is involved), and the `mkdir` arm is the one
      // under test.
      const home = mkdtempSync(join(tmpdir(), 'tc handcheck home '))
      const root = join(home, '.claude', 'skills')
      const res = await ctx.createSkill(root, 'first-ever-skill', {
        realpath: (p) => realpathSync(p),
        skillRoots: [root],
        pluginPaths: [],
        trash: async () => {}
      })
      const file = join(root, 'first-ever-skill', 'SKILL.md')
      const landed = (res.kind === 'created' || res.kind === 'written') && existsSync(file) && readFileSync(file, 'utf8').includes('first-ever-skill')
      return { pass: landed, detail: `${res.kind}${res.why ? ' — ' + res.why : ''}; ${file}${landed ? ' exists' : ' missing'} (fresh HOME ${home})` }
    }
  },
  {
    n: 8, group: 'runner', arm: 'auto',
    title: 'A rename into an OCCUPIED shelf slot (M129)',
    run: async (ctx) => {
      // Pure, over the shipped `renameInShelf`: the destination key already
      // sits in a column. The rule (decided at the Act I critic's finding): a
      // key is ONE slot per column, so the rename collapses onto the existing
      // slot — the occupied entry stays where it was, the renamed one's old
      // slot goes, order otherwise untouched. Two slots for one key rendered
      // as a phantom card; a refusal would make a rename fail for a reason
      // about the shelf, which the person cannot see from the editor.
      const a = ctx.skillKey('user', 'alpha'), b = ctx.skillKey('user', 'beta'), c = ctx.skillKey('user', 'gamma')
      const shelf = { columns: [{ id: 'k1', title: 'Kept', keys: [a, b, c] }, { id: 'ungrouped', title: 'Ungrouped', keys: [] }] }
      const after = ctx.renameInShelf(shelf, a, b)
      const keys = after.columns[0].keys
      const collapsed = keys.length === 2 && keys[0] === b && keys[1] === c
      const untouched = shelf.columns[0].keys[0] === a && after.columns[1].keys.length === 0
      return { pass: collapsed && untouched, detail: `column after: ${keys.map((k) => JSON.parse(k)[1]).join(', ')} — one slot per key: the occupied slot stays, alpha's old slot goes` }
    }
  },
  {
    n: 9, group: 'person', arm: 'hand',
    title: '`--append-system-prompt` surviving an orchestrator RESUME (M132)',
    steps: [
      'Run a workflow holding an `orchestrator` block; in its chat, send one turn and confirm the reply follows the block\'s prompt (ask it what its instructions are).',
      'Quit the app; relaunch; open the same chat and send a second turn asking the same question.',
      'Expected: the resumed orchestrator still answers with the block\'s prompt. The CLI keeps no record of `--append-system-prompt`, so a resumed spawn that dropped it would stop being an orchestrator with no error (M81\'s supervisor rule for this block kind).'
    ]
  },
  {
    n: 10, group: 'person', arm: 'hand',
    title: 'A `collect` join against real workers (M132)',
    steps: [
      'Run a workflow with a `pool` of 3 feeding a `collect` block whose target is a file path under the repository.',
      'Expected: the collect chat starts ONCE, after the last worker\'s turn ends, with the three payloads in panel order in its first message; the target file holds the joined text. `verify:agent-session pool.2` drives this over the recorded shape only.'
    ]
  },
  {
    n: 11, group: 'person', arm: 'hand',
    title: 'A workflow watcher ARMED for real (M133)',
    steps: [
      'Open a workflow panel; Triggers → every 1 minute; leave the app running for three minutes.',
      'Expected: the workflow instantiates once per minute (three new runs in the Runs tab), and the run ledger (`tc ledger` or the inspector\'s Ledger) shows a row per fire naming `/usr/bin/true` with exit 0 beside it — the recorded cost of a trigger being a watcher whose command is a no-op.'
    ]
  },
  {
    n: 12, group: 'person', arm: 'hand',
    title: 'A sealed transcript on a packaged, signed build (M382)',
    steps: [
      'On a packaged, signed build that has never run on this Mac, open a chat and send one message; then quit and relaunch, and open the same chat.',
      'Expected: no keychain prompt at the first message or at the relaunch; the chat renders its earlier turns; and `userData/agent-transcripts/<id>.jsonl` holds only `enc2:` lines (M805: sealed under the data key in `userData/data-key.json`). A prompt that says the app wants its Safe Storage key means every chat now asks the keychain — the credential store has used the same item since M14, so a prompt here is a signing change, not this milestone.',
      'M805, the upgrade: on a Mac running 6.5 with a stored GitHub token and a chat with a few turns, install this build and launch it once. Expected: one `[sealing]` line in the log naming the counts moved (and nothing kept), Verify on the GitHub credential still succeeds, the chat renders every earlier turn with no unreadable count, `data-key.json` exists with mode 0600, and no `enc1:` line is left in `agent-transcripts/`. A second launch logs nothing moved.'
    ]
  },
  {
    n: 13, group: 'cli', arm: 'auto',
    title: 'claude still has every flag the app passes it (M71)',
    run: async (ctx) => {
      // The argv the app REALLY builds, with every option set, so a flag added
      // to headlessArgs later is covered without editing this arm.
      const claude = ctx.which('claude')
      if (claude === null) return { skip: true, detail: 'no `claude` on the login shell PATH' }
      const argv = [
        ...ctx.headlessArgs({ sessionId: 'x', resume: false, agentOptions: { permissionMode: 'plan', effort: 'high', model: 'opus' }, appendSystemPrompt: 'never push' }),
        ...ctx.headlessArgs({ sessionId: 'x', resume: true })
      ]
      const flags = [...new Set(argv.filter((a) => /^--[a-z]/.test(a)).map((a) => a.split('=')[0]))]
      const help = (await ctx.run(claude, ['--help'], { timeoutMs: 30000 })).stdout
      const missing = flags.filter((f) => !help.includes(f))
      const version = (await ctx.run(claude, ['--version'], { timeoutMs: 30000 })).stdout.trim()
      return { pass: flags.length > 5 && missing.length === 0, detail: `claude ${version}: ${flags.length} flags checked${missing.length ? '; MISSING from --help: ' + missing.join(', ') : ''}` }
    }
  },
  {
    n: 14, group: 'cli', arm: 'auto',
    title: 'codex still has every flag the app passes it, and its app server (M90, M722)',
    run: async (ctx) => {
      const codex = ctx.which('codex')
      if (codex === null) return { skip: true, detail: 'no `codex` on the login shell PATH' }
      const argv = ctx.codexArgs({ cwd: '/w', text: 'x', resume: false, sessionId: 'x', agentOptions: { model: 'm', sandbox: 'read-only', approvalPolicy: 'on-request' } })
      // What came before `exec` would be a global option (codex --help). None since M1250; the rest is exec's.
      const at = argv.indexOf('exec')
      const globalFlags = argv.slice(0, at).filter((a) => /^-/.test(a))
      const execFlags = [...new Set(argv.slice(at).filter((a) => /^-/.test(a)))]
      const flags = [...globalFlags, ...execFlags]
      const top = (await ctx.run(codex, ['--help'], { timeoutMs: 30000 })).stdout
      const help = (await ctx.run(codex, ['exec', '--help'], { timeoutMs: 30000 })).stdout
      const missing = [...globalFlags.filter((f) => !top.includes(f)), ...execFlags.filter((f) => !help.includes(f))]
      const server = await ctx.run(codex, ['app-server', '--help'], { timeoutMs: 30000 })
      const version = (await ctx.run(codex, ['--version'], { timeoutMs: 30000 })).stdout.trim()
      return { pass: missing.length === 0 && server.code === 0, detail: `${version}: ${flags.length} flags checked (${globalFlags.length} global)${missing.length ? '; MISSING where the app puts them: ' + missing.join(', ') : ''}; app-server --help exit ${server.code}` }
    }
  },
  {
    n: 15, group: 'cli', arm: 'auto',
    title: '`--session-id` names claude\'s transcript file, under the project folder the fork writes to (M17, M557)',
    run: async (ctx) => {
      const claude = ctx.which('claude')
      if (claude === null) return { skip: true, detail: 'no `claude` on the login shell PATH' }
      const cwd = ctx.scratchDir('session-id')
      const id = ctx.uuid()
      const r = await ctx.run(claude, ['-p', 'Reply with the single word ok.', '--session-id', id, '--model', 'haiku'], { cwd, timeoutMs: 180000 })
      if (ctx.notSignedIn(r)) return { skip: true, detail: 'claude is not signed in here (set CLAUDE_CODE_OAUTH_TOKEN, or run claude once and log in)' }
      const found = ctx.findTranscript(id)
      const expected = ctx.claudeProjectFolder(cwd)
      return { pass: r.code === 0 && found !== null && found.dir === expected, detail: `exit ${r.code}; ${found === null ? 'NO ' + id + '.jsonl under ~/.claude/projects' : 'found in ' + found.dir + (found.dir === expected ? ' (the slug rule holds)' : ' — the fork would write to ' + expected)}` }
    }
  },
  {
    n: 16, group: 'cli', arm: 'auto',
    title: 'A forked turn resumes in claude with only the turns before the fork (M557)',
    run: async (ctx) => {
      // The app's own cut (`cutClaudeTranscript`) and folder rule
      // (`claudeProjectSlug`), against a real claude: two turns, a cut after
      // the first, a resume of the cut under a new id. labs.ts keeps "fork
      // from here" in Full until this passes.
      const claude = ctx.which('claude')
      if (claude === null) return { skip: true, detail: 'no `claude` on the login shell PATH' }
      const cwd = ctx.scratchDir('fork')
      const a = ctx.uuid(), b = ctx.uuid()
      const t1 = await ctx.run(claude, ['-p', 'Remember the word heliotrope. Reply with the single word ok.', '--session-id', a, '--model', 'haiku'], { cwd, timeoutMs: 180000 })
      if (ctx.notSignedIn(t1)) return { skip: true, detail: 'claude is not signed in here' }
      const t2 = await ctx.run(claude, ['-p', 'Now also remember the word marigold. Reply with the single word ok.', '--resume', a, '--model', 'haiku'], { cwd, timeoutMs: 180000 })
      const found = ctx.findTranscript(a)
      if (t1.code !== 0 || t2.code !== 0 || found === null) return { pass: false, detail: `turns exited ${t1.code}/${t2.code}; transcript ${found === null ? 'not found' : 'found'}` }
      const cut = ctx.cutClaudeTranscript(ctx.readText(found.file), 1, b, cwd)
      ctx.writeText(ctx.join(ctx.claudeProjectFolder(cwd), `${b}.jsonl`), cut.text)
      const ask = await ctx.run(claude, ['-p', 'List every word I asked you to remember, lowercase, separated by spaces, nothing else.', '--resume', b, '--model', 'haiku'], { cwd, timeoutMs: 180000 })
      const said = ask.stdout.toLowerCase()
      return { pass: ask.code === 0 && cut.prompts === 1 && said.includes('heliotrope') && !said.includes('marigold'), detail: `cut kept ${cut.prompts} prompt(s), ${cut.lines} lines; the fork answered: ${JSON.stringify(ask.stdout.trim().slice(0, 120))}` }
    }
  },
  {
    n: 17, group: 'cli', arm: 'auto',
    title: 'One real turn through codex app-server, recorded (M722)',
    run: async (ctx) => {
      const codex = ctx.which('codex')
      if (codex === null) return { skip: true, detail: 'no `codex` on the login shell PATH' }
      const r = await ctx.codexAppTurn(codex, ctx.scratchDir('codex-app'), 'Reply with exactly the word pong.')
      if (r.notSignedIn) return { skip: true, detail: 'codex is not signed in here (codex login, or OPENAI_API_KEY): ' + r.detail }
      if (r.unreachable) return { skip: true, detail: 'codex could not reach its model from here: ' + r.detail }
      // The recording replaces the schema-written half of fixtures/agent-session/codex-app/turn.log.
      return { pass: r.ok && /pong/i.test(r.text), detail: `${r.detail}; text ${JSON.stringify(r.text.slice(0, 80))}; recording at ${r.log}` }
    }
  },
  {
    n: 18, group: 'cli', arm: 'auto',
    title: 'The output gaps of a working claude, for agent.idleAfterMs (M701)',
    run: async (ctx) => {
      // A MEASUREMENT, not a verdict: it passes when it collected gaps, and
      // prints them. The setting is PROVISIONAL (1500 ms) until a person reads
      // these numbers and sets it between the within-turn p99 and the shortest
      // gap a finished turn leaves. This reads the headless stream, a lower
      // bound on what a terminal shows (the TUI's spinner prints between
      // tokens), so it errs towards a shorter idle.
      const claude = ctx.which('claude')
      if (claude === null) return { skip: true, detail: 'no `claude` on the login shell PATH' }
      const r = await ctx.measureGaps(claude, ctx.scratchDir('idle-gap'))
      if (r.notSignedIn) return { skip: true, detail: 'claude is not signed in here' }
      return { pass: r.gaps > 20, detail: r.detail }
    }
  },
  {
    n: 19, group: 'runner', arm: 'auto',
    title: 'Kits: frame times and memory with 30 live panels on a Mac (M702)',
    run: async (ctx) => {
      if (!ctx.exists(ctx.join(ctx.root, 'out', 'main', 'index.js')) || !ctx.exists(ctx.join(ctx.root, 'out', 'web', 'studio', 'kits'))) {
        return { skip: true, detail: 'no build here: npm run build && npm run build:studio first' }
      }
      const r = await ctx.run('npm', ['run', 'perf:stage1'], { cwd: ctx.root, timeoutMs: 40 * 60000 })
      const out = r.stdout + r.stderr
      const tail = out.trim().split('\n').slice(-6).join(' | ')
      // M900: a run that judged nothing is not a pass. A hosted Mac runner is
      // a VM with a paravirtual GPU and no main worktree to compare against,
      // so neither frame limit nor the memory limit is measured there; the
      // step stays owed to a real Mac instead of reading green every week.
      const gpu = (out.match(/\(gpu: ([^)\n]*)\)/) || [])[1] || 'unknown'
      if (r.code === 0 && /Overall: not measured/.test(out)) return { skip: true, detail: `nothing was judged here (gpu: ${gpu}; no --main run). Owed on a real Mac: npm run perf:stage1 -- --main <main worktree>` }
      // Exit 1 is a limit missed (a real red); 2 is the harness broken.
      return { pass: r.code === 0, detail: `perf:stage1 exit ${r.code} (gpu: ${gpu}): ${tail}` }
    }
  },
  {
    n: 20, group: 'person', arm: 'hand',
    title: 'Sandboxed lanes on a real Mac with Apple container (M555)',
    steps: [
      'On Apple silicon with macOS 26 and Apple\'s `container` installed, work through docs/streams/vm-lane/MAC-CHECK.md sections 1 to 5 (and 6 if Docker or OrbStack is there), ticking each box in that file.',
      'Expected: every box ticked. Until then the sandboxed-lane feature stays in Full, and the argv, the network lock and the bind-mount ownership are facts only a fake has seen (load-bearing.md\'s VM-lane entry).'
    ]
  },
  {
    n: 21, group: 'person', arm: 'hand',
    title: 'The back of the window measured live (M920)',
    steps: [
      'Run with 6, then 12, then 24 agents (`SIMULATE_AGENTS=true`), press ⌘⇧O to turn the window over, and after 5 s at rest record the frame rate (DevTools, Rendering, Frame Rendering Stats) for each count in docs/build-log/m910-m969-ledger.md.',
      'Answer a waiting agent and accept a finished task from the back, take the watch apart and put it back, then press ⌘⇧O again.',
      'Expected: the turn never stalls, 12 agents hold 60 fps, the answer reaches the agent, and the front comes back where you left it with its terminals still running.'
    ]
  },
  {
    n: 22, group: 'person', arm: 'hand',
    title: 'Airspace\'s 3D view seen running (M702)',
    steps: [
      'In Full, open the Kits sheet, turn on Airspace and add its panel; switch it to its 3D view.',
      'Expected: the 3D view draws and moves (the cloud machines have no WebGL 2, so only its flat map has been seen). Note the Mac and macOS version in docs/build-log/m702-m704-stage1-app.md.'
    ]
  },
  {
    n: 23, group: 'person', arm: 'hand',
    title: 'Multiplayer across two Macs (M583) — after the launch',
    steps: [
      'Only once multiplayer is turned on (held until after the launch, 2026-12-09): a collab server deployed, two Macs signed in to two accounts in one workspace.',
      'On Mac A hand a panel to B; on Mac B the handoff appears in ⌘J and the bell; answer a team ask from B and see A\'s agent continue; send a review to the shared queue and approve it from the other Mac.',
      'Expected: each arrives within a few seconds with the right names, and nothing reaches a Mac that is not in the workspace.'
    ]
  },
  {
    n: 24, group: 'cli', arm: 'auto',
    title: 'copilot still has every flag the app passes it, `--attachment` included (M118, M120, M725)',
    run: async (ctx) => {
      const copilot = ctx.which('copilot')
      if (copilot === null) return { skip: true, detail: 'no `copilot` on the login shell PATH' }
      // The argv the app builds for a resumed, sandboxed turn with a model and an image: every flag it can carry.
      const argv = [...ctx.copilotArgs({ cwd: '/w', text: 'x', resume: true, sessionId: 'x', agentOptions: { model: 'm' }, attachments: ['/w/a.png'] }), ...ctx.copilotSandboxArgs]
      const flags = [...new Set(argv.filter((a) => /^-/.test(a)).map((a) => a.split('=')[0]))]
      const help = (await ctx.run(copilot, ['--help'], { timeoutMs: 30000 })).stdout
      // `-C <directory>` and `--resume [<value>]` are spelled with their argument in the help text.
      const missing = flags.filter((f) => !new RegExp(`(^|[\\s,])${f.replace(/[-]/g, '\\-')}(\\s|\\[|$|,|=)`, 'm').test(help))
      const version = (await ctx.run(copilot, ['--version'], { timeoutMs: 30000 })).stdout.trim().split('\n')[0]
      return { pass: missing.length === 0, detail: `${version}: ${flags.length} flags checked${missing.length ? '; MISSING: ' + missing.join(', ') : ''}` }
    }
  },
  {
    n: 25, group: 'cli', arm: 'auto',
    title: 'One real copilot turn that reads an image through `--attachment` (M725)',
    run: async (ctx) => {
      const copilot = ctx.which('copilot')
      if (copilot === null) return { skip: true, detail: 'no `copilot` on the login shell PATH' }
      const cwd = ctx.scratchDir('copilot-image')
      // A 1x1 red PNG: the smallest picture whose one honest description is a colour.
      const png = ctx.join(cwd, 'red.png')
      ctx.writeBytes(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64'))
      const argv = ctx.copilotArgs({ cwd, text: 'What single colour fills the attached image? Answer with one word.', resume: false, sessionId: ctx.uuid(), attachments: [png] })
      const r = await ctx.run(copilot, argv, { cwd, timeoutMs: 240000 })
      if (ctx.notSignedIn(r)) return { skip: true, detail: 'copilot is not signed in here (COPILOT_GITHUB_TOKEN with Copilot access, or copilot login)' }
      const said = r.stdout.split('\n').map((l) => { try { return JSON.parse(l) } catch { return null } }).filter((e) => e && e.type === 'assistant.message').map((e) => String(e.data && e.data.content || '')).join(' ')
      return { pass: r.code === 0 && /red/i.test(said), detail: `exit ${r.code}; said ${JSON.stringify(said.slice(0, 80))}` }
    }
  },
  {
    n: 26, group: 'cli', arm: 'auto',
    title: 'One real Gemini CLI turn over ACP, signed in (M847)',
    run: (ctx) => acpTurn(ctx, 'gemini', ['--acp'])
  },
  {
    n: 27, group: 'cli', arm: 'auto',
    title: 'One real OpenCode turn over ACP, signed in (M847)',
    run: (ctx) => acpTurn(ctx, 'opencode', ['acp'])
  },
  {
    n: 28, group: 'cli', arm: 'auto',
    title: 'A real codex turn, then its tokens and price read from codex\'s own session file (M848)',
    run: async (ctx) => {
      // The file's shape is proven against codex 0.175.0 with a scripted
      // model (verify:codex-usage). Owed: a signed-in turn against OpenAI's
      // own model, read back by the app's reader, priced by the app's table.
      const codex = ctx.which('codex')
      if (codex === null) return { skip: true, detail: 'no `codex` on the login shell PATH' }
      const cwd = ctx.scratchDir('codex-usage')
      const r = await ctx.run(codex, ['exec', '--json', '--skip-git-repo-check', 'Reply with exactly the word pong.'], { cwd, timeoutMs: 180000 })
      if (ctx.notSignedIn(r)) return { skip: true, detail: 'codex is not signed in here (codex login, or OPENAI_API_KEY)' }
      const started = r.stdout.split('\n').map((l) => { try { return JSON.parse(l) } catch { return null } }).find((e) => e && e.type === 'thread.started')
      // The tail is what tells a hang from a refusal the pattern does not know yet.
      if (!started) return { pass: false, detail: `exit ${r.code}; no thread.started in the stream: ${(r.stdout + r.stderr).trim().split('\n').slice(-3).join(' | ').slice(0, 300)}` }
      const home = ctx.codexSessionReader.codexHomeOf(process.env)
      const read = home === undefined ? undefined : await ctx.codexSessionReader.createCodexSessionReader(() => home).read(started.thread_id)
      if (read === undefined) return { pass: false, detail: `no rollout for thread ${started.thread_id} under ${home}` }
      const priced = Object.entries(read.usage.byModel).map(([model, t]) => [model, ctx.costOf(t, model)])
      const total = read.usage.totals
      return {
        pass: total.input + total.cacheRead > 0 && total.output > 0,
        detail: `${read.source}; ${Object.keys(read.usage.byModel).join(', ')}: ${total.input} fresh / ${total.cacheRead} cached / ${total.output} out; priced ${JSON.stringify(priced)} (undefined means the model needs a row in shared/pricing.ts)`
      }
    }
  }
]

/**
 * M847. The turn the Gemini CLI and OpenCode chat rows still owe. The protocol
 * is already proven against recordings of the real CLIs (verify:agents-acp);
 * only the model behind them was scripted. This drives the signed-in CLI the
 * way the app does (probe-client.cjs: both client capabilities declined) and
 * reads the recording. A pass is what lets the row drop its `owed` sentence
 * and leave the `labs.agents` preview. Signed out (ACP's -32000, or the CLI
 * saying so) is a SKIP, never a fail. The new log replaces nothing on its own:
 * a person copies it beside the recorded fixtures if the shape changed.
 */
async function acpTurn(ctx, binary, args) {
  const bin = ctx.which(binary)
  if (bin === null) return { skip: true, detail: `no \`${binary}\` on the login shell PATH` }
  const cwd = ctx.scratchDir(`acp-${binary}`)
  const log = ctx.join(cwd, `${binary}-turn.log`)
  const probe = ctx.join(ctx.root, 'scripts', 'fixtures', 'agent-session', 'acp-more', 'probe-client.cjs')
  const r = await ctx.run(process.execPath, [probe, cwd, log, 'Reply with exactly the word pong.', bin, ...args], { cwd, timeoutMs: 120000 })
  const text = ctx.exists(log) ? ctx.readText(log) : ''
  if (/"code":-32000/.test(text) || /not signed in|api key is missing|auth/i.test(text.split('\n').filter((l) => l.startsWith('## error')).join(' '))) {
    return { skip: true, detail: `${binary} is not signed in here: ${text.split('\n').find((l) => l.includes('-32000') || l.startsWith('## error')) || ''}`.slice(0, 200) }
  }
  const said = text.split('\n').filter((l) => l.startsWith('<- ') && l.includes('agent_message_chunk')).map((l) => { try { return JSON.parse(l.slice(3)).params.update.content.text || '' } catch { return '' } }).join('')
  const ended = /"stopReason":"end_turn"/.test(text)
  return { pass: ended && /pong/i.test(said), detail: `probe exit ${r.code}; said ${JSON.stringify(said.slice(0, 60))}; end_turn ${ended}; recording at ${log}` }
}

/** The person group, as docs/manual/owed-checks.md (verify:meta handcheck.2 compares the file with this). */
function renderPage(steps = STEPS) {
  const person = steps.filter((s) => s.group === 'person')
  const lines = [
    '# Owed checks a person runs',
    '',
    '<!-- Rendered from scripts/handcheck-steps.cjs by `npm run handcheck -- --write-page`. Edit the steps there, not here. -->',
    '',
    'A green `npm run verify` is silent on these: each needs a person at a Mac, and most need a real',
    'agent CLI. The `runner` and `cli` groups in the same file run on the weekly handcheck workflow',
    '(`.github/workflows/handcheck.yml`); these are what is left. Run the ones a release touches before',
    'cutting it, tick the box, and write the date and the machine beside it.',
    ''
  ]
  for (const s of person) {
    lines.push(`## ${s.n}. ${s.title}`, '', '- [ ] Done on: ____ (date) · ____ (Mac, macOS)', '')
    s.steps.forEach((step, i) => lines.push(`${i + 1}. ${step}`))
    lines.push('')
  }
  return lines.join('\n')
}

module.exports = { STEPS, renderPage }
