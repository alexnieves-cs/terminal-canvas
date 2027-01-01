/* Verifies M96's verb table, plan and outward gate, and M97's auto modes as
   plans. Run with: npm run verify:verbs

   Plain node. Every check here guards a property that has no runtime symptom
   when it breaks: an action reachable through no declared verb, a plan that
   raises its own ceiling, a token leaving through a "read", a carriage
   return typed into a shell, a destructive step run without the confirmation
   the table said it owed. The closure check is the one that pays long-term:
   a member a later milestone appends to PaletteActions fails this build until
   it is either a verb or an excluded name with a reason. */
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, readFileSync, readdirSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')

const OUT = join(__dirname, '..', 'out', 'verify', 'verbs.cjs')
mkdirSync(join(__dirname, '..', 'out', 'verify'), { recursive: true })
buildSync({
  entryPoints: [join(__dirname, 'verbs-entry.cjs')],
  outfile: OUT,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron', 'node-pty'],
  alias: {
    '@shared': join(__dirname, '..', 'src', 'shared'),
    '@renderer': join(__dirname, '..', 'src', 'renderer')
  }
})
const M = require(OUT)
const V = M.verbs, P = M.plan, O = M.outward, A = M.auto, S = M.settings

const { ok, results } = require('./lib/checks.cjs').createChecks()

/* The facts every plan below is built against: a shell, a claude terminal, a
   chat, a review node, a file — the kinds a `type` must tell apart. */
const FACTS = {
  panels: [
    { id: 'sh1', kind: 'terminal', state: 'idle' },
    { id: 'ag1', kind: 'terminal', agent: 'claude-code', state: 'busy' },
    { id: 'ch1', kind: 'chat', state: 'idle' },
    { id: 'rv1', kind: 'review', state: 'idle' },
    { id: 'f1', kind: 'file', state: 'idle' }
  ],
  presets: [{ id: 'shell' }, { id: 'claude' }],
  templates: [{ id: 't1' }],
  worktrees: [{ id: 'w1' }]
}

;(async () => {
  ok('creation.registry.1 one registry describes every creation pill and its executable four doors',
    Array.isArray(V.CREATABLE_OBJECTS) && ['terminal', 'agent', 'note', 'image', 'workflow', 'browser', 'checklist', 'tool'].every((id) =>
      V.CREATABLE_OBJECTS.some((entry) => entry.id === id && typeof entry.create === 'function' && entry.icon && V.V9_DOORS[entry.verb])))
  // tool.door.1 (M252). "I've read this" is a PERSON'S act and has no door:
  // every verb, palette row, agent line and action node runs through these
  // four files, so none of them may name a mark-read function or write
  // `reviewed` at all — and Canvas hands its two mark-read functions ONLY to
  // the two nodes' `onMarkRead` props. An agent that could reach either would
  // un-inert its own answer, and nothing on screen would say so.
  {
    const src = (p) => readFileSync(join(__dirname, '..', 'src', p), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    // The action hook is a DIRECTORY since the domain split, and every slice in
    // it is a door — listing only the composition root would pass vacuously,
    // because the root holds no verb of its own any more.
    const actionSlices = readdirSync(join(__dirname, '..', 'src', 'renderer', 'canvas', 'palette-actions'))
      .filter((f) => f.endsWith('.ts')).map((f) => `renderer/canvas/palette-actions/${f}`)
    const doors = ['shared/verb-table.ts', 'shared/plan.ts', 'renderer/canvas/usePaletteActions.ts', ...actionSlices, ...require('./lib/palette-src.cjs').paletteFiles().map((f) => require('node:path').relative(join(__dirname, '..', 'src'), f))]
    // A WRITE of `reviewed` (`reviewed:` or `reviewed =`), never a read: M253's
    // palette greys an unread preset with `preset.reviewed === false`, and the
    // old `[:=]` matched that `===` as if commands.ts cleared the mark.
    const reaching = doors.filter((p) => /mark(Template|Preview)Read|onMarkRead|reviewed\s*(?::|=(?!=))/.test(src(p)))
    const canvas = require('./lib/canvas-source.cjs').canvasSource()
    // M507. The per-panel render moved to PanelNode.tsx, which Canvas calls.
    // Canvas names each function twice (where it gets it, where it hands it
    // to the render); PanelNode three times (its context's type, where it
    // takes it, the one onMarkRead).
    // The panel map moved on again, to WorldLayers.tsx, which names each
    // function three times too (its context's type, where it takes it, where
    // it hands it to PanelNode).
    const world = /\brenderWorldLayers\(\{/.test(canvas) ? src('renderer/canvas/WorldLayers.tsx') : ''
    const node = /panelNodes\(displayPanels, \{/.test(world) ? src('renderer/canvas/PanelNode.tsx') : ''
    const usesIn = (text, name) => [...text.matchAll(new RegExp(`\\b${name}\\b`, 'g'))].length
    const uses = (name) => usesIn(canvas, name)
    const passedOnly = uses('markTemplateRead') === 2 && usesIn(world, 'markTemplateRead') === 3 && usesIn(world, 'markPreviewRead') === 3 && usesIn(node, 'markTemplateRead') === 3 && /onMarkRead=\{\(templateId\) => \{ void markTemplateRead\(templateId\) \}\}/.test(node) &&
      uses('markPreviewRead') === 2 && usesIn(node, 'markPreviewRead') === 3 && /onMarkRead=\{markPreviewRead\}/.test(node)
    ok('tool.door.1 marking a tool read has NO verb, palette row, agent line or workflow node: no door file names a mark-read function or writes `reviewed`, and Canvas passes each mark-read function only to its node\'s onMarkRead',
      reaching.length === 0 && passedOnly, JSON.stringify({ reaching, markTemplateRead: uses('markTemplateRead'), markPreviewRead: uses('markPreviewRead') }))
  }
  // closure.1 — THE one that matters long-term. The PaletteActions interface
  // (commands.ts) is the authority for what the app can do; every member is
  // either mapped by a verb or named on the excluded list with a reason.
  {
    const src = readFileSync(join(__dirname, '..', 'src', 'renderer', 'palette', 'commands.ts'), 'utf8')
    const start = src.indexOf('export interface PaletteActions {')
    const body = src.slice(start, src.indexOf('\n}\n', start))
    const members = [...body.matchAll(/^  ([a-zA-Z]+)\(/gm)].map((m) => m[1])
    const mapped = new Set(V.VERBS.flatMap((v) => v.actions))
    const excluded = new Set(Object.keys(V.EXCLUDED_ACTIONS))
    const unaccounted = members.filter((m) => !mapped.has(m) && !excluded.has(m))
    const both = members.filter((m) => mapped.has(m) && excluded.has(m))
    const phantom = [...mapped, ...excluded].filter((m) => !members.includes(m))
    ok('closure.1 every PaletteActions member is either mapped by a verb or on the excluded list with a reason — never both, never neither — and neither list names a member that does not exist',
      members.length > 40 && unaccounted.length === 0 && both.length === 0 && phantom.length === 0 &&
        Object.values(V.EXCLUDED_ACTIONS).every((r) => typeof r === 'string' && r.length > 10),
      JSON.stringify({ members: members.length, unaccounted, both, phantom }))
  }

  // table.1 — the destructive flag is DATA on the table, and the five the
  // spec names carry it; a verb's refusals are sentences with a fix.
  {
    const d = (id) => V.verbById(id)?.destructive === true
    // There is deliberately NO `kill`: a process's lifetime is its panel's (the
    // two-lifetimes rule) and pty.kill keeps exactly two callers; `close` is
    // the dispose and `interrupt` is the stop. Asserted absent, so a later
    // hand does not add a third pty.kill caller through a verb.
    ok('table.1 close, reset-canvas, discard and remove-worktree are flagged destructive; focus, type, submit, send, interrupt, read and set-setting are not; there is no kill verb; every verb has a label and args',
      d('close') && V.verbById('kill') === undefined && !d('interrupt') && d('reset-canvas') && d('discard') && d('remove-worktree') &&
        !d('focus') && !d('type') && !d('submit') && !d('send') && !d('read') && !d('set-setting') &&
        V.VERBS.every((v) => typeof v.label === 'string' && Array.isArray(v.args) && typeof v.destructive === 'boolean'),
      JSON.stringify(V.VERBS.map((v) => `${v.id}${v.destructive ? '!' : ''}`)))
  }

  // plan.1 — build, refuse by name, and the confirmation step a destructive
  // verb owes. `parsePlanLine` is the palette's typed line.
  {
    const good = P.buildPlan(P.parsePlanLine('focus ch1; send ch1 hello there'), FACTS)
    const unknown = P.buildPlan(P.parsePlanLine('frobnicate ch1'), FACTS)
    const missing = P.buildPlan(P.parsePlanLine('send ch1'), FACTS)
    const noPanel = P.buildPlan(P.parsePlanLine('focus zz9'), FACTS)
    const destructive = P.buildPlan(P.parsePlanLine('close ch1'), FACTS)
    ok('plan.1 a plan of two steps binds its arguments in order; an unknown verb, a missing argument and an unknown panel refuse BY NAME with a fix; a destructive step is given a confirmation step naming the verb and its target',
      good.kind === 'plan' && good.plan.steps.length === 2 && good.plan.steps[1].args.text === 'hello there' && good.plan.steps.every((s) => s.confirm === undefined) &&
        unknown.kind === 'refused' && /frobnicate/.test(unknown.reason) && typeof unknown.fix === 'string' &&
        missing.kind === 'refused' && /text/.test(missing.reason) &&
        noPanel.kind === 'refused' && /zz9/.test(noPanel.reason) &&
        destructive.kind === 'plan' && destructive.plan.steps[0].confirm !== undefined && /close/.test(destructive.plan.steps[0].confirm.reason) && /ch1/.test(destructive.plan.steps[0].confirm.reason),
      JSON.stringify({ good, unknown, missing, noPanel, destructive }))
  }

  // destructive.1 — the runtime will not skip the confirmation: an
  // unacknowledged destructive step executes nothing and refuses by name;
  // acknowledged, it runs; the non-destructive step before it ran either way.
  {
    const built = P.buildPlan(P.parsePlanLine('focus ch1; close ch1'), FACTS)
    const ran = []
    const exec = (step) => { ran.push(step.verb); return { kind: 'ran' } }
    const refused = await P.runPlan(built.plan, exec, { acknowledged: false })
    const ranBefore = ran.slice()
    const done = await P.runPlan(built.plan, exec, { acknowledged: true })
    ok('destructive.1 a destructive step without its acknowledged confirmation is refused by name and executes nothing, the step before it having run; acknowledged, the whole plan runs and reports each step in the state vocabulary',
      ranBefore.join(',') === 'focus' && refused.steps[1].kind === 'refused' && /confirm/.test(refused.steps[1].reason) &&
        ran.join(',') === 'focus,focus,close' && done.steps.every((s) => s.kind === 'ran') && typeof done.summary === 'string' && /2 steps/.test(done.summary),
      JSON.stringify({ ranBefore, ran, refused, done }))
  }

  // type.1 — control characters never reach a panel through `type`; Enter is
  // `submit`, its own verb. A CR typed into a shell runs whatever preceded it.
  {
    const stripped = V.stripControl('ls -la\r\n\x03\x1b[Arm -rf /\x7f')
    const typed = P.buildPlan(P.parsePlanLine('type ag1 echo hi\r'), FACTS)
    const submit = V.verbById('submit')
    ok('type.1 stripControl removes every C0 byte and DEL (CR, LF, ETX, ESC), a typed step carries the stripped text, and submit is a separate verb that takes only a panel',
      stripped === 'ls -la[Arm -rf /' && typed.kind === 'plan' && typed.plan.steps[0].args.text === 'echo hi' &&
        submit !== undefined && submit.args.length === 1 && submit.args[0].kind === 'panel' && !submit.destructive,
      JSON.stringify({ stripped, typed }))
  }

  // type.2 — WHO may be typed into is decided by the panel's kind through
  // AGENT_CAPABILITIES' keys, never by looking at the command string.
  {
    const shell = P.buildPlan(P.parsePlanLine('type sh1 hello'), FACTS)
    const agent = P.buildPlan(P.parsePlanLine('type ag1 hello'), FACTS)
    const chat = P.buildPlan(P.parsePlanLine('type ch1 hello'), FACTS)
    const review = P.buildPlan(P.parsePlanLine('type rv1 hello'), FACTS)
    const file = P.buildPlan(P.parsePlanLine('type f1 hello'), FACTS)
    ok('type.2 a plain shell, a review node and a file panel refuse `type` by name (the fix names an agent panel); a claude terminal and a chat accept it',
      shell.kind === 'refused' && /sh1/.test(shell.reason) && /agent/.test(shell.fix) &&
        review.kind === 'refused' && file.kind === 'refused' &&
        agent.kind === 'plan' && chat.kind === 'plan',
      JSON.stringify({ shell, agent: agent.kind, chat: chat.kind, review: review.kind, file: file.kind }))
  }

  // settings.1 — the closed list a plan may write. A ceiling a plan can raise
  // is no ceiling; a credential-adjacent key is not a plan's to touch.
  {
    const budget = P.buildPlan(P.parsePlanLine('set-setting agents.budgetUsd 1000'), FACTS)
    const concurrent = P.buildPlan(P.parsePlanLine('set-setting agents.maxConcurrent 99'), FACTS)
    const vault = P.buildPlan(P.parsePlanLine('set-setting vault.root /'), FACTS)
    const unknown = P.buildPlan(P.parsePlanLine('set-setting nope.key 1'), FACTS)
    const theme = P.buildPlan(P.parsePlanLine('set-setting appearance.theme dark'), FACTS)
    const writable = S.SETTINGS.filter((d) => d.planWritable === true).map((d) => d.id)
    ok('settings.1 agents.budgetUsd, agents.maxConcurrent and vault.root refuse by name; an unknown key refuses; appearance.theme is writable; the writable list is short and holds no agents.* or vault.* key',
      budget.kind === 'refused' && /agents\.budgetUsd/.test(budget.reason) && concurrent.kind === 'refused' && vault.kind === 'refused' && unknown.kind === 'refused' &&
        theme.kind === 'plan' && theme.plan.steps[0].args.value === 'dark' &&
        writable.length > 3 && writable.length < 15 && writable.every((id) => !id.startsWith('agents.') && !id.startsWith('vault.') && !id.startsWith('session.')),
      JSON.stringify({ budget: budget.reason, writable }))
  }

  // gate.1 — pane content is redacted before it leaves the app. A token is
  // planted in a REAL scrollback log and read back through the outward gate.
  {
    const dir = mkdtempSync(join(tmpdir(), 'tc verbs gate '))
    try {
      const log = M.scrollback.createScrollbackLog({ dir })
      const token = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
      await log.append('p1', `$ cat .env\nGITHUB_TOKEN=${token}\n$ echo done\n`)
      const tail = await log.tail('p1', 50)
      const handed = O.outward(tail.join('\n'), 'panel p1')
      ok('gate.1 a GitHub token planted in a panel\'s scrollback does not appear in what the outward gate hands back; the count says one; the note names the source and the count',
        !handed.text.includes(token) && /redacted github token/.test(handed.text) && handed.redacted === 1 &&
          /panel p1/.test(handed.note) && /1 /.test(handed.note) && handed.text.includes('echo done'),
        JSON.stringify(handed))
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }

  // gate.2 — the gate is the only door OUT for a READER of pane/chat text.
  // `redactSecrets` may be called by the gate, by the memory store's write
  // scrub (a store, not a reader) and — as of M112 — by `main/telemetry.ts`'s
  // `scrubEvent`, a third caller on a genuinely different data path: an
  // exception VALUE the Sentry SDK is about to hand to a third-party service,
  // never a panel's tail or a chat's last answer. Widening this allowlist by
  // NAME (rather than loosening the assertion to "at least these two") is the
  // point — a future caller still has to be added here on purpose, the same
  // way EXCLUDED_ACTIONS names a refusal rather than defaulting to open.
  {
    const { readdirSync, statSync } = require('node:fs')
    const root = join(__dirname, '..', 'src')
    const files = []
    const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n)) files.push(p) } }
    walk(root)
    const callers = files.filter((f) => /redact(?:Secrets|Cut|Clip)\(/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ''))).map((f) => f.slice(root.length + 1)).sort()
    const readers = files.filter((f) => /scrollback\.tail\(|lastAssistantText\(/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(root.length + 1)).sort()
    // `useBoardVerbs.ts` is named here for a RELOCATION, not a new reader: the
    // one `lastAssistantText` call it holds is `taskContextFor`'s `account`,
    // which was exempt under `Canvas.tsx` before that contiguous run was lifted
    // out. It is a DISPLAY read — the review node renders it as the agent's own
    // account, labelled "not evidence", and it reaches no exporter. Every path
    // that carries a task's text OUT (portable, pack, deck, panel search) is in
    // main and is gated there, which is why the exemption is by name and travels
    // with the code rather than being widened to a directory.
    //
    // ...and its name ALONE is not enough, unlike every other entry here. The
    // other exempt files are display or storage modules with no way out;
    // `useBoardVerbs.ts` is where the board's OUTBOUND verbs live, beside
    // `board.openPr` (a branch pushed and a body POSTed), `board.commentPr` and
    // `agentSession.send`. None of them carries `account` today. A later edit
    // that piped a chat's last answer into a PR body would be exactly the
    // silent widening this check exists to catch, and a whole-file exemption
    // would swallow it with nothing going red. So the exemption is PINNED to
    // the one read it was granted for: a second reader in this file fails here
    // and has to be justified on its own, the same way a new `redactSecrets`
    // caller has to be added to the list below by name.
    const boardVerbsReads = (readFileSync(join(root, 'renderer', 'canvas', 'useBoardVerbs.ts'), 'utf8')
      .match(/scrollback\.tail\(|lastAssistantText\(/g) ?? []).length
    // EXACT paths, not a regex alternation, and this is the second thing this
    // entry has had to learn. The alternation that lived here carried ten
    // alternatives of which only five still matched a reader, and four of the
    // dead ones — `ScrollbackPanel`, `TerminalPanel`, `useCanvasTestHooks`,
    // `search` — were unanchored SUBSTRINGS. `search` would have exempted any
    // future path containing that word, so a `shell/searchbar.tsx` that read a
    // chat's last answer and posted it somewhere would have let itself through
    // this check by its filename. An allowlist whose entries rot into wildcards
    // is worse than no allowlist, because it still reads as one.
    //
    // Each path below reads pane or chat text to put it on THIS screen, to hold
    // it, or to carry it between processes — never to hand to another reader:
    //   main/ipc.ts               the SCROLLBACK_TAIL handler, transport only
    //   canvas/Canvas.tsx         the rest layer's last line, per panel
    //   canvas/useBoardVerbs.ts   taskContextFor's `account` (see above)
    //   chat/chat-store.ts        where lastAssistantText is DEFINED
    //   session/scrollback-store.ts  the renderer's own tail mirror
    const DISPLAY_READERS = [
      'main/ipc.ts',
      'renderer/canvas/useBoardVerbs.ts',
      // M507. Was Canvas.tsx: the rail's last line said (M105), a DISPLAY of
      // the chat's own answer, left with the run rows. Same reader, new path.
      'renderer/canvas/useRunRows.ts',
      'renderer/chat/chat-store.ts',
      'renderer/session/scrollback-store.ts'
    ]
    const unguarded = readers.filter((f) => !/outward\(/.test(readFileSync(join(root, f), 'utf8')) && !DISPLAY_READERS.includes(f))
    // ...and the list may not rot the other way either: an entry that is no
    // longer a reader is a name nobody is checking, which is how five of the
    // ten got there. A file that stops reading pane text gets removed from
    // here in the same commit.
    const staleExemptions = DISPLAY_READERS.filter((f) => !readers.includes(f))
    // M189 and M190 add the fifth and SIXTH callers by name, which is what
    // this allowlist is for. `shared/portable.ts` scrubs every string that
    // travels in an export and reports the count on the record; it cannot go
    // through `outward`, which answers one text and one note, because an
    // export is a structure scrubbed field by field whose count is part of the
    // file. `shared/feedback.ts` scrubs a draft whose count is stated IN the
    // draft, so the person can see what was taken out before they send it.
    // M251 adds the SEVENTH by name: `main/deck-export.ts` writes a .pptx, a
    // structure like the portable file, so it scrubs title, bullets, body,
    // alt text and notes one field at a time and reports the count in its
    // export sentence — `outward`'s one-text-one-note answer cannot say that.
    // M253 adds the SEVENTH: `shared/pack.ts` scrubs a pack's workflows,
    // prompts and presets field by field for the same reason portable.ts
    // does — the count is part of the file.
    // M255 (merge): M251's deck-export and M253's pack are BOTH the seventh on
    // their own branches; merged, the list is eight, each named for its reason.
    // M724 removed decks, and `main/deck-export.ts` left the list with them.
    // The Team view adds `main/presence/presence-hub.ts` by name: it is where
    // a task title and a canvas snapshot's panel titles LEAVE the machine for
    // teammates, scrubbed field by field with the count on the snapshot (the
    // observer's status line says it) — a structure, like portable.ts.
    // M372 adds `main/run-ledger.ts` by name: a terminal's command line, a
    // tool row's quoted command and a permission record all land on disk
    // there, scrubbed on the way with the count on each row.
    // M369 adds `main/decision-audit.ts` by name: a person's decisions go to
    // disk there, and a permission record can quote the command it allowed,
    // so each row's words are scrubbed on the way and the count rides the row.
    // M376 adds `main/team-ask-router.ts` by name: an agent's permission
    // request (the command it would run) leaves for the team's server there,
    // scrubbed on the way with the count on the ask a teammate reads.
    // M1030 adds `shared/rooms/text.ts` by name: what a room remembers, why the
    // lead did something and what a breaker found are agents' words that a
    // layout file keeps and an agent later reads back, so they are scrubbed
    // before they are kept. The placeholder in the sentence is the count.
    // M1110 adds `renderer/one/room/words.ts` by name: it cuts an agent's words and a check's
    // output short before the room keeps them, and half a secret is no longer one a scrubber knows.
    // M1230 adds `shared/answers/judge.ts` for the same reason: titles and commands go to the lead's planner, cut to a line each.
    // M1200 adds `main/browser-engine.ts` by name: what a web page says about itself (its address, its title, a
    // button's name) and what an agent typed go to the agent, to the person and to the record from there.
    // M1300 adds `shared/moving/words.ts` for the same reason: a title or a note's first line becomes a room's name, cut to fit.
    ok('gate.2 redactSecrets has exactly its named callers (M376\'s team ask router, whose one-line summary of a permission request is scrubbed on its way to the team\'s server with the count on the ask, M372\'s run ledger, whose command lines and event words are scrubbed on their way to disk with the count on each row, M369\'s decision audit, whose rows are scrubbed on their way to disk with the count on each, the outward gate, the memory store\'s write scrub, M570\'s lesson store, whose lessons are scrubbed field by field on their way to disk (an agent reads them back) with the count on each, telemetry\'s event scrubber, M122\'s panel search — pane content leaving through main — M189\'s portable export, which scrubs field by field and reports its count, M190\'s feedback draft, whose count is stated in the draft itself, M251\'s deck export to .pptx, scrubbed field by field with its count in the export sentence, M253\'s pack export, scrubbed and counted like the portable file, D13\'s work search — task briefs and retained outcomes read into palette rows, scrubbed and counted like the panel search — and the presence hub, where a task title and an observed canvas snapshot leave for teammates, scrubbed field by field with the snapshot\'s count, and the shared canvas\'s binding, where a panel title is written into the workspace doc for teammates, scrubbed as it is written, and the world view\'s real feed, where an agent\'s thought, message and tool line are scrubbed on their way to a card before they are clipped), and every module that reads a panel\'s tail or a chat\'s last answer for another reader calls outward',
      JSON.stringify(callers) === JSON.stringify(['main/browser-engine.ts', 'main/decision-audit.ts', 'main/lesson-store.ts', 'main/memory-store.ts', 'main/panel-search.ts', 'main/presence/canvas-sync.ts', 'main/presence/presence-hub.ts', 'main/run-ledger.ts', 'main/team-ask-router.ts', 'main/telemetry.ts', 'renderer/one/room/words.ts', 'shared/answers/judge.ts', 'shared/feedback.ts', 'shared/moving/words.ts', 'shared/outward.ts', 'shared/pack.ts', 'shared/portable.ts', 'shared/redact.ts', 'shared/rooms/text.ts', 'shared/work-search.ts', 'shared/world-feed.ts']) && unguarded.length === 0 && boardVerbsReads === 1 && staleExemptions.length === 0,
      JSON.stringify({ callers, readers, unguarded, boardVerbsReads, staleExemptions }))
  }

  // routine.1 (M101) — the save-time refusal against M96's table: a
  // destructive verb in the plan line, a teammate that may not be
  // scheduled, an interval under the floor, an empty prompt — each by name.
  {
    const R = M.routines
    const has = R && typeof R.routineRefusal === 'function'
    const ada = { name: 'ada', scheduling: true }
    const base = { id: 'r', name: 'nightly', teammateId: 't1', everyMs: 600000, prompt: 'summarise the day', paused: false }
    const okR = has ? R.routineRefusal(base, ada) : 'no module'
    const destructive = has ? R.routineRefusal({ ...base, plan: 'close ch1' }, ada) : 'no module'
    const benign = has ? R.routineRefusal({ ...base, plan: 'focus ch1' }, ada) : 'no module'
    const unknownVerb = has ? R.routineRefusal({ ...base, plan: 'frobnicate ch1' }, ada) : 'no module'
    const noSchedule = has ? R.routineRefusal(base, { name: 'bo', scheduling: false }) : 'no module'
    const tooFast = has ? R.routineRefusal({ ...base, everyMs: 1000 }, ada) : 'no module'
    const empty = has ? R.routineRefusal({ ...base, prompt: '  ' }, ada) : 'no module'
    const missed = has ? [R.missedAt({ ...base, lastRun: { at: 100, outcome: 'started' } }, 100 + 600000 + 1), R.missedAt({ ...base, lastRun: { at: 100, outcome: 'started' } }, 100 + 10), R.missedAt({ ...base, paused: true, lastRun: { at: 100, outcome: 'started' } }, 1e9), R.missedAt(base, 1e9)] : []
    ok('routine.1 a plain routine saves; a destructive verb in its plan line is refused naming the verb; a benign verb line passes; an unknown verb is refused as itself; a teammate without scheduling is refused naming it; an interval under the floor and an empty prompt are refused by name; missedAt answers the due tick that fell in the past, null when on time, paused, or never run',
      has && okR === null && /close/.test(destructive) && /destructive/.test(destructive) && benign === null && /frobnicate/.test(unknownVerb) &&
        /bo/.test(noSchedule) && /schedul/.test(noSchedule) && /minute/.test(tooFast) && /prompt/.test(empty) &&
        missed[0] === 100 + 600000 && missed[1] === null && missed[2] === null && missed[3] === null && R.ROUTINE_PROMPT.includes('irreversible actions stay behind confirmation'),
      JSON.stringify({ okR, destructive, benign, unknownVerb, noSchedule, tooFast, empty, missed }))
  }

  // gate.3 (M103) — the browser pane's read is a reader too, and the only
  // module that evaluates script in a guest. `executeJavaScript(` appears in
  // exactly one source file, and that file calls `outward(` — so a second
  // reader of a page, added later without the gate, fails this build rather
  // than handing a page's text out unscrubbed with no symptom at all.
  {
    const { readdirSync, statSync } = require('node:fs')
    const root = join(__dirname, '..', 'src')
    const files = []
    const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n)) files.push(p) } }
    walk(root)
    const strip = (t) => t.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    const evaluators = files.filter((f) => /executeJavaScript\(/.test(strip(readFileSync(f, 'utf8')))).map((f) => f.slice(root.length + 1)).sort()
    let reader = ''
    try { reader = strip(readFileSync(join(root, 'main', 'browser-read.ts'), 'utf8')) } catch {}
    ok('gate.3 main/browser-read.ts is the only source file that evaluates script in a guest page, and it passes what it reads through outward',
      JSON.stringify(evaluators) === JSON.stringify(['main/browser-read.ts']) && /outward\(/.test(reader) && /innerText/.test(reader),
      JSON.stringify({ evaluators, callsOutward: /outward\(/.test(reader) }))
  }

  // auto.1 (M97) — a mode is a plan with a turn limit; a mode holding a
  // destructive verb without its confirmation is refused by name.
  {
    const modes = Object.keys(A.AUTO_MODES)
    const each = modes.map((m) => A.validateAutoMode(A.AUTO_MODES[m], FACTS))
    const bad = A.validateAutoMode({ ...A.AUTO_MODES.complete, steps: [{ verb: 'close', args: { panel: 'ch1' } }] }, FACTS)
    const custom = A.autoPlanOf('custom', 'ch1', 'fix the flaky test')
    ok('auto.1 the four modes (complete, harden, review, custom) each validate as a plan with a positive turn limit; a mode carrying a destructive verb without its confirmation is refused naming the verb; a custom task rides its opening prompt and every prompt names the done marker',
      modes.join(',') === 'complete,harden,review,custom' && each.every((r) => r.kind === 'ok') &&
        modes.every((m) => A.AUTO_MODES[m].turnLimit > 0) &&
        bad.kind === 'refused' && /close/.test(bad.reason) &&
        /fix the flaky test/.test(custom.opening) && [custom.opening, custom.continuation].every((p) => p.includes(A.AUTO_DONE_MARKER)),
      JSON.stringify({ each, bad, custom }))
  }

  // auto.2 — the chip's words, one function, three resolutions.
  {
    const running = A.autoChipWords({ mode: 'complete', turn: 2, limit: 8, state: 'running' })
    const done = A.autoChipWords({ mode: 'harden', turn: 3, limit: 8, state: 'done' })
    const stuck = A.autoChipWords({ mode: 'review', turn: 4, limit: 4, state: 'stuck', reason: 'limit' })
    const perm = A.autoChipWords({ mode: 'review', turn: 1, limit: 4, state: 'stuck', reason: 'permission' })
    ok('auto.2 the chip reads `auto · <mode> · n/limit` while running, `done` when done, and `stuck — <why>` with a reason a person can act on',
      running === 'auto · complete · 2/8' && done === 'auto · harden · done' && /^auto · review · stuck: limit/.test(stuck) && /permission/.test(perm),
      JSON.stringify({ running, done, stuck, perm }))
    // M356 — auto.parts.1. A resolved chip in a narrow header keeps what the
    //     run came to (the head never clips) and gives its tail first; a
    //     running chip keeps its whole words. The title keeps autoChipWords.
    const P = A.autoChipParts
    const parts = [
      P({ mode: 'complete', turn: 2, limit: 8, state: 'running' }),
      P({ mode: 'harden', turn: 3, limit: 8, state: 'done' }),
      P({ mode: 'review', turn: 4, limit: 4, state: 'stopped' }),
      P({ mode: 'complete', turn: 0, limit: 8, state: 'stuck', reason: 'cap' })
    ]
    ok('auto.parts.1 a resolved chip\'s head says what the run came to (auto done, auto stopped, auto stuck) and its tail the mode or why; a running chip is one part, its whole words',
      parts[0].head === running && parts[0].tail === '' && parts[1].head === 'auto done' && parts[1].tail === ' · harden' &&
        parts[2].head === 'auto stopped' && parts[3].head === 'auto stuck' && parts[3].tail === ' — cap reached',
      JSON.stringify(parts))
  }

  // M149 — executor.1 (the Act II critic). Every verb the table advertises has
  // an ARM in the executor: `closure.1` proves the table covers the interface,
  // and nothing proved the executor covers the table — `workspace-from-template`
  // sat in the table and fell to `has no executor` at run time.
  //
  // Read across the palette-action MODULE SET rather than one file. The verbs
  // hook was split by domain, and the arms live in `palette-actions/executor.ts`
  // — but a future move may put one elsewhere in that directory, and this check
  // must keep counting arms rather than tracking a filename. Same reason
  // `verify:panels` 94 reads the canvas DIRECTORY for `registry.dispose`.
  {
    const fs = require('node:fs'), path = require('node:path')
    const dir = path.join(__dirname, '..', 'src', 'renderer', 'canvas', 'palette-actions')
    const src = fs.readdirSync(dir).filter((f) => f.endsWith('.ts'))
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')
    const ids = V.VERBS.map((v) => v.id)
    const registryDispatch = src.includes('CREATABLE_OBJECTS.find((entry) => entry.verb === step.verb)') && src.includes('self.createObject(creation.id, a.value)')
    const missing = ids.filter((id) => !src.includes(`case '${id}'`) && !(registryDispatch && V.CREATABLE_OBJECTS.some((entry) => entry.verb === id && typeof entry.create === 'function')))
    ok('executor.1 every verb has an executor case or an executable creation registry entry routed by the shared dispatcher',
      ids.length > 0 && missing.length === 0, JSON.stringify({ ids: ids.length, missing }))
  }

  // slices.1 — the palette-action slices PARTITION the actions object.
  //
  // `usePaletteActions` builds one object by `Object.assign`ing each slice onto
  // it, and Object.assign is silent about a collision: two slices declaring the
  // same verb means whichever runs last wins, with no error anywhere and the
  // other implementation simply never called. TypeScript cannot see it — each
  // slice type-checks against its own `Pick`, and the composition is an assign
  // rather than a spread into a checked literal.
  //
  // The MISSING direction is already a compile error (`EveryVerbIsCovered` in
  // usePaletteActions.ts). This is the duplicate direction, which is not.
  {
    const fs = require('node:fs'), path = require('node:path')
    const dir = path.join(__dirname, '..', 'src', 'renderer', 'canvas', 'palette-actions')
    const owners = new Map()
    const duplicated = []
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.ts') && n !== 'types.ts')) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8')
      const from = text.indexOf('= Pick<PaletteActions,')
      if (from < 0) continue
      for (const m of text.slice(from, text.indexOf('\n>\n', from)).matchAll(/\|\s*'([^']+)'/g)) {
        if (owners.has(m[1])) duplicated.push(`${m[1]}: ${owners.get(m[1])} and ${f}`)
        owners.set(m[1], f)
      }
    }
    ok('slices.1 every palette-action verb is declared by exactly one slice — Object.assign would let a second one silently win',
      owners.size > 0 && duplicated.length === 0,
      JSON.stringify({ verbs: owners.size, slices: new Set(owners.values()).size, duplicated }))
  }

  // M180. Agent admission checks the entire plan before any operation runs.
  {
    const calls = []
    const facts = { panels: [{ id: 'p1', kind: 'terminal', agent: 'claude' }] }
    const execute = async (step) => { calls.push(step.verb); return { kind: 'ran' } }
    const run = P.runAgentPlan
    const refused = typeof run === 'function' ? await run('focus p1; close p1', facts, execute) : null
    ok('agent-door.1 a destructive later step prevents every earlier side effect',
      refused?.kind === 'refused' && calls.length === 0, JSON.stringify({ refused, calls }))
    const valid = typeof run === 'function' ? await run('focus p1', facts, execute) : null
    ok('agent-door.2 a validated agent plan executes through the supplied shared executor',
      valid?.kind === 'ran' && calls.join(',') === 'focus', JSON.stringify({ valid, calls }))
    calls.length = 0
    const over = typeof run === 'function' ? await run(Array(17).fill('focus p1').join(';'), facts, execute) : null
    ok('agent-door.3 the renderer also refuses an oversized plan before executing',
      over?.kind === 'refused' && calls.length === 0, JSON.stringify({ over, calls }))
  }

  {
    const token = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    const reply = typeof P.runAgentPlan === 'function' ? await P.runAgentPlan(`type p1 ${token}`, { panels: [{ id: 'p1', kind: 'chat' }] }, async () => ({ kind: 'ran', note: token })) : null
    ok('agent-door.4 outgoing summaries and executor notes scrub planted secrets', reply?.kind === 'ran' && !JSON.stringify(reply).includes(token), JSON.stringify(reply))
    // M180 (the critic's finding 1). A terminal agent's permission question
    // is a menu whose default is Yes: `submit` — or `type y; submit` — against
    // a panel in wants-you is the approval M76 keeps human-owned. The agent
    // door refuses it before ANY step runs; the palette's runner (a person
    // typed the line) is untouched.
    const waiting = { panels: [{ id: 'ag1', kind: 'terminal', agent: 'claude-code', state: 'wants-you' }, { id: 'ag2', kind: 'terminal', agent: 'claude-code', state: 'busy' }] }
    const answered = []
    const record = async (step) => { answered.push(step.verb + ' ' + step.args.panel); return { kind: 'ran' } }
    const viaAgent = await P.runAgentPlan('focus ag1; type ag1 y; submit ag1', waiting, record)
    const ranBeforeRefusal = answered.length
    // `interrupt` is the third human-answer verb (Ctrl-C into a prompt is an answer too): refused the same way.
    const viaInterrupt = await P.runAgentPlan('interrupt ag1', waiting, record)
    const ranBeforeInterrupt = answered.length
    const busyOk = await P.runAgentPlan('type ag2 hello; submit ag2', waiting, record)
    const viaPalette = await P.runPlan(P.buildPlan(P.parsePlanLine('submit ag1'), waiting).plan, record, { acknowledged: false })
    ok('agent-door.5 the agent door refuses type, submit and interrupt against a panel waiting for a person, before any step, while the palette runner still answers',
      viaAgent?.kind === 'refused' && /waiting for a person/.test(viaAgent.reason) && ranBeforeRefusal === 0 &&
        viaInterrupt?.kind === 'refused' && /waiting for a person/.test(viaInterrupt.reason) && ranBeforeInterrupt === 0,
      JSON.stringify({ viaAgent, ranBeforeRefusal, viaInterrupt, ranBeforeInterrupt }))
    // The two halves that must still work: a busy panel takes the line, and the palette answers.
    ok('agent-door.5b a busy panel is typed into through the door and the palette answers a waiting one',
      busyOk?.kind === 'ran' && viaPalette.steps.every((s) => s.kind === 'ran') && answered.includes('submit ag1') && answered.includes('type ag2'), JSON.stringify({ busyOk, answered }))

    // M180 (finding 2). A place-bounded teammate reaches this door with its
    // panel's token; the caller rides to the executor and a session-opening
    // verb is refused by name, where a read or a focus still runs.
    answered.length = 0
    const mate = { panelId: 'c9', teammateId: 'ada' }
    const mateChat = await P.runAgentPlan('focus ag2; new-chat', waiting, record, mate)
    const ranBeforeMateRefusal = answered.length
    // A setting is the person's too: refused for a teammate before any step (the `settings.1` writable list is the palette's own gate).
    const mateSetting = await P.runAgentPlan('focus ag2; set-setting appearance.theme dark', waiting, record, mate)
    const ranBeforeSetting = answered.length
    const mateFocus = await P.runAgentPlan('focus ag2', waiting, record, mate)
    const personChat = await P.runAgentPlan('new-chat', waiting, async () => ({ kind: 'ran', note: 'c1' }), { panelId: 'n1' })
    ok('agent-door.6 a teammate caller cannot open sessions or change settings through the door, before any step; a person\'s panel can',
      mateChat?.kind === 'refused' && /teammate/.test(mateChat.reason) && ranBeforeMateRefusal === 0 &&
        mateSetting?.kind === 'refused' && /teammate/.test(mateSetting.reason) && ranBeforeSetting === 0 &&
        mateFocus?.kind === 'ran' && personChat?.kind === 'ran', JSON.stringify({ mateChat, ranBeforeMateRefusal, mateSetting, ranBeforeSetting, mateFocus, personChat }))

    // closure.v9.1 — the doors as FACTS, not declarations (the critic): the
    // palette id must be a row `commands.ts` builds, the agent string must
    // bind through buildPlan, and the workflow omission must carry its owner.
    // M409 (the critic asked why this stays honest when ⌘K hides rows): a
    // row HIDDEN AT REST is still a door, because hiddenAtRest drops a row
    // from the empty-query list and never from search — `verify:palette`
    // palette.rest.2 runs every hidden row's own title through filterCommands
    // and requires it found with the same reason. Reading the id as text here
    // proves the row is built; rest.2 proves a person can reach it.
    const doors = V.V9_DOORS
    const legacy = ["focus", "start", "spawn", "type", "submit", "send", "interrupt", "restart", "read", "set-setting", "lock", "unlock", "pin", "unpin", "maximise", "restore", "tidy", "zoom-fit", "workspace-from-template", "zoom-reset", "workspace", "review", "run-template", "close", "reset-canvas", "discard", "remove-worktree", "dispatch", "board"]
    const ids = V.VERBS.map((verb) => verb.id).filter((id) => !legacy.includes(id))
    const commandsSrc = require('./lib/palette-src.cjs').paletteSource()
    const librarySrc = readFileSync(join(__dirname, '..', 'src', 'shared', 'template-library.ts'), 'utf8')
    // M186. The fixture holds one panel of every kind a v9 door's example
    // line names, because a verb whose first argument is a PANEL cannot bind
    // against an empty canvas — and "the example does not bind" would then be
    // reported for a door that works.
    const facts = { panels: [{ id: 'img1', kind: 'image' }, { id: 'nt1', kind: 'note' }, { id: 'wk1', kind: 'work' }, { id: 'f1', kind: 'file' }, { id: 'ch1', kind: 'chat' }], templates: [{ id: 't1' }] }
    const created = []
    const creationRows = M.commands.creationCommands({ noteRoot: '/tmp', actions: { createObject: async (id) => { created.push(id); return { kind: 'ran' } } } })
    for (const row of creationRows) row.run()
    ok('creation.registry.2 real palette rows execute every registry creation in registry order',
      JSON.stringify(created) === JSON.stringify(V.CREATABLE_OBJECTS.map((entry) => entry.id)) &&
      creationRows.every((row, i) => row.id === V.CREATABLE_OBJECTS[i].palette))
    const verdicts = ids.map((id) => {
      const d = doors?.[id]
      const paletteRow = typeof d?.palette === 'string' && (commandsSrc.includes(`id: '${d.palette}'`) || creationRows.some((row) => row.id === d.palette && typeof row.run === 'function'))
      const agentLine = typeof d?.agent === 'string' && d.agent.startsWith('tc plan ') ? d.agent.slice('tc plan '.length) : null
      const bound = agentLine !== null ? P.buildPlan(P.parsePlanLine(agentLine), facts) : null
      // M188. The workflow door is REAL for every verb but one: an `action`
      // node holds a verb line and runs it through the same executor, so the
      // door is asserted the way the agent door is — the line the row names
      // must BIND — plus the kind must exist in the library a person drags
      // from. `node-test` alone keeps an owed door, and its reason is not the
      // executor's absence but a loop with no stop.
      // A canvas door is a gesture STRING, or an OWED object naming a later milestone — the debt as data (the M182 critic); never an empty label.
      const canvasDoor = typeof d?.canvas === 'string' ? d.canvas.length > 0 : typeof d?.canvas?.reason === 'string' && /^M\d+$/.test(String(d.canvas.due))
      // An action node's line is the part after the colon; it must bind
      // exactly as the agent line does, and `action` must be a kind the
      // library offers (a door nobody can drag is not a door).
      const workflowLine = typeof d?.workflow === 'string' && d.workflow.includes(': ') ? d.workflow.slice(d.workflow.indexOf(': ') + 2) : null
      const workflowBound = workflowLine === null ? null : P.buildPlan(P.parsePlanLine(workflowLine), facts)
      const workflowDoor = typeof d?.workflow === 'string'
        ? workflowBound?.kind === 'plan' && workflowBound.plan.steps[0]?.verb === id && librarySrc.includes("kind: 'action'")
        : typeof d?.workflow?.reason === 'string' && d.workflow.due === V.WORKFLOW_EXECUTOR_DUE
      return { id, paletteRow, agentBinds: bound?.kind === 'plan' && bound.plan.steps[0]?.verb === id, canvas: canvasDoor, canvasOwed: typeof d?.canvas === 'object' ? d.canvas.due : undefined, workflowOwed: workflowDoor }
    })
    ok('closure.v9.1 every v9 verb names a real palette row, an agent line that binds to it, a canvas gesture (or an owed one with its due milestone) and a WORKFLOW door — an action node whose line binds to the same verb, with `action` a kind the library offers — or, for node-test alone, an owned omission with its reason',
      ids.length > 0 && verdicts.every((v) => v.paletteRow && v.agentBinds && v.canvas && v.workflowOwed), JSON.stringify(verdicts))
    // M258 — fit-task.doors.1. Fit task is a VERB, so it takes all four
    // doors: the HUD's Fit task button, the `task.fit` palette row, `tc plan
    // fit-task` and an action node holding the same line. Named apart from
    // closure.v9.1 so a missing verb reads as its own red, not as a long
    // verdict list with one false in it.
    const fitDoor = doors?.['fit-task']
    const fitBound = V.VERBS.some((v) => v.id === 'fit-task') ? P.buildPlan(P.parsePlanLine('fit-task'), facts) : null
    // The board's verbs live in `useBoardVerbs.ts`, not `Canvas.tsx`: the
    // contiguous run that installs them into `boardVerbsRef` was lifted there
    // whole. The install is still a render-time statement in the same order —
    // only the file changed.
    const verbsSrc = readFileSync(join(__dirname, '..', 'src', 'renderer', 'canvas', 'useBoardVerbs.ts'), 'utf8')
    const hudSrc = readFileSync(join(__dirname, '..', 'src', 'renderer', 'canvas', 'CanvasHud.tsx'), 'utf8')
    const fitTaskFn = verbsSrc.match(/boardVerbsRef\.current\.fitTask = \(\) => \{[\s\S]*?\n  \}/)?.[0] ?? ''
    const fitTaskAt = hudSrc.indexOf('data-hud-fit-task')
    const fitAllAt = hudSrc.search(/data-hud-fit(?!-task)/)
    const fitBeforeAll = fitTaskAt !== -1 && fitAllAt !== -1 && fitTaskAt < fitAllAt
    ok('fit-task.doors.1 fit-task is a verb with a real HUD gesture, the task.fit palette row, an agent line and an action-node line that bind',
      fitDoor !== undefined && typeof fitDoor.canvas === 'string' && /HUD/.test(fitDoor.canvas) && fitDoor.palette === 'task.fit' &&
        commandsSrc.includes("id: 'task.fit'") && fitBound?.kind === 'plan' && fitBound.plan.steps[0]?.verb === 'fit-task' && fitDoor.workflow === 'an action node whose line is: fit-task',
      JSON.stringify({ fitDoor, fitBound }))
    // M480 — tonight.doors.1. Tonight is a VERB with all four doors: the New
    // task sheet's Run tonight line, the task.tonight row, `tc plan tonight`
    // and an action node holding `tonight stop`. A teammate's plan is refused
    // by name — a night of runs across every lane is the person's to start.
    const tonightDoor = doors?.['tonight']
    const tonightBound = P.buildPlan(P.parsePlanLine('tonight'), facts)
    const tonightStop = P.buildPlan(P.parsePlanLine('tonight stop'), facts)
    const sheetSrc = readFileSync(join(__dirname, '..', 'src', 'renderer', 'palette', 'StartWorkSheet.tsx'), 'utf8')
    const boardSrc = readFileSync(join(__dirname, '..', 'src', 'renderer', 'canvas', 'palette-actions', 'board.ts'), 'utf8')
    const teammateRefusal = tonightBound?.kind === 'plan' ? P.agentDoorRefusal(tonightBound.plan.steps[0], facts, { teammateId: 'tm1' }) : null
    ok('tonight.doors.1 tonight is a verb with a real New task gesture (wired on the typed door), the task.tonight row, an agent line and an action-node line (`tonight stop`) that bind, and a teammate caller is refused by name',
      tonightDoor !== undefined && tonightDoor.palette === 'task.tonight' && commandsSrc.includes("id: 'task.tonight'") && commandsSrc.includes("id: 'task.tonight-stop'") &&
        tonightBound?.kind === 'plan' && tonightBound.plan.steps[0]?.verb === 'tonight' && tonightStop?.kind === 'plan' && tonightStop.plan.steps[0]?.args.op === 'stop' &&
        sheetSrc.includes('data-start-tonight-run') && /runTonight: \(\) => self\.runTonight\(\)/.test(boardSrc) &&
        typeof teammateRefusal === 'string' && teammateRefusal.length > 0,
      JSON.stringify({ tonightDoor, tonightBound, tonightStop, teammateRefusal }))
    // M264 — Fit task lights the sticky lens; Fit task is primary in the HUD.
    ok('fit-task.stage.1 Fit task sets relatedItemId on a successful frame, and the HUD places Fit task before Fit all',
      /setRelatedItemId\(target\.itemId\)/.test(fitTaskFn) && fitBeforeAll,
      JSON.stringify({ lightsLens: /setRelatedItemId\(target\.itemId\)/.test(fitTaskFn), fitBeforeAll, fitTaskAt, fitAllAt }))
  }

  // M190 (the Acts V-VII critic, 1 and 3) — agent-door.7. THE ACTION NODE'S
//      INDIRECTION IS CLOSED. M188's action node runs a verb LINE, so a
//      teammate that may not `new-chat` could otherwise write it into a
//      template (`workflow-add`, `workflow-set`, `workflow-save`) and then
//      `workflow-run` it, with every refusal this door makes reachable one
//      step away. The editing verbs, the run and the two portable verbs now
//      refuse a teammate caller by name. And `export-canvas` is DESTRUCTIVE:
//      a named path skips the save dialog, so `export-canvas ~/.zshrc` would
//      replace a file nobody meant to lose — the agent door refuses a
//      destructive plan outright and the palette confirms it.
{
  const facts = { panels: [{ id: 'p1', kind: 'terminal' }], templates: [{ id: 't1' }] }
  const teammate = { panelId: 'p1', teammateId: 'ada' }
  const refusalOf = (line, caller) => {
    const built = V.buildPlan ? null : null
    const plan = P.buildPlan(P.parsePlanLine(line), facts)
    if (plan.kind !== 'plan') return `unbindable: ${plan.reason}`
    for (const step of plan.plan.steps) {
      const r = P.agentDoorRefusal(step, facts, caller)
      if (r !== null) return r
    }
    return null
  }
  // M253 adds both pack verbs: a teammate chooses neither where this app
  // writes a pack nor what a person is asked to add to their library.
  const editRefusals = ['workflow-add t1 terminal', 'workflow-set t1 n1 title x', 'workflow-save t1', 'workflow-run t1', 'node-test t1', 'export-canvas /tmp/x', 'import-canvas /tmp/x', 'export-pack /tmp/x', 'import-pack /tmp/x',
    // M255. A teammate never publishes on a person's behalf.
    'publish-release v1.2.0 /tmp/RELEASE_NOTES.md', 'publish-comment 42 /tmp/PR_COMMENT.md', 'publish-discussion Announcements /tmp/ANNOUNCEMENT.md', 'sample-pack']
    .map((line) => ({ line, teammate: refusalOf(line, teammate), person: refusalOf(line, undefined) }))
  const exportVerb = V.VERBS.find((verb) => verb.id === 'export-canvas')
  const destructivePlan = P.buildPlan(P.parsePlanLine('export-canvas /tmp/x'), facts)
  ok('agent-door.7 a teammate\'s plan is refused BY NAME for every workflow-editing verb, for workflow-run and node-test, and for both portable verbs — the action node\'s indirection cannot reach what the door refuses; the same lines are allowed to a person; and export-canvas is destructive, so it carries a confirmation and the agent door refuses it outright',
    editRefusals.every((r) => typeof r.teammate === 'string' && /teammate/.test(r.teammate)) &&
      editRefusals.every((r) => r.person === null) &&
      exportVerb !== undefined && exportVerb.destructive === true &&
      destructivePlan.kind === 'plan' && P.planIsDestructive(destructivePlan.plan) === true,
    JSON.stringify({ editRefusals, destructive: exportVerb && exportVerb.destructive }))
}

const failed = results.filter((r) => !r.pass)
  console.log(`\n${results.length - failed.length}/${results.length} passed`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
