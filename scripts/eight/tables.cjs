/* The run's shared tables, built instead of edited (M1052, docs/eight/RUN.md).

   Run with:  node scripts/eight/tables.cjs           write both files
              node scripts/eight/tables.cjs --check   say whether they are current

   - docs/milestones.md, the rows from M1000 on: one per build log, made from
     the log's own first line, `# M1050: what it did`. Older rows are left as
     they are.
   - docs/eight/STATUS.md: one row per lane, from docs/eight/state/<lane>.md.

   In the four days before this run the milestone table was edited 86 times, and
   every pair of those edits that overlapped was a conflict. So a pull request
   does not carry these rows: .github/workflows/roadmap.yml writes them on dev
   after the merge. verify:eight-line checks what a pull request does carry, the
   log and the state file, so the rows can always be built. */
'use strict'
const { readFileSync, writeFileSync, readdirSync, existsSync } = require('node:fs')
const { join } = require('node:path')

const ROOT = join(__dirname, '..', '..')
const FIRST = 1000
const LOG_NAME = /^m(\d+)(?:-m(\d+))?-(?!.*ledger\.md$).+\.md$/
const TITLE_MAX = 200

const readText = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)

/* Every build log from M1000 on: { file, from, to, title, problem }. A problem
   is one sentence a person can act on; such a log still gets a row. */
const logsIn = (dir) => readdirSync(dir)
  .map((file) => ({ file, m: LOG_NAME.exec(file) }))
  .filter(({ m }) => m && Number(m[1]) >= FIRST)
  .map(({ file, m }) => {
    const from = Number(m[1])
    const to = m[2] === undefined ? from : Number(m[2])
    const span = to === from ? `M${from}` : `M${from}-M${to}`
    const first = readFileSync(join(dir, file), 'utf8').split('\n')[0].trim()
    const head = /^# (M\d+(?:-M\d+)?): (\S.*)$/.exec(first)
    let problem = null
    if (!head) problem = `its first line must be "# ${span}: what it did"`
    else if (head[1] !== span) problem = `its first line says ${head[1]} and its file name says ${span}`
    else if (!/[\p{L}\p{N}]/u.test(head[2])) problem = 'its title has no words'
    else if (head[2].includes('|')) problem = 'its title has a | in it, which breaks the table'
    else if (head[2].length > TITLE_MAX) problem = `its title is over ${TITLE_MAX} characters`
    if (to < from) problem = `its file name counts down, from M${from} to M${to}`
    return { file, from, to, title: head ? head[2] : null, problem }
  })
  .sort((a, b) => a.from - b.from || a.file.localeCompare(b.file, 'en'))

const cell = (text) => text.replace(/\|/g, '/').replace(/\.$/, '')
const sentence = (text) => { const c = cell(text); return c.charAt(0).toUpperCase() + c.slice(1) }
const rowsOf = (logs) => logs.flatMap((log) => {
  const rows = []
  for (let n = log.from; n <= log.to; n++) {
    rows.push(`| M${n} | ${sentence(log.title || log.file)}. [Log](build-log/${log.file}). | ✅ done |`)
  }
  return rows
})

const isRow = (line) => /^\| M\d+[a-z]? \|/.test(line)
const isOurs = (line) => isRow(line) && parseInt(line.slice(3), 10) >= FIRST

/* The table with its M1000-and-up rows replaced. They go after the last older
   row, which is where they have always been. */
const withRows = (page, rows) => {
  const kept = page.split('\n').filter((line) => !isOurs(line))
  const last = kept.findLastIndex(isRow)
  if (last < 0) throw new Error('docs/milestones.md has no table to add rows to')
  kept.splice(last + 1, 0, ...rows)
  return kept.join('\n')
}

/* A state file is three lists under Done, Next and Blocked, each heading either
   `## Next` or `**Next**`, with its first words on the same line or below it.
   "Nothing" (or "None") is an empty list, and so is no Blocked heading at all.
   Only the endings listed here count: "Nothing merges until ZS." is a blocker.
   Under Blocked the whole item must say so, because a lost blocker is silent and
   an invented one is seen. */
const EMPTY = /^[(\s]*(?:(?:nothing|none|n\/a)(?:,? (?:yet|now|right now|at the moment|else|blocked|is blocked|is blocking me|all clear)){0,2}|no blockers|not blocked)\s*(?:[.)]|$)/i
const PARTS = ['done', 'next', 'blocked']
const parseState = (text) => {
  const out = { done: null, next: null, blocked: null }
  let part = null
  let open = false
  for (const line of text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    if (/^\s*(?:-|(?:-\s*){3,}|(?:\*\s*){3,}|_{3,})\s*$/.test(line)) { open = false; continue }
    // `## Next up` is a heading with an extra word; what follows a colon or the
    // closing stars is the first item. After Blocked the extra words are the
    // blocker itself (`## Blocked on ZS`), so they are kept as one.
    const head = /^(?:#{1,4} +|\*\*|(?=\w+:))(Done|Next|Blocked|Blockers)\b([^:*]*)[:*\s]*(.*)$/i.exec(line.trim())
    if (head) {
      part = head[1].toLowerCase().replace('blockers', 'blocked')
      out[part] ??= []
      if (line.trim().startsWith('**')) head[3] = head[3].replace(/\*\*$/, '')
      const extra = head[2].replace(/#+\s*$/, '').trim()
      if (part === 'blocked' && extra) out[part].push(extra)
      if (head[3]) out[part].push(head[3])
      open = head[3] !== ''
      continue
    }
    if (/^#{1,4} /.test(line) || part === null) { if (/^#{1,4} /.test(line)) part = null; continue }
    const text = line.trim()
    const item = /^(?:[-*+]|\d+[.)]) +(?:\[[ xX]\] +)?(\S.*)$/.exec(line)
    // Plain words count too: "Waiting on ZS." under Blocked, with no bullet, must
    // not read as nothing blocked. A line under an open item continues it.
    if (item) out[part].push(item[1].trim())
    else if (text && open) out[part][out[part].length - 1] += ' ' + text
    else if (text) out[part].push(text)
    open = text !== ''
  }
  for (const p of PARTS) if (out[p]) out[p] = out[p].filter((s) => { const m = EMPTY.exec(s); return !m || (p === 'blocked' && /\w/.test(s.slice(m[0].length))) })
  const missing = ['done', 'next'].filter((p) => out[p] === null)
  return { ...out, problem: missing.length ? `it has no ${missing.join(' or ')} list` : null }
}

const laneName = (id, brief) => (new RegExp(`^# ${id}: (.*?)(?: \\(M\\d.*)?$`, 'm').exec(brief || '') || [null, ''])[1]

/* Every lane the ownership map names, live and finished, with its state. */
const lanesIn = (root) => {
  const own = JSON.parse(readFileSync(join(root, 'docs/eight/ownership.json'), 'utf8'))
  const ids = [...Object.keys(own.lanes || {}), ...Object.keys(own.finished || {})]
  return ids.map((id) => {
    const text = readText(join(root, 'docs/eight/state', `${id}.md`))
    return {
      id,
      name: laneName(id, readText(join(root, 'docs/eight/lanes', `${id}.md`))),
      finished: !(own.lanes || {})[id],
      state: text === null ? null : parseState(text)
    }
  })
}

const short = (text, max = 160) => {
  const plain = cell(text)
  return plain.length <= max ? plain : plain.slice(0, max).replace(/\s+\S*$/, '') + '...'
}
const statusPage = (lanes) => [
  '<!-- Built by scripts/eight/tables.cjs from docs/eight/state/*.md. Do not edit: change your lane\'s state file. -->',
  '# Where each lane is',
  '',
  'From the state files merged into `dev`. For open pull requests too, run `npm run eight`.',
  '',
  '| Lane | What | Done | Next | Blocked |',
  '|---|---|---|---|---|',
  ...lanes.map(({ id, name, finished, state }) => {
    const link = state ? `[${id}](state/${id}.md)` : id
    if (!state) return `| ${link} | ${cell(name)} | | ${finished ? 'finished' : 'no state file yet'} | |`
    const next = (state.next || [])[0]
    const blocked = (state.blocked || []).map((b) => short(b)).join('; ')
    return `| ${link} | ${cell(name)} | ${(state.done || []).length} | ${next ? short(next) : finished ? 'finished' : 'nothing listed'} | ${blocked} |`
  }),
  ''
].join('\n')

const build = (root = ROOT) => {
  const page = readFileSync(join(root, 'docs/milestones.md'), 'utf8')
  return {
    'docs/milestones.md': withRows(page, rowsOf(logsIn(join(root, 'docs/build-log')))),
    'docs/eight/STATUS.md': statusPage(lanesIn(root))
  }
}

module.exports = { FIRST, logsIn, rowsOf, withRows, isOurs, parseState, lanesIn, statusPage, build }

if (require.main === module) {
  const check = process.argv.includes('--check')
  let stale = 0
  for (const [file, text] of Object.entries(build())) {
    const same = readText(join(ROOT, file)) === text
    if (!same && !check) writeFileSync(join(ROOT, file), text)
    if (!same) stale++
    console.log(`${file}: ${same ? 'current' : check ? 'out of date' : 'written'}`)
  }
  process.exitCode = check && stale ? 1 : 0
}
