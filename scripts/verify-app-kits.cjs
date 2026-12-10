/* M702 — verify:app-kits. KITS IN THE APP, CHECKED WITHOUT THE APP.

   Plain node. Bundles scripts/app-kits-entry.cjs (electron external: no
   function here that touches it is called) and checks the seams the
   Electron check can't see from outside:

     scheme   tc-kit:// is registered at module scope, before ready, with no
              privilege that loosens CSP
     serve    what the handler serves, from fixture kit folders: the entry
              page with the kit CSP header narrowed to its folder, only from
              an on and passing kit, never through .., an absolute path, an
              encoded path or a link; the same on the shared kit site
     move     the supervisor's move: a stall in the shared process restarts
              a kit with no crash counted, and a kit is judged only on pings
              the window actually sent
     csp      the renderer's CSP is the old one plus frame-src tc-kit:
     kind     a kit panel is not a terminal; it saves and loads, and one
              whose kit is gone is kept
     frame    the frame is sandboxed with KIT_SANDBOX, devices denied
     nav      where a kit frame may navigate
     socket   tc kit on/off never turn a kit on or off; a command's words
              travel as `words`; a command finds its kit by declared space
     air      the Airspace kit (M704) reads the Agents table as the
              Agents panel sends it: lanes, caps, the same towers for the same
              folder, tags written as text, a flat map without WebGL 2

   The real app, launched, is verify:app-kits:electron. */
'use strict'
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { mkdirSync, mkdtempSync, writeFileSync, symlinkSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { ROOT, read, code, summary } = require('./lib/studio-load.cjs')

const OUT = join(ROOT, 'out', 'verify', 'app-kits.cjs')
mkdirSync(join(ROOT, 'out', 'verify'), { recursive: true })
buildSync({
  entryPoints: [join(__dirname, 'app-kits-entry.cjs')],
  outfile: OUT, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error',
  external: ['electron', 'node-pty'],
  alias: { '@shared': join(ROOT, 'src', 'shared'), '@renderer': join(ROOT, 'src', 'renderer') }
})
const K = require(OUT)

/* ── fixtures: an app folder with built kits, a userData with switches ── */
const scratch = mkdtempSync(join(tmpdir(), 'tc-app-kits-'))
const appPath = join(scratch, 'app')
const userData = join(scratch, 'user')
const builtDir = join(appPath, 'out', 'web', 'studio', 'kits')
const outside = join(scratch, 'outside')
mkdirSync(builtDir, { recursive: true })
mkdirSync(userData, { recursive: true })
mkdirSync(outside, { recursive: true })
writeFileSync(join(outside, 'secret.js'), 'secret')
writeFileSync(join(outside, 'secret.png'), 'png')

function kit(name, opts = {}) {
  const dir = join(builtDir, name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'kit.json'), JSON.stringify({
    name, title: name, version: '0.1.0', description: `${name} fixture`,
    panel: { entry: 'panel.html', size: [320, 200] }, verbs: opts.verbs ?? [`${name}.ping`], ...(opts.asks ? { asks: opts.asks } : {})
  }))
  const csp = opts.csp ?? K.kitCsp()
  writeFileSync(join(dir, 'panel.html'), `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="${csp}"><script src="panel.js"></script></head><body></body></html>`)
  writeFileSync(join(dir, 'panel.js'), 'tc.ready()')
  writeFileSync(join(dir, 'a.png'), 'png')
  writeFileSync(join(dir, 'notes.txt'), 'text')
  return dir
}
const good = kit('good', { verbs: ['good.ping'] })
kit('offkit')
kit('badcsp', { csp: "default-src *" })
kit('crash-test', { verbs: ['crash.throw', 'crash.hang'] })
symlinkSync(join(outside, 'secret.js'), join(good, 'link.js'))
symlinkSync(outside, join(good, 'sub'))
symlinkSync(join(good, 'panel.js'), join(good, 'alias.js'))
writeFileSync(join(userData, 'kit-switches.json'), JSON.stringify({ enabled: ['good', 'badcsp', 'crash-test'], granted: {} }))
const kits = K.createPanelKits({ appPath: () => appPath, userData: () => userData })

async function main() {
  /* ── scheme ─────────────────────────────────────────────────────────── */
  {
    const index = code('src/main/index.ts')
    const lines = index.split('\n')
    const at = lines.findIndex((l) => /^registerKitScheme\(\)/.test(l))
    const ready = lines.findIndex((l) => /app\.whenReady\(\)/.test(l))
    const installAt = lines.findIndex((l) => /installKitProtocol\(/.test(l))
    const proto = code('src/main/kit-protocol.ts')
    const priv = K.KIT_SCHEME_PRIVILEGES ?? {}
    const registers = /registerSchemesAsPrivileged\(\s*\[\s*\{\s*scheme:\s*KIT_SCHEME,\s*privileges:\s*\{\s*\.\.\.KIT_SCHEME_PRIVILEGES\s*\}\s*\}\s*\]\s*\)/.test(proto)
    ok('appkit.scheme.1 tc-kit is registered as privileged at module scope, before app.whenReady, and handled only inside it',
      at !== -1 && ready !== -1 && at < ready && installAt > ready && registers && K.KIT_SCHEME === 'tc-kit',
      JSON.stringify({ at, ready, installAt, registers }))
    ok('appkit.scheme.2 the scheme\'s privileges are standard and secure, and never bypass CSP or run service workers',
      priv.standard === true && priv.secure === true && !('bypassCSP' in priv) && !('allowServiceWorkers' in priv) && !('stream' in priv),
      JSON.stringify(priv))
  }

  /* ── serve ──────────────────────────────────────────────────────────── */
  {
    const r = (url, method = 'GET') => K.resolveKitRequest(url, method, kits)
    const entry = r('tc-kit://good/')
    const page = r('tc-kit://good/panel.html?i=good')
    const js = r('tc-kit://good/panel.js')
    const png = r('tc-kit://good/a.png')
    const soloCsp = K.kitCsp().replace(/'self'/g, 'tc-kit://good')
    ok('appkit.serve.1 a kit\'s page is served with the kit CSP as a header (every \'self\' narrowed to the kit\'s own site), nosniff and no-store; images carry ACAO, scripts do not',
      K.kitCspHeader('good', true) === soloCsp && !soloCsp.includes("'self'") &&
        entry.kind === 'file' && entry.headers['Content-Security-Policy'] === soloCsp && entry.headers['Content-Type'].startsWith('text/html') &&
        entry.headers['X-Content-Type-Options'] === 'nosniff' && entry.headers['Cache-Control'] === 'no-store' &&
        page.kind === 'file' && page.path === entry.path &&
        js.kind === 'file' && js.headers['Content-Security-Policy'] === undefined && js.headers['Access-Control-Allow-Origin'] === undefined &&
        png.kind === 'file' && png.headers['Access-Control-Allow-Origin'] === '*',
      JSON.stringify({ entry, js: js.kind === 'file' ? js.headers : js, png: png.kind }))
    const refused = {
      dots: r('tc-kit://good/../offkit/panel.html'),
      dotsDeep: r('tc-kit://good/x/../../offkit/panel.js'),
      dot: r('tc-kit://good/./panel.js'),
      encoded: r('tc-kit://good/%2e%2e/offkit/panel.js'),
      encodedSlash: r('tc-kit://good/..%2fofkit/panel.js'),
      backslash: r('tc-kit://good/..\\offkit\\panel.js'),
      absolute: r('tc-kit://good//etc/passwd'),
      absoluteHost: r('tc-kit:///etc/passwd'),
      fileLink: r('tc-kit://good/link.js'),
      dirLink: r('tc-kit://good/sub/secret.js'),
      dirLinkImage: r('tc-kit://good/sub/secret.png'),
      insideLink: r('tc-kit://good/alias.js'),
      port: r('tc-kit://good:99/panel.js'),
      user: r('tc-kit://me@good/panel.js'),
      notKit: r('tc-kit://Good/panel.js'),
      otherScheme: r('file:///etc/passwd')
    }
    const leaked = Object.entries(refused).filter(([, v]) => v.kind !== 'missing').map(([k]) => k)
    ok('appkit.serve.2 the path guard refuses .., ., encoded and backslashed paths, absolute paths, symlinked files and folders (even one pointing inside the kit), ports, users and other schemes',
      leaked.length === 0, JSON.stringify({ leaked, refused }))
    const off = r('tc-kit://offkit/panel.html')
    const failing = r('tc-kit://badcsp/panel.html')
    const txt = r('tc-kit://good/notes.txt')
    const post = r('tc-kit://good/panel.js', 'POST')
    const unknown = r('tc-kit://nosuch/panel.html')
    const badRow = kits.find('badcsp')
    ok('appkit.serve.3 a turned-off kit is not served, nor a kit whose page fails the CSP (even switched on), nor an unknown kit, a non-kit file type or a POST',
      off.kind === 'missing' && failing.kind === 'missing' && txt.kind === 'missing' && post.kind === 'missing' && unknown.kind === 'missing' &&
        badRow !== undefined && badRow.on === false && badRow.errors.some((e) => /CSP/.test(e)) && kits.find('good')?.on === true,
      JSON.stringify({ off, failing, txt, post, unknown, badErrors: badRow?.errors }))
    const turnedOn = kits.set('offkit', true)
    const nowServed = r('tc-kit://offkit/panel.html')
    const turnedOff = kits.set('offkit', false)
    const gone = r('tc-kit://offkit/panel.html')
    ok('appkit.serve.4 the switch is the gate: turned on (the review sheet\'s write) it is served, turned off it is a 404 again',
      turnedOn.ok === true && nowServed.kind === 'file' && turnedOff.ok === true && gone.kind === 'missing',
      JSON.stringify({ turnedOn: turnedOn.ok, nowServed: nowServed.kind, turnedOff: turnedOff.ok, gone: gone.kind }))

    // The shared kit site: every kit by default, one process for all of them.
    const S = 'tc-kit://shared.kits'
    const sharedCsp = K.kitCsp().replace(/'self'/g, `${S}/good/`)
    const sPage = r(`${S}/good/panel.html?i=good`)
    const sEntry = r(`${S}/good/`)
    const sJs = r(`${S}/good/panel.js`)
    const sPng = r(`${S}/good/a.png`)
    ok('appkit.serve.5 on the shared kit site a kit\'s page is served from its own folder with the CSP header narrowed to that folder; the same files as its own site',
      K.KIT_SHARED_HOST === 'shared.kits' && K.kitFrameUrl({ name: 'good', panel: { entry: 'panel.html' } }, { app: true }, 'p1') === `${S}/good/panel.html?i=p1` &&
        K.kitFrameUrl({ name: 'good', panel: { entry: 'panel.html' } }, { app: true, solo: true }, 'p1') === 'tc-kit://good/panel.html?i=p1' &&
        K.kitCspHeader('good', false) === sharedCsp && !sharedCsp.includes("'self'") &&
        sPage.kind === 'file' && sPage.path === page.path && sPage.headers['Content-Security-Policy'] === sharedCsp &&
        sEntry.kind === 'file' && sEntry.path === entry.path &&
        sJs.kind === 'file' && sJs.path === js.path && sJs.headers['Content-Security-Policy'] === undefined &&
        sPng.kind === 'file' && sPng.headers['Access-Control-Allow-Origin'] === '*',
      JSON.stringify({ sPage: sPage.kind === 'file' ? sPage.headers : sPage, sEntry: sEntry.kind, sJs: sJs.kind, sPng: sPng.kind }))
    const sRefused = {
      noName: r(`${S}/`),
      bareFile: r(`${S}/panel.html`),
      noSlash: r(`${S}/good`),
      crossKit: r(`${S}/good/../offkit/panel.html`),
      crossKitDeep: r(`${S}/good/x/../../badcsp/panel.html`),
      encoded: r(`${S}/good/%2e%2e/offkit/panel.js`),
      backslash: r(`${S}/good/..\\offkit\\panel.js`),
      absolute: r(`${S}//etc/passwd`),
      link: r(`${S}/good/link.js`),
      dirLink: r(`${S}/good/sub/secret.js`),
      off: r(`${S}/offkit/panel.html`),
      failing: r(`${S}/badcsp/panel.html`),
      unknown: r(`${S}/nosuch/panel.html`),
      upperName: r(`${S}/Good/panel.js`),
      port: r('tc-kit://shared.kits:99/good/panel.js'),
      user: r('tc-kit://me@shared.kits/good/panel.js'),
      post: r(`${S}/good/panel.js`, 'POST')
    }
    const sLeaked = Object.entries(sRefused).filter(([, v]) => v.kind !== 'missing').map(([k]) => k)
    ok('appkit.serve.6 the shared site\'s path guard refuses a path with no kit, one that climbs into another kit, encoded, backslashed and absolute paths, links, an off, failing or unknown kit, ports, users and a POST',
      sLeaked.length === 0, JSON.stringify({ sLeaked, sRefused }))
  }

  /* ── move ───────────────────────────────────────────────────────────── */
  {
    const t0 = 1_000_000
    const running = { state: 'running', crashes: [t0 - 5000], lastPong: t0 - 4000, refused: 0 }
    const moved = K.stepKit(running, { e: 'move', reason: 'stall' }, t0)
    const fromStarting = K.stepKit({ state: 'starting', crashes: [], until: t0 + 1000, refused: 0 }, { e: 'move', reason: 'stall' }, t0)
    const fromStopped = K.stepKit({ state: 'stopped', crashes: [1, 2, 3], refused: 0 }, { e: 'move', reason: 'stall' }, t0)
    const fromOff = K.stepKit({ state: 'off', crashes: [], refused: 0 }, { e: 'move', reason: 'stall' }, t0)
    const crash = K.stepKit(running, { e: 'tick' }, t0)
    ok('appkit.move.1 a move restarts a running or starting kit with a fresh 5 s start and the same crash record (no crash counted); it leaves a stopped or off kit alone; a plain stall still crashes',
      moved.action === 'mount' && moved.run.state === 'starting' && moved.run.until === t0 + K.SUPERVISION.startMs && moved.run.crashes.length === 1 && moved.run.reason === 'stall' &&
        fromStarting.action === 'mount' && fromStarting.run.crashes.length === 0 &&
        fromStopped.action === null && fromStopped.run.state === 'stopped' && fromOff.action === null &&
        crash.action === 'unmount' && crash.run.state === 'backoff' && crash.run.crashes.length === 2,
      JSON.stringify({ moved, fromStarting: fromStarting.run.state, fromStopped: fromStopped.run.state, crash: crash.run }))
  }

  /* ── move: only pings that were sent ──────────────────────────────── */
  {
    // Found by the 30-panel run: the window froze for 3.8 s, sent no pings,
    // and two seconds after it woke every kit looked silent and moved.
    const t0 = 1_000_000
    const P = K.SUPERVISION.pingMs
    const late = [K.clockResumed(undefined, t0), K.clockResumed(t0, t0 + P), K.clockResumed(t0, t0 + 2 * P - 1), K.clockResumed(t0, t0 + 2 * P), K.clockResumed(t0, t0 + 4 * P)]
    const running = { state: 'running', crashes: [], lastPong: t0 - 4 * P, refused: 0 }
    const spared = K.stepKit(running, { e: 'tick', sharedAt: t0 - P }, t0)
    const judged = K.stepKit(running, { e: 'tick', sharedAt: t0 - 3 * P }, t0)
    const host = code('src/renderer/kits/kit-host.ts')
    const clock = host.slice(host.indexOf('clock = window.setInterval('), host.indexOf('judgeSharedStall()', host.indexOf('clock = window.setInterval(')))
    const wired = /if \(clockResumed\(clockAt, now\)\) clockResumedAt = now/.test(clock) && /clockAt = now/.test(clock) &&
      /now - Math\.max\(run\.lastPong, graceFrom\(h\) \?\? 0\)/.test(host) && /x\.quiet >= limit\)/.test(host) && /e: 'tick', sharedAt: graceFrom\(this\)/.test(host) &&
      /return clockResumedAt === 0 \? s : Math\.max\(s \?\? 0, clockResumedAt\)/.test(host)
    ok('appkit.move.2 a kit is judged only on pings it was sent: when the window\'s clock comes back 2 pings late, every kit gets a full window from then, for the shared stall and the crash alike',
      JSON.stringify(late) === '[false,false,false,true,true]' && spared.action === null && spared.run.state === 'running' && judged.action === 'unmount' && wired,
      JSON.stringify({ late, spared: spared.run.state, judged: judged.run.state, wired }))
  }

  /* ── move: one stall, caught whole (M866) ─────────────────────────── */
  {
    // The shared site's frames answer from one process, so a stall silences
    // them together; their last answers land a few ms apart, and a tick
    // between those saw only the first past the limit, which crashed alone
    // while the others crossed on the next tick and crashed too. The judge
    // takes everyone a ping short of the limit into the same stall.
    const host = code('src/renderer/kits/kit-host.ts')
    const judge = host.slice(host.indexOf('function judgeSharedStall()'), host.indexOf('export class KitHost'))
    const trigger = /if \(!shared\.some\(\(x\) => x\.quiet >= limit\)\) return/.test(judge)
    const caught = /const caught = shared\.filter\(\(x\) => x\.quiet >= limit - SUPERVISION\.pingMs\)/.test(judge)
    const movesCaught = /for \(const h of caught\) h\.step\(\{ e: 'move'/.test(judge) && /new Set\(caught\.map\(\(h\) => h\.kit\.name\)\)/.test(judge)
    // The margin must stay inside what a healthy frame can be: one that answers every ping is never two pings quiet.
    const margin = K.SUPERVISION.missedPings >= 3
    ok('appkit.move.3 a shared-site stall is judged whole: once one kit is past the limit, every kit there a ping short of it is caught in the same stall and moved, so kits whose last answers straddled a tick are not crashed one by one',
      trigger && caught && movesCaught && margin, JSON.stringify({ trigger, caught, movesCaught, margin }))
  }

  /* ── csp ────────────────────────────────────────────────────────────── */
  {
    // The renderer's CSP at aeef5cd, before kits. The only change M702 may
    // make is one directive on the end.
    const OLD = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
    const html = read('src/renderer/index.html')
    const metas = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/gi)].map((m) => m[1])
    ok('appkit.csp.1 the renderer CSP is exactly the old one plus "; frame-src tc-kit:", in one meta tag',
      metas.length === 1 && metas[0] === `${OLD}; frame-src tc-kit:`, JSON.stringify(metas))
  }

  /* ── kind ───────────────────────────────────────────────────────────── */
  {
    const p = K.makeKitPanel('chart', { x: 100, y: 80 }, 3, 'chart', 'Chart', [420, 260])
    ok('appkit.kind.1 a kit panel is a kit panel and never a terminal panel',
      K.isKitPanel(p) === true && K.isTerminalPanel(p) === false && p.kind === 'kit' && p.kitName === 'chart',
      JSON.stringify({ kind: p.kind, kitName: p.kitName, terminal: K.isTerminalPanel(p) }))
    const persisted = JSON.parse(JSON.stringify(K.fromPanels([p])))
    const warnings = []
    const parsed = K.parsePanel(persisted[0], new Set(), warnings)
    const back = parsed === null ? [] : K.toPanels([parsed])
    const gone = K.parsePanel({ ...persisted[0], id: 'gone', kitName: 'no-such-kit' }, new Set(), warnings)
    const badWarn = []
    const bad = K.parsePanel({ ...persisted[0], id: 'bad', kitName: 'Not A Kit' }, new Set(), badWarn)
    ok('appkit.layout.1 a kit panel saves and loads as { kind: "kit", kitName }; one whose kit is not installed is kept; a bad kitName is dropped by name',
      persisted[0]?.kind === 'kit' && persisted[0]?.kitName === 'chart' && parsed?.kind === 'kit' &&
        back[0]?.kind === 'kit' && back[0]?.kitName === 'chart' && back[0]?.rect.id === 'chart' &&
        back[0]?.rect.x === p.rect.x && back[0]?.rect.w === p.rect.w &&
        gone?.kind === 'kit' && gone?.kitName === 'no-such-kit' && warnings.length === 0 &&
        bad === null && badWarn.some((w) => /kit panel bad/.test(w)),
      JSON.stringify({ persisted: persisted[0], parsed, gone, bad, warnings, badWarn }))
  }

  /* ── frame ──────────────────────────────────────────────────────────── */
  {
    const host = code('src/renderer/kits/kit-host.ts')
    const sandboxSets = [...host.matchAll(/setAttribute\(\s*'sandbox'\s*,\s*([^)]+)\)/g)].map((m) => m[1].trim())
    const iframes = [...host.matchAll(/createElement\(\s*'iframe'\s*\)/g)].length
    const allow = /export const KIT_FRAME_ALLOW = "([^"]*)"/.exec(host)?.[1] ?? ''
    const srcs = [...host.matchAll(/\.src\s*=\s*([^\n]+)/g)].map((m) => m[1].trim())
    ok('appkit.frame.1 the kit host makes one iframe, sandboxed with KIT_SANDBOX ("allow-scripts") only, camera and microphone denied, its src from kitFrameUrl',
      K.KIT_SANDBOX === 'allow-scripts' && iframes === 1 && sandboxSets.length === 1 && sandboxSets[0] === 'KIT_SANDBOX' &&
        /camera 'none'/.test(allow) && /microphone 'none'/.test(allow) &&
        srcs.length === 1 && /^kitFrameUrl\(this\.kit, \{ app: true, solo: soloKits\.has\(this\.kit\.name\) \}, this\.panel\)/.test(srcs[0]),
      JSON.stringify({ sandboxSets, iframes, allow, srcs }))
    const { execFileSync } = require('node:child_process')
    let users = []
    try { users = execFileSync('grep', ['-rlE', 'tc-kit:|iframe', join(ROOT, 'src', 'renderer'), '--include=*.ts', '--include=*.tsx'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map((f) => f.slice(ROOT.length + 1)) } catch { users = [] }
    // Code only: a comment that mentions an iframe makes none.
    users = users.filter((f) => /tc-kit:|createElement\(\s*'iframe'\s*\)|<iframe\b/.test(code(f)))
    ok('appkit.frame.2 nothing else in the renderer makes an iframe or names tc-kit: (only src/renderer/kits/)',
      users.length > 0 && users.every((f) => f.startsWith('src/renderer/kits/')), JSON.stringify(users))
  }

  /* ── nav ────────────────────────────────────────────────────────────── */
  {
    const v = (url, o = {}) => K.kitFrameVerdict({ url, isMainFrame: false, depth: 1, currentUrl: '', kitAbove: false, ...o })
    const cases = {
      main: [K.kitFrameVerdict({ url: 'tc-kit://good/', isMainFrame: true, depth: 0, currentUrl: '', kitAbove: false }), 'pass'],
      firstLoad: [v('tc-kit://good/panel.html?i=good', { currentUrl: 'about:blank' }), 'allow'],
      reload: [v('tc-kit://good/panel.html?i=good', { currentUrl: 'tc-kit://good/panel.html?i=good', kitAbove: true }), 'allow'],
      otherKit: [v('tc-kit://offkit/panel.html', { currentUrl: 'tc-kit://good/panel.html', kitAbove: true }), 'refuse'],
      nested: [v('tc-kit://good/panel.html', { depth: 2, kitAbove: true }), 'refuse'],
      web: [v('https://example.com/', { currentUrl: 'tc-kit://good/panel.html', kitAbove: true }), 'refuse'],
      file: [v('file:///etc/passwd', { currentUrl: 'tc-kit://good/panel.html', kitAbove: true }), 'refuse'],
      inner: [v('data:text/html,x', { depth: 2, kitAbove: true }), 'refuse'],
      sharedFirst: [v('tc-kit://shared.kits/good/panel.html?i=good', { currentUrl: 'about:blank' }), 'allow'],
      sharedReload: [v('tc-kit://shared.kits/good/panel.html?i=good', { currentUrl: 'tc-kit://shared.kits/good/panel.html?i=good', kitAbove: true }), 'allow'],
      sharedToSolo: [v('tc-kit://good/panel.html?i=good', { currentUrl: 'tc-kit://shared.kits/good/panel.html?i=good', kitAbove: true }), 'allow'],
      sharedOtherKit: [v('tc-kit://shared.kits/offkit/panel.html', { currentUrl: 'tc-kit://shared.kits/good/panel.html', kitAbove: true }), 'refuse'],
      sharedToOtherSolo: [v('tc-kit://offkit/panel.html', { currentUrl: 'tc-kit://shared.kits/good/panel.html', kitAbove: true }), 'refuse'],
      sharedNoKit: [v('tc-kit://shared.kits/', { currentUrl: 'about:blank' }), 'refuse'],
      sharedNested: [v('tc-kit://shared.kits/good/panel.html', { depth: 2, kitAbove: true }), 'refuse'],
      notKits: [v('https://example.com/', { kitAbove: false }), 'pass']
    }
    const wrong = Object.entries(cases).filter(([, [got, want]]) => got !== want).map(([k, [got, want]]) => `${k}: ${got} not ${want}`)
    const win = code('src/main/bootstrap/window.ts')
    const guardAt = win.indexOf('guardKitFrames(window.webContents)')
    const attachAt = win.indexOf("'will-attach-webview'")
    ok('appkit.nav.1 a kit frame loads only its own tc-kit page (on the shared site or its own), once, one level down; it never navigates to the web, a file or another kit; the guard is on the app window before the webview hooks',
      wrong.length === 0 && guardAt !== -1 && attachAt !== -1 && guardAt < attachAt,
      JSON.stringify({ wrong, guardAt, attachAt }))
  }

  /* ── socket ─────────────────────────────────────────────────────────── */
  {
    const calls = []
    const rows = () => kits.list()
    const handler = K.createControlHandler({
      presets: () => [], defaultId: () => null, exists: () => true, spawn: () => {}, list: () => [], focus: () => true,
      kits: {
        list: () => { calls.push('list'); return rows() },
        add: async (name) => { calls.push(`add:${name}`); return { kind: 'ok', id: name } },
        verb: async (req) => { calls.push(`verb:${req.kit}:${req.space}.${req.verb}:${req.args.join(' ')}`); return { kind: 'ok', panel: req.kit, reply: 'pong' } },
        review: (name) => { calls.push(`review:${name}`); return true }
      }
    })
    const before = JSON.stringify(rows().map((r) => [r.name, r.on]))
    const parsedOn = K.parseControlLine('{"verb":"kit","op":"on","name":"offkit"}')
    const on = parsedOn.kind === 'ok' ? await handler(parsedOn.req) : null
    const parsedOff = K.parseControlLine('{"verb":"kit","op":"off","name":"good"}')
    const off = parsedOff.kind === 'ok' ? await handler(parsedOff.req) : null
    const after = JSON.stringify(rows().map((r) => [r.name, r.on]))
    const handlerSrc = code('src/main/control-handler.ts')
    const kitArm = handlerSrc.slice(handlerSrc.indexOf("case 'kit':"), handlerSrc.indexOf("case 'login':"))
    ok('appkit.socket.1 tc kit on and tc kit off are refused over the socket and change no switch; on opens the kit\'s review; the socket\'s kit door has no way to set a switch',
      on?.ok === false && /yours/.test(on?.error ?? '') && off?.ok === false && /yours/.test(off?.error ?? '') &&
        before === after && calls.includes('review:offkit') && !calls.some((c) => c.startsWith('add') || c.startsWith('verb')) &&
        kitArm.length > 0 && !/\.set\(/.test(kitArm) && !/setKit|writeFile|kit-switches/.test(kitArm),
      JSON.stringify({ on, off, before, after, calls }))

    calls.length = 0
    const withArgs = K.parseControlLine('{"verb":"kit","op":"verb","space":"good","name":"ping","args":["x"]}')
    const withWords = K.parseControlLine('{"verb":"kit","op":"verb","space":"crash","name":"throw","words":["now"]}')
    const routed = withWords.kind === 'ok' ? await handler(withWords.req) : null
    const undeclared = await handler({ verb: 'kit', op: 'verb', space: 'crash', name: 'explode', args: [] })
    const noSpace = await handler({ verb: 'kit', op: 'verb', space: 'nope', name: 'x', args: [] })
    const offVerb = await handler({ verb: 'kit', op: 'verb', space: 'offkit', name: 'ping', args: [] })
    const addOff = await handler({ verb: 'kit', op: 'add', name: 'offkit' })
    ok('appkit.socket.2 a kit command\'s words travel as `words` (an `args` field is still refused); it finds its kit by declared space (crash.throw is crash-test\'s); undeclared, unknown and off are refused by name',
      withArgs.kind === 'bad' && withWords.kind === 'ok' && routed?.ok === true && calls.includes('verb:crash-test:crash.throw:now') &&
        undeclared.ok === false && /no command explode/.test(undeclared.error ?? '') &&
        noSpace.ok === false && /no kit space nope/.test(noSpace.error ?? '') &&
        offVerb.ok === false && /offkit is off/.test(offVerb.error ?? '') && addOff.ok === false && /off/.test(addOff.error ?? ''),
      JSON.stringify({ withArgs, routed, undeclared, noSpace, offVerb, addOff, calls }))

    const b = (argv) => { const r = K.buildRequest(argv, {}); return r.kind === 'ok' ? JSON.parse(r.line) : r }
    const cli = { list: b(['kit', 'list']), add: b(['kit', 'add', 'chart']), on: b(['kit', 'on', 'chart']), verb: b(['chart', 'label', 'a', 'cpu', '--panel', 'chart-2']) }
    ok('appkit.cli.1 tc kit list / add / on and tc <space> <verb> build the socket lines the handler reads (words, never args)',
      cli.list.verb === 'kit' && cli.list.op === 'list' && cli.add.op === 'add' && cli.add.name === 'chart' && cli.on.op === 'on' &&
        cli.verb.verb === 'kit' && cli.verb.op === 'verb' && cli.verb.space === 'chart' && cli.verb.name === 'label' &&
        JSON.stringify(cli.verb.words) === '["a","cpu"]' && cli.verb.panel === 'chart-2' && !('args' in cli.verb),
      JSON.stringify(cli))
  }

  /* ── the switch's one writer ────────────────────────────────────────── */
  {
    const { execFileSync } = require('node:child_process')
    let writers = []
    try { writers = execFileSync('grep', ['-rlE', 'kits\\??\\.set\\(|setKitOn\\(', join(ROOT, 'src'), '--include=*.ts', '--include=*.tsx'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map((f) => f.slice(ROOT.length + 1)) } catch { writers = [] }
    const allowed = new Set(['src/renderer/kits/kit-store.ts', 'src/renderer/kits/KitsSheet.tsx'])
    ok('appkit.switch.1 a kit switch is written only from the Kits review sheet (kit-store\'s setKitOn, called from KitsSheet)',
      writers.length > 0 && writers.every((f) => allowed.has(f)) && /setKitOn\(/.test(code('src/renderer/kits/KitsSheet.tsx')),
      JSON.stringify(writers))
  }
}

/* ── the Airspace kit (M704) ────────────────────────────────────────── */
{
  const A = K.air
  const now = 100_000
  const card = (id, agent, folder, state, since, task = `task ${id}`) => ({ agent, task, folder, state, since })
  const cards = [
    card('a', 'claude', 'api', 'wants-you', 40_000), card('b', 'codex', 'api', 'busy', 90_000), card('c', 'claude', 'web', 'idle', 10_000),
    card('d', 'aider', 'web', 'wants-you', 85_000), card('e', 'claude', 'docs', 'exited', 1_000), card('f', 'shell', 'x', 'busy', 1)
  ]
  const table = K.agentsTable(cards, now)
  const r = A.readRows(table)
  const lanes = r.rows.map((x) => `${x.kind}:${x.lane}:${x.waited}`).join(' ')
  const wrong = A.readRows([['name', 'value'], ['alpha', 3], ['beta', 6], ['gamma', 7]])
  const odd = A.readRows([['claude', 't', 'f', 'sleeping', 1], ['claude', 'x'.repeat(300), 'f', 'busy', -5], 'row', null])
  ok('appkit.air.1 Airspace reads the Agents table the way the Agents panel sends it: wants-you is Needs you, busy and starting Working, idle Idle; an exited agent has no craft; another table\'s rows are counted as not agent rows; cells are clipped and a bad wait reads 0',
    K.checkValue('table', table) && table.length === 5 && r.rows.length === 4 && r.exited === 1 && r.skipped === 0 &&
      lanes === 'claude:needs:60 codex:working:10 claude:idle:90 aider:needs:15' &&
      wrong.rows.length === 0 && wrong.skipped === 4 && odd.skipped === 3 && odd.rows.length === 1 && odd.rows[0].task.length === 120 && odd.rows[0].waited === 0 &&
      A.readRows('nope').rows.length === 0,
    JSON.stringify({ lanes, exited: r.exited, wrong, odd: { skipped: odd.skipped, n: odd.rows.length } }))

  const p = A.plan(r.rows)
  const again = A.plan([...r.rows].reverse())
  const needs = p.crafts.filter((c) => c.row.lane === 'needs')
  const towersOf = (pl, f) => JSON.stringify(pl.blocks.find((b) => b.folder === f)?.towers)
  const many = Array.from({ length: 70 }, (_, i) => ({ kind: 'claude', task: 'same', folder: `f${i % 20}`, lane: i % 3 === 0 ? 'needs' : 'working', waited: i }))
  const big = A.plan(many)
  const keys = new Set(big.crafts.map((c) => c.key))
  ok('appkit.air.2 the plan counts every agent even past the caps (48 craft, 16 folders), gives each craft its own key even for twin rows, builds the same towers for the same folder whatever the order, flies a craft that wants you above working ones and lands idle ones, and the longest wait is the one view needs goes to',
    p.counts.needs === 2 && p.counts.working === 1 && p.counts.idle === 1 && p.hidden === 0 && p.blocks.map((b) => b.folder).join() === 'api,web' &&
      towersOf(p, 'api') === towersOf(again, 'api') && towersOf(p, 'web') !== towersOf(p, 'api') &&
      needs.every((n) => n.alt > A.plan([{ kind: 'x', task: '', folder: n.row.folder, lane: 'working', waited: 0 }]).crafts[0].alt) &&
      p.crafts.find((c) => c.row.lane === 'idle').alt < 2 && A.longestAsk(p).row.kind === 'claude' &&
      big.counts.needs + big.counts.working === 70 && big.crafts.length === 48 && big.blocks.length <= 16 && big.hidden === 22 && keys.size === big.crafts.length &&
      big.crafts.map((c) => c.row.lane).lastIndexOf('needs') < big.crafts.map((c) => c.row.lane).indexOf('working') &&
      A.statusText(p, 0) === '2 need you, 1 working, 1 idle' && A.statusText(null, 0) === 'waiting for the Agents table' && A.statusText(A.plan([]), 4) === 'no agent rows in this table' &&
      A.waitedText(45) === '45 s' && A.waitedText(240) === '4 min' && A.waitedText(3900) === '1 h 5 min',
    JSON.stringify({ counts: p.counts, blocks: p.blocks.map((b) => b.folder), big: { crafts: big.crafts.length, blocks: big.blocks.length, hidden: big.hidden, keys: keys.size } }))

  const src = code('src/web/studio/kits/airspace/panel.ts')
  const manifest = JSON.parse(read('src/web/studio/kits/airspace/kit.json'))
  const tagsAsText = !/innerHTML|outerHTML|insertAdjacentHTML/.test(src) && /textContent = kindName\(c\.row\.kind\)/.test(src)
  const flat = /getContext\('webgl2'\)/.test(src) && /return new AirMap\(cv\)/.test(src) && /try \{ return new Air3D\(cv\) \} catch \{\s*\}/.test(src)
  const ports = manifest.inputs?.agents === 'table' && manifest.outputs?.needs === 'number' && JSON.stringify(manifest.verbs) === '["airspace.view"]' && /tc\.input\('agents'/.test(src) && /tc\.send\('needs'/.test(src) && /tc\.verb\('view'/.test(src)
  const rests = /if \(tc\.paused\) return/.test(src) && /tc\.onPause\(/.test(src)
  const noCost = ![src, code('src/web/studio/kits/airspace/air-model.ts')].some((t) => /\btokens?\b|\bcost\b|\bspend\b|\busd\b|\$\d/i.test(t))
  ok('appkit.air.3 the Airspace kit writes tags as text (no HTML from agent text), draws a flat map when WebGL 2 is missing or refuses, takes agents (table) and sends needs (number) as kit.json says, stops drawing while paused, and names no cost or tokens',
    tagsAsText && flat && ports && rests && noCost, JSON.stringify({ tagsAsText, flat, ports, rests, noCost }))
}

main().then(() => {
  rmSync(scratch, { recursive: true, force: true })
  summary(results)
}, (error) => {
  rmSync(scratch, { recursive: true, force: true })
  console.error(error)
  ok('appkit.run the suite ran to the end', false, String(error))
  summary(results)
})
