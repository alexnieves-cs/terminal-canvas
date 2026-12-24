import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hostname, networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { ShareMenu, app, powerMonitor, shell } from 'electron'
import { IPC_EVENTS } from '../shared/ipc-contract'
import type { PhoneAct, PhoneResult, PhoneView } from '../shared/phone-door'
import { PHONE_MAY } from '../shared/phone-page'
import { liveContents, type MainState } from './bootstrap/context'
import { oneZoomOpen } from './bootstrap/one-window'
import type { Stores } from './bootstrap/stores'
import { createSafeStorageWrapper } from './credential-crypto'
import { createPhoneBook } from './phone-book'
import { authorityFile } from './phone-cert'
import { createPhoneDoor, type DoorPage } from './phone-door'
import { readPhonePages } from './phone-pages'
import { createPhoneVerbs } from './phone-verbs'
import { addressesOf, localHostOf, networksOf, type NetworkDeps } from './phone-network'
import { createPhoneDesk } from './phone-view'

/**
 * M1310. The phone's door over the real Mac: its network, its keychain, its
 * share menu. Built after ready, on the winning side of the instance lock.
 *
 * The door's own key is wrapped by the keychain directly and not by the data
 * key: `verify:meta sealing.key.2` keeps that one's reach a closed list.
 */
export interface PhoneHandlers {
  view(): PhoneView
  act(act: PhoneAct): Promise<PhoneResult>
  stop(): Promise<void>
}

/** How often it looks whether an address changed, and every how many looks it asks which network this is. */
const LOOK_MS = 5000
const SURE_EVERY = 6

export function createPhoneWiring(state: MainState, stores: Stores): PhoneHandlers {
  const userData = app.getPath('userData')
  const network: NetworkDeps = {
    platform: process.platform,
    interfaces: networkInterfaces,
    run: (file, args) => new Promise((done) => { execFile(file, args, { timeout: 4000, maxBuffer: 64 * 1024 }, (error, stdout) => done(error === null ? stdout : '')) }),
    readFile: (path) => { try { return readFileSync(path, 'utf8') } catch { return '' } }
  }
  const keychain = createSafeStorageWrapper()
  const changed = (): void => liveContents(state)?.send(IPC_EVENTS.PHONE_CHANGED)
  const book = createPhoneBook({ file: join(userData, 'phones.json'), now: Date.now })
  let read: ReturnType<typeof readPhonePages> | undefined
  const page = (): ReturnType<typeof readPhonePages> => (read ??= readPhonePages(join(__dirname, 'phone')))
  const pages = (): ReadonlyMap<string, DoorPage> => page().files
  const { layoutStore } = stores
  const verbs = createPhoneVerbs({
    decide: () => state.decide?.for('the phone', PHONE_MAY) ?? null,
    workspace: () => layoutStore.current().workspaces.find((w) => w.id === layoutStore.activeWorkspaceId()),
    host: () => book.read().cert?.host ?? '', page: () => page().id, now: Date.now
  })
  const desk = createPhoneDesk({
    book,
    door: createPhoneDoor({ book, now: Date.now, ticks: () => performance.now(), pages, verbs, onChanged: changed }),
    // Main also runs under plain Node on a server (`src/host`), where whoever has the page is far away: no second door there. Electron run as Node is not the app either, and has `versions.electron` all the same.
    allowed: () => process.type === 'browser' && oneZoomOpen(stores.layoutStore),
    networks: () => networksOf(network),
    addresses: () => addressesOf(network),
    host: () => localHostOf(network, hostname()),
    async seal(key) { try { return await keychain.available() ? (await keychain.wrap(key)).toString('base64') : null } catch { return null } },
    async unseal(sealed) { try { return await keychain.unwrap(Buffer.from(sealed, 'base64')) } catch { return null } },
    give(authority, how) {
      try {
        const dir = join(userData, 'phone')
        const file = join(dir, 'Terminal Canvas.cer')
        mkdirSync(dir, { recursive: true })
        writeFileSync(file, authorityFile(authority))
        const window = state.window
        if (how === 'share' && process.platform === 'darwin' && window !== null && !window.isDestroyed()) new ShareMenu({ filePaths: [file] }).popup({ window })
        else shell.showItemInFolder(file)
        return true
      } catch { return false }
    },
    now: Date.now,
    onChanged: changed
  })

  let looks = 0
  const look = (how: 'glance' | 'sure' | 'woke'): void => { desk.look(how).catch(() => { /* the next look tries again */ }) }
  look('sure')
  const timer = setInterval(() => look(++looks % SURE_EVERY === 0 ? 'sure' : 'glance'), LOOK_MS)
  timer.unref()
  // A Mac that slept may have woken up somewhere else, at the same address.
  const woke = (): void => look('woke')
  powerMonitor.on('resume', woke)
  return { view: () => desk.view(), act: (a) => desk.act(a), stop: () => { clearInterval(timer); powerMonitor.off('resume', woke); return desk.stop() } }
}
