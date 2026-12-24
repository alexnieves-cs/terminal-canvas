import { randomInt, X509Certificate } from 'node:crypto'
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
  /** `labs.oneZoom`, read at use. Off: nothing listens and nothing is looked at. */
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
  /** Look again. `sure` runs the programs that name the network even if no address changed: after a sleep, and now and then. */
  look(sure?: boolean): Promise<void>
  stop(): Promise<void>
}

const NO_NETWORK = 'This Mac is not on a network this works on. It needs Wi-Fi or a cable, with a router, and a private address.'

export function createPhoneDesk(deps: PhoneViewDeps): PhoneDesk {
  const { book, door } = deps
  let problem: string | undefined
  /** Where it is open now, to notice when that stops being right. */
  let at: { address: string; id: string; host: string } | null = null
  let lastAddresses = ''
  /** Turned off by hand this run. The file is what the next launch reads; this holds even if it could not be written. */
  let held = false
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work)
    last = next.catch(() => undefined)
    return next
  }

  const view = (): PhoneView => {
    if (!deps.allowed()) return PHONE_OFF
    const s = book.read()
    const open = door.isOpen()
    const code = door.offered()
    const why = s.problem ?? (s.on && !held && !open ? problem : undefined)
    let certificate: PhoneView['certificate']
    if (s.cert !== null) try { certificate = { host: s.cert.host, fingerprint: fingerprintOf(s.cert.authority), expiresAt: certEnds(s.cert) } } catch { /* said when it opens */ }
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
    if (at === undefined) { at = Date.parse(new X509Certificate(c.cert).validTo); ends.set(c.cert, at) }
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
    const here = (await deps.networks()).find((n) => n.id === s.network!.id)
    if (here === undefined) return shut(`Closed: this is not the network you turned it on for (${s.network.label}). It opens again there, or turn it on again here.`)
    const host = await deps.host()
    if (host !== s.cert.host) return shut(`Closed: this Mac is no longer called ${s.cert.host}, which is the name your phone trusts. Give it that name back, or start over.`)
    if (door.isOpen() && at?.address === here.address && at.id === here.id && at.host === host) return
    const key = await deps.unseal(s.cert.sealedKey)
    if (key === null) return shut('Closed: the keychain did not give back the key for the certificate. Unlock it, or start over.')
    const cert = readPhoneCert({ authority: s.cert.authority, cert: s.cert.cert, key })
    if (cert === null || cert.host !== s.cert.host) return shut('Closed: the saved certificate is damaged. Start over to make a new one.')
    if (cert.expiresAt <= deps.now()) return shut('Closed: the certificate has run out. Start over to make a new one.')
    try { await door.open({ address: here.address, port: s.port, host, range: here.range, cert: s.cert.cert, key }) } catch (e) {
      const busy = (e as NodeJS.ErrnoException).code === 'EADDRINUSE'
      return shut(busy ? `Closed: another program is using port ${s.port} on this Mac.` : 'Closed: this Mac did not let it listen on the network.')
    }
    at = { address: here.address, id: here.id, host }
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

  /** Null when it was done, or a sentence saying why not. */
  const doIt = async (a: PhoneAct): Promise<string | null> => {
    const s = book.read()
    switch (a.act) {
      case 'turn-on': {
        const all = await deps.networks()
        const here = all.find((n) => n.id === s.network?.id) ?? all[0]
        if (here === undefined) return NO_NETWORK
        held = false
        // With no phone paired nobody relies on the old one, so one that no longer fits is simply replaced.
        const stale = s.cert !== null && s.phones.length === 0 && (s.cert.host !== await deps.host() || certEnds(s.cert) <= deps.now())
        const cert = s.cert === null || stale ? await makeCert() : s.cert
        if (typeof cert === 'string') return cert
        // Above every port a service is given, and the same from now on.
        book.change({ on: true, network: { id: here.id, label: here.label }, cert, port: s.port || randomInt(49152, 65536) })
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
        if (book.phones().length >= PHONES_MAX) return `${PHONES_MAX} phones are paired already. Remove one first.`
        door.offer()
        return null
      }
      case 'stop-pairing': { door.withdraw(); return null }
      case 'remove': {
        try { return book.remove(a.id) ? null : 'That phone was already removed.' } catch { return 'It is shut out now, but that could not be written down, so it would be let in after a restart. Free some space on the disk, then turn this off and on.' }
      }
      case 'start-over': {
        await door.close()
        at = null
        book.removeAll()
        const cert = await makeCert()
        if (typeof cert === 'string') { book.change({ on: false, cert: null }); return cert }
        book.change({ cert })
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
    act: (a) => inTurn(async () => {
      if (!deps.allowed()) return { ok: false, reason: 'This is part of the new window, which is off.', view: view() }
      let reason: string | null
      try { reason = await doIt(a) } catch { reason = 'That could not be saved. Check the disk, then try again.' }
      deps.onChanged()
      return reason === null ? { ok: true, view: view() } : { ok: false, reason, view: view() }
    }),
    async look(sure = false) {
      const s = book.read()
      const wanted = deps.allowed() && s.on && !held
      if (!wanted && !door.isOpen()) return
      const addresses = wanted ? deps.addresses() : ''
      if (!sure && wanted && addresses === lastAddresses && door.isOpen()) return
      lastAddresses = addresses
      await inTurn(async () => {
        const before = JSON.stringify([door.isOpen(), problem])
        await settle()
        if (JSON.stringify([door.isOpen(), problem]) !== before) deps.onChanged()
      })
    },
    stop: () => inTurn(async () => { at = null; await door.close() })
  }
}
