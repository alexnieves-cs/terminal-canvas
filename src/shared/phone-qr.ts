/**
 * M1311. A QR code, for one short link shown on the Mac's own screen. Written
 * here because the link holds the pairing code: a library would be one more
 * thing that sees it, for some two hundred lines.
 *
 * Bytes only, correction level M, versions 1 to 10 (213 bytes), which is more
 * than a pairing link needs. `verify:one-phone-page` reads the result back with a decoder of its own.
 */

/** For versions 1 to 10 at level M: check bytes in each block, and how many blocks. */
const CHECK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26]
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5]
/** Every byte a version holds, data and check together. */
const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346]
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]

/* Arithmetic in the field the check bytes are worked out in. */
const EXP: number[] = [], LOG: number[] = []
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x < 128 ? x * 2 : (x * 2) ^ 0x11d }
const times = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[(LOG[a]! + LOG[b]!) % 255]!)

function checkBytes(data: readonly number[], count: number): number[] {
  let poly = [1]
  for (let i = 0; i < count; i++) poly = [...poly, 0].map((c, k) => c ^ times(poly[k - 1] ?? 0, EXP[i]!))
  const rest = [...data, ...Array<number>(count).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i]!
    for (let k = 0; k < poly.length; k++) rest[i + k]! ^= times(poly[k]!, lead)
  }
  return rest.slice(data.length)
}

/** The bits a small number carries after itself so a reader can mend it. */
function guarded(value: number, bits: number, poly: number): number {
  let rest = value << bits
  for (let i = 31; i >= bits; i--) if ((rest >>> i) & 1) rest ^= poly << (i - bits)
  return (value << bits) | rest
}

const MASKS: readonly ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
]

/** How hard a pattern is to read, by the standard's four rules. Lower is better. */
function trouble(m: readonly (readonly boolean[])[]): number {
  const n = m.length
  let score = 0, dark = 0
  const lines = [...m, ...m.map((_, c) => m.map((row) => row[c]!))]
  for (const line of lines) {
    const s = line.map((x) => (x ? '1' : '0')).join('')
    for (const run of s.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2
    for (let i = 0; i + 11 <= n; i++) { const w = s.slice(i, i + 11); if (w === '10111010000' || w === '00001011101') score += 40 }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r]![c]) dark++
    if (r + 1 < n && c + 1 < n && m[r]![c] === m[r]![c + 1] && m[r]![c] === m[r + 1]![c] && m[r]![c] === m[r + 1]![c + 1]) score += 3
  }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10
}

/** Rows of dark (true) and light, without the empty border a reader needs: draw four squares of it. Null when the text is too long. */
export function qrOf(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)]
  const v = TOTAL.findIndex((total, i) => bytes.length + (i < 9 ? 2 : 3) <= total - CHECK[i]! * BLOCKS[i]!)
  if (v < 0) return null
  const version = v + 1, room = TOTAL[v]! - CHECK[v]! * BLOCKS[v]!, n = 17 + version * 4

  const bits: number[] = []
  const put = (value: number, count: number): void => { for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  put(4, 4)
  put(bytes.length, version < 10 ? 8 : 16)
  for (const b of bytes) put(b, 8)
  put(0, Math.min(4, room * 8 - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let i = 0; data.length < room; i++) data.push(i % 2 === 0 ? 0xec : 0x11)

  // The blocks, the shorter ones first, then woven together a byte at a time.
  const count = BLOCKS[v]!, short = Math.floor(room / count), longer = room % count
  const blocks: number[][] = []
  for (let i = 0, from = 0; i < count; i++) { const size = short + (i >= count - longer ? 1 : 0); blocks.push(data.slice(from, from + size)); from += size }
  const checks = blocks.map((b) => checkBytes(b, CHECK[v]!))
  const woven: number[] = []
  for (let i = 0; i <= short; i++) for (const b of blocks) if (i < b.length) woven.push(b[i]!)
  for (let i = 0; i < CHECK[v]!; i++) for (const c of checks) woven.push(c[i]!)

  const m = Array.from({ length: n }, () => Array<boolean>(n).fill(false))
  const fixed = Array.from({ length: n }, () => Array<boolean>(n).fill(false))
  const set = (r: number, c: number, on: boolean): void => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r]![c] = on; fixed[r]![c] = true } }
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  for (const [r0, c0] of [[3, 3], [3, n - 4], [n - 4, 3]] as const) for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); set(r0 + r, c0 + c, d !== 2 && d !== 4) }
  const at = ALIGN[v]!, end = at[at.length - 1]
  for (const r0 of at) for (const c0 of at) {
    if ((r0 === 6 && c0 === 6) || (r0 === 6 && c0 === end) || (r0 === end && c0 === 6)) continue
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1)
  }
  /** Level M is 00, so the format is the mask's number alone. */
  const format = (mask: number): void => {
    const f = guarded(mask, 10, 0x537) ^ 0x5412
    for (let i = 0; i < 15; i++) {
      const on = ((f >>> i) & 1) === 1
      set(i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, 8, on)
      set(8, i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i, on)
    }
    set(n - 8, 8, true)
  }
  format(0)
  if (version >= 7) {
    const f = guarded(version, 12, 0x1f25)
    for (let i = 0; i < 18; i++) { const on = ((f >>> i) & 1) === 1, a = Math.floor(i / 3), b = n - 11 + (i % 3); set(a, b, on); set(b, a, on) }
  }
  let i = 0
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--
    for (let k = 0; k < n; k++) for (const c of [right, right - 1]) {
      const r = up ? n - 1 - k : k
      if (fixed[r]![c]) continue
      m[r]![c] = (((woven[i >>> 3] ?? 0) >>> (7 - (i & 7))) & 1) === 1
      i++
    }
  }
  let best: boolean[][] = m, least = Infinity
  for (let mask = 0; mask < 8; mask++) {
    format(mask)
    const tried = m.map((row, r) => row.map((on, c) => (fixed[r]![c] ? on : on !== MASKS[mask]!(r, c))))
    const score = trouble(tried)
    if (score < least) { least = score; best = tried }
  }
  return best
}
