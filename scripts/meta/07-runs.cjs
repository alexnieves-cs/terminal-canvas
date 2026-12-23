/* verify:meta, part: the redesign, streams, user-ready and One zoom runs: files, hook, ledgers.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { existsSync } = require('node:fs')
const { join } = require('node:path')

module.exports = ({ ROOT, read, ok }) => {
// M435 — rd-own.1. Same-wave lanes must not own the same file. The hook is
// file-grained, so a double owner in one wave is a merge conflict waiting to
// happen. styles.css was the one exception while the run was live: each lane
// wrote inside its own rd: markers. The run is finished, and styles.hook.1 below
// pins what replaced the markers. redesign-contracts.ts is lead-only.
{
  const own = JSON.parse(read('docs/redesign/ownership.json') || 'null')
  const lanes = own && own.lanes
  const waves = own && own.waves
  const norm = (g) => g.replace(/\/\*\*$/, '').replace(/\/\*$/, '')
  const overlaps = (a, b) => {
    if (a === b) return true
    const na = norm(a)
    const nb = norm(b)
    if (na === nb) return true
    if (a.endsWith('/**') && (b === na || b.startsWith(na + '/'))) return true
    if (b.endsWith('/**') && (a === nb || a.startsWith(nb + '/'))) return true
    return false
  }
  const allowed = new Set(['src/renderer/styles.css'])
  const collisions = []
  if (waves && lanes) {
    for (const [wave, ids] of Object.entries(waves)) {
      const globs = ids.flatMap((id) => (lanes[id] || []).map((g) => ({ id, g })))
      for (let i = 0; i < globs.length; i++) {
        for (let j = i + 1; j < globs.length; j++) {
          if (globs[i].id === globs[j].id) continue
          if (!overlaps(globs[i].g, globs[j].g)) continue
          if (allowed.has(globs[i].g) && allowed.has(globs[j].g)) continue
          collisions.push(`${wave}: ${globs[i].id} ${globs[i].g} ~ ${globs[j].id} ${globs[j].g}`)
        }
      }
    }
  }
  const contractsOwned = lanes ? Object.entries(lanes).filter(([, gs]) => gs.includes('src/shared/redesign-contracts.ts')).map(([id]) => id) : []
  const pkgScripts = JSON.parse(read('package.json') || '{}').scripts || {}
  const missingScripts = lanes ? Object.keys(lanes).filter((id) => typeof pkgScripts[`verify:rd-${id.toLowerCase()}`] !== 'string') : ['no lanes']
  const foundations = [
    'src/shared/state-palette.ts',
    'src/shared/attention-queue.ts',
    'src/shared/shortcuts.ts',
    'src/shared/redesign-contracts.ts',
    'src/renderer/canvas/zoom-tier.ts',
    'src/renderer/canvas/task-regions.ts'
  ]
  const frozenNow = Array.isArray(own.frozen) && foundations.every((p) => own.frozen.includes(p)) &&
    Array.isArray(own.frozen_after_foundations) && own.frozen_after_foundations.length === 0
  ok('rd-own.1 every redesign lane has a verify script and a disjoint file set within its wave; the contracts file has no lane owner',
    collisions.length === 0 && contractsOwned.length === 0 && missingScripts.length === 0 && frozenNow,
    JSON.stringify({ collisions, contractsOwned, missingScripts, frozen: own && own.frozen, pending: own && own.frozen_after_foundations }))
}

// M457 — streams.own.1. The streams run puts five branches on main at once,
// and the edit hook is the only thing between two of them and a merge
// conflict. A glob two lanes both claim, a lane claiming a shared file, or a
// lane whose CSS fence went missing each turns the hook silently permissive
// or silently blocking, so the map itself is checked here.
{
  let own = null
  try { own = JSON.parse(read('docs/streams/ownership.json') || '') } catch { own = null }
  const lanes = (own && own.lanes) || {}
  const shared = (own && own.shared_writable) || []
  const norm = (g) => g.replace(/\/\*\*$/, '').replace(/\/\*$/, '')
  const overlaps = (a, b) => {
    if (a === b || norm(a) === norm(b)) return true
    const na = norm(a)
    const nb = norm(b)
    if (a.endsWith('/**') && (b === na || b.startsWith(na + '/'))) return true
    if (b.endsWith('/**') && (a === nb || a.startsWith(nb + '/'))) return true
    return false
  }
  const ids = Object.keys(lanes)
  const collisions = []
  for (let i = 0; i < ids.length; i++) {
    for (const g of lanes[ids[i]]) {
      for (const sg of shared) if (overlaps(g, sg)) collisions.push(`${ids[i]} ${g} ~ shared ${sg}`)
      for (let j = i + 1; j < ids.length; j++) {
        for (const h of lanes[ids[j]]) if (overlaps(g, h)) collisions.push(`${ids[i]} ${g} ~ ${ids[j]} ${h}`)
      }
    }
  }
  const hook = read('.claude/hooks/guard-paths.sh') || ''
  const hookReads = /docs\/streams\/ownership\.json/.test(hook) && /'tc-lane'/.test(hook)
  ok('streams.own.1 lanes A–P own disjoint files, none claims a shared file, and the edit hook reads the map and .git/tc-lane',
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'N', 'O', 'P'].every((id) => Array.isArray(lanes[id]) && lanes[id].length > 0) &&
      collisions.length === 0 && hookReads,
    JSON.stringify({ lanes: ids, collisions, hookReads }))
}

// M1000 — eight.own.1. The One zoom run has its own map, and the hook reads it
// before the finished runs' maps. Two lanes claiming one file, or a lane with no
// brief or no milestones, fails silently: the hook would allow both edits.
{
  let own = null
  try { own = JSON.parse(read('docs/eight/ownership.json') || '') } catch { own = null }
  const lanes = (own && own.lanes) || {}
  const ids = Object.keys(lanes)
  const base = (g) => g.replace(/\*.*$/, '')
  // Two globs can meet only when one's fixed start begins the other's, and a
  // glob with no star is a single file. That over-reports, never under-reports.
  const meets = (a, b) => (a.includes('*') ? base(b).startsWith(base(a)) : a === b) || (b.includes('*') ? base(a).startsWith(base(b)) : a === b)
  const claims = [...ids.map((id) => [id, lanes[id]]), ['lead', (own && own.lead_only) || []]]
  const collisions = []
  for (let i = 0; i < claims.length; i++) for (let j = i + 1; j < claims.length; j++) {
    for (const g of claims[i][1]) for (const h of claims[j][1]) if (meets(g, h)) collisions.push(`${claims[i][0]} ${g} ~ ${claims[j][0]} ${h}`)
  }
  const unbriefed = ids.filter((id) => !read(`docs/eight/lanes/${id}.md`) || !/^M\d+-M\d+$/.test((own.milestones || {})[id] || ''))
  const hook = read('.claude/hooks/guard-paths.sh') || ''
  const hookReads = hook.indexOf('docs/eight/ownership.json') > 0 && hook.indexOf('eight.lanes[lane]') < hook.indexOf('streams.lanes[lane]')
  ok('eight.own.1 the One zoom lanes own disjoint files, each has a brief and a milestone range, and the edit hook reads their map first',
    own !== null && ids.length > 0 && collisions.length === 0 && unbriefed.length === 0 && hookReads,
    JSON.stringify({ lanes: ids, collisions, unbriefed, hookReads }))
}

// M1050 — styles.hook.1. Until this run, a lane could edit styles.css only
// between its own comment fences, and three checks here pinned the fences. The
// file is being cut into src/renderer/styles/ (lane ZS) and one lane owns the
// set whole, so the fences may go. What must not go with them is the refusal: a
// finished run's lane id left in .git/tc-lane would find a file "nobody owns"
// and edit it. So the hook itself is run, once per kind of lane.
{
  const { spawnSync } = require('node:child_process')
  const sheets = ['src/renderer/styles.css', 'src/renderer/styles/any.css', 'src/renderer/tokens.css']
  const exit = (lane, file) => spawnSync('bash', [join(ROOT, '.claude/hooks/guard-paths.sh')], {
    input: JSON.stringify({ tool_input: { file_path: join(ROOT, file), old_string: 'a', new_string: 'b' } }),
    env: { ...process.env, RD_LANE: lane, CLAUDE_PROJECT_DIR: ROOT }, encoding: 'utf8'
  }).status
  let own = null
  try { own = JSON.parse(read('docs/eight/ownership.json') || '') } catch { own = null }
  const wrong = []
  // A redesign lane, its token owner, a streams lane, a user-ready lane.
  for (const lane of ['L-A', 'F1', 'F', 'FR']) for (const f of sheets) if (exit(lane, f) !== 2) wrong.push(`${lane} may edit ${f}`)
  // A live lane is judged by the live map: the holder may, another may not.
  for (const [id, globs] of Object.entries((own && own.lanes) || {})) {
    const holds = globs.includes('src/renderer/styles.css')
    const holder = Object.values(own.lanes).some((g) => g.includes('src/renderer/styles.css'))
    const want = holds || !holder ? 0 : 2
    if (exit(id, sheets[0]) !== want) wrong.push(`${id} on styles.css: wanted exit ${want}`)
  }
  if (exit('lead', sheets[0]) !== 0) wrong.push('the lead is refused')
  ok('styles.hook.1 the edit hook refuses every stylesheet to a finished run\'s lane, and gives styles.css to the live lane that owns it alone',
    own !== null && wrong.length === 0, wrong.join('; '))
}

// ledger.1. CLAUDE.md's table is where a fresh session learns which run is
// live, and it pointed at the M193–M224 ledger for a whole run after
// m225-m243-ledger.md existed — a session following it planned against the
// wrong state, with nothing red. Two runs can be live at once, so the check is
// not "exactly one link" but: the ledger whose range starts highest is linked,
// and no ledger link is broken.
{
  const { readdirSync } = require('node:fs')
  const ledgers = readdirSync(join(ROOT, 'docs', 'build-log'))
    .map((f) => /^m(\d+)-m(\d+)-ledger\.md$/.exec(f)).filter(Boolean)
    .map((m) => ({ file: `docs/build-log/${m[0]}`, start: Number(m[1]) }))
    .sort((a, b) => b.start - a.start)
  const claudeMd = read('CLAUDE.md') ?? ''
  const linked = [...claudeMd.matchAll(/\]\((docs\/build-log\/[^)\s]+-ledger\.md)\)/g)].map((m) => m[1])
  const broken = linked.filter((p) => !existsSync(join(ROOT, p)))
  const newest = ledgers[0]
  ok('ledger.1 CLAUDE.md links the newest run ledger, and every ledger it links exists',
    Boolean(newest) && linked.includes(newest.file) && broken.length === 0,
    JSON.stringify({ newest: newest && newest.file, linked, broken }))
}

// M800 — user-ready.1. The user-ready run (docs/user-ready/) has eight lanes
// on `dev` at once. Two things go wrong with nothing red: a lane that is
// not in the hook's map is treated as a REDESIGN lane and refused everywhere,
// and an item that is in the plan but not in the ledger is an item no thread
// ever marks done. So the map and the ledger are read against the plan.
{
  let own = null
  try { own = JSON.parse(read('docs/streams/ownership.json') || '') } catch { own = null }
  const lanes = (own && own.lanes) || {}
  const ranges = (own && own.milestones) || {}
  const ids = ['GD', 'ST', 'FR', 'AG', 'WF', 'RL', 'FB', 'IN']
  const unregistered = ids.filter((id) => !Array.isArray(lanes[id]) || lanes[id].length === 0)
  const badRanges = ids.filter((id) => {
    const m = /^M(\d+)-M(\d+)$/.exec(ranges[id] || '')
    return !m || Number(m[1]) < 810 || Number(m[2]) > 889 || Number(m[2]) - Number(m[1]) !== 9
  })
  const plan = read('docs/user-ready/PLAN.md') || ''
  const ledger = read('docs/build-log/m800-m889-ledger.md') || ''
  const planItems = [...new Set([...plan.matchAll(/^\| ((?:GD|ST|FR|AG|WF|RL|FB|IN)\d) \|/gm)].map((m) => m[1]))]
  const ledgerItems = new Set([...ledger.matchAll(/^\| ((?:GD|ST|FR|AG|WF|RL|FB|IN)\d|M800) \|/gm)].map((m) => m[1]))
  const unledgered = planItems.filter((id) => !ledgerItems.has(id))
  const badStatus = [...ledger.matchAll(/^\| ((?:GD|ST|FR|AG|WF|RL|FB|IN)\d|M800) \|.*\| ([^|]+) \|$/gm)]
    .filter((m) => !/^(todo|open( #\d+)?|done( #\d+)?|held\b.*)$/.test(m[2].trim())).map((m) => `${m[1]}: ${m[2].trim()}`)
  ok('user-ready.1 lanes GD–IN are in the hook\'s map with a ten inside M810–M889, and the ledger has a row with a known status for every item in the plan',
    unregistered.length === 0 && badRanges.length === 0 && planItems.length >= 60 && unledgered.length === 0 && ledgerItems.has('M800') && badStatus.length === 0,
    JSON.stringify({ unregistered, badRanges, planItems: planItems.length, unledgered, badStatus }))
}
}
