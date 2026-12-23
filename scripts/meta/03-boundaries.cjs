/* verify:meta, part: credentials, sealing and preview readers.
   Loaded by scripts/verify-meta.cjs; run it with npm run verify:meta. */
'use strict'
const { join } = require('node:path')

module.exports = ({ read, stripComments, ok }) => {
// 20. RULE 1, AS SOURCE TEXT: there is no credential:get channel, and no
// credential channel of ANY name returns a cipher. Neither half has a
// runtime symptom when broken — the app keeps working exactly as before,
// just with a plaintext-returning channel nobody exercises yet, which is why
// this can only be pinned as prose-shaped code rather than as behaviour.
//
// The channel half is an ALLOWLIST, not two literal spellings. An earlier cut
// of this check tested for the string `credential:get` and the identifier
// `CREDENTIAL_GET` alone, which pins the SPELLING rather than the RULE —
// "no channel returns plaintext" — and a sibling added under any other name
// (`CREDENTIAL_REVEAL`, `CREDENTIAL_PEEK`, ...) sailed through unnoticed.
// Every `CREDENTIAL_*` key is parsed out of the `IPC` object (comment-
// stripped first, for the reason `stripComments` exists at all) and the set
// is asserted EXACTLY equal to the four channels this milestone actually
// grants: list, set, delete, verify. A fifth key of ANY name fails this,
// and so does one of the four going missing.
//
// The cipher half is scanned across BOTH `ipc.ts`, where a handler could
// return one directly, AND `credential-schema.ts`, where `CredentialMeta` —
// the shape `CREDENTIAL_LIST` actually returns — is declared; a plaintext or
// cipher field added to the type would never show up in ipc.ts at all, since
// the handler just returns `list()` and never repeats the field names.
{
  const contract = stripComments(read('src/shared/ipc-contract.ts') ?? '')
  const objMatch = contract.match(/export const IPC = \{([\s\S]*?)\n\} as const/)
  const body = objMatch ? objMatch[1] : ''
  const keys = [...body.matchAll(/\bCREDENTIAL_[A-Z_]+\b/g)].map((m) => m[0])
  const ALLOWED = ['CREDENTIAL_LIST', 'CREDENTIAL_SET', 'CREDENTIAL_DELETE', 'CREDENTIAL_VERIFY']
  const unexpected = keys.filter((k) => !ALLOWED.includes(k))
  const missing = ALLOWED.filter((k) => !keys.includes(k))
  const allowlisted = objMatch !== null && unexpected.length === 0 && missing.length === 0

  const ipc = stripComments(read('src/main/ipc.ts') ?? '')
  const schema = stripComments(read('src/shared/credential-schema.ts') ?? '')
  const noCipher = !/cipher/i.test(ipc) && !/cipher/i.test(schema)

  ok('20 the CREDENTIAL_* channel set is exactly {list,set,delete,verify}, and no cipher field exists',
    allowlisted && noCipher,
    `parsed=${objMatch !== null} unexpected=${JSON.stringify(unexpected)} missing=${JSON.stringify(missing)} noCipher=${noCipher}`)
}

// 21. RULE 2, AS SOURCE TEXT: a stored credential must never reach a PTY, so
// the three modules that build a process environment must not import the
// credential store, and no IPC handler may call or alias the store's read() —
// the one function that returns plaintext,
// main-internal, and callable only from credential-verify.ts. Prose alone
// has already lost this kind of invariant in this repo once: CLAUDE.md's
// `dispose` call-site count went stale inside the very commit that recorded
// it. All reads are COMMENT-STRIPPED (see `stripComments`'s own comment for
// why the two-pass version of that was itself a false-negative risk here):
// the raw ipc.ts contains the substring `.read(` inside a comment explaining
// that no handler here may call it, which a bare substring test would
// misreport as the violation itself.
//
// The import half matches `credential-(store|verify|crypto)`, not the
// literal `credential-store` alone. `credential-verify.ts` is the ONE module
// allowed to import the store, precisely because it is the one place
// `read()` may legitimately run — so an env-building module reaching the
// store BY WAY OF credential-verify (or credential-crypto, which the store
// itself is built on) is the identical violation wearing an extra hop, and a
// check that only named the store's own filename would miss it entirely.
// The three-file offender list is a HARDCODED SNAPSHOT of "the modules that
// build a process environment" as of this milestone, not a derived fact —
// a fourth one added later (a new module that also touches `env` before a
// spawn) is UNCHECKED by construction until someone adds it here. Writing
// that down is the honest version of a limit that would otherwise be
// discovered the hard way.
//
// The import half also does NOT follow a genuine second hop: it greps each
// offender file's OWN source for the credential-adjacent filenames, so it
// catches shell-env.ts (etc.) importing credential-store.ts directly, or by
// way of credential-verify.ts / credential-crypto.ts — but a future offender
// -> some OTHER, non-credential module -> credential-store chain contains
// none of those three names in the offender file itself and is invisible to
// this regex. This is the same class of honest limit the read half's alias
// check states below, not a claim that the import half is exhaustive.
//
// The read half must catch an ALIAS, not just the literal call spelling
// `credentialStore.read(`. A destructured, renamed binding —
// `const { read: peek } = credentialStore`, then calling `peek(...)` — never
// contains the substring `credentialStore.read(` anywhere, so it is checked
// by SHAPE: any destructuring assignment sourced from `credentialStore`
// (`{ ...props... } = credentialStore`) whose property list names `read`,
// aliased or not, is the same violation as the direct call. This still does
// not follow a SECOND hop of indirection — reassigning `credentialStore` to
// a new identifier and destructuring or calling through THAT is unchecked —
// which is the same class of honest limit as the hardcoded offender list
// above, not a claim of exhaustiveness.
// M87 — readers.1. THE READERS OF A CREDENTIAL'S PLAINTEXT, pinned as a LIST.
//      `read(` on a credential store is the one call that yields a token,
//      and the set of modules that make it is exactly three: the verifier
//      (M14), the broker (M87) — the store's LAST reader — and the account
//      session. (The Jira client was a fourth until M683 removed Jira.) A fourth would be a new place a token can leak from, and it
//      fails the build with its own name rather than joining quietly.
{
  const { readdirSync } = require('node:fs')
  const dir = 'src/main'
  const readers = readdirSync(dir).filter((f) => f.endsWith('.ts'))
    .filter((f) => /\bstore\s*\.\s*read\s*\(|credentialStore\s*\.\s*read\s*\(|deps\.store\.read\s*\(/.test(stripComments(read(`${dir}/${f}`) ?? '')))
    .sort()
  // account-session.ts is the fourth: the Terminal Canvas account's session
  // (supabase:github:<id>) is attached to requests to the account server and
  // returned by no function there — verify:account login.3 pins that.
  const expected = ['account-session.ts', 'broker.ts', 'credential-verify.ts']
  ok('readers.1 exactly three modules read a credential\'s plaintext — credential-verify, the broker and the account session',
    JSON.stringify(readers) === JSON.stringify(expected),
    JSON.stringify(readers))
}

// M805 — sealing.key.2. THE DATA KEY'S REACH, pinned as a LIST, beside the
//      credential readers above: it is the same secret by another road. The
//      unwrapped key lives in data-key.ts's closure; the object that seals
//      with it (the keyring) is built in ONE place, the stores, and handed
//      only to the two sealed stores and the boot step that unlocks it. So:
//      exactly these files import data-key.ts, only the stores name its file
//      or hold a keyring, the Stores record carries no keyring member (no
//      handler can reach it through `stores`), and no handler, export,
//      diagnostics, telemetry or feedback file mentions either.
{
  const { readdirSync, statSync } = require('node:fs')
  const walk = (dir) => readdirSync(dir).flatMap((n) => {
    const p = `${dir}/${n}`
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })
  const files = walk('src')
  const code = (f) => stripComments(read(f) ?? '')
  // Every way a module can be reached: a static import or re-export, a
  // require(), a dynamic import(), with or without `.ts`, by relative path or
  // by any alias.
  const reaches = /(?:from\s*|require\s*\(\s*|import\s*\(\s*)['"][^'"]*\bdata-key(?:\.ts)?['"]/
  const importers = files.filter((f) => reaches.test(code(f))).sort()
  const expected = ['src/main/agent-transcript-log.ts', 'src/main/bootstrap/sealing.ts', 'src/main/bootstrap/stores.ts', 'src/main/credential-crypto.ts', 'src/main/credential-store.ts']
  const namesFile = files.filter((f) => /data-key\.json/.test(code(f))).sort()
  const holdsKeyring = files.filter((f) => f !== 'src/main/data-key.ts' && /\bcreateKeyring\b/.test(code(f))).sort()
  const stores = code('src/main/bootstrap/stores.ts')
  const returned = (stores.match(/\n  return \{([\s\S]*?)\n  \}\n\}/) ?? [])[1] ?? ''
  const iface = (stores.match(/export interface Stores \{([\s\S]*?)\n\}/) ?? [])[1] ?? ''
  const outward = files.filter((f) => /(handler|ipc|export|diagnostics|telemetry|feedback|crash-report|preload|renderer\/)/.test(f))
    // The word "keyring" also means the macOS app in a person-facing hint
    // (renderer copy), so outside main only the module and its factory count.
    .filter((f) => (f.startsWith('src/main/') ? /data-key(?![\w-])|\bkeyring\b|createKeyring/ : /data-key(?![\w-])|createKeyring/).test(code(f)))
  ok('sealing.key.2 the data key\'s reach is a closed list: five files import data-key.ts, only the stores name data-key.json or build a keyring, the Stores record carries no keyring, and no handler, export, diagnostics, telemetry, feedback, preload or renderer file mentions it',
    JSON.stringify(importers) === JSON.stringify(expected) &&
      JSON.stringify(namesFile) === JSON.stringify(['src/main/bootstrap/stores.ts']) &&
      JSON.stringify(holdsKeyring) === JSON.stringify(['src/main/bootstrap/stores.ts']) &&
      // By name AND by type: a member called anything that holds a Keyring
      // or a SealCrypto would hand the sealer to every handler.
      returned !== '' && !/\bkeyring\b/.test(returned) && iface !== '' && !/\bkeyring\s*:|\bKeyring\b|\bSealCrypto\b/.test(iface) &&
      outward.length === 0,
    JSON.stringify({ importers, namesFile, holdsKeyring, returnedFound: returned !== '', ifaceFound: iface !== '', outward }))
}

// M894 — sealing.door.1. "Start over with a new key" mints a key over values
//      sealed under a lost one, so the yes must be the person's, in MAIN's
//      dialog: the renderer's door carries no argument that could stand for
//      it, the one caller of the sealing step's startOver is the door, and the
//      door asks (showMessageBox, Cancel by default) before it calls.
{
  const { readdirSync, statSync } = require('node:fs')
  const walk = (dir) => readdirSync(dir).flatMap((n) => {
    const p = `${dir}/${n}`
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : []
  })
  const code = (f) => stripComments(read(f) ?? '')
  const door = code('src/main/bootstrap/sealing-door.ts')
  const ask = door.indexOf('dialog.showMessageBox')
  const call = door.indexOf('sealing.startOver(')
  const callers = walk('src/main').filter((f) => /\bsealing\.startOver\(|\bstores\.sealing\.startOver\(/.test(code(f))).sort()
  const ipcSrc = code('src/main/ipc.ts')
  const handler = /ipcMain\.handle\(IPC\.SEALING_START_OVER,\s*\(\)\s*=>/.test(ipcSrc)
  const keyringCallers = walk('src').filter((f) => f !== 'src/main/data-key.ts' && f !== 'src/main/bootstrap/sealing.ts' && /\.startOver\(\)/.test(code(f)) && /keyring/i.test(code(f))).sort()
  ok('sealing.door.1 the start-over yes is main\'s: the door asks in its own dialog before it calls, it is the only caller of the sealing step\'s startOver, the IPC handler takes no argument, and only the sealing step asks the keyring',
    ask !== -1 && call !== -1 && ask < call && /startOverDialog\(\)/.test(door) &&
      JSON.stringify(callers) === JSON.stringify(['src/main/bootstrap/sealing-door.ts']) && handler && keyringCallers.length === 0,
    JSON.stringify({ ask, call, callers, handler, keyringCallers }))
}

{
  const offenders = ['src/main/shell-env.ts', 'src/main/pty-manager.ts', 'src/main/session-backend.ts']
    .filter((f) => /credential-(store|verify|crypto)/.test(stripComments(read(f) ?? '')))

  const ipc = stripComments(read('src/main/ipc.ts') ?? '')
  const directCall = /credentialStore\s*\.\s*read\s*\(/.test(ipc)
  const destructures = [...ipc.matchAll(/\{\s*([^{}]*?)\s*\}\s*=\s*credentialStore\b/g)]
  const aliasedRead = destructures.some((m) => /\bread\b/.test(m[1]))
  const readsPlaintext = directCall || aliasedRead

  ok('21 no env-building module directly imports the credential store, and no handler calls or aliases read()',
    offenders.length === 0 && !readsPlaintext,
    offenders.length
      ? offenders.join(',')
      : `directCall=${directCall} aliasedRead=${aliasedRead}`)
}

// M195 (D03) — preview-readers.1. A PREVIEW BINDING IS PROVENANCE, AND THE
//      READER SET IS PINNED AS A LIST — `readers.1`'s shape for a different
//      kind of leak. `PreviewBinding.root` decides ONE thing (does this file
//      change belong to this pane) and explains itself; it is not an authority
//      over the filesystem, and nothing may ask it whether something is
//      allowed. Two claims, each of which fails the build by name:
//      (a) MAIN never sees it. Main owns the Places gate, the spawn resolver,
//          the credential store and every filesystem read, so a binding
//          reaching `src/main` is the shape of the failure this pins: a folder
//          the renderer derived being used to widen what main will do.
//      (b) In the renderer it has a CLOSED consumer list. A new one is a new
//          meaning for the field and must be chosen deliberately rather than
//          joining quietly — which is what let `no-cwd` wear a failed read's
//          costume at six sites one milestone ago.
{
  const { readdirSync } = require('node:fs')
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : (/\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []))
  // The pattern must catch a FIELD ACCESS, not only the type's name: the leak
  // this pins is a folder the renderer derived being handed to something that
  // decides, and `(p as { preview?: { root: string } }).preview?.root` names
  // neither `PreviewBinding` nor the rule. `\.preview\b` is what closes that,
  // and it is why the renderer list below holds the two rendering files too.
  const names = (root) => walk(root)
    .filter((f) => /\.preview\b|\bPreviewBinding\b|previewReloadDecision|pathInsidePreview|normalisePreviewPath|previewSourceLine/.test(stripComments(read(f) ?? '')))
    .map((f) => f.slice(root.length + 1))
    .sort()
  const inMain = names('src/main')
  // ONE main file may name it, and only to REWRITE it: a snapshot restore
  // re-mints every panel id, so every reference to a panel id must follow or
  // the restored canvas holds a preview pointing at a panel id that no longer
  // exists (or, in the merged view, at the original workspace's panel). It
  // reads the field to rename it and never to decide anything.
  const expectedMain = ['layout-snapshots.ts']
  const inShared = names('src/shared')
  const inRenderer = names('src/renderer')
  // shared: the rule itself, the RECORD that declares the field (M278 split the
  // schema's shapes out of its readers), and the parser that reads one off disk.
  // The barrel is not here and must not be: it re-exports and decides nothing.
  const expectedShared = ['layout-schema/panels.ts', 'layout-schema/types.ts', 'preview.ts']
  // renderer: the record and its two copy sites, the two doors that WRITE one,
  // the rule's caller, and the two surfaces that RENDER one.
  const expectedRenderer = [
    'browser/BrowserNode.tsx',
    'browser/usePreviewReload.ts',
    // canvas/Canvas.tsx is gone from this list on purpose: by M503 every door
    // above had left it for its hook, and the component names no binding.
    // Was `canvas/usePaletteActions.ts` until that hook was split by domain.
    // The SAME two consumers, at their new paths and no others: the spawn
    // sheet's lineup seat, which mints a pane already bound to the lineup's
    // folder, and the deps interface that declares the door it calls to do it.
    'canvas/palette-actions/presets.ts',
    'canvas/palette-actions/types.ts',
    // M502. markPreviewRead (the one `reviewed` writer for a preview) left
    // Canvas.tsx with the creation verbs; the same door at its new path.
    'canvas/useCreationVerbs.ts',
    // M503. openBrowserPanel (the door that mints a browser pane with its
    // binding) left Canvas.tsx with the object verbs; same door, new path.
    'canvas/useObjectVerbs.ts',
    // M501. The preview verbs (bind, open, capture) left Canvas.tsx for their
    // own hook: the same door that writes a binding, at its new path.
    'canvas/usePreviewVerbs.ts',
    'panels/layout-adapt.ts',
    'panels/panels.ts',
    'shell/inspector-fields.ts'
  ]
  ok('preview-readers.1 a preview binding reaches ONE file in src/main — the snapshot restore, which re-mints panel ids and rewrites it, never a gate, a spawn resolver or a filesystem read — and elsewhere its consumers are a closed list: the rule and the parser in shared, the record, the two doors that write one and the rule\'s caller in the renderer. It is provenance, and a new consumer is a new meaning that must be chosen by name',
    JSON.stringify(inMain) === JSON.stringify(expectedMain) && JSON.stringify(inShared) === JSON.stringify(expectedShared) && JSON.stringify(inRenderer) === JSON.stringify(expectedRenderer),
    JSON.stringify({ inMain, inShared, inRenderer }))
}
}
