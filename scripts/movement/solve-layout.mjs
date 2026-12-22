// M920. Solves where every pivot of the movement sits, offline, for each capacity in LAYOUTS, and
// prints one JSON line per tier. src/shared/movement/layouts.ts holds the result; the app never
// solves at run time, so the same agents always get the same movement (verify:movement layout.*
// re-proves every line of that table against `clashes` in src/shared/movement/layout.ts).
//
//   node scripts/movement/solve-layout.mjs <seats> <scale> <seconds> <seed>
//
// A seat is one agent: a balance, an escape wheel that touches it, three wheels in mesh down to a
// great wheel, and a barrel. Wheels sit on three heights, so two may overlap in plan if nothing's
// arbor passes through the other.
const [n, S, secs, seed0] = process.argv.slice(2).map(Number)
let seed = seed0 || 1
const R = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const u = (a, b) => a + (b - a) * R(), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
export const HX = 10.15, HY = 6.15, GR = 1.9
const PIN = n >= 8 ? 10 : 16
// A small team drives one great wheel. A big one cannot all reach it, so it gets two great RINGS in
// mesh, toothed inside and out: every seat has a rim within reach, and a landing turns both.
const RING = n >= 8, RR = 4.6, BAND = 0.36
const HUBS = n === 1 ? [[4.9, -1.6]] : RING ? [[-RR, 0], [RR, 0]] : [[0, 0]]
const reaches = RING ? [RR + PIN * 0.025, RR - BAND - PIN * 0.025] : [GR + PIN * 0.025]
const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) }
const ccw = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const segseg = (a, b, c, d) => (ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0) ? 0 : Math.min(seg(a, c, d), seg(b, c, d), seg(c, a, b), seg(d, a, b))
const s = S, NAME = 1.3 * s, NR = 0.36 * Math.min(1, s + 0.1)
const bones = (m) => [[m.E, m.P[0]], [m.P[0], m.P[1]], [m.P[1], m.P[2]], [m.P[0], m.BR]]
const plate = (m) => [[m.BR[0] - NAME, m.BR[1]], [m.BR[0] + NAME, m.BR[1]]]
const discs = (m) => [[m.f, m.P[0], 1.13 * s, 1], [1 - m.f, m.P[1], 1.35 * s, 2], [m.f, m.P[2], 1.47 * s, 3], [2, m.BR, 1.35 * s, 4], [2, m.E, 0.58 * s, 5]]
const arbors = (m) => [[m.B, 0], [m.E, 5], [m.P[0], 1], [m.P[1], 2], [m.P[2], 3], [m.BR, 4]]
const through = (m, o) => arbors(m).some(([a, i]) => discs(o).some(([, p, r, j]) => !(m === o && i === j) && D(a, p) < r + Math.min(0.12, 0.2 * s)))
const same = (m, o) => discs(m).some(([L, p, r], i) => discs(o).some(([M, q, t], j) => L === M && !(m === o && j <= i) && D(p, q) < r + t + 0.04))
function selfOk(m) {
  if (m.pts.some(([p, r]) => Math.abs(p[0]) + r > HX || Math.abs(p[1]) + r > HY)) return false
  for (const h of HUBS) {
    if (RING) {
      if ([m.E, m.P[0], m.P[1], m.BR, m.B].some((p) => { const d = D(p, h); return d > RR - BAND - 0.18 && d < RR + 0.18 })) return false
      if (h !== m.h) { const d = D(m.P[2], h); if (d > RR - BAND - 0.6 && d < RR + 0.6) return false }
      if (Math.abs(m.B[0]) < 1.7 + 1.25 * s && Math.abs(Math.abs(m.B[1]) - 5.65) < 0.35 + 1.25 * s) return false
      if (seg([0, 5.65], ...plate(m)) < 1.9 || seg([0, -5.65], ...plate(m)) < 1.9) return false
      continue
    }
    if ([m.E, m.P[0], m.P[1], m.BR, m.B].some((p) => D(p, h) < GR + 0.2)) return false
    if (D(m.B, h) < GR + 1.2 * s || seg(h, ...plate(m)) < GR + NR) return false
  }
  if (through(m, m) || same(m, m)) return false
  if (Math.abs(m.BR[0]) + NAME + 0.3 > HX) return false
  if (seg(m.B, ...plate(m)) < 1.24 * s + NR + 0.05) return false
  return true
}
function pairOk(m, o) {
  if (D(m.B, o.B) < 2.55 * s + 0.1) return false
  if (D(m.P[2], o.P[2]) < PIN * 0.05 + 0.16) return false
  if (same(m, o) || through(m, o) || through(o, m)) return false
  for (const [a, b] of [[m, o], [o, m]]) { for (const p of [a.E, ...a.P, a.BR]) if (D(p, b.B) < 1.25 * s + 0.1) return false
    if (seg(a.B, ...plate(b)) < 1.24 * s + NR + 0.03) return false
    for (const c of bones(a)) if (segseg(...c, ...plate(b)) < NR + 0.2 * s) return false }
  if (segseg(...plate(m), ...plate(o)) < 2 * NR + 0.1) return false
  for (const a of bones(m)) for (const b of bones(o)) if (segseg(...a, ...b) < 0.62 * s) return false
  return true
}
function candidate(i, box) {
  const B = [u(box[0], box[1]), u(box[2], box[3])]
  if (Math.abs(B[0]) + 1.2 * s > HX || Math.abs(B[1]) + 1.2 * s > HY) return null
  const aE = u(0, 6.283), E = [B[0] + 1.5 * s * Math.cos(aE), B[1] + 1.5 * s * Math.sin(aE)]
  const a1 = u(0, 6.283), d1 = 1.375 * s, d2 = 1.68 * s, d3 = 1.86 * s
  const P1 = [E[0] + d1 * Math.cos(a1), E[1] + d1 * Math.sin(a1)]
  const h = HUBS[Math.floor(R() * HUBS.length)], reach = reaches[Math.floor(R() * reaches.length)]; if (Math.abs(D(P1, h) - reach) > d2 + d3) return null
  const psi = Math.atan2(P1[1] - h[1], P1[0] - h[0]) + u(-1, 1), P3 = [h[0] + reach * Math.cos(psi), h[1] + reach * Math.sin(psi)]
  const L = D(P1, P3); if (L > d2 + d3 || L < 0.3) return null
  const t = (d2 * d2 - d3 * d3 + L * L) / (2 * L), q = Math.sqrt(Math.max(0, d2 * d2 - t * t)) * (R() < 0.5 ? -1 : 1), e = [(P3[0] - P1[0]) / L, (P3[1] - P1[1]) / L]
  const P2 = [P1[0] + e[0] * t - e[1] * q, P1[1] + e[1] * t + e[0] * q], ab = u(0, 6.283), BR = [P1[0] + d2 * Math.cos(ab), P1[1] + d2 * Math.sin(ab)]
  const m = { f: i % 2, B, E, P: [P1, P2, P3], BR, h }
  m.pts = [[P1, 1.13 * s], [P2, 1.35 * s], [P3, 0.3], [BR, 1.35 * s], [E, 0.58 * s]]
  return selfOk(m) ? m : null
}
// A big team is solved as one quarter of the plate and mirrored, a middling one as one half and
// turned: fewer seats to search, and it looks designed because it is.
const FLIPS = n >= 8 ? [[1, 1], [-1, 1], [1, -1], [-1, -1]] : n === 6 || n === 4 || n === 2 ? [[1, 1], [-1, -1]] : [[1, 1]]
const flip = (m, [x, y]) => { const g = (p) => [p[0] * x, p[1] * y]; return { f: m.f, B: g(m.B), E: g(m.E), P: m.P.map(g), BR: g(m.BR), h: HUBS.find((h) => Math.abs(h[0] - m.h[0] * x) < 1e-6 && Math.abs(h[1] - m.h[1] * y) < 1e-6) } }
const need = n / FLIPS.length
const end = Date.now() + secs * 1000
let best = [], bestScore = -1e9, tries = 0
const crowded = n >= 8
while (Date.now() < end) {
  tries++
  const done = [], all = []; let score = 0
  for (let i = 0; i < need; i++) {
    let pick = null, ps = -1e9, found = 0
    const box = n === 1 ? [-7, -3, -3, 3] : FLIPS.length === 4 ? [1.2 * s, HX, 1.2 * s, HY] : FLIPS.length === 2 ? [-HX, HX, 0, HY] : [-HX, HX, -HY, HY]
    for (let k = 0; k < 60000; k++) {
      const m = candidate(crowded ? Math.floor(R() * 2) : i, box); if (!m) continue
      if (all.some((o) => !pairOk(m, o)) || FLIPS.slice(1).some((f) => !pairOk(m, flip(m, f)))) continue
      let sc = 0
      if (crowded) { const c = [m.B, m.E, ...m.P, m.BR]; sc = (i === need - 1 ? 0 : 1) * (c.reduce((q, p) => q + p[0] * 0.9 + p[1], 0) / 6) * (tries % 3 ? 1 : -0.5) + R() * 1.2 }
      else { for (const p of [...m.P, m.BR]) sc += Math.min(D(p, m.B), 2.6 * s); sc += 0.6 * D(m.BR, m.E) + 0.5 * D(m.P[1], m.BR) + 0.35 * Math.min(...HUBS.map((h) => D(m.B, h))) + 0.6 * Math.min(5, ...all.map((o) => D(o.B, m.B)), ...FLIPS.slice(1).map((f) => D(flip(m, f).B, m.B))) }
      found++
      if (sc > ps) { ps = sc; pick = m }
      if (crowded && found > 40) break
    }
    if (!pick) break
    done.push(pick); for (const f of FLIPS) all.push(flip(pick, f)); score += crowded ? Math.min(D(pick.BR, pick.B), 2.6 * s) + 0.5 * Math.min(...pick.P.map((p) => D(p, pick.B))) : ps
  }
  const total = done.length * 1000 + score
  if (total > bestScore) { bestScore = total; best = all }
}
// The cock's foot: the direction from the balance with the most open plate.
const f4 = (p) => p.map((v) => +v.toFixed(3))
const seats = best.map((m) => {
  let foot = 0, fs = -1e9
  for (let k = 0; k < 72; k++) { const a = k * Math.PI / 36, p = [m.B[0] + 1.42 * s * Math.cos(a), m.B[1] + 1.42 * s * Math.sin(a)]
    let c = Math.min(HX + 0.1 - Math.abs(p[0]), HY + 0.05 - Math.abs(p[1])); for (const o of best) { c = Math.min(c, seg(p, ...plate(o)) - NR, ...bones(o).map((b) => seg(p, ...b) - 0.25 * s), D(p, o.BR) - 0.5 * s, o === m ? 9 : D(p, o.B) - 1.25 * s) }
    if (!RING) for (const h of HUBS) c = Math.min(c, D(p, h) - GR); if (c > fs) { fs = c; foot = a } }
  return { f: m.f, h: HUBS.indexOf(m.h), B: f4(m.B), E: f4(m.E), P: m.P.map(f4), BR: f4(m.BR), foot: +foot.toFixed(3) }
})
console.error(`n=${n} s=${S} seed=${seed0} placed=${seats.length} tries=${tries} score=${bestScore.toFixed(1)}`)
if (seats.length === n) console.log(JSON.stringify({ n, s: S, pin: PIN, ...(RING ? { ring: RR } : {}), hubs: HUBS, seats }))
