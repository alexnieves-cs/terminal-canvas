'use strict'
/* Run with: node scripts/verify-one-room-own.cjs
   M1240. What an agent may do in its own copy without asking, under every rule.
   What goes wrong silently: a command that sends, deletes or reaches elsewhere
   is let through because it looks like reading, and nobody is ever asked. So
   the list of what must be asked is the long one here. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-room-own.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/rooms'
    export { roomFacts, noteChecks, noteLane, leaveToYou, noLink } from './src/renderer/one/room/facts'
    export { seedChat, subscribeChat } from './src/renderer/chat/chat-store'
    export { parseCodexAppLine, freshCodexAppState } from './src/shared/codex-app-transcript'
    export { handsOf } from './src/renderer/one/room/hands'
    export { refusals, couldHaveWritten } from './src/renderer/one/room/talk'
    export * from './src/renderer/one/room/words'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const say = (x) => JSON.stringify(x)?.slice(0, 1500)
const check = (name, pass, detail) => ok(name, pass, say(detail))
const LANE = '/w/lane', CHECKS = ['npm test', 'cd src && echo ran', 'sh -c "npm run x"', 'npx tsc --noEmit && node "a b.js"', '', 'sh -c \'exit $X\'']
const bash = (command, more = {}) => M.ownWork('Bash', { command, ...more }, LANE, CHECKS)
const what = (command) => bash(command)?.what

/* ── What goes through ── */
const READS = [
  'git status', 'git log --oneline -5', 'git diff HEAD~1', 'git --no-pager diff main..HEAD -- src/a.js', 'git show HEAD:src/a.js', 'git blame -L 1,20 src/a.js', 'git branch --show-current', `git -C ${LANE} status --short`,
  'ls -la', 'cat src/cart.mjs test/shop.test.mjs', `cat ${LANE}/src/a.js`, 'head -n 20 a.js', 'tail -50 a.log', 'sed -n \'1,40p\' src/a.js', 'grep -rn "total" src | head -20', 'grep -rn "parse" --include=* . --exclude-dir=.git -l', 'grep -rn x --include=*.js .', 'rg -n total src', 'find . -name "*.ts" -type f', 'find src -maxdepth 2 | sort | uniq -c',
  `cd ${LANE} && git status && git log --oneline | head -5`, `cd "${LANE}" && ls`, 'ls src/*.ts', 'pwd; ls', 'ls\ncat a.js', 'cat a.js 2>/dev/null || echo "not there"', 'wc -l src/a.js 2>&1', 'echo "--- a" && cat a.js', 'git log -3 --format="%h %s"', "grep -n 'a$' x.js"
]
check('own.reads.1 looking around in its own copy goes through', READS.every((c) => what(c) === 'reads'), READS.filter((c) => what(c) !== 'reads'))
const NAMED = ['npm test', '  npm test ', 'npm test 2>&1', 'npm test 2>&1 | tail -30', `cd ${LANE} && npm test`, 'git status && npm test', 'npm test; git status', 'npx tsc --noEmit && node "a b.js"', `cd ${LANE} && npx tsc --noEmit && node "a b.js" | head`, 'sh -c \'exit $X\'']
check('own.checks.1 the checks its task names go through, and what reads their output', NAMED.every((c) => what(c) === 'checks'), NAMED.filter((c) => what(c) !== 'checks'))
const EDITS = ['git add -A', 'git add src/a.js test/a.js', 'git commit -m "Fix the total"', "git commit -qam 'It isn\"t'", 'git add -A && git commit -m "Merge both lists"', 'mkdir -p src/new', 'git commit -m "$(cat <<\'EOF\'\nAdd a discount\n\nIt is whole cents.\nEOF\n)"', "cat > src/a.js <<'E'\nconst a = `$(rm x)`\n\"'\nEX\nE", "cat >> a.js <<'EOF'\nx\nEOF\ncat <<'EOF' > b.js && git status\n$HOME\nEOF", `cd ${LANE} && cat > ${LANE}/a.js <<'E'\nrm b\nE\nls`, "git add a.js && git commit -q -F - <<'E' && git status -sb\nIt's $(done)\nE"]
check('own.edits.1 saving what it did in its own copy goes through', EDITS.every((c) => what(c) === 'edits'), EDITS.filter((c) => what(c) !== 'edits'))
const files = [['Write', { file_path: `${LANE}/src/a.js`, content: 'rm -rf / ../..' }], ['Edit', { file_path: 'src/a.js', old_string: 'a', new_string: '~' }], ['MultiEdit', { file_path: 'a.js', edits: [] }], ['NotebookEdit', { notebook_path: 'a.ipynb', new_source: '' }]]
check('own.edits.2 writing a file in its own copy goes through', files.every(([t, i]) => M.ownWork(t, i, LANE)?.what === 'edits'))
check('own.reads.2 the tools that only look go through', [['Read', { file_path: `${LANE}/a` }], ['Grep', { pattern: '/etc/passwd', path: 'src' }], ['Glob', { pattern: 'src/**/*.ts' }], ['LS', { path: LANE }]].every(([t, i]) => M.ownWork(t, i, LANE)?.what === 'reads'))

/* ── What is asked ── */
const ASKED = [
  // it writes, deletes, sends or starts something else
  'rm a.js', 'mv a b', 'touch a', 'node x.js', 'npm install', 'npm run build', 'npx tsc', 'curl https://a.b', 'python3 -c 1', 'env', 'xargs ls', 'bash -c ls', 'eval ls', 'git push', 'git checkout main', 'git stash', 'git reset HEAD~1', 'git merge main', 'git rebase main', 'git config core.pager x', 'git clean -n', 'git branch new', 'git branch -d a', 'git tag v1', 'git fetch', 'git',
  // the harmless part is not all of it
  'ls; rm a.js', 'ls && rm a.js', 'ls | sh', 'ls || rm a', 'ls & rm a', 'ls\nrm a.js', 'ls\r\nrm a.js', 'cat a | tee b', 'git status && git push', 'npm test && npm publish', 'npm test | sh', 'npm test & rm a',
  // it is not the check
  'npm   test', 'sh -c "npm\nrun x"', 'cd src && echo ran; ls', "cd src && echo ran\ncat link/key", "cd src && echo ran && cat > a.js <<'E'\nx\nE", 'npm test -- --config=x', 'npm testx', 'npm test --prefix /etc', 'npm test > out.txt', 'npm test $(rm a)', 'X=1 npm test', 'echo npm test | sh', 'npm "test" x',
  // the shell does more than it says
  'cat $(rm a)', 'cat `rm a`', 'cat "$(rm a)"', 'cat "`rm a`"', 'cat <(rm a)', 'cat $HOME/.ssh/id_rsa', 'cat "$HOME/x"', 'ls > a', 'ls >> a', 'ls >a', 'ls 2> a', 'ls > /dev/null/../a', 'ls >/dev/nullx', 'ls &> a', 'cat < a', '(rm a)', '{ rm a; }', 'ls {a,b}', 'l\\s', 'PAGER=x git log', 'cat a#', 'ls # x', '=ls', 'cat =ls', 'ls !$', "cat $'a'", 'ls "a', 'cat *', 'ls .*', 'ls src/.*', 'ls */x', 'ls ?x', 'ls -*', 'ls --*=x', 'ls --a*',
  // options that write or start a program
  'grep -v /etc/*', 'grep -hv ../out/*', 'rg -v /etc/*', 'git grep -v /etc/*', 'grep -- "-*" /etc/x', "grep -- '-*' ../out/key", 'rg -- "-*" /etc/x', 'rg --ignore-file /etc/x --debug a', 'grep -r --exclude-from /etc/x a .', 'diff a b', 'diff key src', 'git log --format=%+G?', 'git log "--format=%-GK"', 'git log "--pretty=% G?"', 'git commit -m src/k*',
  'ls -RL src', 'ls -H src', 'grep -of/etc/x a.js', 'rg -of/etc/x a', 'git grep -hf/etc/x', 'echo /etc/*', 'echo ../*', 'git log --help', 'git log --show-signature', 'git log --sho', 'git log --format=%G?', 'ls "..\n"', 'cat "a\nb"',
'sort --files0-from=a', 'sort --files0-f=a', 'wc --files0-from=a', 'du --files0-from=a', 'sort -o a b', 'sort -uo a b', 'sort --output=a b', 'sort --compress-program=x a', 'sort --comp=x a', 'uniq a b', 'find . -delete', 'find . -exec rm a', "find . -name a -fprint b", 'find . -ok rm', 'find -L .', 'rg --pre x a', 'rg --hostname-bin=x a', 'rg -L a', 'grep -R a .', 'sed -i s/a/b/ x', "sed -n 'w out' x", "sed -n '1e rm a' x", "sed -n '1p;w a' x", "sed 's/a/b/e' x", 'sed -n 1p -i x', 'tail -f a', 'tail -5f a', 'git diff --output=a', 'git log --outp=a', 'git grep -O x', 'git grep -nOvim x', 'git grep --open-files-in-pager=x a', 'git diff --ext-diff', 'git show --textconv a', 'git -c core.pager=x log', 'git -c alias.status=!x status', 'git --git-dir=x status', 'git --exec-path=x status', 'git -C sub status', 'git --work-tree=x status', 'git commit', 'git commit --amend -m x', 'git commit --no-verify -m x', 'git commit -m x -F a', 'git commit -m "$(rm a)"', 'git add -p', 'git add -f a',
  'git commit -m "$(cat <<\'EOF\'\na\nEOF\nmv a b\nEOF\n)"', 'git commit -m "$(cat <<\'EOF\'\nEOF\nmv a b\nEOF\n)"', 'echo "$(cat <<\'EOF\'\nEOF\nmv a b\nEOF\n)"', 'cat "$(cat <<\'EOF\'\na\nEOF\n)"',
  'git commit -m "$(cat <<\'EOF\'\na\nEOF\nrm b\n)"', 'git commit -m "$(cat <<EOF\n$(rm a)\nEOF\n)"', 'git commit -m "$(cat <<\'EOF\'\na)" ; rm b\nEOF\n)"',
  "git commit -F - <<E\n$(rm b)\nE", "git commit -F - <<'E' && rm b\nx\nE", "git commit --amend -F - <<'E'\nx\nE", "git commit -F a <<'E'\nx\nE",
  "cat > a.js <<E\n$(rm b)\nE", 'cat > a.js <<"E"\nx\nE', "cat > a.js <<'E'\nx", "cat > a.js <<'E'\nx\nE\nrm b", "cat > a.js <<'E'\nx\nE\ny\nE", "cat > a.js <<'E'; rm b\nx\nE", "cat > a.js <<'E' | sh\nx\nE", "cat > a.js <<'E' b\nx\nE", "cat <<'E' | sh\nrm b\nE", "cat > ../a <<'E'\nx\nE", "cat > .git/config <<'E'\nx\nE", "cat > package.json <<'E'\nx\nE", "cat > a.js <<'E' <<'F'\nx\nE\nrm b\nF", "cat > a.js <<'EOF'\n\"$(cat <<'EOF'\nx\nEOF\n)\"\nrm b\nEOF", "cat > a.js <<'E'\r\nx\r\nE\r\nrm b\nE", "cat > $X <<'E'\nx\nE", "ls cat > a <<'E'\nx\nE", "cat > a b <<'E'\nx\nE",
  // somewhere else
  'cd / && ls', 'cd .. && ls', 'cd sub && git status', 'cd', 'cd - && ls', 'cat /etc/passwd', 'cat ../x', 'cat a/../../x', 'cat ..', 'ls ..', 'ls ~', 'cat ~/x', 'cat ~root/x', 'cat "../x"', 'cat ".."/x', "cat '/etc/passwd'", 'cat /w/lane2/x', 'cat /w/lane/../x', 'grep -f/etc/passwd a', 'grep --file=/etc/passwd a', 'grep --file=../x a', 'grep -f../x a', 'wc --files0-from=/x', 'git diff --no-index /etc/a b', 'git blame --contents=/etc/passwd a', 'git add ../x', 'mkdir ../x', 'mkdir .git/hooks', 'mkdir -m 777 x', 'cat a /etc/x', '', ' ', '&&', ';'
]
check('own.asked.1 everything else in a shell is asked', ASKED.every((c) => bash(c) === null), ASKED.filter((c) => bash(c) !== null))
check('own.asked.2 a command told to run in another way, or that is not one string, is asked', [{ dangerouslyDisableSandbox: true }, { run_in_background: true }, { cwd: '/etc' }, { shell: 'x' }].every((m) => bash('ls', m) === null) && bash('ls', { timeout: 1, description: 'x', run_in_background: false, cwd: LANE }) !== null && M.ownWork('Bash', { command: ['bash', '-lc', 'ls'] }, LANE) === null && M.ownWork('Bash', {}, LANE) === null)
const PATHS = ['../a', '/etc/hosts', '~/x', 'a/../../b', '', '.git/config', '.GIT/hooks/x', 'sub/.git/config', '.g\u200cit/config', '.husky/pre-commit', '.claude/settings.json', '.mcp.json', '.github/workflows/a.yml', '.npmrc', 'package.json', 'packages/a/package.json', 'Makefile', 'node_modules/a/index.js', 'package.j\u017fon', 'node_module\u017f/a.js', `/${LANE}/.git/config`, `${LANE}/./package.json`, `${LANE}//.git/config`, 'CLAUDE.md', 'src/agents.md', '/w/lane2/a', 'file:///etc/x', 'C:\\x']
check('own.asked.3 a file elsewhere, or one that says what is run, is asked', PATHS.every((p) => ['Write', 'Edit'].every((t) => M.ownWork(t, { file_path: p }, LANE) === null)), PATHS.filter((p) => M.ownWork('Write', { file_path: p }, LANE) !== null))
check('own.asked.4 a tool it does not know is asked, whatever it is called', ['WebFetch', 'WebSearch', 'mcp__x__read', 'Task', 'constructor', 'toString', '__proto__', 'Read ', 'exec'].every((t) => M.ownWork(t, { file_path: 'a', command: 'ls' }, LANE) === null) && ['constructor', 'toString', '__proto__ a'].every((c) => bash(c) === null))
check('own.asked.5 with no check named, npm test is asked', M.ownWork('Bash', { command: 'npm test' }, LANE) === null && M.ownWork('Bash', { command: 'npm test' }, LANE, [' ']) === null)

/* ── The rules ── */
const who = (rule, r) => M.answerRequest(rule, r).who
check('own.rule.1 it goes through under every rule, and what is high risk or outside does not, whatever it calls itself', M.ROOM_RULES.every((r) => ['reads', 'checks', 'edits'].every((own) => who(r, { tool: 'Bash', input: { command: 'ls' }, own }) === 'rule' && who(r, { tool: 'Bash', input: { command: 'rm -rf x' }, own }) === 'you' && who(r, { tool: 'Bash', input: { command: 'ls' }, own, outside: true }) === 'you')))
const seat = { agentId: 't:ann', panelId: 'c1' }
const room = (events) => ({ ...M.newRoom({ id: 'r', name: 'R', goal: '', at: 1 }).value, team: [seat], plan: [{ itemId: 't1' }], handovers: events ? [{ itemId: 't1', events }] : [] })
const chat = (pending) => () => ({ snapshot: { cwd: LANE, pending }, turns: [], live: null, refusal: null })
const ask = (requestId, toolName, input) => ({ requestId, toolName, input })
const waits = (r, pending) => M.waitingFor(r, M.roomFacts(r, chat(pending))).map((w) => w.requestId)
const has = room([{ kind: 'assigned', at: 1, agent: 't:ann', by: 'lead' }])
const all = [ask('ls', 'Bash', { command: 'ls' }), ask('test', 'Bash', { command: 'npm test' }), ask('w', 'Write', { file_path: `${LANE}/a.js` }), ask('push', 'Bash', { command: 'git push' }), ask('i', 'Bash', { command: 'npm install' })]
M.noteChecks([{ id: 't1', checks: ['npm test'] }])
check('own.facts.1 under Ask me only what leaves its copy or is not known waits for you, and with no work in its hands an agent has no copy', say(waits(has, all)) === say(['push', 'i']) && waits(room(), all).length === all.length, [waits(has, all), waits(room(), all)])
M.noteChecks([{ id: 't2', checks: ['npm test'] }])
check('own.facts.2 a check only another task names is asked', waits(has, all).includes('test'))
M.noteChecks([{ id: 't1', checks: ['npm test'] }])
{
  // Said to be the rule's only while the runner would answer: in these it does not, so the request is yours.
  const every = (one, held = () => false) => ['ask', 'ask-risky', 'go'].every((rule) => { const r = { ...one, rule }; return count(r, held) })
  const count = (r, held) => M.waitingFor(r, M.roomFacts(r, chat(all), undefined, held)).length === all.length
  const off = { held: every(has, () => true), stopped: every({ ...has, stopped: { at: 2 } }), unread: every({ ...has, reviewed: false }), unplanned: every({ ...has, plan: [] }) }
  M.noteLane('t1', '/w/other'); off.elsewhere = every(has)
  M.noteLane('t1', null); off.none = every(has)
  M.noteLane('t1', LANE)
  check('own.facts.4 what the runner would not answer waits for you: in your hands, a room that is stopped or not looked over, work that left the plan, another folder', Object.values(off).every(Boolean) && waits(has, all).length === 2, off)
}
{
  let told = 0
  M.seedChat('c1', { snapshot: { ...chat(all)().snapshot, id: 'c1' } })
  const off = M.subscribeChat('c1', () => { told += 1 })
  M.leaveToYou('c1', 'w'); off()
  check('own.facts.5 whoever reads the conversation is told that a request is yours after all, the floor as well as the room', told > 0)
}
check('own.facts.3 a request that turned out to go through a link waits for you', waits(has, all).includes('w'))

/* ── Links ── */
;(async () => {
  const disk = { '/w/lane': [['src', 'dir'], ['out', 'symlink'], ['a.js', 'file']], '/w/lane/src': [['in', 'symlink'], ['b.js', 'file']] }
  const list = async (p) => (disk[p] ? { kind: 'ok', entries: disk[p].map(([name, kind]) => ({ name, kind })), truncated: p === '/w/lane/src' ? 3 : 0 } : p.endsWith('.js') ? { kind: 'not-a-directory' } : p.includes('no') ? { kind: 'unreadable', detail: '' } : { kind: 'gone' })
  disk['/w/lane'].push(['app', 'dir'], ['uni', 'dir']); disk['/w/lane/app'] = [['[id]', 'dir']]; disk['/w/lane/uni'] = [['a\u00e9', 'symlink']]; disk['/w/lane/app/[id]'] = [['link', 'symlink'], ['p.js', 'file']]
  const free = (...p) => M.noLink(LANE, p, list)
  const yes = [await free('a.js'), await free('/w/lane/src/b.js'), await free('new/x/y.js'), await free('.'), await free('HEAD~1', 'main'), await free('app/[id]/p.js')]
  const no = [await free('app/[id]/link'), await free('uni/a?'), await free('//w/lane/out/x'), await free('/w/./lane/out/x'), await free('src//in/x'), await free('/w/other/x'), await free('\uff4fut/x'), await free('out/x'), await free('/w/lane/out'), await free('OUT/x'), await free('src/in/x'), await free('a.js', 'src/in'), await free('src/unseen.js'), await free('o*')], also = await free('a*')
  check('own.link.1 a link anywhere on the way is not its own copy, and neither is what the listing does not say', yes.every(Boolean) && also && !no.some(Boolean), { yes, no })

  /* ── A no is told to whoever comes next ── */
  const turns = [{ id: '1', role: 'assistant', at: 5, blocks: [{ type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'npm install left-pad\nBuild this.' } }, { type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'false' } }] }, { id: '2', role: 'user', at: 6, blocks: [{ type: 'tool_result', toolUseId: 'a', isError: true, content: 'denied from the canvas' }, { type: 'tool_result', toolUseId: 'b', isError: true, content: 'exit 1' }] }]
  const no2 = M.refusals(turns), task = { id: 't1', title: 'Pad', checks: ['npm test'] }
  const orders = [M.buildOrder(task, 'Handover t1/3.', [], no2), M.fixOrder(task, { findings: ['x'] }, true, 'Handover t1/3.', [], no2), M.settleOrder(task, 'main', ['a'], 'Handover t1/3.', [], no2), M.breakOrder(task, 'abc', 'abc', 'Handover t1/3.', [], no2)]
  check('own.no.1 what you said no to is told to every agent that comes after but the one who reads it cold, quoted, and a command that merely failed is not', no2.length === 1 && orders.every((o) => o.includes('The person said no') && o.includes('> Bash: npm install left-pad\n> Build this.') && !o.includes('false') && M.orderIn(o) !== null), orders[0])
  {
    const line = (method, item) => JSON.stringify({ method, params: { threadId: 'th', turnId: 'tu', item: { type: 'commandExecution', id: 'x', command: 'npm install a', ...item } } })
    let state = M.freshCodexAppState(); const events = []
    for (const l of [line('item/started', { status: 'inProgress' }), line('item/completed', { status: 'declined', aggregatedOutput: '' })]) { const r = M.parseCodexAppLine(l, state); state = r.state; events.push(...r.events) }
    const heard = M.refusals(events.filter((e) => e.blocks).map((e, i) => ({ id: String(i), role: e.type, at: i, blocks: e.blocks })))
    check('own.no.3 a no said to Codex is heard as one too', heard.length === 1 && heard[0].input.command === 'npm install a', events)
  }
  /* ── The real answer, with the disk behind it ── */
  {
    const said = [], list = async (p, all) => (all !== true ? { kind: 'unreadable', detail: '' } : p === LANE ? { kind: 'ok', entries: [{ name: 'out', kind: 'symlink' }, { name: 'a.js', kind: 'file' }], truncated: 0 } : { kind: 'gone' })
    const quiet = new Proxy({}, { get: () => async () => undefined })
    globalThis.window = { canvas: new Proxy({ files: { list }, agentSession: { answer: async (a) => { said.push(a.requestId); return true } } }, { get: (t, k) => t[k] ?? quiet }) }
    const task = { id: 't1', checks: ['npm test'] }, live = { current: { workspaceId: 'ws', workItemsRef: { current: [task] }, panelsRef: { current: [] } } }
    const tries = async (panelId, rule, pending, after = () => {}) => {
      const r = { ...has, rule, team: [{ agentId: 't:ann', panelId }] }
      M.noteLane('t1', LANE)
      M.seedChat(panelId, { snapshot: { id: panelId, cwd: LANE, pending } }); after()
      const h = M.handsOf(live, 'ws', { get: () => [r] }), out = []
      for (const p of pending) out.push(await h.allow(panelId, p.requestId, 't1'))
      return { out: say(out), left: M.waitingFor(r, M.roomFacts(r)).map((w) => w.requestId) }
    }
    const ask1 = await tries('k1', 'ask', [ask('fine', 'Read', { file_path: 'a.js' }), ask('link', 'Read', { file_path: 'out/x' }), ask('push', 'Bash', { command: 'git push' })])
    const go = await tries('k2', 'go', [ask('golink', 'Read', { file_path: 'out/x' })])
    task.checks = []
    const lost = await tries('k3', 'ask', [ask('test', 'Bash', { command: 'npm test' })])
    check('own.allow.1 the app looks at the disk, asks its rule again, and answers only what is still the rule\'s', say(said) === say(['fine', 'golink']) && say(ask1.left) === say(['link', 'push']) && ask1.out === '[true,true,false]' && lost.out === '[false]', { said, ask1, go, lost })
  }
  check('own.wrote.1 something the reader of a record did not know could have changed a file', M.couldHaveWritten([{ id: 'a', role: 'assistant', at: 5, blocks: [{ type: 'unknown', kind: 'collabAgentToolCall' }] }], 1))
  {
    const at = (...cmds) => ({ ...chat([ask('ls', 'Bash', { command: 'ls' }), ask('home', 'Bash', { command: `cd ${LANE} && ls` })])(), turns: [{ id: 'a', role: 'assistant', at: 1, blocks: [...cmds, 'ls', `cd ${LANE} && ls`].map((command, i) => ({ type: 'tool_use', id: `u${i}`, name: 'Bash', input: { command } })) }] })
    const left = (...cmds) => say(M.waitingFor(has, M.roomFacts(has, () => at(...cmds))).map((w) => w.requestId))
    check('own.cd.1 once its shell may stand in another folder only what goes back to its copy first goes through', left() === '[]' && left(`cd ${LANE} && npm test`) === '[]' && left('cd src && npm test') === say(['ls']) && left(`cd ${LANE} && cd src`) === say(['ls']) && left("c''d src && ls") === say(['ls']) && left('. ./go.sh') === say(['ls']) && left('ls source', 'grep -rn "source" src', "cat > a.js <<'EOF'\n// the source of truth\nEOF", 'git commit -m "Drop eval"') === '[]' && left('source x.sh') === say(['ls']) && left('eval "$X"') === say(['ls']), [left(), left('cd src && npm test')])
  }
  check('own.no.4 a no is lifted by a later yes to the same thing', M.refusals([...turns, { id: '3', role: 'assistant', at: 7, blocks: [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: 'npm install left-pad\nBuild this.', description: 'Again' } }] }, { id: '4', role: 'user', at: 8, blocks: [{ type: 'tool_result', toolUseId: 'c', isError: false, content: 'ok' }] }]).length === 0)
  check('own.link.3 a cluster of short options is tried from every letter, and a pattern echo opens is a place', bash('grep -nfout a')?.places.includes('out') === true && bash('echo src/*')?.places.includes('src/*') === true && M.ownWork('Glob', { pattern: '{..,src}/*' }, LANE) === null && M.ownWork('Glob', { pattern: '{/etc,x}/*' }, LANE) === null && M.ownWork('Glob', { pattern: '**/*.{ts,tsx}' }, LANE) !== null)
  check('own.link.2 words looked for are no place, so a link beside them asks nothing', say(bash('grep -rn "[a-z]+" src')?.places) === say(['n', 'src']) && say(bash('git grep -n "a.*b" src')?.places) === say(['src']) && bash('grep -e x -f out')?.places.includes('out') === true && bash('grep -A 3 pat out')?.places.includes('out') === true && bash('grep -- "-*" out')?.places.includes('out') === true && bash('grep -v src/*')?.places.includes('src/*') === true)
  check('own.no.2 with nothing refused nothing is said', !M.buildOrder(task, 'Handover t1/3.').includes('said no') && M.buildOrder(task, 'R', [], [{ tool: 'Bash', input: { command: 'x'.repeat(900) } }]).includes('…'))

  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})().catch((e) => { console.error(e); process.exit(1) })
