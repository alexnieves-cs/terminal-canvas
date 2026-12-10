/* Verifies the packaging configuration as a VALUE, not as a file.
   Run with: npm run verify:package

   Plain node, no esbuild entry, no electron, no build. build/builder-config.cjs
   is import-free plain CJS precisely so this suite can require it directly —
   the cheapest tier in the repo.

   Every check here guards a failure that is SILENT until late: an app that
   launches, renders its canvas, shows its first panel, and dies at the first
   pty:create because a .node binary cannot be required out of an asar. */
const { buildConfig } = require('../build/builder-config.cjs')

const { ok, results } = require('./lib/checks.cjs').createChecks()

const config = buildConfig()

// 1. THE ONE THAT MATTERS MOST. node-pty is a native module; a .node binary
// cannot be required out of an asar archive. Without this the app launches
// normally and dies at the first pty:create — the latest, quietest failure
// this milestone can produce.
{
  const patterns = config.asarUnpack ?? []
  ok('1 node-pty is unpacked from the asar',
    patterns.some((p) => p.includes('node-pty')), JSON.stringify(patterns))
}

// 2. ...and it must still match if npm hoists node-pty to a nested depth. A
// pattern anchored at the root ('node_modules/node-pty/**') silently stops
// matching the day a transitive dependency pulls its own copy, and the symptom
// is check 1's failure arriving months later with no code change to blame.
{
  const patterns = config.asarUnpack ?? []
  const nodePty = patterns.filter((p) => p.includes('node-pty'))
  ok('2 the unpack pattern is depth-independent',
    nodePty.length > 0 && nodePty.every((p) => p.startsWith('**/')),
    JSON.stringify(nodePty))
}

// 3. asarUnpack is meaningless with asar off, and asar off is a different
// (much slower to start, far larger) app. Assert the pairing, not just the key.
{
  ok('3 asar is on, which is what makes asarUnpack mean anything',
    config.asar === true, String(config.asar))
}

// 4. The built renderer and main are what ship. `out/` is produced by
// electron-vite build; forgetting it produces an app with no code in it.
{
  const files = config.files ?? []
  ok('4 the build output is included', files.some((f) => f.startsWith('out/')),
    JSON.stringify(files))
}

// 5. Source, the verify suites, and the docs are not the product. This is size
// and hygiene rather than correctness — but scripts/ contains suites that
// kill-server, and shipping them inside the app is not a thing to do by
// accident.
{
  const files = config.files ?? []
  const excluded = ['src', 'scripts', 'docs', 'out/verify']
  const missing = excluded.filter((d) => !files.some((f) => f === `!${d}/**`))
  ok('5 src, scripts, docs and out/verify are excluded', missing.length === 0,
    `missing=${JSON.stringify(missing)} files=${JSON.stringify(files)}`)
}

// 6. Identity. productName is NOT cosmetic: app.getPath('userData') derives
// from it, so this string is what separates the packaged app's layout.json,
// presets, prompts and tmux-exits dir from the dev build's.
{
  ok('6 the app identity is exact',
    config.appId === 'com.alexnieves.terminal-canvas' &&
      config.productName === 'Terminal Canvas',
    `${config.appId} / ${config.productName}`)
}

// 7. release/ is already gitignored. Defaulting to dist/ would work and would
// also start committing build output the day someone's ignore file differs.
{
  ok('7 output goes to release/', config.directories?.output === 'release',
    JSON.stringify(config.directories))
}

// 8. THE ABSENT-vs-NULL CHECK. Omitted, electron-builder may DISCOVER a signing
// identity in whichever keychain the build runs against, producing a
// differently-signed app on a different machine. Explicit null is what makes
// the build hermetic — so this asserts the KEY IS PRESENT, not merely that the
// value is falsy. Same distinction parsePresets draws between ABSENT and
// MALFORMED, and for the same reason: they are different facts.
{
  const mac = config.mac ?? {}
  ok('8 signing is explicitly disabled, not merely unmentioned',
    Object.prototype.hasOwnProperty.call(mac, 'identity') && mac.identity === null,
    `present=${Object.prototype.hasOwnProperty.call(mac, 'identity')} value=${String(mac.identity)}`)
}

// 9. Both artifacts, one architecture PER BUILD (M631: the Intel DMG is a
// second run of this config with TC_MAC_ARCH=x64, see arch.*). `dir` is the plain .app verify:packaged
// launches; dmg is the one worth keeping.
{
  const targets = config.mac?.target ?? []
  const names = targets.map((t) => (typeof t === 'string' ? t : t.target))
  const arches = targets.flatMap((t) => (typeof t === 'string' ? [] : t.arch ?? []))
  ok('9 dir and dmg are built, for arm64',
    names.includes('dir') && names.includes('dmg') &&
      arches.length > 0 && arches.every((a) => a === 'arm64'),
    JSON.stringify(targets))
}

// 10. The arch is a parameter rather than a constant, so widening to universal
// later is a call site rather than an edit to a shipped default.
{
  const targets = buildConfig({ arch: 'universal' }).mac.target
  const arches = targets.flatMap((t) => t.arch ?? [])
  ok('10 the architecture is a parameter',
    arches.length > 0 && arches.every((a) => a === 'universal'), JSON.stringify(arches))
}

console.log('\n' + '='.repeat(60))
// protocol.1 (M54). The URL scheme is DECLARED in the bundle's Info.plist
// through this config; without it `open-url` never fires for the packaged
// app, and the door exists only in the dev build — a feature that works on
// the author's machine and nowhere else.
{
  const protocols = [].concat(config.protocols ?? [])
  const declared = protocols.some((p) => Array.isArray(p.schemes) && p.schemes.includes('terminal-canvas'))
  ok('protocol.1 the terminal-canvas URL scheme is declared', declared, JSON.stringify(protocols))
}

// cli.1 (M54). The tc CLI runs as NODE over the app binary, outside the
// app's own process — and a file inside app.asar is not readable there. It
// must be unpacked, or the launcher main writes points at a path that does
// not exist on disk and `tc` dies with ENOENT on every machine but the dev one.
{
  const unpack = [].concat(config.asarUnpack ?? [])
  ok('cli.1 the tc CLI is unpacked from the asar', unpack.some((p) => /tc\.js$/.test(p)), JSON.stringify(unpack))
  // M886. tc.js requires the bundler's shared chunks beside itself, so they
  // must be unpacked with it, or a packaged `tc` dies on MODULE_NOT_FOUND.
  ok('cli.2 the shared chunks tc.js requires are unpacked with it', unpack.includes('**/out/main/chunks/**'), JSON.stringify(unpack))
}

// icon.1 (M60). The config names an icon, and the file is on disk: an
// `icon` that names a missing file makes electron-builder fall back to the
// stock Electron icon with a warning nobody reads, and the shipped app then
// wears the framework's face.
{
  // Required HERE, not at the top: this suite is import-free by design (see
  // builder-config.cjs), and node:fs/node:path are the one exception a file
  // check needs.
  const { existsSync } = require('node:fs')
  const { join } = require('node:path')
  const icon = config.mac?.icon
  const onDisk = typeof icon === 'string' && existsSync(join(__dirname, '..', icon))
  ok('icon.1 the mac icon is named and exists', typeof icon === 'string' && /\.icns$/.test(icon) && onDisk, JSON.stringify({ icon, onDisk }))
}

// arch.* (M631). The Intel build is the same config with one word changed,
// asked for through TC_MAC_ARCH at the entry point and nowhere else.
{
  const { MAC_DIR } = require('../build/builder-config.cjs')
  const entry = require.resolve('../electron-builder.config.cjs')
  const load = (arch) => {
    const before = process.env.TC_MAC_ARCH
    if (arch === undefined) delete process.env.TC_MAC_ARCH; else process.env.TC_MAC_ARCH = arch
    delete require.cache[entry]
    try { return require(entry) } finally {
      if (before === undefined) delete process.env.TC_MAC_ARCH; else process.env.TC_MAC_ARCH = before
      delete require.cache[entry]
    }
  }
  const archesOf = (c) => c.mac.target.flatMap((t) => t.arch ?? [])

  ok('arch.1 the entry point builds arm64 unless TC_MAC_ARCH says otherwise',
    archesOf(load(undefined)).every((a) => a === 'arm64') && archesOf(load('x64')).every((a) => a === 'x64'),
    JSON.stringify({ unset: archesOf(load(undefined)), x64: archesOf(load('x64')) }))

  // A typo must be red, never an arm64 app in an Intel-named DMG.
  let refused = false
  try { load('x86') } catch { refused = true }
  ok('arch.2 an unknown architecture is refused, not defaulted', refused)

  // Everything but the arch is the same app.
  const strip = (c) => JSON.stringify({ ...c, mac: { ...c.mac, target: null } })
  ok('arch.3 the Intel build differs from arm64 in its targets only',
    strip(load('x64')) === strip(load(undefined)))

  // verify:packaged and release.yml find the bundle through this table.
  ok('arch.4 every architecture names its bundle directory',
    MAC_DIR.arm64 === 'mac-arm64' && MAC_DIR.x64 === 'mac' && typeof MAC_DIR.universal === 'string',
    JSON.stringify(MAC_DIR))
}

// cask.* (M631, M706). The Homebrew cask points at the VERSIONED DMG names the
// build legs make and the publish job uploads, pinned to one version with a
// hash per chip (a `:latest` cask is skipped by plain `brew upgrade`). Rename
// one side alone and `brew install` 404s on the next release, with no suite to
// say so; drop the bump step and the tap silently stays on the old release.
{
  const { readFileSync } = require('node:fs')
  const { join } = require('node:path')
  const root = join(__dirname, '..')
  const cask = readFileSync(join(root, 'Casks', 'terminal-canvas.rb'), 'utf8')
  const workflow = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8')
  const repo = require('../package.json').repository.url.replace(/^git\+/, '').replace(/\.git$/, '')

  ok('cask.1 the cask downloads the versioned names the release job uploads, and is pinned',
    cask.includes(`${repo}/releases/download/v#{version}/Terminal-Canvas-#{version}-#{arch}.dmg`) &&
      /arch arm: "arm64", intel: "x64"/.test(cask) &&
      /^  version "\d+\.\d+\.\d+"$/m.test(cask) && !cask.includes(':latest') && !cask.includes(':no_check') &&
      workflow.includes('/Terminal-Canvas-$version-$ARCH.dmg"') && workflow.includes('gh release create "$TAG" dist/*.dmg'))

  ok('cask.2 the cask installs the app the config names',
    cask.includes(`app "${config.productName}.app"`) && cask.includes(config.appId))

  {
    const { bump } = require('./cask-bump.cjs')
    const sums = 'a'.repeat(64) + '  Terminal-Canvas-9.8.7-arm64.dmg\n' + 'b'.repeat(64) + '  Terminal-Canvas-9.8.7-x64.dmg\n'
    let out = ''; let refused = false
    try { out = bump(cask, '9.8.7', sums) } catch { /* reported below */ }
    try { bump(cask, '9.8.7', sums.split('\n')[0]) } catch { refused = true }
    ok('cask.3 cask-bump rewrites the version and both hashes, refuses a sums file missing a chip, and release.yml runs it and pushes to main',
      out.includes('version "9.8.7"') && out.includes(`arm:   "${'a'.repeat(64)}"`) && out.includes(`intel: "${'b'.repeat(64)}"`) &&
        out.replace(/version "[^"]*"/, '').replace(/"[0-9a-f]{64}"/g, '') === cask.replace(/version "[^"]*"/, '').replace(/"[0-9a-f]{64}"/g, '') &&
        refused && /node scripts\/cask-bump\.cjs "\$\{TAG#v\}" dist\/SHA256SUMS\.txt/.test(workflow) && /git push origin HEAD:main/.test(workflow))
  }

  // cask.4 (M880). `brew uninstall --zap` is the uninstall guide's step 3 in
  // one command, so the cask's zap list and the guide's table must name the
  // same paths, every one under the config's productName or appId (a rename
  // of either would otherwise leave the zap trashing folders that no longer
  // exist). And it has to survive a release: cask-bump runs on every publish,
  // and a bump that dropped the stanza would ship a cask that zaps nothing.
  {
    const { bump } = require('./cask-bump.cjs')
    const sums = 'c'.repeat(64) + '  Terminal-Canvas-9.8.7-arm64.dmg\n' + 'd'.repeat(64) + '  Terminal-Canvas-9.8.7-x64.dmg\n'
    const zapOf = (text) => {
      const m = /^  zap trash: \[\n((?:    "[^"]+",\n)+)  \]$/m.exec(text)
      return m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : []
    }
    const zap = zapOf(cask)
    let bumped = []
    try { bumped = zapOf(bump(cask, '9.8.7', sums)) } catch { /* reported below */ }
    const guide = readFileSync(join(root, 'docs', 'guide', 'uninstall.md'), 'utf8')
    const owned = (p) => p === `~/Library/Application Support/${config.productName}` || p.includes(config.appId)
    const inGuide = (p) => guide.includes('`' + p + '`') || guide.includes(p.replace(/ /g, '\\ '))
    ok('cask.4 the zap stanza names only the app\'s own paths, matches the uninstall guide, and survives cask-bump',
      zap.length >= 3 && zap.every(owned) && zap.every(inGuide) &&
        zap.includes(`~/Library/Application Support/${config.productName}`) &&
        JSON.stringify(bumped) === JSON.stringify(zap) &&
        guide.includes('brew uninstall --zap --cask terminal-canvas'),
      JSON.stringify({ zap, bumped, missingFromGuide: zap.filter((p) => !inGuide(p)) }))
  }
}

// install.* (M881) and attest.1 (M882). The release is installed before it is
// published, and its DMGs carry build provenance. Both are things release.yml
// does only on a tag, so the first sign of their loss would be a release that
// shipped without them. Read as text: the order and the needs edge are the
// rule, and a YAML parser here would be a dependency for two lookups.
{
  const { readFileSync } = require('node:fs')
  const { join } = require('node:path')
  const root = join(__dirname, '..')
  const wf = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8')
  const job = (name) => { const m = new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z][a-z-]*:\\n|(?![\\s\\S]))`, 'm').exec(wf); return m ? m[1] : '' }
  const check = job('install-check')
  const publish = job('publish')
  const smoke = readFileSync(join(root, 'scripts', 'install-smoke.cjs'), 'utf8')
  ok('install.1 publish needs install-check, which mounts each DMG on a fresh runner of its chip, launches the copy, then brew-installs, launches and zaps it',
    /^    needs: \[build, install-check\]$/m.test(publish) && /^    needs: build$/m.test(check) &&
      check.includes('runner: macos-latest') && check.includes('runner: macos-15-intel') &&
      check.includes('hdiutil attach') && check.includes('ditto ') &&
      (check.match(/node scripts\/install-smoke\.cjs/g) || []).length === 2 &&
      check.includes('node scripts/cask-bump.cjs') && check.includes('brew install --cask') &&
      check.includes('brew uninstall --zap --cask') && !check.includes('continue-on-error'))
  ok('install.2 the smoke waits for packaged=true, the app\'s own tc launcher answering, and a quit',
    smoke.includes('[startup\\] packaged=true') && smoke.includes("'ping'") && smoke.includes("'SIGTERM'") && smoke.includes('process.exit(failed.length === 0 ? 0 : 1)'))
  const attestAt = publish.indexOf('actions/attest-build-provenance@')
  const guide = readFileSync(join(root, 'docs', 'guide', 'install.md'), 'utf8')
  ok('attest.1 publish attests both DMGs before the release exists, with its own id-token and attestations permissions, and the install page says how to verify',
    attestAt > 0 && attestAt < publish.indexOf('gh release create') && publish.includes('subject-path: dist/Terminal-Canvas-*.dmg') &&
      /^      id-token: write$/m.test(publish) && /^      attestations: write$/m.test(publish) && /^      contents: write$/m.test(publish) &&
      guide.includes('gh attestation verify') && guide.includes('--repo alexnieves-cs/terminal-canvas'))
}

// sign.* (M630). Signing and notarization are a MODE, off by default. The
// unsigned path is check 8's; these pin the signed one, which only the release
// job runs and only when the Apple secrets exist, so a regression here would
// otherwise surface as a failed notarization on release day or, worse, a
// notarized app whose terminals cannot open.
{
  const { existsSync, readFileSync } = require('node:fs')
  const { join } = require('node:path')
  const signed = buildConfig({ sign: true })
  const mac = signed.mac ?? {}

  // Default is unsigned: a caller that passes nothing gets check 8's build.
  ok('sign.1 signing is off unless asked for',
    buildConfig({}).mac.identity === null && buildConfig({ sign: false }).mac.identity === null &&
      !buildConfig().mac.hardenedRuntime && !buildConfig().mac.notarize,
    JSON.stringify(buildConfig().mac))

  // Signed: the identity key is ABSENT (CSC_LINK supplies the certificate),
  // never null, which would silently produce an unsigned app that then fails
  // notarization with "not signed".
  ok('sign.2 a signed build has no null identity and runs hardened and notarized',
    !Object.prototype.hasOwnProperty.call(mac, 'identity') &&
      mac.hardenedRuntime === true && mac.notarize === true,
    JSON.stringify({ identity: mac.identity, hardenedRuntime: mac.hardenedRuntime, notarize: mac.notarize }))

  // The entitlements file exists and carries the keys whose absence fails
  // silently: V8 cannot JIT, node-pty cannot load.
  const file = mac.entitlements
  const path = typeof file === 'string' ? join(__dirname, '..', file) : ''
  const text = path && existsSync(path) ? readFileSync(path, 'utf8') : ''
  const need = [
    'com.apple.security.cs.allow-jit',
    'com.apple.security.cs.allow-unsigned-executable-memory',
    'com.apple.security.cs.disable-library-validation',
    'com.apple.security.automation.apple-events'
  ]
  const missing = need.filter((k) => !text.includes(`<key>${k}</key>`))
  ok('sign.3 the entitlements file exists and is inherited by helpers',
    text !== '' && missing.length === 0 && mac.entitlementsInherit === file,
    JSON.stringify({ file, inherit: mac.entitlementsInherit, missing }))

  // Apple Events without a usage string are refused outright under the
  // hardened runtime, whatever the entitlement says.
  ok('sign.4 the usage strings ride along with the entitlements',
    typeof mac.extendInfo?.NSAppleEventsUsageDescription === 'string',
    JSON.stringify(mac.extendInfo))

  // Everything else is the same app: signing changes HOW it is sealed, not
  // what is in it (asarUnpack, files, appId, targets).
  const base = buildConfig()
  ok('sign.5 signing changes nothing but the mac signing keys',
    JSON.stringify(signed.asarUnpack) === JSON.stringify(base.asarUnpack) &&
      JSON.stringify(signed.files) === JSON.stringify(base.files) &&
      signed.appId === base.appId &&
      JSON.stringify(mac.target) === JSON.stringify(base.mac.target),
    '')
}

// kits.1 (after M704). The built-in kits ship inside the app, five of the six:
// main lists kits by reading <appPath>/out/web/studio/kits, so a package
// without that folder has no Airspace on its Command page and no starter
// kits at all, and says nothing. Crash test breaks on purpose for
// verify:app-kits:electron and stays out. `npm run build` does not build
// the Studio, so the package script must, or the glob matches nothing.
{
  const files = config.files ?? []
  const pkg = require('../package.json')
  const pack = String(pkg.scripts.package || '')
  const kitsIn = files.includes('out/web/studio/kits/**')
  const crashOut = files.includes('!out/web/studio/kits/crash-test/**')
  const studioRest = files.some((f) => /^out\/web\/(\*\*|studio\/\*\*)/.test(f))
  const builds = /npm run build:studio/.test(pack) && pack.indexOf('build:studio') < pack.indexOf('electron-builder')
  ok('kits.1 the built-in kits ship without Crash test or the rest of the Studio, and the package script builds them first',
    kitsIn && crashOut && !studioRest && builds,
    JSON.stringify({ kitsIn, crashOut, studioRest, builds, pack }))
}

const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
process.exit(failed.length ? 1 : 0)
