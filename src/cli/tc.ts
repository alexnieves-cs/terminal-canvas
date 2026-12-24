/**
 * M54 — `tc`, the command line. Pure over an injected `connect`, so its exit
 * codes and argv parsing run under plain node in verify:control; tc-main.ts
 * is the four-line entry that supplies the real socket.
 *
 *   tc open [--preset <name|id>] [--cwd <dir>]
 *   tc .   (M852 — the folder it is run in, proposed as a task)
 *   tc list | tc focus <id> | tc ping | tc status | tc audit [--limit <n>]
 *   tc toolbox <skill|command|agent|mcp-server>
 *   tc memory list [--root <dir> | --teammate <id>] [--limit <n>]
 *   tc memory add --kind <decided|tried|failed|note> --text "…" [--root <dir> | --teammate <id>]
 *   tc api github <METHOD> </path> [body-json] [--panel <id>]
 *   tc login | tc logout [--user <github-id>]
 *   tc invite --role <member|admin> [--org <org-id>] | tc join <code>
 *   tc accounts | tc use <github-login>
 *   tc shares | tc share [--org <org-id>] | tc open-share <share-id>
 *   tc share-role <share-id> <login|user-id> <editor|viewer|none>
 *   tc view <file|url>   (M535 — a plan line: create-browser, image-add or file-open)
 *   tc mcp   (M487 — mcp.ts; tc-main.ts starts it, buildRequest never sees it)
 *   tc wire list | add <panel.port> <panel.port> [--replace] | rm <id>   (M703 — tc-studio's grammar)
 *
 * Exit 0 on ok, 1 on a refusal (the app answered no), 2 when nothing is
 * listening — three answers, because "the app said no" and "there is no
 * app" need different fixes, and a script has to be able to tell them apart
 * without parsing prose. The reply is printed as JSON for the same reason.
 */
import { parseStudioLine } from '../shared/studio/tc-studio'
import { BROWSER_USAGE, browserAskOf } from '../shared/browser-ask'

export type Connect = (socketPath: string, line: string) => Promise<string>

export interface CliIo {
  stdout: (s: string) => void
  stderr: (s: string) => void
}

export const USAGE = [
  'usage: tc open [--preset <name|id>] [--cwd <dir>]',
  '       tc .   (a task for this folder: Start work opens, named after it, and you press Start)',
  '       tc board add <title…> | tc board done <id>',
  '       tc task <title…> [--brief <text>] [--criterion <text>]… [--recipe <id>] [--cwd <dir>] [--swarm explore|implement|test|review]',
  '       tc list',
  '       tc focus <panel-id>',
  '       tc ping',
  '       tc status',
  '       tc audit [--limit <n>]',
  '       tc toolbox <skill|command|agent|mcp-server>',
  '       tc plan "focus n3; read n3"',
  '       tc tonight [stop]   (start tonight\'s batch of open tasks, or stop it; short for tc plan tonight)',
  '       tc memory list [--root <dir> | --teammate <id>] [--limit <n>]',
  '       tc memory add --kind <decided|tried|failed|note> --text <text> [--root <dir> | --teammate <id>]',
  '       tc api github <METHOD> </path> [body-json] [--panel <id>]',
  '       tc login | tc logout [--user <github-id>]',
  '       tc invite --role <member|admin> [--org <org-id>] | tc join <code>',
  '       tc accounts | tc use <github-login>',
  '       tc shares | tc share [--org <org-id>] | tc open-share <share-id>',
  '       tc share-role <share-id> <login|user-id> <editor|viewer|none>',
  '       tc view <file|url>   (open it on the canvas: a page as a browser panel, a picture as an image, anything else as a file panel)',
  '       tc mcp   (an MCP server on stdio, for Claude Code or any MCP client)',
  '       tc init [--force]   (write this repository\'s setup to .terminal-canvas/setup.json; runs nothing, needs no app)',
  '       tc proof [--title <text>] [--out .proof/<name>.json] -- <command>   (run a check here and write what happened as a proof file; needs no app)',
  '       tc verify <file> [--commit <rev>] [--json]   (what a proof file says about your files: 0 holds, 1 a check failed, 2 unreadable, 3 stale, 4 unproven)',
  '       tc phone-test   (one test push to the ntfy topic in Settings)',
  '       tc webhook-test (one test alert to the webhook in Settings)',
  '       tc hook waiting|done|busy   (run by a claude panel\'s own hooks; needs TC_PANEL_ID and TC_HOOK_SECRET)',
  '       tc kit list | tc kit add <name>   (a kit panel; the kit must be on)',
  '       tc kit on <name>   (opens its review in the app; Turn on is yours to press there)',
  '       tc <space> <verb> [args…] [--panel <id>]   (a kit\'s command, such as tc chart clear)',
  '       tc wire list [--panel <id>]   (every wire, or the ones touching one panel)',
  '       tc wire add <panel.port> <panel.port> [--replace]   (output to input; the wire names who made it)',
  '       tc wire rm <wire-id>   (or tc wire remove; undo in the app puts it back)',
  '',
  'login and join ask in the app before they act; login opens your browser and waits for it.',
  'use, share, open-share and share-role ask in the app too; accounts and shares only list.',
  'api exits 1 when the service answered 4xx or 5xx, so a script can test $?; the reply',
  'carries the status and body either way.',
  '',
  'A memory is kept per repository. --root defaults to the panel\'s own directory',
  '(TC_PANEL_CWD, set inside every panel), resolved to its repository by the app.',
  '',
  'Talks to the running Terminal Canvas over TC_CONTROL_SOCKET (set inside every panel),',
  'or the packaged and dev default socket paths in that order.'
].join('\n')

/** The socket to try: the env var first, then each default that exists. */
export function socketCandidates(env: Record<string, string | undefined>): string[] {
  const out: string[] = []
  const fromEnv = env['TC_CONTROL_SOCKET']
  if (fromEnv !== undefined && fromEnv !== '') out.push(fromEnv)
  const home = env['HOME']
  if (home !== undefined && home !== '') {
    out.push(`${home}/Library/Application Support/Terminal Canvas/control.sock`)
    out.push(`${home}/Library/Application Support/terminal-canvas/control.sock`)
  }
  return out
}

/** M535. Lexical: `.` and `..` folded against the shell's directory, never the disk. */
function absolute(path: string, base: string): string {
  const parts: string[] = []
  for (const seg of (path.startsWith('/') ? path : `${base}/${path}`).split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') parts.pop()
    else parts.push(seg)
  }
  return `/${parts.join('/')}`
}

/**
 * M535 (G5) — `tc view`, Wave Terminal's `wsh view`. It adds no channel: it
 * WRITES a plan line from verbs that already have their four doors, so an
 * agent's `tc view` is refused exactly where its `tc plan` would be. A page
 * becomes a browser panel, a picture an image, anything else a file panel.
 */
/**
 * M660. A relative directory, made absolute against the caller's shell.
 * The socket's other end is the APP, whose working directory is `/` when it
 * is launched from the Dock — so `tc open --cwd .` used to open a panel at
 * `/`, and `--cwd src` was refused as missing. `~` is left for main to
 * expand (a quoted `~/x` reaches here unexpanded); with no absolute PWD the
 * path goes as written, as before.
 */
export function callerPath(path: string, env: Record<string, string | undefined>): string {
  if (path.startsWith('/') || path === '~' || path.startsWith('~/')) return path
  const base = env['PWD'] ?? env['TC_PANEL_CWD']
  return base !== undefined && base.startsWith('/') ? absolute(path, base) : path
}

export function viewPlan(target: string, env: Record<string, string | undefined>): { kind: 'ok'; line: string } | { kind: 'usage'; error: string } {
  // `;` would start a second plan step, and the plan splits words on runs of
  // whitespace, so neither can ride inside one argument.
  if (target.includes(';') || /\s\s|[\t\r\n]/.test(target)) return { kind: 'usage', error: 'tc view cannot pass a path or URL holding ; or a run of spaces; rename it, or open it from the canvas' }
  if (/^https?:\/\//i.test(target)) {
    if (/\s/.test(target)) return { kind: 'usage', error: 'a URL has no spaces; quote-encode them as %20' }
    return { kind: 'ok', line: `create-browser ${target}` }
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return { kind: 'usage', error: 'tc view opens http and https pages, or a file' }
  const base = env['PWD'] ?? env['TC_PANEL_CWD']
  if (!target.startsWith('/') && (base === undefined || !base.startsWith('/'))) return { kind: 'usage', error: 'tc view needs an absolute path here (no PWD to resolve against)' }
  const path = absolute(target, base ?? '/')
  if (/\.(png|jpe?g|gif|webp)$/i.test(path)) {
    // image-add takes ONE word; the file panel takes the rest of the line.
    if (/\s/.test(path)) return { kind: 'usage', error: 'a picture whose path has a space cannot go through a plan line; drop it on the canvas instead' }
    return { kind: 'ok', line: `image-add ${path}` }
  }
  return { kind: 'ok', line: `file-open ${path}` }
}

/** M1201. Only for an agent that main started with a browser. For everybody else the word is still a kit's to use. */
const hasBrowser = (verb: string | undefined, env: Record<string, string | undefined>): boolean => verb === 'browser' && env['TC_BROWSER'] === '1'

export function buildRequest(argv: readonly string[], env: Record<string, string | undefined> = {}): { kind: 'ok'; line: string } | { kind: 'usage'; error?: string } {
  const [verb, ...rest] = argv
  if (hasBrowser(verb, env)) {
    // M1201. The words are read here so a mistake costs no round trip, and read again by main.
    const read = browserAskOf(rest, (path) => callerPath(path, env))
    if (!read.ok) return { kind: 'usage', error: read.why }
    return { kind: 'ok', line: JSON.stringify({ verb: 'browser', ask: read.command, token: env['TC_PANEL_TOKEN'] }) }
  }
  switch (verb) {
    case 'plan': {
      const line = rest.join(' ').trim()
      if (line === '') return { kind: 'usage', error: 'plan needs a verb line' }
      // M180. The session's token rides when this shell is a panel's (M102's rule for `api`).
      const token = env['TC_PANEL_TOKEN']
      return { kind: 'ok', line: JSON.stringify({ verb: 'plan', line, ...(token === undefined || token === '' ? {} : { token }) }) }
    }
    // Q-002 (lane C → D). A short form of `tc plan tonight [stop]`: the same
    // plan line, so the same refusals (a teammate's plan may not start a night;
    // plan.ts TEAMMATE_REFUSED_VERBS). Anything after `stop` is a typo, not an
    // argument the verb takes, so it is refused rather than passed through.
    case 'tonight': {
      if (rest.length > 1 || (rest.length === 1 && rest[0] !== 'stop')) return { kind: 'usage', error: 'tc tonight takes nothing, or stop' }
      const token = env['TC_PANEL_TOKEN']
      const line = rest.length === 1 ? 'tonight stop' : 'tonight'
      return { kind: 'ok', line: JSON.stringify({ verb: 'plan', line, ...(token === undefined || token === '' ? {} : { token }) }) }
    }
    case 'open': {
      const fields: Record<string, string> = { verb: 'open' }
      for (let i = 0; i < rest.length; i += 1) {
        const flag = rest[i]!
        const value = rest[i + 1]
        if ((flag === '--preset' || flag === '--cwd') && value !== undefined) {
          fields[flag.slice(2)] = flag === '--cwd' ? callerPath(value, env) : value
          i += 1
        } else {
          return { kind: 'usage', error: `unexpected argument ${flag}` }
        }
      }
      return { kind: 'ok', line: JSON.stringify(fields) }
    }
    // M83. The memory verb, and the only CLI verb that writes. Its flags are
    // parsed here rather than passed through, so a typo is a usage error with
    // an exit code rather than a refusal from the app that reads like the
    // memory itself was rejected.
    case '.': {
      // M852 (WF1). `tc .` is `tc task` for the folder it is run in (the
      // panel's own folder first, like task's --cwd default), named after it.
      // It proposes: Start work opens filled in, and a person presses Start.
      if (rest.length > 0) return { kind: 'usage', error: 'tc . takes nothing after the dot' }
      const here = env['TC_PANEL_CWD'] ?? env['PWD']
      if (here === undefined || !here.startsWith('/')) return { kind: 'usage', error: 'tc . needs to know this folder (no PWD); use tc task <title> --cwd <dir>' }
      const dir = here.replace(/\/+$/, '') || '/'
      return { kind: 'ok', line: JSON.stringify({ verb: 'task', title: dir.split('/').pop() || dir, cwd: dir }) }
    }
    case 'task': {
      // M313. Proposes a task: the canvas opens Start work filled in, and a
      // person presses Start. --cwd defaults to this panel's directory, then
      // the shell's, so `tc task "fix login"` from a repo aims at that repo.
      const words: string[] = []
      const fields: Record<string, unknown> = { verb: 'task' }
      const criteria: string[] = []
      for (let i = 0; i < rest.length; i += 1) {
        const flag = rest[i]!
        const value = rest[i + 1]
        if ((flag === '--brief' || flag === '--recipe' || flag === '--cwd' || flag === '--criterion' || flag === '--swarm') && value === undefined) return { kind: 'usage', error: `${flag} needs a value` }
        // M370. `--swarm review` proposes the task WITH an arrangement: Start
        // work opens with it chosen, and a person still presses Start.
        if (flag === '--brief' || flag === '--recipe' || flag === '--swarm') { fields[flag.slice(2)] = value; i += 1 }
        else if (flag === '--cwd') { fields.cwd = callerPath(value as string, env); i += 1 }
        else if (flag === '--criterion') { criteria.push(value as string); i += 1 }
        else if (flag.startsWith('--')) return { kind: 'usage', error: `unexpected argument ${flag}` }
        else words.push(flag)
      }
      const title = words.join(' ').trim()
      if (title === '') return { kind: 'usage', error: 'task needs a title' }
      fields.title = title
      if (criteria.length > 0) fields.criteria = criteria
      if (fields.cwd === undefined) {
        const here = env['TC_PANEL_CWD'] ?? env['PWD']
        if (here !== undefined && here.startsWith('/')) fields.cwd = here
      }
      return { kind: 'ok', line: JSON.stringify(fields) }
    }
    case 'board': {
      // M113. `board add <title words…>` joins the rest as the title — a title
      // is prose, and quoting it is the shell's job, not the user's memory.
      const [op, ...words] = rest
      if (op !== 'add' && op !== 'done') return { kind: 'usage', error: 'board takes add or done' }
      if (op === 'add') {
        const title = words.join(' ').trim()
        if (title === '') return { kind: 'usage', error: 'board add needs a title' }
        return { kind: 'ok', line: JSON.stringify({ verb: 'board', op: 'add', title }) }
      }
      const id = words[0]
      if (id === undefined || id === '' || words.length > 1) return { kind: 'usage', error: 'board done takes one item id' }
      return { kind: 'ok', line: JSON.stringify({ verb: 'board', op: 'done', id }) }
    }
    case 'memory': {
      const [op, ...flags] = rest
      if (op !== 'list' && op !== 'add') return { kind: 'usage', error: 'memory takes list or add' }
      const fields: Record<string, string | number> = { verb: 'memory', op }
      for (let i = 0; i < flags.length; i += 1) {
        const flag = flags[i]!
        const value = flags[i + 1]
        if (value === undefined) return { kind: 'usage', error: `${flag} needs a value` }
        if (flag === '--root') { fields.root = callerPath(value, env); i += 1; continue }
        if (flag === '--kind' || flag === '--text') { fields[flag.slice(2)] = value; i += 1; continue }
        // M121. A teammate's OWN memory: the `teammate:<id>` root main already
        // sorts by (the pane reads the same list), so the flag is a root, not a
        // second field the handler would have to learn.
        if (flag === '--teammate') { fields.root = `teammate:${value}`; fields.teammate = value; i += 1; continue }
        if (flag === '--limit') {
          const n = Number(value)
          if (!Number.isInteger(n) || n < 1) return { kind: 'usage', error: `--limit takes a whole number of at least 1, not ${value}` }
          fields.limit = n; i += 1; continue
        }
        return { kind: 'usage', error: `unexpected argument ${flag}` }
      }
      if (fields.teammate !== undefined) {
        delete fields.teammate
        if (flags.includes('--root')) return { kind: 'usage', error: '--teammate and --root name two subjects; give one' }
      }
      // The panel's own directory is the default subject, which is what makes
      // `tc memory add --kind decided --text "…"` work with no --root at all.
      if (fields.root === undefined) {
        const cwd = env['TC_PANEL_CWD'] ?? env['PWD']
        if (cwd !== undefined && cwd !== '') fields.root = cwd
      }
      if (op === 'add') {
        if (fields.kind === undefined) return { kind: 'usage', error: 'memory add needs --kind (decided, tried, failed or note)' }
        if (fields.text === undefined) return { kind: 'usage', error: 'memory add needs --text' }
      }
      return { kind: 'ok', line: JSON.stringify(fields) }
    }
    // M87. The broker. Four positional arguments and an optional body, no
    // flags: an agent types this from memory, and a shape with nothing to
    // misspell is the one it gets right. The panel rides from TC_PANEL_ID,
    // set inside every panel, so the audit row names who asked.
    case 'api': {
      // `--panel <id>` anywhere in the arguments; the rest are positional.
      const positional: string[] = []
      let panelFlag: string | undefined
      for (let i = 0; i < rest.length; i += 1) {
        const arg = rest[i]!
        if (arg === '--panel') {
          const value = rest[i + 1]
          if (value === undefined || value === '') return { kind: 'usage', error: '--panel needs a panel id' }
          panelFlag = value; i += 1; continue
        }
        positional.push(arg)
      }
      const [service, method, path, body, ...extra] = positional
      if (service === undefined || method === undefined || path === undefined) return { kind: 'usage', error: 'api needs a service, a method and a path' }
      if (extra.length > 0) return { kind: 'usage', error: `unexpected argument ${extra[0]}` }
      // A body must already be JSON: the services take nothing else, and a
      // malformed one is a usage error here rather than a 400 from the wire
      // that reads as the service's fault.
      if (body !== undefined) { try { JSON.parse(body) } catch { return { kind: 'usage', error: 'the body must be JSON' } } }
      const fields: Record<string, string> = { verb: 'api', service, method: method.toUpperCase(), path }
      if (body !== undefined) fields.body = body
      const panelId = panelFlag ?? env['TC_PANEL_ID']
      if (panelId !== undefined && panelId !== '') fields.panelId = panelId
      // M102. The session's token, when this shell is a panel's: main trusts it
      // over any panelId, so an agent cannot borrow another panel's teammate.
      const token = env['TC_PANEL_TOKEN']
      if (token !== undefined && token !== '') fields.token = token
      return { kind: 'ok', line: JSON.stringify(fields) }
    }
    // The account verbs. The app confirms login and join with the person at
    // the screen, so an agent running these gets a dialog, not a session.
    case 'login':
      return rest.length === 0 ? { kind: 'ok', line: JSON.stringify({ verb: 'login' }) } : { kind: 'usage', error: 'login takes no arguments' }
    case 'logout': {
      if (rest.length === 0) return { kind: 'ok', line: JSON.stringify({ verb: 'logout' }) }
      if (rest.length === 2 && rest[0] === '--user' && rest[1] !== '') return { kind: 'ok', line: JSON.stringify({ verb: 'logout', githubId: rest[1] }) }
      return { kind: 'usage', error: 'logout takes nothing, or --user <github-id>' }
    }
    case 'invite': {
      const fields: Record<string, string> = { verb: 'invite' }
      for (let i = 0; i < rest.length; i += 1) {
        const flag = rest[i]!
        const value = rest[i + 1]
        if ((flag === '--role' || flag === '--org') && value !== undefined && value !== '') {
          fields[flag === '--role' ? 'role' : 'orgId'] = value
          i += 1
        } else return { kind: 'usage', error: `unexpected argument ${flag}` }
      }
      // No default role: who gets to do what in an organization is said, not assumed.
      if (fields.role !== 'member' && fields.role !== 'admin') return { kind: 'usage', error: 'invite needs --role member or --role admin' }
      return { kind: 'ok', line: JSON.stringify(fields) }
    }
    case 'join':
      return rest.length === 1 && rest[0] !== '' ? { kind: 'ok', line: JSON.stringify({ verb: 'join', code: rest[0] }) } : { kind: 'usage', error: 'join takes exactly one invite code' }
    // M336–M337. The picker and sharing verbs; the app asks before any change.
    case 'accounts':
    case 'shares':
      return rest.length === 0 ? { kind: 'ok', line: JSON.stringify({ verb }) } : { kind: 'usage', error: `${verb} takes no arguments` }
    case 'use':
      return rest.length === 1 && rest[0] !== '' ? { kind: 'ok', line: JSON.stringify({ verb: 'use', who: rest[0] }) } : { kind: 'usage', error: 'use takes one GitHub login; `tc accounts` lists them' }
    case 'share': {
      if (rest.length === 0) return { kind: 'ok', line: JSON.stringify({ verb: 'share' }) }
      if (rest.length === 2 && rest[0] === '--org' && rest[1] !== '') return { kind: 'ok', line: JSON.stringify({ verb: 'share', orgId: rest[1] }) }
      return { kind: 'usage', error: 'share takes nothing, or --org <org-id>' }
    }
    case 'open-share':
      return rest.length === 1 && rest[0] !== '' ? { kind: 'ok', line: JSON.stringify({ verb: 'open-share', shareId: rest[0] }) } : { kind: 'usage', error: 'open-share takes one shared workspace id; `tc shares` lists them' }
    case 'share-role':
      return rest.length === 3 ? { kind: 'ok', line: JSON.stringify({ verb: 'share-role', shareId: rest[0], who: rest[1], role: rest[2] }) } : { kind: 'usage', error: 'share-role takes a share id, a login or user id, and editor, viewer or none' }
    // M366. `tc toolbox <name>`: which panels' toolboxes hold a capability
    // by that name — the palette's "Which agents can…" from a shell.
    case 'toolbox': {
      const name = rest.join(' ').trim()
      return name === '' ? { kind: 'usage', error: 'toolbox takes a capability name; a skill, command, agent or MCP server' } : { kind: 'ok', line: JSON.stringify({ verb: 'toolbox', name }) }
    }
    // M369. `tc audit [--limit N]`: what a person decided, newest first.
    // Placed ABOVE the no-argument group, never inside it: M369 first landed
    // it between `case 'list':` and `case 'status':`, so `tc list` fell
    // through into this arm and asked for the audit (`verify:control cli.list.1`).
    case 'audit': {
      if (rest.length === 0) return { kind: 'ok', line: JSON.stringify({ verb: 'audit' }) }
      if (rest.length === 2 && rest[0] === '--limit') {
        const n = Number(rest[1])
        if (!Number.isInteger(n) || n < 1 || n > 1000) return { kind: 'usage', error: `--limit takes a whole number from 1 to 1000, not ${rest[1]}` }
        return { kind: 'ok', line: JSON.stringify({ verb: 'audit', limit: n }) }
      }
      return { kind: 'usage', error: 'audit takes only --limit N' }
    }
    case 'list':
    case 'status':
    case 'ping':
    case 'phone-test':
    case 'webhook-test':
      return rest.length === 0 ? { kind: 'ok', line: JSON.stringify({ verb }) } : { kind: 'usage', error: `${verb} takes no arguments` }
    case 'view': {
      if (rest.length !== 1 || rest[0] === '') return { kind: 'usage', error: 'view takes one file path or URL' }
      const plan = viewPlan(rest[0]!, env)
      if (plan.kind === 'usage') return plan
      // The panel's token rides, as for `tc plan`: a teammate's view is refused where its plan would be.
      const token = env['TC_PANEL_TOKEN']
      return { kind: 'ok', line: JSON.stringify({ verb: 'plan', line: plan.line, ...(token === undefined || token === '' ? {} : { token }) }) }
    }
    case 'hook': {
      // M534 (G4). Run by claude's hooks inside a panel, never by hand: the
      // panel id and secret come only from the env pty-manager gave it.
      const state = rest[0]
      if (rest.length !== 1 || (state !== 'waiting' && state !== 'done' && state !== 'busy')) return { kind: 'usage', error: 'hook takes one of waiting, done, busy' }
      const panel = env['TC_PANEL_ID']
      const secret = env['TC_HOOK_SECRET']
      if (panel === undefined || panel === '' || secret === undefined || secret === '') return { kind: 'usage', error: 'tc hook runs inside a claude panel (TC_PANEL_ID and TC_HOOK_SECRET are not set)' }
      return { kind: 'ok', line: JSON.stringify({ verb: 'hook', panel, secret, state }) }
    }
    case 'focus':
      return rest.length === 1 ? { kind: 'ok', line: JSON.stringify({ verb: 'focus', id: rest[0] }) } : { kind: 'usage', error: 'focus takes exactly one panel id' }
    case 'kit': {
      // M702. list and add; on and off are sent so the app can say whose
      // they are (on also opens the kit's review). Nothing here flips one.
      const [op, name, ...extra] = rest
      if (op === 'list' && name === undefined) return { kind: 'ok', line: JSON.stringify({ verb: 'kit', op: 'list' }) }
      if ((op === 'add' || op === 'on' || op === 'off') && name !== undefined && extra.length === 0) return { kind: 'ok', line: JSON.stringify({ verb: 'kit', op, name }) }
      return { kind: 'usage', error: 'kit takes list, add <name> or on <name>' }
    }
    case 'wire': {
      // M703. The grammar is tc-studio's, the prototype's, not a fork; this
      // arm only holds argv to it word for word and adds the panel's token,
      // which main turns into the panel that really asked (the wire's tag).
      const words = rest[0] === 'remove' ? ['rm', ...rest.slice(1)] : rest
      if (words.some((w) => w === '' || /[\s"'\\]/.test(w))) return { kind: 'usage', error: 'a wire line takes panel.port pairs, wire ids and flags, no spaces or quotes' }
      const parsed = parseStudioLine(['wire', ...words].join(' '))
      if (!parsed.ok) return { kind: 'usage', error: parsed.reason }
      const token = env['TC_PANEL_TOKEN']
      const withToken = token === undefined || token === '' ? {} : { token }
      const req = parsed.req
      if (req.verb === 'wire.list') {
        if (words.length !== 1 && !(words.length === 3 && words[1] === '--panel')) return { kind: 'usage', error: 'tc wire list [--panel <id>]' }
        return { kind: 'ok', line: JSON.stringify({ verb: 'wire', op: 'list', ...(req.panel === undefined ? {} : { panel: req.panel }) }) }
      }
      if (req.verb === 'wire.add') {
        const extra = words.length - 3
        if (!(extra === 0 || (extra === 1 && words[3] === '--replace'))) return { kind: 'usage', error: 'tc wire add <panel.port> <panel.port> [--replace]' }
        return {
          kind: 'ok',
          line: JSON.stringify({ verb: 'wire', op: 'add', from: `${req.from.panel}.${req.from.port}`, to: `${req.to.panel}.${req.to.port}`, ...(req.replace ? { replace: true } : {}), ...withToken })
        }
      }
      if (req.verb === 'wire.rm') {
        if (words.length !== 2) return { kind: 'usage', error: 'tc wire rm <wire-id>' }
        return { kind: 'ok', line: JSON.stringify({ verb: 'wire', op: 'rm', id: req.id, ...withToken }) }
      }
      return { kind: 'usage', error: 'tc wire add | rm | list' }
    }
    default: {
      // M702. `tc <space> <verb> [args…] [--panel <id>]`, a kit's command.
      // The app answers "no kit space" for a name that is not a kit.
      const verbName = rest[0]
      if (verb === undefined || !/^[a-z][a-z0-9-]{1,39}$/.test(verb) || verbName === undefined || !/^[a-z][a-z0-9-]{0,39}$/.test(verbName)) return { kind: 'usage' }
      const args: string[] = []
      let panel: string | undefined
      for (let i = 1; i < rest.length; i += 1) {
        const w = rest[i]!
        if (w === '--panel') {
          const id = rest[i + 1]
          if (id === undefined || id === '') return { kind: 'usage', error: '--panel needs a panel id' }
          panel = id
          i += 1
        } else if (!w.startsWith('--')) {
          args.push(w)
        }
      }
      return { kind: 'ok', line: JSON.stringify({ verb: 'kit', op: 'verb', space: verb, name: verbName, words: args, ...(panel === undefined ? {} : { panel }) }) }
    }
  }
}

const notRunning = (error: unknown): boolean => {
  const code = (error as { code?: string }).code
  return code === 'ECONNREFUSED' || code === 'ENOENT' || code === 'ENOTSOCK'
}

/** One request to the running app: the reply, or why nothing answered (not running, or a broken socket). */
export type SocketAnswer = { kind: 'reply'; reply: Record<string, unknown> } | { kind: 'down'; error: string; notRunning: boolean }

/**
 * M487. The socket walk `runCli` always did, lifted out so `tc mcp` asks the
 * app through the SAME candidates in the same order — a second walk would be
 * a second answer to "which app am I talking to".
 */
export async function ask(line: string, env: Record<string, string | undefined>, connect: Connect): Promise<SocketAnswer> {
  const candidates = socketCandidates(env)
  if (candidates.length === 0) return { kind: 'down', error: 'no socket path; set TC_CONTROL_SOCKET', notRunning: true }
  let lastError: unknown = null
  for (const path of candidates) {
    try {
      const raw = await connect(path, line.endsWith('\n') ? line : `${line}\n`)
      const parsed: unknown = JSON.parse(raw.trim())
      // The server only writes objects; anything else is a socket that is not ours.
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return { kind: 'down', error: 'the control socket answered something that is not a reply', notRunning: false }
      return { kind: 'reply', reply: parsed as Record<string, unknown> }
    } catch (error: unknown) {
      lastError = error
      if (!notRunning(error)) break
    }
  }
  if (notRunning(lastError)) return { kind: 'down', error: 'Terminal Canvas is not running (no control socket answered)', notRunning: true }
  return { kind: 'down', error: String(lastError), notRunning: false }
}

/** M1201. A page is many lines, and an agent reads them better as lines than inside one JSON string. */
function sayBrowser(reply: Record<string, unknown>, io: CliIo): number {
  if (reply['ok'] !== true) { io.stderr(`tc: ${String(reply['error'] ?? 'no answer')}\n`); return 1 }
  io.stdout(`${String(reply['text'] ?? '')}\n`)
  return 0
}

export async function runCli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  connect: Connect,
  io: CliIo
): Promise<number> {
  const built = buildRequest(argv, env)
  if (built.kind === 'usage') {
    if (built.error !== undefined) io.stderr(`tc: ${built.error}\n`)
    // An agent that got one word wrong in its browser needs those lines and not all of them.
    io.stderr(`${hasBrowser(argv[0], env) ? BROWSER_USAGE.join('\n') : USAGE}\n`)
    return 1
  }
  const answer = await ask(built.line, env, connect)
  if (answer.kind === 'down') {
    io.stderr(`tc: ${answer.error}\n`)
    return 2
  }
  const reply = answer.reply as { ok?: boolean; status?: number }
  if (hasBrowser(argv[0], env)) return sayBrowser(answer.reply, io)
  io.stdout(`${JSON.stringify(reply)}\n`)
  // A served 4xx/5xx is `ok: true` on the wire (the broker did its job) and
  // exit 1 here: an agent testing $? must not read GitHub's refusal as
  // success (M87's verifier).
  if (reply.ok === true && typeof reply.status === 'number' && reply.status >= 400) return 1
  return reply.ok === true ? 0 : 1
}
