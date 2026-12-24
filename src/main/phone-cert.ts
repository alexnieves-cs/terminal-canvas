import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, sign, X509Certificate, type KeyObject } from 'node:crypto'

/**
 * M1310. A CERTIFICATE THE PHONE CAN BE TOLD TO TRUST, AND NOTHING MORE.
 *
 * A page served over plain HTTP can be rewritten by anybody on the network, so
 * the phone needs a way to know it is talking to this Mac. The person puts one
 * certificate on the phone by hand and says "trust this". That is a lot to ask,
 * and a certificate a phone trusts is a dangerous thing to leave about, so:
 *
 * - **Its key is thrown away.** The authority signs exactly one certificate,
 *   the door's own, inside `issuePhoneCert`, and its private key never leaves that
 *   call. Nobody can sign a second with it, not even this app.
 * - **It is written to vouch for one name.** (Apple's rules hold an authority a
 *   person installed to this; Android's are not checked here, so the thrown-away key is what counts.) The constraint is critical and
 *   names the Mac's own `.local` name; every IP address is excluded, because a
 *   constraint that names only DNS says nothing about addresses.
 * - **It runs out** after `CERT_DAYS`, under the 825 days Apple allows the
 *   certificate a server shows.
 *
 * Node reads certificates and does not write them. The writer here is the small
 * part of DER this one shape needs, checked against Node's own reader, OpenSSL
 * and a real TLS handshake in `verify:one-phone`.
 */
export const CERT_DAYS = 800
const DAY = 86_400_000

export interface PhoneCert {
  /** The name the phone opens: `alexs-mac.local`. */
  host: string
  /** PEM. What the person puts on the phone. Public. */
  authority: string
  /** PEM. What the door shows. Public. */
  cert: string
  /** PEM, PKCS#8. The door's own key: sealed before it is written anywhere. */
  key: string
  expiresAt: number
}

/** A name mDNS answers for: one label, then `.local`. */
export const LOCAL_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/

/* ---- DER ------------------------------------------------------------------ */

const tlv = (tag: number, ...parts: Uint8Array[]): Buffer => {
  const body = Buffer.concat(parts)
  if (body.length < 0x80) return Buffer.concat([Buffer.from([tag, body.length]), body])
  const len: number[] = []
  for (let n = body.length; n > 0; n = Math.floor(n / 256)) len.unshift(n % 256)
  return Buffer.concat([Buffer.from([tag, 0x80 | len.length, ...len]), body])
}
const seq = (...parts: Uint8Array[]): Buffer => tlv(0x30, ...parts)
const octets = (b: Uint8Array): Buffer => tlv(0x04, b)
const bits = (b: Uint8Array, unused = 0): Buffer => tlv(0x03, Buffer.from([unused]), b)
const TRUE = Buffer.from([0x01, 0x01, 0xff])

export function oid(dotted: string): Buffer {
  const [a = 0, b = 0, ...rest] = dotted.split('.').map(Number)
  const out = [a * 40 + b]
  for (const n of rest) {
    const group = [n % 128]
    for (let m = Math.floor(n / 128); m > 0; m = Math.floor(m / 128)) group.unshift(0x80 | m % 128)
    out.push(...group)
  }
  return tlv(0x06, Buffer.from(out))
}

/** Sixteen random bytes as a positive number, whose first byte is never zero: DER wants the shortest form. */
const serial = (): Buffer => {
  const b = randomBytes(16)
  b[0] = (b[0]! & 0x3f) | 0x40
  return tlv(0x02, b)
}
/** UTCTime runs out in 2050; GeneralizedTime from then on, as RFC 5280 says. */
const time = (at: number): Buffer => {
  const s = new Date(at).toISOString().replace(/[-:T]/g, '').slice(0, 14)
  return Number(s.slice(0, 4)) < 2050 ? tlv(0x17, Buffer.from(`${s.slice(2)}Z`)) : tlv(0x18, Buffer.from(`${s}Z`))
}
const name = (common: string): Buffer => seq(tlv(0x31, seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(common, 'utf8')))))
const extension = (id: string, critical: boolean, value: Buffer): Buffer => seq(oid(id), ...(critical ? [TRUE] : []), octets(value))
/** GeneralName's own tags: 2 is a DNS name, 7 an address. */
const dns = (host: string): Buffer => tlv(0x82, Buffer.from(host, 'ascii'))
const everyAddress = (bytes: number): Buffer => tlv(0x87, Buffer.alloc(bytes * 2))

const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'))
const spki = (key: KeyObject): Buffer => key.export({ type: 'spki', format: 'der' })
/** RFC 5280's first method: SHA-1 of the public key's own bits, which are the last 65 of a P-256 SPKI. An identifier, not a proof. */
const keyId = (key: KeyObject): Buffer => createHash('sha1').update(spki(key).subarray(-65)).digest()

function certificate(c: { issuer: Buffer; subject: Buffer; from: number; to: number; publicKey: KeyObject; signer: KeyObject; extensions: Buffer[] }): Buffer {
  const tbs = seq(tlv(0xa0, Buffer.from([0x02, 0x01, 0x02])), serial(), ECDSA_SHA256, c.issuer, seq(time(c.from), time(c.to)), c.subject, spki(c.publicKey), tlv(0xa3, seq(...c.extensions)))
  return seq(tbs, ECDSA_SHA256, bits(sign('sha256', tbs, c.signer)))
}
const pem = (der: Buffer): string => `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/(.{64})(?=.)/g, '$1\n')}\n-----END CERTIFICATE-----\n`

/* ---- the one shape -------------------------------------------------------- */

export function issuePhoneCert(host: string, now: number): PhoneCert {
  if (!LOCAL_HOST.test(host)) throw new Error('that is not a name a phone can find on its network')
  // An hour back, because a phone's clock and a Mac's are never the same.
  const from = now - 3_600_000
  const to = from + CERT_DAYS * DAY
  const top = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const own = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const issuer = name(`Terminal Canvas on ${host.slice(0, -'.local'.length)}`.slice(0, 64))
  const authority = certificate({
    issuer, subject: issuer, from, to, publicKey: top.publicKey, signer: top.privateKey,
    extensions: [
      extension('2.5.29.19', true, seq(TRUE, Buffer.from([0x02, 0x01, 0x00]))), // an authority, with none beneath it
      extension('2.5.29.15', true, bits(Buffer.from([0x04]), 2)), // it signs certificates, and nothing else
      extension('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))), // for servers only
      extension('2.5.29.30', true, seq(tlv(0xa0, seq(dns(host))), tlv(0xa1, seq(everyAddress(4)), seq(everyAddress(16))))),
      extension('2.5.29.14', false, octets(keyId(top.publicKey)))
    ]
  })
  const cert = certificate({
    issuer, subject: name(host.slice(0, 64)), from, to, publicKey: own.publicKey, signer: top.privateKey,
    extensions: [
      extension('2.5.29.19', true, seq()),
      extension('2.5.29.15', true, bits(Buffer.from([0x80]), 7)), // it signs a handshake
      extension('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))),
      extension('2.5.29.17', false, seq(dns(host))),
      extension('2.5.29.14', false, octets(keyId(own.publicKey))),
      extension('2.5.29.35', false, seq(tlv(0x80, keyId(top.publicKey))))
    ]
  })
  return { host, authority: pem(authority), cert: pem(cert), key: own.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), expiresAt: Math.floor(to / 1000) * 1000 }
}

/** What a stored certificate still is, read from the certificate itself. Null for one that does not hold together. */
export function readPhoneCert(c: { authority: string; cert: string; key: string }): { host: string; expiresAt: number } | null {
  try {
    const top = new X509Certificate(c.authority), own = new X509Certificate(c.cert)
    const host = /^DNS:([^,]+)$/.exec(own.subjectAltName ?? '')?.[1]
    if (host === undefined || !LOCAL_HOST.test(host) || !own.verify(top.publicKey) || !own.checkPrivateKey(createPrivateKey(c.key))) return null
    return { host, expiresAt: Date.parse(own.validTo) }
  } catch { return null }
}

/** The authority's SHA-256 fingerprint, which both ends show, so a person can compare them. */
export function fingerprintOf(authority: string): string {
  return new X509Certificate(authority).fingerprint256
}

/** The file the phone is given: DER, which both kinds of phone open. */
export function authorityFile(authority: string): Buffer {
  return Buffer.from(new X509Certificate(authority).raw)
}
