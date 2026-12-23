#!/bin/bash
# PreToolUse: stdin is JSON with tool_input.file_path. Exit 2 blocks the edit.
# Lead (and an unset lane, so a session that forgot RD_LANE is not stuck) may
# edit anything. Every other lane is limited to its run's ownership.json.
#
# Three runs share this hook. A lane named in docs/eight/ownership.json (the One
# zoom run) is checked against that file alone. A lane named in docs/streams/ownership.json (the
# streams run, A–E) is checked against that file, where a file nobody owns is
# open to every lane and only another lane's file is refused. Any other lane
# is a redesign lane and keeps the redesign's stricter rules unchanged.
# The lane comes from RD_LANE, or from .git/tc-lane when the env cannot be
# set (a cloud session): the file lives under .git so it is never committed.
INPUT=$(cat)
export RD_GUARD_INPUT="$INPUT"
node << 'NODE'
const fs = require('fs')
const path = require('path')
const input = JSON.parse(process.env.RD_GUARD_INPUT || '{}')
let lane = process.env.RD_LANE || ''
if (!lane) {
  try { lane = fs.readFileSync(path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), '.git', 'tc-lane'), 'utf8').trim() } catch { lane = '' }
}
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd()
const tool = input.tool_input || input
const file = tool.file_path || tool.path || ''
if (!file) process.exit(0)
const rel = path.relative(root, path.isAbsolute(file) ? file : path.join(root, file)).split(path.sep).join('/')
if (!lane || lane === 'lead') process.exit(0)
// The One zoom run (docs/eight/RUN.md). A lane it names is judged by its own map
// alone: the finished runs' claims below would otherwise refuse files nobody is
// working on. styles.css is owned whole here, so there are no fences.
let eight = null
try { eight = JSON.parse(fs.readFileSync(path.join(root, 'docs/eight/ownership.json'), 'utf8')) } catch { eight = null }
if (eight && eight.lanes && eight.lanes[lane]) {
  const mmE = (g, p) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$').test(p)
  // The same two refusals as scripts/eight/pr.cjs, which checks the pull request;
  // verify:eight-line pr.hook.1 compares the two.
  if (['docs/milestones.md', 'docs/roadmap.md', 'docs/eight/STATUS.md'].includes(rel)) {
    console.error(rel + ' is built on dev after a merge (docs/build-log/m1052-built-tables.md). Write your build log or your state file instead.')
    process.exit(2)
  }
  const state = /^docs\/eight\/state\/(.+)\.md$/.exec(rel)
  if (state && state[1] !== lane) { console.error(rel + ' is lane ' + state[1] + "'s state file."); process.exit(2) }
  if (eight.lanes[lane].some((g) => mmE(g, rel))) process.exit(0)
  if ((eight.lead_only || []).some((g) => mmE(g, rel))) {
    console.error(rel + ' is the lead\'s. Ask the lead for the change.')
    process.exit(2)
  }
  const holders = Object.entries(eight.lanes).filter(([id, gs]) => id !== lane && gs.some((g) => mmE(g, rel))).map(([id]) => id)
  if (holders.length === 0) process.exit(0)
  console.error(rel + ' belongs to lane ' + holders.join(', ') + ', not ' + lane + '. Ask that lane, or expose what you need from your own files (docs/eight/RUN.md).')
  process.exit(2)
}
// Every lane below belongs to a finished run. Those lanes shared styles.css by
// comment fences; the fences are gone (M1050), so the stylesheets are refused
// outright instead of falling through to "nobody owns it".
if (/^src\/renderer\/(styles\.css|tokens\.css|styles\/.*)$/.test(rel)) {
  console.error(rel + ': lane ' + lane + ' is from a finished run, and stylesheets now belong to a live lane (docs/eight/ownership.json). Set your lane in .git/tc-lane.')
  process.exit(2)
}
let streams = null
try { streams = JSON.parse(fs.readFileSync(path.join(root, 'docs/streams/ownership.json'), 'utf8')) } catch { streams = null }
if (streams && streams.lanes && streams.lanes[lane]) {
  const mmS = (g, p) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$').test(p)
  if ((streams.shared_writable || []).some((g) => mmS(g, rel))) process.exit(0)
  if (streams.lanes[lane].some((g) => mmS(g, rel))) process.exit(0)
  const others = Object.entries(streams.lanes).filter(([id, gs]) => id !== lane && gs.some((g) => mmS(g, rel))).map(([id]) => id)
  if (others.length === 0) process.exit(0)
  console.error(rel + ' belongs to stream ' + others.join(', ') + ', not ' + lane + '. Append a request to docs/streams/requests.md, or expose what you need from your own files.')
  process.exit(2)
}
const own = require(path.join(root, 'docs/redesign/ownership.json'))
const mm = (g, p) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$').test(p)
const frozen = own.frozen || []
if (frozen.some((g) => mm(g, rel))) {
  console.error(rel + ' is frozen at rd-foundations. Append a request to docs/redesign/requests.md and stop.')
  process.exit(2)
}
const ownersOf = (p) => Object.entries(own.lanes).filter(([, gs]) => gs.some((g) => mm(g, p))).map(([id]) => id)
const mine = (own.lanes[lane] || []).concat(own.shared_writable || [])
if (mine.some((g) => mm(g, rel))) process.exit(0)
const owners = ownersOf(rel)
console.error(rel + ' is not owned by ' + lane + (owners.length ? ' (owner: ' + owners.join(', ') + ')' : '') + '. Expose a hook/component in your own files, or append a request to docs/redesign/requests.md.')
process.exit(2)
NODE
