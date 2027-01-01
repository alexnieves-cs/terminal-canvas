import { randomInt, X509Certificate } from 'node:crypto'
import { createServer } from 'node:net'
import { PHONE_OFF, PHONES_MAX, type PhoneAct, type PhoneResult, type PhoneView } from '../shared/phone-door'
import type { PhoneBook, SavedCert } from './phone-book'
import { fingerprintOf, issuePhoneCert, readPhoneCert } from './phone-cert'
import type { PhoneDoor } from './phone-door'
import type { Network } from './phone-network'

/**
 * M1310. Whether the door is open, and why not. It opens when the person has turned it
 * on, One zoom is on, the Mac is on the network it was turned on for, and the
 * Mac still has the name the certificate is for. Whenever one of those stops
 * being so it shuts, and it opens again by itself when they are all true.
 *
 * Everything that opens or shuts runs one after another (`inTurn`), because a
 * network change that arrives while a person is turning it off must not leave it open.
 */
export interface PhoneViewDeps {
  book: PhoneBook
  door: PhoneDoor
  /** Is this the app, and not its server? Read at use. No: nothing listens and nothing is looked at. */
  allowed: () => boolean
  networks: () => Promise<Network[]>
  /** Cheap, and different when an address has changed. */
  addresses: () => string
  host: () => Promise<string | null>
  /** The keychain. `seal` answers null when it cannot. */
  seal: (key: string) => Promise<string | null>
  unseal: (sealed: string) => Promise<string | null>
  /** Hands the certificate file to the share menu or shows it. False when it could not. */
  give: (authority: string, how: 'share' | 'show') => boolean
  now: () => number
  onChanged: () => void
}

export interface PhoneDesk {
  view(): PhoneView
  act(act: PhoneAct): Promise<PhoneResult>
  /**
   * Look again. `glance`: only if an address changed. `sure`: run the programs that name the network
   * anyway. `woke`: that, and ask the keychain again if it had refused.
   */
  look(how?: 'glance' | 'sure' | 'woke'): Promise<void>
  stop(): Promise<void>
}

/** How many looks in a row may fail to name the network, at an address that did not change, before the door shuts. One slow program is not a new network. */
const UNSURE_MAX = 2
const NO_NETWORK = 'This Mac is not on a network this works on. It needs Wi-Fi or a cable, with a router, and a private address.'

const RUN_OUT = 'Closed: the certificate has run out. Start over to make a new one.'

/** M1407. These are also the ports the system hands to every outgoing connection, so one picked blind is sometimes taken.
    Asked on the address the door will use: on a Mac, listening on all of them works while another program has the port on one. */
const isFree = (port: number, address?: string): Promise<boolean> => new Promise((done) => {
  const probe = createServer()
  probe.once('error', () => done(false))
  probe.listen({ port, host: address }, () => probe.close(() => done(true)))
})

export function createPhoneDesk(deps: PhoneViewDeps): PhoneDesk {
  const { book, door } = deps
  let problem: string | undefined
  /** Where it is open now, to notice when that stops being right. */
  let at: { address: string; id: string; host: string; addresses: string } | null = null
  let lastAddresses = ''
  /** Turned off by hand this run. The file is what the next launch reads; this holds even if it could not be written. */
  let held = false
  /** Looks in a row that could not say which network this is. */
  let unsure = 0
  /** The sealed key the keychain would not open. Asking again every few seconds could put its question up every few seconds. */
  let refused: string | null = null
  let looking = false
  /** The app is quitting. A Mac that wakes up in the middle of that opens nothing. */
  let stopped = false
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work)
    last = next.catch(() => undefined)
    return next
  }

  const view = (): PhoneView => {
    if (!deps.allowed()) {
      // Said to be off, so off, before the next look comes round.
      if (door.isOpen()) void door.close()
      return PHONE_OFF
    }
    const s = book.read()
    const open = door.isOpen()
    const code = door.offered()
    const why = s.problem ?? (s.on && !held && !open ? problem : undefined)
    let certificate: PhoneView['certificate']
    if (s.cert !== null && certEnds(s.cert) > 0) try { certificate = { host: s.cert.host, fingerprint: fingerprintOf(s.cert.authority), expiresAt: certEnds(s.cert) } } catch { /* said when it opens */ }
    const address = s.cert === null ? undefined : `https://${s.cert.host}:${s.port}/`
    return {
      on: s.on && !held, open, phones: book.phones(),
      ...(why === undefined ? {} : { problem: why }),
      ...(s.network === null ? {} : { network: s.network.label }),
      ...(address === undefined ? {} : { address }),
      ...(certificate === undefined ? {} : { certificate }),
      ...(open && code !== null && address !== undefined ? { pairing: { link: `${address}#pair=${code.code}`, expiresAt: code.expiresAt } } : {})
    }
  }
  const ends = new Map<string, number>()
  const certEnds = (c: SavedCert): number => {
    // The key is sealed, so only the date is read here; `readPhoneCert` checks the whole thing when the door opens.
    let at = ends.get(c.cert)
    if (at === undefined) {
      // One that cannot be read ended long ago: it is replaced, or said to be damaged when it is opened with.
      try { at = Date.parse(new X509Certificate(c.cert).validTo) } catch { at = 0 }
      ends.set(c.cert, at)
    }
    return at
  }

  const shut = async (why: string): Promise<void> => {
    problem = why
    at = null
    if (door.isOpen()) await door.close()
  }

  /** Opens, moves or shuts the door, so that it is what it should be now. */
  const settle = async (): Promise<void> => {
    const s = book.read()
    if (!deps.allowed() || held || !s.on || s.network === null || s.cert === null) { at = null; await door.close(); return }
    if (door.isOpen() && certEnds(s.cert) <= deps.now()) return shut(RUN_OUT)
    // A program that failed says nothing about where this is, however it failed.
    const all = await deps.networks().catch(() => [])
    const here = all.find((n) => n.id === s.network!.id)
    const host = here === undefined ? null : await deps.host().catch(() => null)
    if (here === undefined || host === null) {
      // Nobody could name the network at the address it is open on, or the Mac. That is a slow program or a quiet router, until it goes on.
      if (at !== null && door.isOpen() && deps.addresses() === at.addresses && !all.some((n) => n.address === at!.address && n.id !== at!.id) && ++unsure < UNSURE_MAX) return
      unsure = 0
      if (here !== undefined) return shut('Closed: this Mac cannot tell what it is called on the network. It opens again by itself when it can.')
      return shut(all.length === 0
        ? `Closed: this Mac cannot tell which network it is on. It opens again by itself on the one you turned it on for (${s.network.label}).`
        : `Closed: this is not the network you turned it on for (${s.network.label}). It opens again there, or turn it on again here.`)
    }
    unsure = 0
    if (host !== s.cert.host) return shut(`Closed: this Mac is no longer called ${s.cert.host}, which is the name your phone trusts. Give it that name back, or start over.`)
    if (door.isOpen() && at?.address === here.address && at.id === here.id && at.host === host) return
    const key = refused === s.cert.sealedKey ? null : await deps.unseal(s.cert.sealedKey)
    if (key === null) { refused = s.cert.sealedKey; return shut('Closed: the keychain did not give back the key for the certificate. Unlock it, then turn this off and on. If that does not help, start over.') }
    const cert = readPhoneCert({ authority: s.cert.authority, cert: s.cert.cert, key })
    if (cert === null || cert.host !== s.cert.host) return shut('Closed: the saved certificate is damaged. Start over to make a new one.')
    if (cert.expiresAt <= deps.now()) return shut(RUN_OUT)
    // Turned off while the keychain was asking.
    if (held || stopped || !deps.allowed()) return
    try { await door.open({ address: here.address, port: s.port, host, range: here.range, cert: s.cert.cert, key }) } catch (e) {
      const busy = (e as NodeJS.ErrnoException).code === 'EADDRINUSE'
      return shut(busy ? `Closed: another program is using port ${s.port} on this Mac. Quit it. Starting over uses another port, but then every phone has to be set up again.` : 'Closed: this Mac did not let it listen on the network.')
    }
    at = { address: here.address, id: here.id, host, addresses: deps.addresses() }
    problem = undefined
  }

  const makeCert = async (): Promise<SavedCert | string> => {
    const host = await deps.host()
    if (host === null) return 'This Mac has no name a phone can find. Give it one in System Settings, General, Sharing, Local hostname.'
    const made = issuePhoneCert(host, deps.now())
    const sealedKey = await deps.seal(made.key)
    if (sealedKey === null) return 'The keychain could not be used, and the certificate\'s key is never kept without it.'
    return { host, authority: made.authority, cert: made.cert, sealedKey }
  }

  /** Above every port a service is given, and the same until the person starts over. */
  const newPort = async (address?: string): Promise<number> => {
    for (let i = 0; i < 20; i++) {
      const port = randomInt(49152, 65536)
      if (await isFree(port, address)) return port
    }
    return randomInt(49152, 65536)
  }

  const doRemove = (id: string): string | null => {
    try { return book.remove(id) ? null : 'That phone was already removed.' } catch { return 'It is shut out now, but that could not be written down, so it would be let in after a restart. Free some space on the disk, then turn this off and on.' }
  }
  const answer = (reason: string | null): PhoneResult => {
    deps.onChanged()
    return reason === null ? { ok: true, view: view() } : { ok: false, reason, view: view() }
  }

  /** Null when it was done, or a sentence saying why not. */
  const doIt = async (a: PhoneAct): Promise<string | null> => {
    const s = book.read()
    switch (a.act) {
      case 'turn-on': {
        const all = await deps.networks()
        const here = all.find((n) => n.id === s.network?.id) ?? all[0]
        if (here === undefined) return NO_NETWORK
        held = false
        refused = null
        // With no phone paired nobody relies on the old one, so one that no longer fits is simply replaced.
        const stale = s.cert !== null && s.phones.length === 0 && (s.cert.host !== await deps.host() || certEnds(s.cert) <= deps.now())
        const cert = s.cert === null || stale ? await makeCert() : s.cert
        if (typeof cert === 'string') return cert
        book.change({ on: true, network: { id: here.id, label: here.label }, cert, port: s.port || await newPort(here.address) })
        await settle()
        return door.isOpen() ? null : problem ?? 'It could not be opened.'
      }
      case 'turn-off': {
        // Shut first: if the file cannot be written, the door is still shut.
        held = true
        await door.close()
        at = null
        try { book.change({ on: false }) } catch { return 'It is off now, but that could not be written down, so it would be on again after a restart.' }
        return null
      }
      case 'pair': {
        if (!door.isOpen()) return problem ?? 'Turn it on first.'
        if (book.phones().length >= PHONES_MAX) return `${PHONES_MAX} phones are paired already. Remove one first, even if it is the one you are pairing again.`
        door.offer()
        return null
      }
      case 'stop-pairing': { door.withdraw(); return null }
      case 'remove': return doRemove(a.id)
      case 'start-over': {
        await door.close()
        at = null
        refused = null
        try { book.removeAll() } catch { return 'Every phone is shut out now, but that could not be written down, so they would be let in after a restart. Free some space on the disk, then start over again.' }
        const cert = await makeCert()
        if (typeof cert === 'string') { book.change({ on: false, cert: null }); return cert }
        const here = (await deps.networks()).find((n) => n.id === s.network?.id)
        book.change({ cert, port: await newPort(here?.address) })
        await settle()
        return null
      }
      case 'certificate': {
        if (s.cert === null) return 'Turn it on first.'
        return deps.give(s.cert.authority, a.how) ? null : 'The certificate file could not be written.'
      }
    }
  }

  return {
    view,
    act: (a) => {
      const no = (): PhoneResult => ({ ok: false, reason: 'A phone is paired with the app on a Mac, and this is its web page.', view: view() })
      if (!deps.allowed()) return Promise.resolve(no())
      // What takes something away is done now, not after whatever is still being waited for.
      if (a.act === 'turn-off') { held = true; void door.close() }
      if (a.act === 'stop-pairing') door.withdraw()
      if (a.act === 'start-over') { void door.close(); try { book.removeAll() } catch { /* said when its turn comes */ } }
      if (a.act === 'remove') return Promise.resolve(answer(doRemove(a.id)))
      return inTurn(async () => {
        if (!deps.allowed()) return no()
        let reason: string | null
        try { reason = await doIt(a) } catch { reason = 'That could not be saved. Check the disk, then try again.' }
        return answer(reason)
      })
    },
    async look(how = 'glance') {
      if (stopped) return
      const s = book.read()
      const wanted = deps.allowed() && s.on && !held
      if (!wanted && !door.isOpen()) { lastAddresses = ''; return }
      const addresses = wanted ? deps.addresses() : ''
      const moved = addresses !== lastAddresses
      // Shut with no reason: One zoom went off and on again between two looks.
      const owed = !door.isOpen() && problem === undefined
      if (wanted && how === 'glance' && !moved && !owed && unsure === 0) return
      // One look at a time: a keychain question left on the screen must not gather a line of them.
      if (looking && how !== 'woke') return
      lastAddresses = addresses
      if (how === 'woke' || moved) refused = null
      looking = true
      await inTurn(async () => {
        const before = JSON.stringify([door.isOpen(), problem])
        await settle()
        if (JSON.stringify([door.isOpen(), problem]) !== before) deps.onChanged()
      }).finally(() => { looking = false })
    },
    stop: () => {
      stopped = true
      void door.close()
      return inTurn(async () => { at = null; await door.close() })
    }
  }
}
