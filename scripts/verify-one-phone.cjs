/* Run with: node scripts/verify-one-phone.cjs
   M1310. The door for a paired phone, over real TLS on this machine, with a
   second program playing everybody it must refuse: one that guesses codes, a page from
   another site, a name that points at the Mac, one that replays a code, one
   that kept a key that was taken back, and one in the middle with a certificate of its own. */
const { buildSync } = require('esbuild')
const { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const https = require('node:https')
const http = require('node:http')
const net = require('node:net')
const tls = require('node:tls')
const { X509Certificate } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-phone.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/phone-door'
    export * from './src/main/phone-cert'
    export * from './src/main/phone-network'
    export * from './src/main/phone-book'
    export * from './src/main/phone-door'
    export * from './src/main/phone-view'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared') }
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const dir = mkdtempSync(join(tmpdir(), 'tc-phone-'))
const HOST = 'alexs-mac.local'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1'

const freePort = () => new Promise((done) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })

/* One request as a browser on the phone would send it, or as whoever `over` says. */
const ask = (at, method, path, over = {}) => new Promise((done) => {
  const body = over.body === undefined ? undefined : typeof over.body === 'string' ? over.body : JSON.stringify(over.body)
  const headers = {
    host: `${HOST}:${at.port}`, 'user-agent': IPHONE,
    ...(method === 'POST' ? { origin: `https://${HOST}:${at.port}`, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' } : {}),
    ...(over.key === undefined ? {} : { cookie: `${T.COOKIE}=${over.key.cookie}`, [T.WORD]: over.key.word }), ...over.headers
  }
  for (const k of Object.keys(headers)) if (headers[k] === undefined) delete headers[k]
  const req = https.request({
    host: '127.0.0.1', port: at.port, method, path, headers, agent: false, setHost: false, servername: HOST, ca: at.ca, timeout: 4000
  }, (res) => {
    let text = ''
    res.setEncoding('utf8').on('data', (d) => { text += d }).on('end', () => {
      let json = null
      try { json = JSON.parse(text) } catch { /* not every answer is JSON */ }
      done({ status: res.statusCode, headers: res.headers, text, json, key: { cookie: /__Host-tc-phone=([^;]*)/.exec(String(res.headers['set-cookie'] ?? ''))?.[1], word: json?.word } })
    })
  })
  req.on('timeout', () => req.destroy(new Error('timeout'))).on('error', (e) => done({ status: 0, error: e.code ?? e.message }))
  req.end(body)
})

const main = async () => {
  /* ---- the certificate ---------------------------------------------------- */
  const now = Date.now()
  const c = T.issuePhoneCert(HOST, now)
  const top = new X509Certificate(c.authority), own = new X509Certificate(c.cert)
  ok('one-phone.cert.1 the door\'s certificate is for one name, signed by the one the person trusts, and both say when they end', T.readPhoneCert(c)?.host === HOST && top.ca && !own.ca && own.verify(top.publicKey) && Date.parse(own.validTo) === c.expiresAt && (c.expiresAt - now) / 86_400_000 < 825, say([own.subjectAltName, own.validTo]))
  ok('one-phone.cert.2 the key that could sign another is in nothing that comes out', !c.key.includes('CERTIFICATE') && !top.checkPrivateKey(require('node:crypto').createPrivateKey(c.key)) && say(Object.keys(c).sort()) === say(['authority', 'cert', 'expiresAt', 'host', 'key']), say(Object.keys(c)))
  const files = { ca: join(dir, 'ca.pem'), leaf: join(dir, 'leaf.pem') }
  writeFileSync(files.ca, c.authority); writeFileSync(files.leaf, c.cert)
  const openssl = (...args) => spawnSync('openssl', args, { encoding: 'utf8' })
  const strict = openssl('verify', '-x509_strict', '-CAfile', files.ca, '-verify_hostname', HOST, files.leaf)
  const shown = openssl('x509', '-in', files.ca, '-noout', '-text').stdout ?? ''
  // macOS ships LibreSSL, whose words differ; the shape is checked wherever OpenSSL itself is.
  const real = /^OpenSSL/.test(openssl('version').stdout ?? '')
  ok('one-phone.cert.3 OpenSSL, reading strictly, agrees; the authority may vouch for this name and for no address', !real || (strict.status === 0 && /Name Constraints: critical[\s\S]*Permitted:\s+DNS:alexs-mac\.local\s+Excluded:\s+IP:0\.0\.0\.0\/0\.0\.0\.0/.test(shown) && /pathlen:0/.test(shown)), `${strict.stderr}${shown.slice(0, 1500)}`)
  const swapped = T.issuePhoneCert(HOST, now)
  ok('one-phone.cert.4 parts of two certificates are not one', T.readPhoneCert({ ...c, key: swapped.key }) === null && T.readPhoneCert({ ...c, authority: swapped.authority }) === null && T.readPhoneCert({ ...c, cert: 'x' }) === null, '')
  let odd = 0
  for (const h of ['mac', 'evil.com', 'a.b.local', '*.local', 'MAC.local', '-a.local', 'a\n.local']) try { T.issuePhoneCert(h, now) } catch { odd++ }
  ok('one-phone.cert.5 no certificate is made for a name that is not one Mac\'s', odd === 7, String(odd))

  /* ---- the network -------------------------------------------------------- */
  const card = (address, prefix = 24, more = {}) => [{ family: 'IPv4', internal: false, address, cidr: `${address}/${prefix}`, netmask: '', mac: '', ...more }]
  const macNet = (over = {}) => ({
    platform: 'darwin', interfaces: () => over.cards ?? { lo0: card('127.0.0.1', 8, { internal: true }), en0: card('192.168.1.7'), utun3: card('10.9.0.2') }, readFile: () => '',
    run: async (file, args) => (file === '/sbin/route' ? over.route ?? '   route to: default\n    gateway: 192.168.1.1\n  interface: en0\n' : over.arp ?? '? (192.168.1.1) at a4:2b:b0:0:12:f on en0 ifscope [ethernet]\n')
  })
  const [home, ...others] = await T.networksOf(macNet())
  ok('one-phone.net.1 on a Mac the network is its range and its router, never the VPN\'s', others.length === 0 && home.id === '192.168.1.0/24 192.168.1.1 a4:2b:b0:00:12:0f' && home.label === '192.168.1.x' && home.address === '192.168.1.7', say([home, others]))
  const elsewhere = (await T.networksOf(macNet({ arp: '? (192.168.1.1) at a4:2b:b0:0:12:10 on en0 ifscope [ethernet]\n' })))[0]
  ok('one-phone.net.2 the same addresses behind another router is another network', elsewhere.id !== home.id && elsewhere.address === home.address, say(elsewhere))
  const none = await Promise.all([{ arp: '? (192.168.1.1) at (incomplete) on en0 ifscope [ethernet]\n' }, { route: '' }, { arp: '' }, { cards: { en0: card('17.1.2.3') } }, { cards: { en0: card('192.168.1.7', 32) } }, { cards: { utun0: card('10.0.0.2') } }, { cards: {} }].map((o) => T.networksOf(macNet(o))))
  ok('one-phone.net.3 a router that did not answer, a public address, a VPN and no network are all "no network"', none.every((n) => n.length === 0), say(none))
  const linux = await T.networksOf({ platform: 'linux', interfaces: () => ({ eth0: card('10.0.4.9', 22) }), run: async () => '', readFile: (p) => (p.endsWith('route') ? 'Iface\tDestination\tGateway\neth0\t00000000\t0104000A\t0003\n' : 'IP address HW type Flags HW address Mask Device\n10.0.4.1 0x1 0x2 02:fc:00:00:00:05 * eth0\n') })
  ok('one-phone.net.4 on Linux it is read from the kernel', linux[0]?.id === '10.0.4.0/22 10.0.4.1 02:fc:00:00:00:05', say(linux))
  const named = await Promise.all([['Alexs-Mac\n', 'x'], ['', 'x'], ['bad name', 'x']].map(([s, h]) => T.localHostOf({ platform: 'darwin', run: async () => s }, h)))
  ok('one-phone.net.5 the name is the one the Mac answers to, or none', say(named) === say(['alexs-mac.local', null, null]), say(named))

  /* ---- the door ------------------------------------------------------------ */
  // `setBack` moves the clock a person can set, and not the one that only counts.
  let clock = now, setBack = 0
  const file = join(dir, 'phones.json')
  let book = T.createPhoneBook({ file, now: () => clock })
  let changes = 0, asked = [], noted = 0
  const pages = () => new Map([['/', { type: 'html', body: '<!doctype html>hello' }]])
  const verbs = new Map([['GET /api/broken', () => { throw new Error('PRIVATE WORDS') }], ['POST /api/note', () => { noted++; return { status: 200, body: {} } }], ['GET /api/rooms', (phone) => { asked.push(phone.name); return { status: 200, body: { rooms: [] } } }], ['POST /api/slow', async () => { await new Promise((r) => setTimeout(r, 150)); return { status: 200, body: { secret: 1 } } }]])
  const door = T.createPhoneDoor({ book, now: () => clock - setBack, ticks: () => clock, pages, verbs, onChanged: () => { changes++ } })
  const port = await freePort()
  const place = { address: '127.0.0.1', port, host: HOST, range: { base: '127.0.0.0', prefix: 8 }, cert: c.cert, key: c.key }
  await door.open(place)
  const at = { port, ca: c.authority }

  const first = await ask(at, 'GET', '/')
  ok('one-phone.door.1 a phone that trusts the certificate gets the page, with every permission of the page spelled out', first.status === 200 && /default-src 'none'/.test(first.headers['content-security-policy']) && first.headers['cache-control'] === 'no-store' && first.headers['x-frame-options'] === 'DENY' && !first.headers['access-control-allow-origin'], say(first))
  const strangers = await Promise.all([['GET', '/api/me'], ['GET', '/api/rooms'], ['GET', '/nothing'], ['GET', '/../phones.json'], ['GET', '/%2e%2e/phones.json'], ['GET', '//evil.com/'], ['POST', '/api/leave'], ['POST', '/api/slow']].map(([m, p]) => ask(at, m, p, m === 'POST' ? { body: {} } : {})))
  ok('one-phone.door.2 whoever is not paired gets one and the same answer to everything', strangers.every((r) => r.status === 401 && r.text === strangers[0].text) && asked.length === 0, say(strangers.map((r) => [r.status, r.text])))
  const words = await Promise.all(['OPTIONS', 'PUT', 'DELETE', 'HEAD', 'TRACE'].map((m) => ask(at, m, '/')))
  ok('one-phone.door.3 only GET and POST exist, and a browser asking first is told no', words.every((r) => r.status === 405), say(words.map((r) => r.status)))

  const early = await ask(at, 'POST', '/api/pair', { body: { code: 'x' } })
  const offer = door.offer()
  const guesses = []
  for (let i = 0; i < 14; i++) guesses.push((await ask(at, 'POST', '/api/pair', { body: { code: `${'A'.repeat(26)}${i % 10}` } })).status)
  ok('one-phone.pair.1 with no code on show nothing pairs, a wrong guess is refused, and guessing is cut off', early.status === 403 && guesses.includes(403) && guesses.at(-1) === 429 && !guesses.includes(200), say(guesses))
  ok('one-phone.pair.2 the guesser does not cost the person their code', door.offered()?.code === offer.code && Buffer.from(offer.code, 'base64url').length === 20, say(door.offered()))
  clock += 61_000 // the guesser's minute is over
  const [good, twin] = await Promise.all([ask(at, 'POST', '/api/pair', { body: { code: offer.code } }), ask(at, 'POST', '/api/pair', { body: { code: offer.code } })])
  const winners = [good, twin].filter((r) => r.status === 200)
  ok('one-phone.pair.3 a code works once, even when two phones send it at the same moment', winners.length === 1 && [good, twin].some((r) => r.status === 403) && book.phones().length === 1 && door.offered() === null, say([good.status, twin.status]))
  const win = winners[0]
  const cookie = String(win.headers['set-cookie'])
  ok('one-phone.pair.4 the key is a cookie no page can read, for this name only', /^__Host-/.test(cookie) && /; Secure/.test(cookie) && /; HttpOnly/.test(cookie) && /; SameSite=Strict/.test(cookie) && /; Path=\/;/.test(cookie) && !/Domain/i.test(cookie) && !win.text.includes(win.key.cookie) && win.key.word.length === 43, cookie)
  ok('one-phone.pair.5 what is written down opens nothing: a hash, in a file only this person can read', !readFileSync(file, 'utf8').includes(win.key.cookie) && !readFileSync(file, 'utf8').includes(win.key.word) && (statSync(file).mode & 0o777) === 0o600 && win.json.phone === 'iPhone', readFileSync(file, 'utf8'))
  const key = win.key
  const me = await ask(at, 'GET', '/api/me', { key })
  ok('one-phone.door.4 the paired phone is known, and may ask what is on the list and nothing else', me.json?.phone === 'iPhone' && (await ask(at, 'GET', '/api/rooms', { key })).status === 200 && (await ask(at, 'GET', '/api/files', { key })).status === 404 && (await ask(at, 'POST', '/api/rooms', { key, body: {} })).status === 404 && say(asked) === '["iPhone"]', say(me))

  clock += 61_000
  const old = door.offer()
  clock += T.PAIR_TTL_MS
  const late = await ask(at, 'POST', '/api/pair', { body: { code: old.code } })
  const stale = door.offer(), fresh = door.offer()
  const replaced = await ask(at, 'POST', '/api/pair', { body: { code: stale.code } })
  ok('one-phone.pair.6 a code runs out, and a new one ends the one before it', late.status === 403 && replaced.status === 403 && door.offered()?.code === fresh.code, say([late.status, replaced.status]))
  door.withdraw()
  ok('one-phone.pair.7 a code taken back is gone', (await ask(at, 'POST', '/api/pair', { body: { code: fresh.code } })).status === 403, '')

  const fell = await ask(at, 'GET', '/api/broken', { key })
  ok('one-phone.door.6 when something goes wrong here the phone is told that and no words', fell.status === 503 && !fell.text.includes('PRIVATE'), say(fell))
  const back = door.offer()
  clock += 60_000
  setBack = 59_000
  const nudged = door.offered()
  clock += T.PAIR_TTL_MS - 60_000
  ok('one-phone.pair.10 a clock set back does not end a code, or make it last longer', nudged?.code === back.code && nudged.expiresAt === clock - setBack && door.offered() === null, say(nudged))
  setBack = 0
  door.offer()
  setBack = -T.PAIR_TTL_MS
  ok('one-phone.pair.12 a Mac that slept past the two minutes wakes to a code that is over', door.offered() === null, '')
  setBack = 0
  const h = first.headers
  ok('one-phone.door.7 no page may frame it, nothing it hands out is read as something else, and it talks only to itself', /frame-ancestors 'none'/.test(h['content-security-policy']) && /connect-src 'self'/.test(h['content-security-policy']) && h['x-content-type-options'] === 'nosniff' && h['cross-origin-resource-policy'] === 'same-origin', say(h))
  const outer = Object.values(require('node:os').networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address
  const elseAt = outer === undefined ? 'ECONNREFUSED' : await new Promise((done) => { const s = net.connect(port, outer, () => done('open')); s.on('error', (e) => done(e.code)); s.on('close', () => done('closed')) })
  ok('one-phone.door.8 it listens at the one address it was given', elseAt === 'ECONNREFUSED', String(elseAt))

  /* ---- the attackers ------------------------------------------------------- */
  const names = await Promise.all(['evil.com', `evil.com:${port}`, HOST, `${HOST}:1`, `127.0.0.1:${port}`, `localhost:${port}`, `${HOST}.evil.com:${port}`].map((host) => ask(at, 'GET', '/api/me', { key, headers: { host } })))
  ok('one-phone.attack.1 a name somebody else pointed at this Mac is refused, even with a good key', names.every((r) => r.status === 421), say(names.map((r) => r.status)))
  const origins = await Promise.all(['https://evil.com', `http://${HOST}:${port}`, `https://${HOST}:5173`, `https://${HOST}`, 'null', undefined, `https://${HOST}:${port}.evil.com`].map((origin) => ask(at, 'POST', '/api/leave', { key, body: {}, headers: { origin } })))
  const cross = await ask(at, 'POST', '/api/leave', { key, body: {}, headers: { 'sec-fetch-site': 'same-site' } })
  const form = await ask(at, 'POST', '/api/leave', { key, body: '{}', headers: { 'content-type': 'text/plain' } })
  ok('one-phone.attack.2 another site\'s page, or another port on this same Mac, cannot act with the phone\'s key', origins.every((r) => r.status === 403) && cross.status === 403 && form.status === 415 && book.phones().length === 1, say([origins.map((r) => r.status), cross.status, form.status]))
  const middle = T.issuePhoneCert(HOST, now)
  const fake = https.createServer({ cert: middle.cert, key: middle.key }, (_q, r) => r.end('<h1>swapped</h1>'))
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  const caught = await ask({ port: fake.address().port, ca: c.authority }, 'GET', '/', { key })
  // The authority's own key is gone, so the best anybody can do is sign with one of their own under the same names.
  ok('one-phone.attack.3 one in the middle with a certificate of their own, made the same way for the same name, never gets a word', caught.status === 0 && /CERT|SIGNATURE|UNABLE/i.test(caught.error), say(caught))
  fake.close()
  const plain = await new Promise((done) => { const q = http.request({ host: '127.0.0.1', port, path: '/', headers: { host: `${HOST}:${port}` } }, (r) => { r.resume(); done(r.statusCode) }); q.on('error', (e) => done(e.code)); q.end() })
  ok('one-phone.attack.4 plain HTTP gets nothing at all', typeof plain === 'string', String(plain))
  const twoKeys = await ask(at, 'GET', '/api/me', { headers: { cookie: `${T.COOKIE}=${key.cookie}; ${T.COOKIE}=${'A'.repeat(43)}`, [T.WORD]: key.word } })
  const badKeys = await Promise.all(['', 'x', 'A'.repeat(43), `${key.cookie}A`, key.cookie.slice(1)].map((k) => ask(at, 'GET', '/api/me', { key: { ...key, cookie: k } })))
  /* A site an agent runs on this Mac at another port: the phone's browser hands it the cookie, and it can send any header. */
  const neighbour = await Promise.all([undefined, 'A'.repeat(43), key.cookie].map((word) => ask(at, 'POST', '/api/leave', { key: { cookie: key.cookie, word }, body: {} })))
  ok('one-phone.attack.8 the cookie alone, which any port of this name is given, answers nothing', neighbour.every((r) => r.status === 401) && book.phones().length === 1, say(neighbour.map((r) => r.status)))
  ok('one-phone.attack.5 a wrong key, a cut one, or two at once is nobody', twoKeys.status === 401 && badKeys.every((r) => r.status === 401), say([twoKeys.status, badKeys.map((r) => r.status)]))
  const big = await ask(at, 'POST', '/api/leave', { key, body: `{"a":"${'x'.repeat(5000)}"}` })
  const junk = await ask(at, 'POST', '/api/leave', { key, body: '{' })
  ok('one-phone.attack.6 a body that is too long or not JSON does nothing', [400, 0].includes(big.status) && junk.status === 400 && book.phones().length === 1, say([big, junk]))
  const idle = await Promise.all(Array.from({ length: 20 }, () => new Promise((done) => { const s = net.connect(port, '127.0.0.1'); s.resume(); s.on('connect', () => setTimeout(() => done(s), 150)); s.on('error', () => {}) })))
  const lines = idle.filter((s) => !s.closed).length
  // Loopback has one address on a Mac, so what is checked is the share: 12 of 64 lines, whoever it is.
  ok('one-phone.attack.7 one address can hold only its share of the lines, so it cannot keep the phone out', lines === 12, `${lines} of 20 still open`)
  idle.forEach((s) => s.destroy())
  await new Promise((r) => setTimeout(r, 50))

  // Loopback has many addresses only on Linux, which is where every pull request is checked.
  if (process.platform === 'linux') {
    // A line the phone was already speaking on, opened before anybody else's.
    const own2 = new https.Agent({ keepAlive: true, maxSockets: 1 })
    const onIt = () => new Promise((done) => https.get({ host: '127.0.0.1', port, path: '/api/me', agent: own2, setHost: false, servername: HOST, ca: c.authority, headers: { host: `${HOST}:${port}`, cookie: `${T.COOKIE}=${key.cookie}`, [T.WORD]: key.word } }, (r) => { r.resume(); r.on('end', () => done([r.statusCode, r.socket?.localPort ?? r.req.socket.localPort])) }).on('error', (e) => done([e.code])))
    const before = await onIt()
    const crowd = []
    // Every one of them asks for the page, as anybody may, and keeps the line.
    const asks = (s) => new Promise((done) => { const t = tls.connect({ socket: s, servername: HOST, ca: c.authority }, () => t.write(`GET / HTTP/1.1\r\nHost: ${HOST}:${port}\r\n\r\n`)); t.on('error', done); t.once('data', done); t.once('close', done) })
    for (let i = 0; i < 70; i++) crowd.push(await new Promise((done) => { const s = net.connect({ port, host: '127.0.0.1', localAddress: `127.0.0.${10 + Math.floor(i / 10)}` }); s.resume(); s.on('error', () => {}); s.on('connect', () => done(s)) }))
    await Promise.all(crowd.slice(6).map(asks))
    const through = await ask(at, 'GET', '/api/me', { key })
    ok('one-phone.attack.9 several neighbours holding every line do not keep the phone out', through.status === 200, say(through))
    const after = await onIt()
    ok('one-phone.attack.11 nor do they cost it the line it was speaking on', before[0] === 200 && say(before) === say(after), say([before, after]))
    own2.destroy()
    crowd.forEach((s) => s.destroy())
    await new Promise((r) => setTimeout(r, 50))
  }
  const flood = []
  for (let i = 0; i < 125; i++) flood.push(ask(at, 'GET', '/api/me'))
  const flooded = []
  for (const f of flood.splice(0)) flooded.push((await f).status)
  while (flooded.filter((s) => s === 401 || s === 429).length < 121) flooded.push((await ask(at, 'GET', '/api/me')).status)
  ok('one-phone.attack.10 a stranger is answered only so often, and the paired phone all the same', flooded.at(-1) === 429 && (await ask(at, 'GET', '/api/me', { key })).status === 200, say(flooded.slice(-4)))
  clock += 61_000

  /* ---- taking it back ------------------------------------------------------ */
  const slow = ask(at, 'POST', '/api/slow', { key, body: {} })
  await new Promise((r) => setTimeout(r, 60))
  book.remove(book.phones()[0].id)
  const cut = await slow
  ok('one-phone.remove.1 a phone that is removed is out from the next word, even one already on its way', cut.status === 401 && !cut.text.includes('secret') && (await ask(at, 'GET', '/api/me', { key })).status === 401, say(cut))
  ok('one-phone.remove.4 a phone that is removed while its words are still arriving does nothing', await (async () => {
    clock += 61_000
    const o = door.offer(), late2 = await ask(at, 'POST', '/api/pair', { body: { code: o.code } })
    const req = https.request({ host: '127.0.0.1', port, method: 'POST', path: '/api/note', agent: false, setHost: false, servername: HOST, ca: c.authority, headers: { host: `${HOST}:${port}`, origin: `https://${HOST}:${port}`, 'content-type': 'application/json', cookie: `${T.COOKIE}=${late2.key.cookie}`, [T.WORD]: late2.key.word, 'content-length': 2 } })
    const got = new Promise((done) => req.on('response', (r) => { r.resume(); done(r.statusCode) }).on('error', () => done(0)))
    req.write('{')
    await new Promise((r) => setTimeout(r, 80))
    book.remove(book.phones()[0].id)
    req.end('}')
    return (await got) === 401 && noted === 0
  })(), String(noted))
  clock += 61_000
  const o2 = door.offer()
  const again = await ask(at, 'POST', '/api/pair', { body: { code: o2.code } })
  const reopened = T.createPhoneBook({ file, now: () => clock })
  ok('one-phone.remove.2 after a restart the paired phone is still known, and the removed one still is not', reopened.whose(again.key)?.name === 'iPhone' && reopened.whose(key) === null, say(reopened.phones()))
  clock += 61_000
  const o3 = door.offer()
  const twice = await ask(at, 'POST', '/api/pair', { key: again.key, body: { code: o3.code } })
  ok('one-phone.pair.9 a phone that pairs again is one phone still, and its old key is dead', twice.json?.phone === 'iPhone' && book.phones().length === 1 && book.whose(again.key) === null, say(book.phones()))
  clock += 61_000
  const o4 = door.offer()
  const third = await ask(at, 'POST', '/api/pair', { key: { cookie: twice.key.cookie }, body: { code: o4.code } })
  ok('one-phone.pair.11 a phone whose page forgot its half, as Safari makes it after a week, pairs again as the same phone', third.json?.phone === 'iPhone' && book.phones().length === 1 && book.whose(twice.key) === null, say(book.phones()))
  const bye = await ask(at, 'POST', '/api/leave', { key: third.key, body: {} })
  ok('one-phone.remove.3 a phone can take itself out', bye.status === 200 && book.phones().length === 0 && /Max-Age=0/.test(String(bye.headers['set-cookie'])), say(bye))
  const fill = []
  clock += 61_000
  for (let i = 0; i <= T.PHONES_MAX; i++) { const o = door.offer(); fill.push((await ask(at, 'POST', '/api/pair', { body: { code: o.code } })).status) }
  ok('one-phone.pair.8 there is room for only so many, each with a name of its own', fill.slice(0, -1).every((s) => s === 200) && fill.at(-1) === 409 && new Set(book.phones().map((p) => p.name)).size === T.PHONES_MAX, say([fill, book.phones().map((p) => p.name)]))

  const held = tls.connect({ host: '127.0.0.1', port, servername: HOST, ca: c.authority })
  await new Promise((r) => held.once('secureConnect', r))
  held.on('error', () => {})
  const gone = new Promise((r) => held.once('close', () => r(true)))
  door.offer()
  await door.close()
  ok('one-phone.close.1 closing hangs up on whoever is there, stops listening, and forgets the code', await Promise.race([gone, new Promise((r) => setTimeout(() => r(false), 1000))]) && (await ask(at, 'GET', '/')).error === 'ECONNREFUSED' && door.offered() === null && !door.isOpen(), '')
  await door.open({ ...place, range: { base: '10.0.0.0', prefix: 8 } })
  const outside = await ask(at, 'GET', '/')
  ok('one-phone.door.5 an address from outside the network gets no answer', outside.status === 0, say(outside))
  await door.close()

  /* ---- the file ------------------------------------------------------------ */
  const good2 = JSON.parse(readFileSync(file, 'utf8'))
  const p0 = good2.phones[0]
  const bads = [{ v: 2 }, { on: 'yes' }, { port: 70000 }, { port: 1.5 }, { phones: null }, { phones: [{ ...p0, key: 'x' }] }, { phones: Array(9).fill(p0) }, { network: { id: 1 } }, { cert: { host: HOST } }].map((o) => T.parsePhoneBook({ ...good2, ...o }))
  ok('one-phone.file.1 one odd field and nothing in the file is believed', T.parsePhoneBook(good2) !== null && bads.every((b) => b === null) && T.parsePhoneBook(null) === null, say(bads.map((b) => b === null)))
  writeFileSync(file, '{bad')
  const broken = T.createPhoneBook({ file, now: () => clock })
  const seen = broken.read()
  broken.change({ on: true })
  ok('one-phone.file.2 a damaged file lets nobody in, says so, and is kept when a new one is written', seen.on === false && seen.phones.length === 0 && typeof seen.problem === 'string' && readFileSync(`${file}.bak`, 'utf8') === '{bad' && broken.read().problem === undefined, say(seen))
  const tight = join(dir, 'nowhere', 'phones.json')
  const b3 = T.createPhoneBook({ file: tight, now: () => clock })
  const kept = b3.add('iPhone')
  rmSync(join(dir, 'nowhere'), { recursive: true }); writeFileSync(join(dir, 'nowhere'), 'in the way')
  let threw = false
  try { b3.remove(kept.phone.id) } catch { threw = true }
  ok('one-phone.file.3 when a removal cannot be written it says so, and the key is dead all the same', threw && b3.whose(kept.key) === null, String(threw))

  /* ---- when it is open ----------------------------------------------------- */
  const stage = (over = {}) => {
    const s = { allowed: true, nets: [{ id: 'home', label: '192.168.1.x', address: '127.0.0.1', range: { base: '127.0.0.0', prefix: 8 } }], host: HOST, keychain: true, addresses: 'a', asked: 0, unsealed: 0, ...over }
    const f = join(mkdtempSync(join(dir, 'desk-')), 'phones.json')
    const make = () => {
      const bk = T.createPhoneBook({ file: f, now: () => clock })
      const dr = T.createPhoneDoor({ book: bk, now: () => clock, ticks: () => clock, pages, onChanged: () => {} })
      return { bk, dr, desk: T.createPhoneDesk({
        book: bk, door: dr, allowed: () => s.allowed, networks: async () => { s.asked++; await s.block; if (s.throws) throw new Error('no'); return s.nets }, addresses: () => s.addresses, host: async () => s.host,
        seal: async (k) => (s.keychain ? Buffer.from(k).toString('base64') : null), unseal: async (k) => { s.unsealed++; await s.wait; return s.keychain ? Buffer.from(k, 'base64').toString() : null },
        give: () => true, now: () => clock, onChanged: () => {}
      }) }
    }
    return { s, f, make, ...make() }
  }
  const A = stage()
  await A.desk.look('sure')
  ok('one-phone.desk.1 until a person turns it on nothing listens, nothing is looked at and nothing is written', !A.dr.isOpen() && A.s.asked === 0 && !existsSync(A.f) && say(A.desk.view()) === say(T.PHONE_OFF), say(A.desk.view()))
  ok('one-phone.desk.2 a code needs an open door', (await A.desk.act({ act: 'pair' })).ok === false, '')
  const on = await A.desk.act({ act: 'turn-on' })
  ok('one-phone.desk.3 turned on, it is open on this network, with the address and the fingerprint to compare', on.ok && on.view.open && on.view.network === '192.168.1.x' && on.view.address === `https://${HOST}:${A.bk.read().port}/` && /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(on.view.certificate.fingerprint) && A.bk.read().port >= 49152, say(on))
  const code = (await A.desk.act({ act: 'pair' })).view.pairing
  ok('one-phone.desk.4 the code is in the part of the link a browser keeps to itself', code.link.startsWith(`${on.view.address}#pair=`) && !say(on).includes('PRIVATE') && !readFileSync(A.f, 'utf8').includes('PRIVATE'), say(code))
  A.s.nets = [{ ...A.s.nets[0], id: 'cafe' }]
  await A.desk.look('sure')
  const away = A.desk.view()
  ok('one-phone.desk.5 on another network it shuts, says why, and drops the code; it is still what the person asked for', !away.open && away.on && /not the network/.test(away.problem) && away.pairing === undefined, say(away))
  A.s.nets = [{ ...A.s.nets[0], id: 'home' }]
  A.s.addresses = 'b'
  await A.desk.look()
  ok('one-phone.desk.6 back home it opens again by itself, on the same port', A.desk.view().open && A.desk.view().address === on.view.address, say(A.desk.view()))
  const looked = A.s.asked
  await A.desk.look()
  ok('one-phone.desk.7 while no address changes, looking runs no program', A.s.asked === looked, `${A.s.asked} ${looked}`)
  A.s.host = 'renamed.local'
  await A.desk.look('sure')
  const renamed = A.desk.view()
  A.s.host = HOST
  A.s.keychain = false
  await A.desk.look('sure')
  const locked = A.desk.view(), before8 = A.s.unsealed
  for (let i = 0; i < 5; i++) await A.desk.look('sure')
  const nagged = A.s.unsealed - before8
  A.s.keychain = true
  await A.desk.look('woke')
  ok('one-phone.desk.8 a Mac with a new name, or a locked keychain, says so and does not open', !renamed.open && /no longer called/.test(renamed.problem) && !locked.open && /keychain/.test(locked.problem) && A.desk.view().open, say([renamed, locked]))
  ok('one-phone.desk.16 a keychain that refused is not asked again and again', nagged === 0, String(nagged))
  await A.desk.stop()
  const B = A.make()
  const beforeLook = B.dr.isOpen()
  await B.desk.look('sure')
  ok('one-phone.desk.9 the app started again on the same network opens it again, for what was turned on stays on', !beforeLook && B.desk.view().open, say(B.desk.view()))
  A.s.allowed = false
  await B.desk.look()
  ok('one-phone.desk.10 with One zoom off it shuts, tells nothing and does nothing', !B.dr.isOpen() && say(B.desk.view()) === say(T.PHONE_OFF) && (await B.desk.act({ act: 'turn-on' })).ok === false, say(B.desk.view()))
  A.s.allowed = true
  await B.desk.look('sure')
  const race = await Promise.all([B.desk.look('sure'), B.desk.act({ act: 'turn-off' }), B.desk.look('sure')])
  await B.desk.look('sure')
  ok('one-phone.desk.11 turned off while the network is changing, it stays off', race[1].ok && !B.dr.isOpen() && B.desk.view().on === false, say(B.desk.view()))
  B.bk.add('iPhone')
  const before = B.bk.read().cert.authority
  await B.desk.act({ act: 'turn-on' })
  await B.desk.act({ act: 'start-over' })
  ok('one-phone.desk.12 starting over makes a new certificate and lets no old phone in', B.bk.read().cert.authority !== before && B.bk.phones().length === 0 && B.desk.view().open, say(B.desk.view()))
  await B.desk.stop()
  const C = stage({ keychain: false })
  const refused = await C.desk.act({ act: 'turn-on' })
  ok('one-phone.desk.13 without a keychain there is no certificate, so it does not turn on', !refused.ok && !C.dr.isOpen() && C.bk.read().cert === null, say(refused))
  const D = stage()
  await D.desk.act({ act: 'turn-on' })
  await D.desk.stop()
  const squat = net.createServer().listen(D.bk.read().port, '127.0.0.1')
  await new Promise((r) => squat.once('listening', r))
  const D2 = D.make()
  await D2.desk.look('sure')
  ok('one-phone.desk.14 a port somebody else has is said, not worked around', !D2.dr.isOpen() && /another program is using port/.test(D2.desk.view().problem), say(D2.desk.view()))
  squat.close()
  const E = stage()
  await E.desk.act({ act: 'turn-on' })
  rmSync(resolve(E.f, '..'), { recursive: true }); writeFileSync(resolve(E.f, '..'), 'in the way')
  const off = await E.desk.act({ act: 'turn-off' })
  await E.desk.look('sure')
  ok('one-phone.desk.15 turned off with a full disk it is off now, and says it could not be written', !off.ok && !E.dr.isOpen() && E.desk.view().on === false, say(off))

  /* ---- who can reach it ----------------------------------------------------- */
  const acts = [null, 1, {}, { act: 'x' }, { act: 'remove' }, { act: 'certificate', how: 'mail' }, { act: 'constructor' }].map(T.readPhoneAct)
  const F = stage()
  await F.desk.act({ act: 'turn-on' })
  await F.desk.act({ act: 'pair' })
  const nets = F.s.nets
  F.s.nets = []
  await F.desk.look('sure')
  const once = F.desk.view()
  await F.desk.look()
  const still = F.desk.view()
  ok('one-phone.desk.17 one look that could not name the network keeps the door and the code; the next one, seconds later, shuts it and says that', once.open && once.pairing !== undefined && !still.open && /cannot tell which network/.test(still.problem), say([once, still]))
  const quiet = F.s.asked
  for (let i = 0; i < 5; i++) await F.desk.look()
  ok('one-phone.desk.18 while it is shut and no address changes, a glance runs no program', F.s.asked === quiet, String(F.s.asked - quiet))
  F.s.nets = nets
  let opened = 0, answer
  const open = F.dr.open
  F.dr.open = (p) => { opened++; return open(p) }
  F.s.wait = new Promise((r) => { answer = r })
  const asking = F.desk.look('sure')
  await new Promise((r) => setTimeout(r, 20))
  const lined = F.s.asked
  const more = [F.desk.look('sure'), F.desk.look('sure')], offNow = F.desk.act({ act: 'turn-off' })
  answer()
  await Promise.all([asking, ...more, offNow])
  ok('one-phone.desk.19 turned off while the keychain is still asking, it never opens, and no looks pile up behind it', F.s.asked === lined && opened === 0 && !F.dr.isOpen() && F.desk.view().on === false, String(F.s.asked - lined))
  F.s.wait = undefined
  await F.desk.act({ act: 'turn-on' })
  const oldPort = F.bk.read().port
  await F.desk.act({ act: 'start-over' })
  ok('one-phone.desk.20 starting over takes another port too', F.desk.view().open && F.bk.read().port !== oldPort, say([oldPort, F.bk.read().port]))
  clock += 801 * 86_400_000
  await F.desk.look('sure')
  ok('one-phone.desk.21 an open door shuts when its certificate runs out', !F.dr.isOpen() && /run out/.test(F.desk.view().problem), say(F.desk.view()))

  const G = stage()
  await G.desk.act({ act: 'turn-on' })
  await G.desk.act({ act: 'pair' })
  const kid = G.bk.add('iPhone')
  let free
  const real2 = G.s.nets
  G.s.block = new Promise((r) => { free = r })
  const stuck = G.desk.look('sure')
  await new Promise((r) => setTimeout(r, 10))
  await G.desk.act({ act: 'remove', id: kid.phone.id })
  const gone2 = G.bk.whose(kid.key) === null
  void G.desk.act({ act: 'stop-pairing' })
  const hidden = G.dr.offered() === null
  free()
  await stuck
  G.s.block = undefined
  ok('one-phone.desk.22 removing a phone and hiding the code wait for nothing', gone2 && hidden, say([gone2, hidden]))
  G.s.throws = true
  await G.desk.look('sure'); await G.desk.look('sure')
  const threw2 = G.desk.view()
  G.s.throws = false
  await G.desk.look('sure')
  ok('one-phone.desk.23 a program that fails outright shuts the door like one that says nothing', !threw2.open && G.desk.view().open, say(threw2))
  G.s.host = null
  await G.desk.look('sure')
  const unnamed = G.desk.view().open
  await G.desk.look('sure')
  ok('one-phone.desk.24 one look that could not say what the Mac is called keeps it open, two do not, and the Mac is not said to be renamed', unnamed && !G.desk.view().open && !/no longer/.test(G.desk.view().problem), say(G.desk.view()))
  G.s.host = HOST
  await G.desk.look('sure')
  let ring
  await G.desk.act({ act: 'turn-off' })
  G.s.wait = new Promise((r) => { ring = r })
  const reallyOpen = G.dr.open
  let opens = 0
  G.dr.open = (...a) => { opens++; return reallyOpen(...a) }
  const askingNow = G.desk.act({ act: 'turn-on' })
  await new Promise((r) => setTimeout(r, 20))
  G.s.allowed = false
  ring()
  await askingNow
  ok('one-phone.desk.30 One zoom turned off while the keychain was asking opens nothing, not even for a moment', !G.dr.isOpen() && opens === 0, String(opens))
  G.dr.open = reallyOpen
  G.s.wait = undefined
  G.s.allowed = true
  await G.desk.act({ act: 'turn-on' })
  G.s.allowed = false
  G.desk.view()
  await new Promise((r) => setTimeout(r, 20))
  ok('one-phone.desk.25 with One zoom off, "off" is said only of a door that is shut', !G.dr.isOpen(), '')
  G.bk.add('iPad')
  await G.desk.act({ act: 'start-over' })
  ok('one-phone.desk.28 with One zoom off, a press that is refused changes nothing', G.bk.phones().length === 1, say(G.bk.phones()))
  G.bk.removeAll()
  G.s.allowed = true
  await G.desk.look()
  ok('one-phone.desk.29 One zoom off and on again between two looks opens it at the next one', G.dr.isOpen(), say(G.desk.view()))
  G.bk.change({ cert: { ...G.bk.read().cert, cert: 'nonsense' } })
  const mended = await G.desk.act({ act: 'turn-on' })
  ok('one-phone.desk.26 a damaged certificate no phone relies on is replaced', mended.ok && mended.view.open, say(mended))
  G.s.nets = real2
  await G.desk.stop()
  await G.desk.look('woke')
  ok('one-phone.desk.27 once it has stopped, waking up opens nothing', !G.dr.isOpen(), '')

  ok('one-phone.act.1 what is not on the list is not an act', acts.every((a) => a === null) && say(T.readPhoneAct({ act: 'remove', id: 'a', more: 1 })) === '{"act":"remove","id":"a"}', say(acts))
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const walk = (d) => require('node:fs').readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${d}/${e.name}`] : []))
  const users = walk('src').filter((f) => /PHONE_ACT|canvas\.phone\b|phones\.act|createPhoneDesk/.test(strip(readFileSync(join(ROOT, f), 'utf8'))))
  const may = (f) => ['src/shared/ipc-contract.ts', 'src/preload/index.ts', 'src/main/ipc.ts', 'src/main/phone-view.ts', 'src/main/phone-wiring.ts'].includes(f) || f.startsWith('src/renderer/one/phone/')
  ok('one-phone.act.2 only the window\'s own page can open the door, pair or remove: no tc verb, node, setting or file', users.length >= 5 && users.every(may), say(users))
  ok('one-phone.act.3 the version that runs on a server never opens it', /allowed: \(\) => process\.versions\.electron !== undefined && oneZoomOpen\(/.test(strip(readFileSync(join(ROOT, 'src/main/phone-wiring.ts'), 'utf8'))), '')
}

main().catch((e) => ok('one-phone.run the suite ran to its end', false, String(e?.stack ?? e))).finally(() => {
  rmSync(dir, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
