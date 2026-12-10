/* M893. THE KEYCHAIN MOVE, ON A REAL KEYCHAIN.

   M805 moved credentials and transcript lines from Electron's sync
   safeStorage seal to a data key the keychain wraps. Every check of it runs on
   a stand-in for the keychain. The one fact none of them can show is that
   Electron 45's decryptStringAsync opens what Electron 43's sync encryptString
   wrote ON THE SAME MAC KEYCHAIN ITEM. This answers it on a Mac runner's real
   login keychain (.github/workflows/keychain-upgrade.yml), in three steps over
   ONE data folder:

     1  the OLD tree (a 6.5 checkout, its own Electron 43) writes a credential
        and two sealed transcript lines through its own store modules and its
        own keychain adapter (scripts/keychain-upgrade/write-old.ts);
     2  THIS tree's built app, launched the way `npm start` does with no
        mock-keychain switch (scripts/lib/real-app.cjs adds one only for a
        foreign HOME), boots over that folder and moves them; its `[sealing]`
        line is read;
     3  THIS tree's modules open what step 2 left (read-new.ts), and a second
        launch of the app must move nothing and change no byte.

   Usage: node scripts/keychain-upgrade.cjs --old <path to the old checkout>
   The old checkout needs `npm ci` and its Electron binary; this one needs
   `npm run build`. Exits non-zero on any failed check. Plain node. */
'use strict'
const { execFileSync, spawnSync } = require('node:child_process')
const { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { createHash, randomBytes } = require('node:crypto')
const { launchApp, scratchUserData, killTmux, waitUntil } = require('./lib/real-app.cjs')

const ROOT = resolve(__dirname, '..')
const argOld = process.argv.indexOf('--old')
const OLD = argOld > 0 ? resolve(process.argv[argOld + 1]) : ''
if (OLD === '' || !existsSync(join(OLD, 'package.json'))) {
  console.error('usage: node scripts/keychain-upgrade.cjs --old <old checkout>')
  process.exit(2)
}

let failed = 0
const ok = (id, pass, detail) => {
  if (!pass) failed++
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id}${detail === undefined ? '' : ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`)
}

/* One entry, bundled by the tree it belongs to (that tree's esbuild, its
   sources) and run in that tree's Electron. */
function runEntry(tree, entry, env, tag) {
  const esbuild = require(join(tree, 'node_modules', 'esbuild'))
  const outfile = join(tree, 'out', `keychain-upgrade-${tag}.cjs`)
  esbuild.buildSync({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['electron'], outfile, absWorkingDir: tree, logLevel: 'error',
    // The tsconfig paths the stores import through; esbuild does not read them.
    alias: { '@shared': join(tree, 'src', 'shared'), '@renderer': join(tree, 'src', 'renderer') } })
  const electron = require(join(tree, 'node_modules', 'electron'))
  const childEnv = { ...process.env, ...env }
  delete childEnv.ELECTRON_RUN_AS_NODE
  // SIGKILL: an Electron waiting on a keychain prompt does not stop for SIGTERM,
  // and spawnSync waits for the exit, which hung a run for 40 minutes.
  const r = spawnSync(electron, [outfile], { env: childEnv, encoding: 'utf8', timeout: 120000, killSignal: 'SIGKILL' })
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`
  const line = out.split('\n').find((l) => l.startsWith(`KU_${tag.toUpperCase()} `))
  if (line === undefined) {
    console.log(out.slice(-3000))
    return { error: `no KU_${tag.toUpperCase()} line (exit ${r.status}, signal ${r.signal})` }
  }
  return JSON.parse(line.slice(tag.length + 4))
}

/* What a person's data folder holds, as one digest per file. */
function digest(dir) {
  const files = []
  const walk = (d) => {
    for (const name of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, name.name)
      if (name.isDirectory()) walk(p)
      else if (name.name === 'credentials.json' || name.name === 'data-key.json' || p.includes('agent-transcripts')) files.push([p.slice(dir.length), createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16)])
    }
  }
  walk(dir)
  return files.sort((a, b) => a[0].localeCompare(b[0]))
}

/* Every keychain item whose service ends in "Safe Storage", attributes only
   (`security` prints no secret without -g). */
function safeStorageItems() {
  try {
    const dump = execFileSync('security', ['dump-keychain'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    return dump.split('keychain: ').filter((b) => /Safe Storage/.test(b)).map((b) => {
      const svce = /"svce"<blob>="([^"]*)"/.exec(b)?.[1]
      const acct = /"acct"<blob>="([^"]*)"/.exec(b)?.[1]
      return { svce, acct }
    })
  } catch (error) {
    return [{ error: String(error).slice(0, 200) }]
  }
}

async function launchOnce(userData, socket, label) {
  const app = launchApp({ userData, socket })
  const sealed = await app.waitForOutput(/\[sealing\] keyring \w+;[^\n]*/, 180000)
  const line = (/\[sealing\] keyring \w+;[^\n]*/.exec(app.out()) || [''])[0]
  const warnings = app.out().split('\n').filter((l) => /\[sealing\]|\[credentials\]/.test(l) && l !== line)
  await app.quit()
  killTmux(socket)
  console.log(`[${label}] ${line || '(no [sealing] line)'}`)
  for (const w of warnings) console.log(`[${label}] ${w}`)
  if (!sealed) console.log(app.out().slice(-3000))
  return { line, warnings }
}

;(async () => {
  const data = scratchUserData('ku')
  const socket = `tc-ku-${process.pid}`
  const token = `ghp_ku${randomBytes(12).toString('hex')}`
  const text = `keychain-upgrade line ${randomBytes(4).toString('hex')}`
  const env = { KU_DATA: data, KU_TOKEN: token, KU_TEXT: text }
  console.log(`[ku] data folder ${data}`)
  console.log(`[ku] old tree ${OLD} at ${execFileSync('git', ['-C', OLD, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()}, this tree at ${execFileSync('git', ['-C', ROOT, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()}`)

  // 1. The old release writes.
  mkdirSync(join(OLD, 'scripts'), { recursive: true })
  copyFileSync(join(__dirname, 'keychain-upgrade', 'write-old.ts'), join(OLD, 'scripts', 'keychain-upgrade-write.ts'))
  const w = runEntry(OLD, join(OLD, 'scripts', 'keychain-upgrade-write.ts'), env, 'write')
  console.log(`[write] ${JSON.stringify(w)}`)
  console.log(`[keychain] after write ${JSON.stringify(safeStorageItems())}`)
  ok('ku.write.1 the old release seals a credential and two transcript lines with its own sync keychain call, and reads them back',
    w.available === true && w.set === true && w.credentialReadsBack === true &&
      Array.isArray(w.transcriptReadsBack) && w.transcriptReadsBack[0] === text && Array.isArray(w.transcriptPrefixes) && w.transcriptPrefixes.length === 2 && w.transcriptPrefixes.every((p) => p === 'enc1:'),
    { electron: w.electron, available: w.available, set: w.set, prefixes: w.transcriptPrefixes, error: w.error })
  if (failed > 0) { console.log('the old release could not write; nothing after this can mean anything'); process.exit(1) }
  const before = digest(data)

  // 2. The new build boots over it.
  const first = await launchOnce(data, socket, 'launch 1')
  ok('ku.move.1 the new build\'s first launch unlocks a NEW key and moves the one credential and both lines, keeping none',
    /keyring created; credentials moved 1, kept 0; transcripts moved 2 lines in 1 files, kept 0, deferred 0/.test(first.line),
    first.line || 'no [sealing] line within 180 s')
  if (!first.line) {
    console.log(`[keychain] while waiting ${JSON.stringify(safeStorageItems())}`)
    console.log('the new build never heard back from the keychain; the steps after this read the same keychain and would only wait again')
    process.exit(1)
  }

  // 3. What it left opens to the same values.
  const r = runEntry(ROOT, join(__dirname, 'keychain-upgrade', 'read-new.ts'), env, 'read')
  console.log(`[read] ${JSON.stringify({ ...r })}`)
  console.log(`[keychain] after move ${JSON.stringify(safeStorageItems())}`)
  ok('ku.read.1 the moved credential opens to the token the old release stored, and both lines read back in order with none unreadable',
    r.keyring === 'unlocked' && r.credentialMatches === true && Array.isArray(r.transcript) && r.transcript[0] === text && r.transcript[1] === `${text} (2)` && r.unreadable === 0,
    { electron: r.electron, keyring: r.keyring, credentialMatches: r.credentialMatches, lines: Array.isArray(r.transcript) ? r.transcript.length : null, unreadable: r.unreadable, error: r.error })
  ok('ku.read.2 on disk now: a wrapped key file, the credential under enc2, and every transcript line enc2 (no enc1 left)',
    r.keyFile === true && r.credentialEnc2 === true && Array.isArray(r.transcriptPrefixes) && r.transcriptPrefixes.length === 2 && r.transcriptPrefixes.every((p) => p === 'enc2:'),
    { keyFile: r.keyFile, credentialEnc2: r.credentialEnc2, prefixes: r.transcriptPrefixes })
  const moved = digest(data)
  ok('ku.read.3 the move changed the files step 1 wrote (a move that changed nothing would make the checks above vacuous)', JSON.stringify(before) !== JSON.stringify(moved), { before: before.length, after: moved.length })

  // 4. A second launch moves nothing and changes no byte.
  const second = await launchOnce(data, socket, 'launch 2')
  const after = digest(data)
  ok('ku.again.1 a second launch unlocks the same key, moves nothing and leaves every sealed file byte for byte as it was',
    /keyring unlocked; credentials moved 0, kept 0; transcripts moved 0 lines in 0 files, kept 0, deferred 0/.test(second.line) && JSON.stringify(after) === JSON.stringify(moved),
    { line: second.line, same: JSON.stringify(after) === JSON.stringify(moved) })

  // 5. M894: the key file goes missing (a restore that skipped it). The app
  //    must refuse, keep every sealed byte, and SHOW the person the way out.
  //    The button is not pressed: it opens main's native confirm, which this
  //    harness cannot answer (verify:credentials sealing.over.* drive that path).
  rmSync(join(data, 'data-key.json'))
  const lost = digest(data)
  const app = launchApp({ userData: data, socket })
  await app.waitForOutput(/\[sealing\] keyring \w+;[^\n]*/, 180000)
  const lostLine = (/\[sealing\] keyring \w+;[^\n]*/.exec(app.out()) || [''])[0]
  console.log(`[launch 3] ${lostLine || '(no [sealing] line)'}`)
  let seen = null
  try {
    await app.attach(60000)
    await waitUntil(async () => (seen = await app.js(`(() => { const n = document.querySelector('[data-sealing-notice="missing"]'); return n ? { text: n.textContent, button: !!n.querySelector('[data-sealing-start-over]') } : null })()`)) !== null, 60000, 200)
  } catch (error) {
    console.log(`[launch 3] attach failed: ${String(error).slice(0, 300)}`)
  }
  await app.quit()
  killTmux(socket)
  ok('ku.missing.1 with the key file gone, the launch refuses (keyring missing), moves nothing and changes no sealed byte',
    /keyring missing; credentials moved 0, kept 0; transcripts moved 0 lines in 0 files, kept 0, deferred 0/.test(lostLine) && JSON.stringify(digest(data)) === JSON.stringify(lost),
    lostLine || 'no [sealing] line within 180 s')
  ok('ku.missing.2 the window shows the locked-sign-ins notice with its start-over button',
    seen !== null && seen.button === true && /restore/i.test(seen.text), seen)

  console.log(failed === 0 ? 'keychain-upgrade: every check passed' : `keychain-upgrade: ${failed} check(s) failed`)
  process.exit(failed === 0 ? 0 : 1)
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
