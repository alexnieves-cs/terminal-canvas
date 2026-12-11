/* Verifies the credential store and its schema. Run: npm run verify:credentials

   Plain node. src/shared/credential-schema.ts imports nothing at all and
   src/main/credential-store.ts takes its crypto and its file path as injected
   dependencies, so the whole store — including the refusal path that must
   never write plaintext — is driven here against fakes, with no Electron and
   no OS keychain anywhere in earshot. This is the same trade layout-store.ts
   makes with `filePath`/`schedule` and review-engine.ts makes with GitRunner. */
'use strict'
const { execFileSync } = require('node:child_process')
const { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')

const OUT = join(__dirname, '..', 'out', 'verify', 'credentials.cjs')
execFileSync('npx', ['esbuild', join(__dirname, 'credentials-entry.cjs'),
  '--bundle', '--platform=node', '--outfile=' + OUT,
  '--alias:@shared=' + join(__dirname, '..', 'src', 'shared')],
  { stdio: 'inherit' })

const mod = require(OUT)

const results = []
const ok = (label, pass, detail) => {
  results.push({ label, pass })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`)
}

// Everything from here through the summary and the rmSync runs inside one
// async IIFE — checks 11–14 need `await`, and wrapping only the new block
// would let the synchronous summary/exit run BEFORE they report, printing a
// stale "11/11 passed" and exiting 0 while checks 11–14 never ran at all.
void (async () => {

// 1. One declared service, and it is github. SERVICES is what lets set()
// reject an id the schema never declared, and what the palette builds its
// rows from — the same three payoffs SETTINGS already buys in
// settings-schema.ts. A free-form key would make a typo a permanent, silent
// second credential nobody can see.
ok('1 SERVICES declares github with a label and help text', (() => {
  const s = mod.findService('github')
  return !!s && s.id === 'github' && !!s.label && !!s.help
})())

// 2. An id the schema does not declare is not found. This is the check
// set()'s rejection rests on.
ok('2 an undeclared service id is not found', mod.findService('gitlab') === undefined)

// A fake crypto. Reversible and obviously not encryption — the point is that
// the store CALLS it, not that this suite tests cryptography.
const fakeCrypto = (available = true) => ({
  available: () => available,
  encrypt: (s) => Buffer.from('enc:' + s, 'utf8'),
  decrypt: (b) => b.toString('utf8').replace(/^enc:/, '')
})

const dir = mkdtempSync(join(tmpdir(), 'tc credentials '))
const filePath = join(dir, 'credentials.json')
const TOKEN = 'ghp_supersecrettokenvalue123456'

// 3. Round trip: a set is listed back as metadata.
{
  const store = mod.createCredentialStore({ filePath, crypto: fakeCrypto() })
  const res = store.set('github', TOKEN)
  const list = store.list()
  ok('3 a stored credential is listed back as metadata',
    res.ok === true && list.length === 1 && list[0].service === 'github' && !!list[0].addedAt)
}

// 4. THE CHECK RULE 1 RESTS ON. list() must not carry the ciphertext, asserted
// on the object's own KEYS rather than on a value — a spread that carried
// `cipher` through would satisfy any assertion phrased about the token itself,
// since the token is encrypted and would not match anyway.
{
  const store = mod.createCredentialStore({ filePath, crypto: fakeCrypto() })
  const keys = Object.keys(store.list()[0])
  ok('4 list() exposes no cipher and no token key',
    !keys.includes('cipher') && !keys.includes('token'), keys.join(','))
}

// 5. The plaintext is genuinely on disk only in encrypted form.
{
  const raw = readFileSync(filePath, 'utf8')
  ok('5 the raw file does not contain the plaintext token', !raw.includes(TOKEN))
}

// 6. REFUSES, NEVER FALLS BACK. With the keychain unavailable, set() fails and
// writes NOTHING. A plaintext fallback is indistinguishable from success at
// every surface — the credential lists, the label appears — so the user learns
// their token was in the clear from somebody else.
{
  const p2 = join(dir, 'unavailable.json')
  const store = mod.createCredentialStore({ filePath: p2, crypto: fakeCrypto(false) })
  const res = store.set('github', TOKEN)
  ok('6 unavailable crypto refuses and writes no file',
    res.ok === false && !existsSync(p2), res.ok === false ? res.reason : 'stored anyway')
}

// 7. The refusal must not quote the token back. A reason string interpolating
// the plaintext puts it in a log, which is the one place #31 says a secret
// must never reach. Checked on BOTH the refusal above and a warning.
{
  const p3 = join(dir, 'noleak.json')
  const warnings = []
  const store = mod.createCredentialStore({
    filePath: p3, crypto: fakeCrypto(false), onWarning: (m) => warnings.push(m)
  })
  const res = store.set('github', TOKEN)
  const leaked = (res.ok === false && res.reason.includes(TOKEN)) ||
    warnings.some((w) => w.includes(TOKEN))
  ok('7 no refusal reason or warning contains the token', !leaked)
}

// 7b. An encrypt that THROWS while holding the plaintext must become a
// scrubbed refusal, not a propagating exception. This is the only way to
// reach the encrypt call at all — 6/7 use available()===false, which
// short-circuits before encrypt is ever called, so this path was previously
// completely untested.
{
  const p3b = join(dir, 'noleak2.json')
  const warnings = []
  const throwingCrypto = {
    available: () => true,
    encrypt: () => { throw new Error('keychain died holding ' + TOKEN) },
    decrypt: (b) => b.toString('utf8')
  }
  let threw = false
  let res
  try {
    const store = mod.createCredentialStore({
      filePath: p3b, crypto: throwingCrypto, onWarning: (m) => warnings.push(m)
    })
    res = store.set('github', TOKEN)
  } catch {
    threw = true
  }
  const leaked = threw || !res || res.ok !== false ||
    (res.reason && res.reason.includes(TOKEN)) ||
    warnings.some((w) => w.includes(TOKEN))
  ok('7b an encrypt that throws is a refusal, and the thrown message never reaches the reason',
    !threw && res && res.ok === false && !existsSync(p3b) && !leaked)
}

// 8. An undeclared service is rejected rather than stored — Task 1 check 2's
// fact, reached through the write path.
{
  const p4 = join(dir, 'unknown.json')
  const store = mod.createCredentialStore({ filePath: p4, crypto: fakeCrypto() })
  const res = store.set('gitlab', TOKEN)
  ok('8 an undeclared service id is refused', res.ok === false && store.list().length === 0)
}

// 9. A malformed file warns and resolves to EMPTY rather than throwing — the
// absent-vs-malformed line parseLayout already draws everywhere else. Throwing
// here would take the whole app's startup down for one bad file.
{
  const p5 = join(dir, 'malformed.json')
  writeFileSync(p5, '{ not json at all', 'utf8')
  const warnings = []
  const store = mod.createCredentialStore({
    filePath: p5, crypto: fakeCrypto(), onWarning: (m) => warnings.push(m)
  })
  ok('9 a malformed file warns and reads as empty',
    store.list().length === 0 && warnings.length === 1)
}

// 10. Delete REMOVES the entry rather than blanking it. Writing cipher:"" would
// leave the previous ciphertext in whatever backup or editor history touched
// the file.
//
// PRE-FLIGHT RULING: the store's flush() unlinks the file when the last entry
// is removed — an empty credentials.json implies a credential that is not
// there — so a bare readFileSync after the delete throws ENOENT and aborts the
// whole suite, taking every check after this one down with it silently. Guard
// the read instead of asserting the file still exists.
{
  const store = mod.createCredentialStore({ filePath, crypto: fakeCrypto() })
  const gone = store.delete('github')
  const reread = mod.createCredentialStore({ filePath, crypto: fakeCrypto() })
  const raw = existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
  ok('10 delete removes the entry entirely',
    gone === true && reread.list().length === 0 && !raw.includes('cipher'))
}

// 11. The happy path: the login GitHub reports becomes the stored label, and
// the token is never returned. The fetcher is fake — the real request is
// checked by hand, and the spec says so.
{
  const p = join(dir, 'verify.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  store.set('github', TOKEN)
  let sawToken = null
  const fetcher = async (_url, token) => {
    sawToken = token
    return { status: 200, body: JSON.stringify({ login: 'octocat', email: 'o@example.com' }) }
  }
  const res = await mod.verifyCredential({ store, fetcher }, 'github')
  const keys = res.ok ? Object.keys(res.meta) : []
  ok('11 a successful verify stores the login as the label and returns no token',
    res.ok === true && res.meta.label === 'octocat' && !!res.meta.verifiedAt &&
    !keys.includes('token') && !keys.includes('cipher') && sawToken === TOKEN)
}

// 12. Only `login` is read out. GET /user returns email and profile data this
// app has no use for; storing the body wholesale would put personal data in a
// file whose stated purpose is one token.
{
  const p = join(dir, 'verify2.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  store.set('github', TOKEN)
  const fetcher = async () => ({
    status: 200, body: JSON.stringify({ login: 'octocat', email: 'o@example.com' })
  })
  await mod.verifyCredential({ store, fetcher }, 'github')
  ok('12 the verify response is not stored wholesale',
    !readFileSync(p, 'utf8').includes('o@example.com'))
}

// 13. A 401 is a REFUSAL with a stated reason, not a throw and not a silent
// failure. A revoked token is the ordinary case here, not an exotic one.
{
  const p = join(dir, 'verify3.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  store.set('github', TOKEN)
  const fetcher = async () => ({ status: 401, body: '{"message":"Bad credentials"}' })
  const res = await mod.verifyCredential({ store, fetcher }, 'github')
  ok('13 a rejected token reports why and does not throw',
    res.ok === false && res.reason.length > 0 && !res.reason.includes(TOKEN))
}

// 14. Verifying a service with nothing stored is a refusal, not a request.
// Without this the app issues an outbound call carrying `undefined`.
{
  const p = join(dir, 'verify4.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  let called = false
  const fetcher = async () => { called = true; return { status: 200, body: '{}' } }
  const res = await mod.verifyCredential({ store, fetcher }, 'github')
  ok('14 verifying an absent credential makes no request', res.ok === false && called === false)
}

// M87 — broker.1. THE BROKER over a fake fetcher, in the plain-node tier the
//      store already sits in. Six properties, each a silent failure:
//      (a) The token is ATTACHED to the request and appears NOWHERE else —
//          not in the reply, not in the audit row, not in a refusal's text.
//      (b) A service with no credential answers the NAMED reason the panel
//          rows use, never an empty 401 the agent would retry forever.
//      (c) `..`, a scheme and `//` in the path never reach the fetcher; an
//          unknown method and an unknown service are refused by name.
//      (d) Every call — a refusal included — appends one audit row carrying
//          metadata only: an agent's ATTEMPT is what the audit is for.
//      (e) A response over the cap is truncated and SAYS so.
//      (M683: Jira's basic-auth half, once (f), went with Jira.)
{
  const p = join(dir, 'broker.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  store.set('github', TOKEN)
  const seen = []
  const rows = []
  const big = 'x'.repeat(2 * 1024 * 1024)
  const fetcher = async (req) => { seen.push(req); return req.url.endsWith('/big') ? { status: 200, body: big } : { status: 200, body: JSON.stringify({ login: 'octocat' }) } }
  const broker = typeof mod.createBroker === 'function'
    ? mod.createBroker({ store, fetcher, audit: { append: (row) => rows.push(row) }, now: () => 1234 })
    : null
  const call = async (req) => (broker ? broker.call(req) : { ok: false, reason: 'no broker' })
  const user = await call({ service: 'github', method: 'GET', path: '/user', panelId: 'n1' })
  const none = await call({ service: 'github', method: 'GET', path: '/user' }).then(async (first) => { store.delete('github'); const r = await call({ service: 'github', method: 'GET', path: '/user' }); store.set('github', TOKEN); return r })
  const dots = await call({ service: 'github', method: 'GET', path: '/repos/../secrets' })
  const scheme = await call({ service: 'github', method: 'GET', path: 'https://evil.test/' })
  const slashes = await call({ service: 'github', method: 'GET', path: '//evil.test/x' })
  const method = await call({ service: 'github', method: 'TRACE', path: '/user' })
  const unknown = await call({ service: 'gitlab', method: 'GET', path: '/user' })
  const bigReply = await call({ service: 'github', method: 'GET', path: '/big' })
  // M87's verifier: the escapes and leaks a green first version had.
  const encodedDots = await call({ service: 'github', method: 'GET', path: '/%2e%2e/%2e%2e/%2e%2e/admin/x' })
  const upperDots = await call({ service: 'github', method: 'GET', path: '/repos/%2E%2E/x' })
  const longPath = await call({ service: 'github', method: 'GET', path: '/' + 'a'.repeat(3000) })
  const colonOk = await call({ service: 'github', method: 'GET', path: '/search/issues?q=repo:o/r' })
  const seenBefore = seen.length
  const throwing = typeof mod.createBroker === 'function'
    ? mod.createBroker({ store, fetcher: async (req) => { throw new Error(`boom ${TOKEN} and again ${TOKEN}`) }, audit: { append: (row) => rows.push(row) }, now: () => 1 })
    : null
  const thrown = throwing ? await throwing.call({ service: 'github', method: 'GET', path: '/user' }) : null
  // The in-flight ceiling: a fetcher that never answers, nine calls at once.
  let release = () => {}
  const hanging = typeof mod.createBroker === 'function'
    ? mod.createBroker({ store, fetcher: () => new Promise((resolve) => { release = () => resolve({ status: 200, body: '{}' }) }), audit: { append: () => {} }, now: () => 1 })
    : null
  const inFlight = hanging ? Array.from({ length: mod.BROKER_IN_FLIGHT_MAX + 1 }, () => hanging.call({ service: 'github', method: 'GET', path: '/user' })) : []
  const ceiling = hanging ? await Promise.race([inFlight[inFlight.length - 1], new Promise((r) => setTimeout(() => r('hung'), 200))]) : null
  release()
  // The audit's ring trim, through the real writer with a small cap.
  const auditFile = join(dir, 'audit', 'broker-audit.jsonl')
  const audit = typeof mod.createBrokerAudit === 'function' ? mod.createBrokerAudit({ file: auditFile, max: 50 }) : null
  if (audit) for (let i = 0; i < 260; i += 1) audit.append({ at: i, service: 's', method: 'GET', path: '/p', status: 0, bytes: 0 })
  const auditLines = audit ? readFileSync(auditFile, 'utf8').split('\n').filter((l) => l !== '').length : -1
  const auditNewest = audit ? audit.list(1).rows[0] : null
  const everything = JSON.stringify({ user, none, dots, scheme, slashes, method, unknown, rows, big: bigReply && bigReply.ok, encodedDots, upperDots, longPath, thrown })
  const ghReq = seen.find((r) => r.url === 'https://api.github.com/user')
  ok('broker.1 the token is attached to the request and appears nowhere in a reply, an audit row or a refusal; no credential answers the named reason; .. a scheme // an unknown method and an unknown service are refused before the fetcher; every call and every refusal is one audit row of metadata; an over-cap reply is truncated and says so',
    broker !== null &&
      user && user.ok === true && user.status === 200 && ghReq && ghReq.headers.authorization === `Bearer ${TOKEN}` &&
      none && none.ok === false && /not connected/.test(none.reason) && /Credentials/.test(none.reason) &&
      dots.ok === false && scheme.ok === false && slashes.ok === false && method.ok === false && unknown.ok === false &&
      seen.length === 4 &&
      !everything.includes(TOKEN) &&
      rows.length === 14 && rows.every((r) => (r.at === 1234 || r.at === 1) && typeof r.service === 'string' && typeof r.method === 'string' && typeof r.path === 'string' && typeof r.status === 'number' && !('body' in r)) &&
      rows[0].panelId === 'n1' && rows.some((r) => r.status === 0 && typeof r.reason === 'string') &&
      bigReply && bigReply.ok === true && bigReply.truncated === true && bigReply.body.length <= mod.BROKER_BODY_MAX &&
      encodedDots.ok === false && /encoded dots/.test(encodedDots.reason) && upperDots.ok === false && longPath.ok === false && /characters/.test(longPath.reason) &&
      colonOk.ok === true && seen.length === seenBefore &&
      thrown && thrown.ok === false && /\[redacted\]/.test(thrown.reason) &&
      ceiling && ceiling.ok === false && /in flight/.test(ceiling.reason) &&
      auditLines > 0 && auditLines <= 150 && auditNewest && auditNewest.at === 259 &&
      // The audit records the path as the WIRE sees it, prefix included.
      rows.some((r) => r.path === '/search/issues?q=repo:o/r'),
    JSON.stringify({ encodedDots, upperDots, longPath: longPath && longPath.reason, thrown, colonOk: colonOk.ok, seenGrew: seen.length - seenBefore, ceiling, auditLines, auditNewest, paths: rows.map((r) => r.path).slice(0, 6), leak: everything.includes(TOKEN), rows: rows.length, seen: seen.length }))
}

// M89 — rejected.1. THE DURABLE REJECTION MARK. `credential:verify` records
//      a 401/403 as `rejectedAt` and a success CLEARS it: the Integrations
//      page says what the last verify said, not what the user remembers.
//      ABSENT stays absent — a spread that wrote `rejectedAt: undefined`
//      would read as present at every `'rejectedAt' in meta` site — and the
//      mark never carries the token or the response.
{
  const p = join(dir, 'rejected.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  store.set('github', TOKEN)
  const before = store.list()[0]
  const rejectedVerify = typeof mod.verifyCredential === 'function'
    ? await mod.verifyCredential({ store, fetcher: async () => ({ status: 401, body: '{"message":"Bad credentials"}' }) }, 'github')
    : null
  const afterReject = store.list()[0]
  const okVerify = typeof mod.verifyCredential === 'function'
    ? await mod.verifyCredential({ store, fetcher: async () => ({ status: 200, body: JSON.stringify({ login: 'octocat' }) }) }, 'github')
    : null
  const afterOk = store.list()[0]
  const reread = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() }).list()[0]
  // M89's verifier: a 403 is NOT a rejection (a rate limit, an SSO org); a
  // 401 seen by the BROKER marks too, from the one place every call passes;
  // and the audit's read projects fields, so an extra key on a line never
  // crosses the bridge.
  const forbidden = typeof mod.verifyCredential === 'function'
    ? await mod.verifyCredential({ store, fetcher: async () => ({ status: 403, body: '{"message":"rate limited"}' }) }, 'github')
    : null
  const after403 = store.list()[0]
  const seeing401 = typeof mod.createBroker === 'function'
    ? mod.createBroker({ store, fetcher: async () => ({ status: 401, body: '{}' }), audit: { append: () => {} }, now: () => 1 })
    : null
  if (seeing401) await seeing401.call({ service: 'github', method: 'GET', path: '/user' })
  const afterBroker401 = store.list()[0]
  const auditFile2 = join(dir, 'audit2', 'broker-audit.jsonl')
  const audit2 = typeof mod.createBrokerAudit === 'function' ? mod.createBrokerAudit({ file: auditFile2 }) : null
  if (audit2) {
    require('node:fs').mkdirSync(join(dir, 'audit2'), { recursive: true })
    require('node:fs').appendFileSync(auditFile2, JSON.stringify({ at: 1, service: 'github', method: 'GET', path: '/x', status: 200, bytes: 1, token: 'leaked', extra: { deep: true } }) + '\n')
  }
  const projected = audit2 ? audit2.list(10).rows[0] : null
  const filtered = audit2 ? audit2.list(10, 'gitlab').rows.length : -1
  ok('rejected.1 a 401 verify records rejectedAt (and nothing else), a success clears it, absent stays absent, the mark survives a re-read, a 403 marks nothing, a 401 seen by the broker marks, and the audit read projects fields and filters by service',
    before && !('rejectedAt' in before) &&
      rejectedVerify && rejectedVerify.ok === false &&
      afterReject && typeof afterReject.rejectedAt === 'string' && !JSON.stringify(afterReject).includes(TOKEN) &&
      okVerify && okVerify.ok === true && afterOk && !('rejectedAt' in afterOk) && afterOk.label === 'octocat' &&
      reread && !('rejectedAt' in reread) &&
      forbidden && forbidden.ok === false && after403 && !('rejectedAt' in after403) &&
      afterBroker401 && typeof afterBroker401.rejectedAt === 'string' &&
      projected && !('token' in projected) && !('extra' in projected) && projected.path === '/x' && filtered === 0,
    JSON.stringify({ before, afterReject, afterOk, reread, after403, afterBroker401, projected, filtered }))
}

rmSync(dir, { recursive: true, force: true })


// M102 — scope.1. SERVICE SCOPE PER TEAMMATE, and the spend card. A teammate
// without the grant is refused by CODE before the store is read (the three
// readers stay three, and no token is behind the audit row); a granted GET
// runs uninterrupted; a granted POST asks first with service, account,
// action, target and cost, and a `false` is refused by code, never performed;
// the audit row carries the teammate; a request with no teammate is
// exactly the pre-M102 broker.
{
  // Its own directory: the suite's shared one is cleaned by an earlier check.
  const scopeDir = require('node:fs').mkdtempSync(join(require('node:os').tmpdir(), 'tc scope '))
  const p = join(scopeDir, 'scope.json')
  const store = mod.createCredentialStore({ filePath: p, crypto: fakeCrypto() })
  store.set('github', TOKEN)
  const reads = []
  const readOnce = store.read.bind(store)
  const countingStore = { read: (svc) => { reads.push(svc); return readOnce(svc) }, markRejected: () => {} }
  const seen = [], rows = [], asked = []
  let answer = true
  const has = typeof mod.createBroker === 'function' && typeof mod.READ_ONLY_METHODS === 'object'
  const broker = has ? mod.createBroker({
    store: countingStore, fetcher: async (req) => { seen.push(req); return { status: 200, body: '{}' } }, audit: { append: (r) => rows.push(r) }, now: () => 7,
    services: (id) => (id === 'ada' ? ['github'] : id === 'bo' ? [] : undefined),
    account: () => 'octocat',
    approve: async (ask) => { asked.push(ask); return answer }
  }) : null
  const call = async (req) => (broker ? broker.call(req) : { ok: false, reason: 'no broker' })
  const ungranted = await call({ service: 'github', method: 'GET', path: '/user', teammateId: 'bo' })
  const readsAfterUngranted = reads.length
  const unknown = await call({ service: 'github', method: 'GET', path: '/user', teammateId: 'zed' })
  const get = await call({ service: 'github', method: 'GET', path: '/user', teammateId: 'ada', panelId: 'c1' })
  const askedAfterGet = asked.length
  const post = await call({ service: 'github', method: 'POST', path: '/repos/o/r/issues', body: '{}', teammateId: 'ada', cost: '1 issue' })
  const askedAfterPost = asked.length
  answer = false
  const seenBeforeDenied = seen.length
  const denied = await call({ service: 'github', method: 'DELETE', path: '/repos/o/r/issues/1', teammateId: 'ada' })
  const seenBeforePlain = seen.length
  const plain = await call({ service: 'github', method: 'POST', path: '/repos/o/r/issues', body: '{}' })
  ok('scope.1 an ungranted teammate is refused by code not-granted BEFORE the store is read; an unknown teammate likewise; a granted GET runs with no question; a granted POST asks with service, account, action, target and cost and runs on true; a false is refused by code not-answered and never fetched; every row names the teammate; no teammate is the old broker',
    has && ungranted.ok === false && ungranted.code === mod.NOT_GRANTED_CODE && /grant github/.test(ungranted.reason) && readsAfterUngranted === 0 &&
      unknown.ok === false && unknown.code === mod.NOT_GRANTED_CODE &&
      get.ok === true && askedAfterGet === 0 &&
      post.ok === true && askedAfterPost === 1 && asked[0].service === 'github' && asked[0].account === 'octocat' && asked[0].method === 'POST' && asked[0].path === '/repos/o/r/issues' && asked[0].cost === '1 issue' && asked[0].teammateId === 'ada' &&
      denied.ok === false && denied.code === mod.NOT_ANSWERED_CODE && seenBeforePlain === seenBeforeDenied && !seen.some((r) => r.method === 'DELETE') &&
      // M255. CHANGED ON PURPOSE: a write with no teammate used to go out
      // with no one asked — the gap a pack that publishes would have used.
      // It is now refused `not-asked`, and it never reaches the fetcher.
      plain.ok === false && plain.code === mod.NOT_ASKED_CODE && seen.length === seenBeforePlain &&
      rows.filter((r) => r.teammateId === 'ada').length === 3 && rows.filter((r) => r.teammateId === 'bo').length === 1 && !rows.some((r) => JSON.stringify(r).includes(TOKEN)),
    JSON.stringify({ has, ungranted, unknown, get: get.ok, post: post.ok, asked, denied, plain: plain.ok, rows: rows.map((r) => [r.method, r.teammateId, r.status]) }))
}

// M255 — broker.gap.1. NO WRITE WITHOUT A PERSON. A non-read-only request
//      needs a teammate's per-request card OR `personConfirmed`, which only
//      main-side code that has just shown its own confirmation sets (the
//      publisher). With neither it is refused `not-asked` BEFORE the store is
//      read — an unasked write never touches the token. A GET with no teammate
//      still runs: reads were never the gap.
{
  // Its own directory: the suite's shared `dir` is removed before this block.
  const store = mod.createCredentialStore({ filePath: join(mkdtempSync(join(tmpdir(), 'tc broker gap ')), 'gap.json'), crypto: fakeCrypto() })
  store.set('github', TOKEN)
  const reads = []
  const countingStore = { read: (svc) => { reads.push(svc); return store.read(svc) }, markRejected: () => {} }
  const seen = []
  const has = typeof mod.createBroker === 'function' && typeof mod.NOT_ASKED_CODE === 'string'
  const broker = has ? mod.createBroker({ store: countingStore, fetcher: async (req) => { seen.push(req); return { status: 201, body: '{}' } }, audit: { append: () => {} }, now: () => 1 }) : null
  const call = async (req) => (broker ? broker.call(req) : { ok: false, reason: 'no broker' })
  const unasked = await call({ service: 'github', method: 'POST', path: '/repos/o/r/releases', body: '{}' })
  const readsAfterUnasked = reads.length
  const seenAfterUnasked = seen.length
  const confirmed = await call({ service: 'github', method: 'POST', path: '/repos/o/r/releases', body: '{}', personConfirmed: true })
  const seenAfterConfirmed = seen.slice()
  const read = await call({ service: 'github', method: 'GET', path: '/user' })
  ok('broker.gap.1 a write with no teammate and no personConfirmed is refused not-asked, naming Publish, BEFORE the credential is read and without reaching the fetcher; the same write with personConfirmed runs; a GET with no teammate still runs',
    has && unasked.ok === false && unasked.code === mod.NOT_ASKED_CODE && /Publish/.test(unasked.reason) &&
      readsAfterUnasked === 0 && seenAfterUnasked === 0 &&
      confirmed.ok === true && seenAfterConfirmed.length === 1 && seenAfterConfirmed[0].method === 'POST' &&
      read.ok === true,
    JSON.stringify({ has, unasked, readsAfterUnasked, confirmed: confirmed.ok, read: read.ok }))
}

// M255 — broker.gap.2. A CARD IS PER REQUEST. The broker's spend card is
//      asked under a tool name, and a session grant ("Allow for session")
//      answers every later ask with the SAME name — so one allowed github
//      card used to allow every later github write from that chat. The name
//      is minted per request, so a grant can never answer a later write.
{
  const has = typeof mod.brokerCardTool === 'function'
  const ask = { teammateId: 'ada', service: 'github', method: 'POST', path: '/repos/o/r/issues/1/comments', account: 'octocat', cost: 'unknown' }
  const a = has ? mod.brokerCardTool(ask) : ''
  const b = has ? mod.brokerCardTool(ask) : ''
  ok('broker.gap.2 two identical broker writes are asked under DIFFERENT tool names, each naming the service and the action, so a session grant on one never answers the other',
    has && a !== b && /github/.test(a) && /POST/.test(a) && /github/.test(b),
    JSON.stringify({ a, b }))
}

// M805 — sealing.*. THE DATA KEY. Electron 46 removes safeStorage's sync
//      calls, so the keychain now wraps ONE random data key (async, after
//      ready) and both sealed stores seal with it in-process, AES-256-GCM.
//      These checks drive the real keyring (real node:crypto) against a fake
//      keychain, and the real stores against it. Each was watched red against
//      a mutation of the code it guards (docs/build-log/m805-*.md).
{
  const fs = require('node:fs')
  const rev = (s) => [...s].reverse().join('')
  // A fake keychain: reversible, and the wrapped text is NOT the key's hex.
  // Every plaintext the keychain was handed: the key, in hex.
  const handed = []
  const wrapper = (opts = {}) => ({
    available: async () => opts.available !== false,
    wrap: async (s) => { if (opts.wrapThrows) throw new Error('refused'); handed.push(s); return Buffer.from('W:' + rev(s), 'utf8') },
    unwrap: async (b) => { if (opts.unwrapThrows) throw new Error('locked'); const t = b.toString('utf8'); if (!t.startsWith('W:')) throw new Error('foreign'); return rev(t.slice(2)) }
  })
  // The old sync keychain seal (M14 credentials, M382 enc1 lines), and its async opener.
  const legacySeal = (s) => Buffer.from('L:' + s, 'utf8')
  const legacyOpen = async (b) => { const t = b.toString('utf8'); if (!t.startsWith('L:')) throw new Error('not ours'); return t.slice(2) }
  const sdir = mkdtempSync(join(tmpdir(), 'tc sealing '))
  const keyFile = join(sdir, 'data-key.json')

  // sealing.key.1 — minted once, wrapped on disk 0600, opened by the next launch; the key is in no member.
  {
    const a = mod.createKeyring({ file: keyFile, wrapper: wrapper() })
    const lockedBefore = a.available()
    const s1 = await a.unlock()
    const onDisk = fs.readFileSync(keyFile, 'utf8')
    const mode = fs.statSync(keyFile).mode & 0o777
    const sealed = a.encrypt('ghp_value', 'credential:github')
    const b = mod.createKeyring({ file: keyFile, wrapper: wrapper() })
    const s2 = await b.unlock()
    const opened = b.decrypt(sealed, 'credential:github')
    const members = Object.keys(a).sort().join(',')
    // The key as the keychain was handed it, then in every encoding a careless
    // write could use: hex, base64, base64url and the raw bytes.
    const keyHex = handed[handed.length - 1] ?? ''
    const raw = Buffer.from(keyHex, 'hex')
    const fileBytes = fs.readFileSync(keyFile)
    const leaks = keyHex.length !== 64 ? ['no key was handed to the keychain'] : [
      onDisk.includes(keyHex) && 'hex', onDisk.includes(raw.toString('base64')) && 'base64',
      onDisk.includes(raw.toString('base64url')) && 'base64url', fileBytes.includes(raw) && 'raw'
    ].filter(Boolean)
    const onlyFunctions = Object.values(a).every((v) => typeof v === 'function')
    ok('sealing.key.1 the data key is minted once, kept on disk only wrapped (0600; not in hex, base64 or raw bytes), opened by the next launch from the same file, and the keyring exposes only its five functions (M894 added startOver)',
      lockedBefore === false && s1 === 'created' && s2 === 'unlocked' && mode === 0o600 && leaks.length === 0 &&
        opened === 'ghp_value' && members === 'available,decrypt,encrypt,startOver,unlock' && onlyFunctions,
      JSON.stringify({ lockedBefore, s1, s2, mode: mode.toString(8), leaks, members }))
  }

  // sealing.refuse.1 — locked means today's refusal path, never an unwrapped key.
  {
    const p1 = join(sdir, 'refuse-unavailable')
    fs.mkdirSync(p1)
    const k1 = mod.createKeyring({ file: join(p1, 'data-key.json'), wrapper: wrapper({ available: false }) })
    const st1 = await k1.unlock()
    const store1 = mod.createCredentialStore({ filePath: join(p1, 'credentials.json'), crypto: k1 })
    const set1 = store1.set('github', TOKEN)
    let threw1 = false
    try { k1.encrypt('x', 'a') } catch { threw1 = true }
    // An existing key file the keychain cannot open: kept byte for byte, nothing minted over it.
    // On a COPY of the key, so a regression here cannot poison the checks below.
    const keyCopy = join(sdir, 'refuse-key.json')
    fs.copyFileSync(keyFile, keyCopy)
    const before = fs.readFileSync(keyCopy)
    const k2 = mod.createKeyring({ file: keyCopy, wrapper: wrapper({ unwrapThrows: true }) })
    const st2 = await k2.unlock()
    const store2 = mod.createCredentialStore({ filePath: join(sdir, 'refuse-creds.json'), crypto: k2 })
    const set2 = store2.set('github', TOKEN)
    const kept = existsSync(keyCopy) && Buffer.compare(before, fs.readFileSync(keyCopy)) === 0
    // A malformed key file: also kept, also locked.
    const p3 = join(sdir, 'refuse-malformed')
    fs.mkdirSync(p3)
    fs.writeFileSync(join(p3, 'data-key.json'), '{"version":1,"wrapped":')
    const k3 = mod.createKeyring({ file: join(p3, 'data-key.json'), wrapper: wrapper() })
    const st3 = await k3.unlock()
    const kept3 = fs.readFileSync(join(p3, 'data-key.json'), 'utf8') === '{"version":1,"wrapped":'
    // A wrap the keychain refuses leaves no key file behind.
    const p4 = join(sdir, 'refuse-wrap')
    fs.mkdirSync(p4)
    const k4 = mod.createKeyring({ file: join(p4, 'data-key.json'), wrapper: wrapper({ wrapThrows: true }) })
    const st4 = await k4.unlock()
    ok('sealing.refuse.1 a keychain that is unavailable, cannot open the stored key, or meets a malformed key file leaves the keyring locked: credentials are refused as before with no file written, sealing throws rather than using any other key, and the key file is kept byte for byte; a refused wrap leaves no key file',
      st1 === 'unavailable' && set1.ok === false && /keychain is unavailable/.test(set1.reason) && !existsSync(join(p1, 'credentials.json')) && threw1 &&
        !existsSync(join(p1, 'data-key.json')) &&
        st2 === 'unreadable' && set2.ok === false && kept && !existsSync(join(sdir, 'refuse-creds.json')) &&
        st3 === 'malformed' && k3.available() === false && kept3 &&
        st4 === 'unavailable' && !existsSync(join(p4, 'data-key.json')),
      JSON.stringify({ st1, set1, threw1, st2, set2: set2.ok, kept, st3, kept3, st4 }))
  }

  // sealing.refuse.2 — a lost key file is never replaced over values sealed under it.
  {
    const p5 = join(sdir, 'refuse-missing')
    fs.mkdirSync(p5)
    const kf = join(p5, 'data-key.json')
    const cf = join(p5, 'credentials.json')
    const first = mod.createKeyring({ file: kf, wrapper: wrapper() })
    await first.unlock()
    mod.createCredentialStore({ filePath: cf, crypto: first }).set('github', TOKEN)
    fs.rmSync(kf)
    const warnings = []
    let store
    const k5 = mod.createKeyring({ file: kf, wrapper: wrapper(), sealedExists: () => store.hasSealed(), onWarning: (m) => warnings.push(m) })
    store = mod.createCredentialStore({ filePath: cf, crypto: k5, onWarning: () => {} })
    const st5 = await k5.unlock()
    const cipherKept = JSON.parse(fs.readFileSync(cf, 'utf8')).credentials.github.cipher.startsWith(mod.CIPHER_PREFIX)
    // A transcript line sealed under the lost key counts the same.
    const td = join(p5, 't')
    const tk = mod.createKeyring({ file: join(p5, 'other-key.json'), wrapper: wrapper() })
    await tk.unlock()
    const tlog = mod.createAgentTranscriptLog({ dir: td, crypto: tk })
    tlog.appendTurn('x', { id: 'a', role: 'user', blocks: [{ type: 'text', text: 'hi' }], at: 1 })
    fs.rmSync(join(p5, 'other-key.json'))
    const k6 = mod.createKeyring({ file: join(p5, 'other-key.json'), wrapper: wrapper(), sealedExists: () => tlog.hasSealed() })
    const st6 = await k6.unlock()
    // Nothing sealed anywhere: a missing file is a first launch, and a key is made.
    const p7 = join(sdir, 'refuse-first')
    fs.mkdirSync(p7)
    const empty = mod.createCredentialStore({ filePath: join(p7, 'credentials.json'), crypto: { available: () => false } })
    const k7 = mod.createKeyring({ file: join(p7, 'data-key.json'), wrapper: wrapper(), sealedExists: () => empty.hasSealed() })
    const st7 = await k7.unlock()
    ok('sealing.refuse.2 a data key file that is gone while credentials or transcript lines sealed under it remain leaves the keyring locked (`missing`), mints nothing over them and says so; with nothing sealed, a missing file is a first launch',
      st5 === 'missing' && k5.available() === false && !existsSync(kf) && cipherKept && warnings.some((w) => /missing/.test(w)) &&
        st6 === 'missing' && !existsSync(join(p5, 'other-key.json')) && st7 === 'created',
      JSON.stringify({ st5, st6, st7, cipherKept, warnings }))
  }

  // M894 — sealing.over.*. THE WAY OUT OF `missing`. A person's "start over"
  //      mints a new key over values sealed under a lost one, and only that:
  //      the old values stay byte for byte (and stay unopenable), a key file
  //      that exists is never replaced, and the sealing step refuses to start
  //      over from any state but `missing`.
  {
    const p8 = join(sdir, 'over-missing')
    fs.mkdirSync(p8)
    const kf = join(p8, 'data-key.json')
    const cf = join(p8, 'credentials.json')
    const first = mod.createKeyring({ file: kf, wrapper: wrapper() })
    await first.unlock()
    mod.createCredentialStore({ filePath: cf, crypto: first }).set('github', TOKEN)
    fs.rmSync(kf)
    const oldBytes = fs.readFileSync(cf)
    let store
    const k8 = mod.createKeyring({ file: kf, wrapper: wrapper(), sealedExists: () => store.hasSealed(), onWarning: () => {} })
    store = mod.createCredentialStore({ filePath: cf, crypto: k8, onWarning: () => {} })
    const before = await k8.unlock()
    const unlockAgain = await k8.unlock()
    const over = await k8.startOver()
    const oldKept = Buffer.compare(oldBytes, fs.readFileSync(cf)) === 0
    const oldRead = store.read('github')
    // Signing in again is the way back: the same id, sealed under the new key.
    const fresh = store.set('github', 'ghp_signed_in_again')
    const freshRead = store.read('github')
    // A NEXT launch opens the new key, and the old value still reads as nothing.
    let store2
    const k9 = mod.createKeyring({ file: kf, wrapper: wrapper(), sealedExists: () => store2.hasSealed() })
    store2 = mod.createCredentialStore({ filePath: cf, crypto: k9, onWarning: () => {} })
    const next = await k9.unlock()
    ok('sealing.over.1 start over from `missing` mints a new key (an unlock alone still does not), the values sealed under the lost key stay byte for byte and still open to nothing, signing in again seals under the new key, and the next launch opens it',
      before === 'missing' && unlockAgain === 'missing' && over === 'created' && k8.available() === true && oldKept && oldRead === undefined &&
        fresh.ok === true && freshRead === 'ghp_signed_in_again' && next === 'unlocked' && store2.read('github') === 'ghp_signed_in_again',
      JSON.stringify({ before, unlockAgain, over, oldKept, oldRead: oldRead === undefined ? 'refused' : 'OPENED', fresh: fresh.ok, next }))
  }
  {
    // A key file the keychain cannot open is never replaced by start over.
    const p10 = join(sdir, 'over-unreadable')
    fs.mkdirSync(p10)
    const kf = join(p10, 'data-key.json')
    fs.copyFileSync(keyFile, kf)
    const before = fs.readFileSync(kf)
    const k10 = mod.createKeyring({ file: kf, wrapper: wrapper({ unwrapThrows: true }) })
    const st = await k10.unlock()
    const over = await k10.startOver()
    const kept = existsSync(kf) && Buffer.compare(before, fs.readFileSync(kf)) === 0
    ok('sealing.over.2 start over never replaces a key file that exists: a key the keychain cannot open stays byte for byte, and start over answers as an unlock would (still unreadable, still locked)',
      st === 'unreadable' && over === 'unreadable' && kept && k10.available() === false,
      JSON.stringify({ st, over, kept }))
  }
  {
    // The sealing step: start over only from `missing`, and the moves run again after it.
    const calls = []
    const fakeKeyring = (state) => ({ unlock: async () => { calls.push('unlock'); return state }, startOver: async () => { calls.push('startOver'); return 'created' } })
    const stores = { credentialStore: { migrateLegacy: async () => { calls.push('creds'); return { migrated: [], kept: [] } } }, agentTranscripts: { migrateLegacy: async () => { calls.push('lines'); return { files: 0, lines: 0, kept: 0, deferred: 0 } } } }
    const fine = mod.createSealing({ keyring: fakeKeyring('unlocked'), ...stores, openLegacy: legacyOpen })
    const fineOver = await fine.startOver()
    const fineCalls = calls.splice(0)
    const lost = mod.createSealing({ keyring: fakeKeyring('missing'), ...stores, openLegacy: legacyOpen })
    const s0 = await lost.state()
    const lostOver = await lost.startOver()
    const s1 = await lost.state()
    const lostCalls = calls.splice(0)
    // A start-over the keychain refuses leaves the key missing, so the notice
    // and a second try stay this session.
    const refusing = { unlock: async () => 'missing', startOver: async () => { calls.push('startOver'); return 'unavailable' } }
    const stuck = mod.createSealing({ keyring: refusing, ...stores, openLegacy: legacyOpen })
    const stuckOver = await stuck.startOver()
    const stuckState = await stuck.state()
    const stuckAgain = (await stuck.startOver(), calls.filter((c) => c === 'startOver').length)
    calls.splice(0)
    ok('sealing.over.3 the sealing step starts over only from `missing` (from any other state it answers that state and never asks the keyring), after a new key it runs both moves again and reports the new state, and a start-over the keychain refuses leaves it `missing` so it can be tried again',
      fineOver === 'unlocked' && !fineCalls.includes('startOver') &&
        s0 === 'missing' && lostOver === 'created' && s1 === 'created' && JSON.stringify(lostCalls) === JSON.stringify(['unlock', 'creds', 'lines', 'startOver', 'creds', 'lines']) &&
        stuckOver === 'missing' && stuckState === 'missing' && stuckAgain === 2,
      JSON.stringify({ fineOver, fineCalls, s0, lostOver, s1, lostCalls, stuckOver, stuckState, stuckAgain }))
  }
  {
    // The words, and the dialog's safe default.
    const missing = mod.sealingNotice('missing')
    const others = ['unlocked', 'created', 'unavailable', 'unreadable', 'malformed', null].map((s) => mod.sealingNotice(s))
    const d = mod.startOverDialog()
    const words = [missing && missing.kicker, missing && missing.line, missing && missing.action, d.message, d.detail, ...d.buttons].join(' ')
    ok('sealing.over.4 only `missing` has a notice, it names the restore and the start over; main\'s dialog defaults to Cancel; parseSealingState takes the six words and nothing else; no em dash in any of it',
      missing !== null && /backup/.test(missing.line) && !/data-key/.test(words) && /start over/i.test(missing.action) && others.every((n) => n === null) &&
        d.defaultId === 0 && d.cancelId === 0 && d.buttons[0] === 'Cancel' && !/—/.test(words) &&
        mod.parseSealingState('missing') === 'missing' && mod.parseSealingState('MISSING') === null && mod.parseSealingState(3) === null,
      JSON.stringify({ missing: missing && missing.kicker, buttons: d.buttons }))
  }

  // sealing.ordinal.1 — a transcript read that fails for any reason but "no file" writes nothing.
  {
    const td = join(sdir, 'ordinal')
    const k = mod.createKeyring({ file: keyFile, wrapper: wrapper() })
    await k.unlock()
    const T = (id) => ({ id, role: 'assistant', blocks: [{ type: 'text', text: id }], at: 1 })
    mod.createAgentTranscriptLog({ dir: td, crypto: k }).appendTurn('o', T('a1'))
    mod.createAgentTranscriptLog({ dir: td, crypto: k }).appendTurn('o', T('a2'))
    // A new session whose first read of the file fails while its writes
    // would still land: the file made write-only (EACCES on read). As root
    // (a container) permissions are not enforced and this cannot fail, so
    // the detail says so; the PR check runs on a Mac as a normal user.
    const f = join(td, 'o.jsonl')
    const root = typeof process.getuid === 'function' && process.getuid() === 0
    fs.chmodSync(f, 0o200)
    const log = mod.createAgentTranscriptLog({ dir: td, crypto: k })
    const origWarn = console.warn
    console.warn = () => {}
    log.appendTurn('o', T('lost'))
    console.warn = origWarn
    fs.chmodSync(f, 0o600)
    log.appendTurn('o', T('a3'))
    const back = mod.createAgentTranscriptLog({ dir: td, crypto: k }).read('o')
    ok('sealing.ordinal.1 when a transcript cannot be read for a reason other than not existing, the append writes nothing and the next one learns its position again, so every later line still opens',
      root ? back.unreadable === undefined && back.turns.length >= 3 : back.turns.map((t) => t.id).join(',') === 'a1,a2,a3' && back.unreadable === undefined,
      JSON.stringify({ root, turns: back.turns.map((t) => t.id), unreadable: back.unreadable }))
  }

  // sealing.aead.1 — a fresh nonce per seal, and each value bound to its slot.
  {
    const k = mod.createKeyring({ file: keyFile, wrapper: wrapper() })
    await k.unlock()
    const x = k.encrypt('same', 'credential:github')
    const y = k.encrypt('same', 'credential:github')
    const nonceFresh = Buffer.compare(x.subarray(0, 12), y.subarray(0, 12)) !== 0
    let wrongSlot = 'opened'
    try { k.decrypt(x, 'credential:other') } catch { wrongSlot = 'refused' }
    const tampered = Buffer.from(x)
    tampered[tampered.length - 1] ^= 1
    let tamper = 'opened'
    try { k.decrypt(tampered, 'credential:github') } catch { tamper = 'refused' }
    // A credential's cipher copied into another credential's slot on disk does not open there.
    const cp = join(sdir, 'aead-creds.json')
    const store = mod.createCredentialStore({ filePath: cp, crypto: k, onWarning: () => {} })
    store.set('github', TOKEN)
    const acct = 'supabase:github:42'
    const onDisk = JSON.parse(fs.readFileSync(cp, 'utf8'))
    onDisk.credentials[acct] = { ...onDisk.credentials.github }
    fs.writeFileSync(cp, JSON.stringify(onDisk))
    const moved = mod.createCredentialStore({ filePath: cp, crypto: k, onWarning: () => {} })
    const own = moved.read('github')
    const stolen = moved.read(acct)
    // A transcript line copied into another transcript, or swapped within its own, does not open.
    const td = join(sdir, 'aead-transcripts')
    const log = mod.createAgentTranscriptLog({ dir: td, crypto: k })
    const T = (id, text) => ({ id, role: 'assistant', blocks: [{ type: 'text', text }], at: 1 })
    log.appendTurn('p1', T('a1', 'one'))
    log.appendTurn('p1', T('a2', 'two'))
    log.appendTurn('p2', T('b1', 'other'))
    const l1 = fs.readFileSync(join(td, 'p1.jsonl'), 'utf8').split('\n').filter(Boolean)
    const l2 = fs.readFileSync(join(td, 'p2.jsonl'), 'utf8').split('\n').filter(Boolean)
    fs.writeFileSync(join(td, 'p3.jsonl'), l1[0] + '\n')
    fs.writeFileSync(join(td, 'p1.jsonl'), [l1[1], l1[0]].join('\n') + '\n')
    const fresh = mod.createAgentTranscriptLog({ dir: td, crypto: k })
    const copied = fresh.read('p3')
    const swapped = fresh.read('p1')
    const intact = fresh.read('p2')
    ok('sealing.aead.1 AES-256-GCM with a fresh 96-bit nonce per seal; a tampered byte, a credential cipher copied into another credential\'s slot, a transcript line copied into another transcript and two lines swapped in one all refuse to open, while untouched values still read',
      nonceFresh && wrongSlot === 'refused' && tamper === 'refused' &&
        own === TOKEN && stolen === undefined &&
        copied.turns.length === 0 && copied.unreadable === 1 &&
        swapped.turns.length === 0 && swapped.unreadable === 2 &&
        intact.turns.length === 1 && intact.unreadable === undefined && l2.length === 1,
      JSON.stringify({ nonceFresh, wrongSlot, tamper, own: own === TOKEN, stolen, copied, swapped: swapped.unreadable, intact: intact.turns.length }))
  }

  // sealing.migrate.1 — M14 credentials move to the data key and nothing is lost.
  {
    const cp = join(sdir, 'migrate-creds.json')
    const legacyFile = (extra = {}) => ({
      version: 1,
      credentials: {
        github: { label: 'GitHub', cipher: legacySeal(TOKEN).toString('base64'), addedAt: '2026-01-01T00:00:00.000Z', verifiedAt: '2026-01-02T00:00:00.000Z' },
        'supabase:github:7': { label: 'Account', cipher: legacySeal('sb_session').toString('base64'), addedAt: '2026-01-03T00:00:00.000Z' },
        ...extra
      }
    })
    // One the keychain cannot open (another Mac's) stays exactly as it was.
    const foreignCipher = Buffer.from('X:other-mac').toString('base64')
    fs.writeFileSync(cp, JSON.stringify(legacyFile({ 'supabase:github:9': { label: 'Lost', cipher: foreignCipher, addedAt: '2026-01-04T00:00:00.000Z' } })))
    const k = mod.createKeyring({ file: join(sdir, 'migrate-key.json'), wrapper: wrapper() })
    await k.unlock()
    const warnings = []
    const store = mod.createCredentialStore({ filePath: cp, crypto: k, onWarning: (m) => warnings.push(m) })
    const beforeRead = store.read('github')
    const r = await store.migrateLegacy(legacyOpen)
    const again = await store.migrateLegacy(legacyOpen)
    const disk = JSON.parse(fs.readFileSync(cp, 'utf8')).credentials
    const relaunched = mod.createCredentialStore({ filePath: cp, crypto: k, onWarning: () => {} })
    const meta = relaunched.list().find((m) => m.service === 'github')
    // A set() that lands while the keychain is opening the old cipher wins.
    const cp2 = join(sdir, 'migrate-race.json')
    fs.writeFileSync(cp2, JSON.stringify(legacyFile()))
    const racing = mod.createCredentialStore({ filePath: cp2, crypto: k, onWarning: () => {} })
    const slowOpen = async (b) => { racing.set('github', 'ghp_newer_value_set_meanwhile'); return legacyOpen(b) }
    const raced = await racing.migrateLegacy(slowOpen)
    // A swap that does not read back from disk is undone: the file returns to its exact bytes.
    const cp3 = join(sdir, 'migrate-readback.json')
    const original = JSON.stringify(legacyFile())
    fs.writeFileSync(cp3, original)
    // The in-memory proof opens each new cipher ONCE; the read-back from disk
    // is the second open. Failing every second open is a disk copy that does
    // not read back.
    const opens = new Map()
    const breaking = { available: () => k.available(), encrypt: (p, a) => k.encrypt(p, a),
      decrypt: (b, a) => { const n = (opens.get(a) ?? 0) + 1; opens.set(a, n); if (n >= 2) throw new Error('disk copy unreadable'); return k.decrypt(b, a) } }
    const s3 = mod.createCredentialStore({ filePath: cp3, crypto: breaking, onWarning: () => {} })
    const r3done = await s3.migrateLegacy(legacyOpen)
    const restored = JSON.parse(fs.readFileSync(cp3, 'utf8'))
    const restoredSame = JSON.stringify(restored.credentials) === JSON.stringify(JSON.parse(original).credentials)
    ok('sealing.migrate.1 M14 ciphers move to the data key and read back after a relaunch with their dates kept; one the keychain cannot open is kept byte for byte and reported by id; a second run moves nothing; a token set during the move wins; and a swap that does not open from disk is put back to the file as it was',
      beforeRead === undefined && r.migrated.sort().join(',') === 'github,supabase:github:7' && r.kept.join(',') === 'supabase:github:9' &&
        again.migrated.length === 0 &&
        disk.github?.cipher.startsWith(mod.CIPHER_PREFIX) && disk['supabase:github:9']?.cipher === foreignCipher &&
        relaunched.read('github') === TOKEN && relaunched.read('supabase:github:7') === 'sb_session' &&
        meta?.addedAt === '2026-01-01T00:00:00.000Z' && meta?.verifiedAt === '2026-01-02T00:00:00.000Z' &&
        warnings.some((w) => /supabase:github:9/.test(w)) && !warnings.some((w) => w.includes(TOKEN)) &&
        racing.read('github') === 'ghp_newer_value_set_meanwhile' && raced.migrated.join(',') === 'supabase:github:7' &&
        restoredSame && r3done.migrated.length === 0,
      JSON.stringify({ beforeRead, r, again, raced, r3done, restoredSame }))
  }

  // sealing.migrate.2 — enc1 transcript lines move; nothing is lost on any path.
  {
    const td = join(sdir, 'migrate-transcripts')
    fs.mkdirSync(td)
    const line = (id, text) => JSON.stringify({ t: 'turn', turn: { id, role: 'assistant', blocks: [{ type: 'text', text }], at: 1 } })
    const enc1 = (s) => 'enc1:' + legacySeal(s).toString('base64')
    const foreign = 'enc1:' + Buffer.from('X:elsewhere').toString('base64')
    fs.writeFileSync(join(td, 'c1.jsonl'), [enc1(line('a1', 'first')), line('a2', 'plain from before'), foreign, enc1(line('a3', 'third'))].join('\n') + '\n')
    // A crash during an earlier move left its temp file; it must not count.
    fs.writeFileSync(join(td, 'c1.jsonl.enc2.tmp'), 'half written')
    const k = mod.createKeyring({ file: join(sdir, 'migrate-key.json'), wrapper: wrapper() })
    await k.unlock()
    const log = mod.createAgentTranscriptLog({ dir: td, crypto: k })
    const pre = log.read('c1')
    const r = await log.migrateLegacy(legacyOpen)
    const lines = fs.readFileSync(join(td, 'c1.jsonl'), 'utf8').split('\n').filter(Boolean)
    const after = mod.createAgentTranscriptLog({ dir: td, crypto: k }).read('c1')
    log.appendTurn('c1', { id: 'a4', role: 'assistant', blocks: [{ type: 'text', text: 'after the move' }], at: 2 })
    const appended = mod.createAgentTranscriptLog({ dir: td, crypto: k }).read('c1')
    // An append that lands while the keychain is opening a file's lines: that
    // file waits for the next launch, and the appended line is not lost.
    fs.writeFileSync(join(td, 'c2.jsonl'), [enc1(line('b1', 'one'))].join('\n') + '\n')
    const racer = mod.createAgentTranscriptLog({ dir: td, crypto: k })
    let appendedOnce = false
    const r2 = await racer.migrateLegacy(async (b) => {
      if (!appendedOnce && b.toString('utf8').includes('b1')) { appendedOnce = true; racer.appendTurn('c2', { id: 'b2', role: 'user', blocks: [{ type: 'text', text: 'typed meanwhile' }], at: 3 }) }
      return legacyOpen(b)
    })
    const c2a = fs.readFileSync(join(td, 'c2.jsonl'), 'utf8')
    const r3 = await mod.createAgentTranscriptLog({ dir: td, crypto: k }).migrateLegacy(legacyOpen)
    const c2 = mod.createAgentTranscriptLog({ dir: td, crypto: k }).read('c2')
    const leftovers = fs.readdirSync(td).filter((n) => n.endsWith('.enc2.tmp'))
    const plainOnDisk = fs.readdirSync(td).filter((n) => n.endsWith('.jsonl')).some((n) => /first|plain from before|third|typed meanwhile/.test(fs.readFileSync(join(td, n), 'utf8')))
    ok('sealing.migrate.2 enc1 transcript lines (and older plaintext ones) move to the data key in place and read back; a line the keychain cannot open stays byte for byte and is counted unreadable; an append after the move takes the next position; a file appended to during the move waits for the next launch with the new line kept; no temp file is left and no plaintext is on disk',
      pre.turns.length === 1 && pre.unreadable === 3 &&
        r.files === 1 && r.lines === 3 && r.kept === 1 && r.deferred === 0 &&
        lines.length === 4 && lines[2] === foreign && lines.filter((l) => l.startsWith(mod.SEALED_PREFIX)).length === 3 &&
        after.turns.map((t) => t.id).join(',') === 'a1,a2,a3' && after.unreadable === 1 &&
        appended.turns.map((t) => t.id).join(',') === 'a1,a2,a3,a4' &&
        r2.deferred === 1 && /enc1:/.test(c2a) && r3.files === 1 &&
        c2.turns.map((t) => t.id).join(',') === 'b1,b2' && c2.unreadable === undefined &&
        leftovers.length === 0 && !plainOnDisk,
      JSON.stringify({ pre: { n: pre.turns.length, u: pre.unreadable }, r, after: after.turns.map((t) => t.id), r2, r3, c2: c2.turns.map((t) => t.id), leftovers }))
  }

  rmSync(sdir, { recursive: true, force: true })
}

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)

})()
