import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DataTexture, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, LinearFilter,
  LinearMipmapLinearFilter, MeshPhysicalMaterial, Path, RepeatWrapping, Shape, ShapeUtils, Vector2, type Texture
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * M920. Watch parts, all drawn from code: gears with their real tooth counts,
 * bridges traced around the pivots they hold, and the brushed finishes that
 * make metal read as metal. No model file and no image is loaded.
 *
 * Every part is cut at scale 1 and placed by an instance matrix, so a plate of
 * twenty-four agents is the same number of draw calls as a plate of one
 * (`movement-scene.ts`). Depth is never scaled: a small movement is a flatter
 * watch, not a thinner one.
 */
const { PI, cos, sin, hypot, min, max, abs, floor } = Math
const TAU = 2 * PI

// ── finishes ────────────────────────────────────────────────────────────────

function data(w: number, h: number, fill: (d: Uint8Array) => void): DataTexture {
  const d = new Uint8Array(w * h * 4)
  fill(d)
  const t = new DataTexture(d, w, h)
  t.wrapS = t.wrapT = RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

function put(d: Uint8Array, i: number, x: number, y: number, z: number): void {
  d[i] = (x * 0.5 + 0.5) * 255
  d[i + 1] = (y * 0.5 + 0.5) * 255
  d[i + 2] = z * 255
  d[i + 3] = 255
}

/** The brushing runs AROUND the wheel, so highlights sweep like spokes of light as it turns. */
function sunray(): DataTexture {
  return data(256, 256, (d) => {
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const a = Math.atan2(y - 127.5, x - 127.5)
      put(d, (y * 256 + x) * 4, -sin(a), cos(a), 1)
    }
  })
}

/** Overlapping polished spots, each brushed in its own circle: the plate's finish. */
function perlage(): DataTexture {
  return data(512, 512, (d) => {
    const s = 64
    const r = s * 0.74
    for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
      const cx = i * s + ((j % 2) * s) / 2
      const cy = j * s
      for (let y = floor(cy - r); y < cy + r; y++) for (let x = floor(cx - r); x < cx + r; x++) {
        const q = hypot(x - cx, y - cy)
        if (q > r) continue
        const a = Math.atan2(y - cy, x - cx)
        put(d, (((y + 512) % 512) * 512 + ((x + 512) % 512)) * 4, -sin(a), cos(a), q > r * 0.93 ? 0.3 : 1)
      }
    }
  })
}

/** Geneva stripes: shallow ribs that catch the light one after another. */
function stripes(): DataTexture {
  const t = data(128, 4, (d) => {
    for (let x = 0; x < 128; x++) {
      const n = (x / 127 - 0.5) * 0.22
      for (let y = 0; y < 4; y++) put(d, (y * 128 + x) * 4, n, 0, Math.sqrt(1 - n * n) * 0.5 + 0.5)
    }
  })
  t.rotation = 0.6
  t.repeat.set(3.6, 3.6)
  return t
}

export interface Metals {
  plate: MeshPhysicalMaterial
  bridge: MeshPhysicalMaterial
  polish: MeshPhysicalMaterial
  steel: MeshPhysicalMaterial
  /** White under an instance colour: a train wheel is steel or gilt per agent, so the metal is the instance's. */
  wheelFace: MeshPhysicalMaterial
  wheelEdge: MeshPhysicalMaterial
  gold: MeshPhysicalMaterial
  goldEdge: MeshPhysicalMaterial
  dark: MeshPhysicalMaterial
  blue: MeshPhysicalMaterial
  ruby: MeshPhysicalMaterial
  caseMetal: MeshPhysicalMaterial
  dispose(): void
}

export const STEEL = '#aab0ba'
export const GILT = '#f0bd80'

export function metals(): Metals {
  const sun = sunray()
  const spots = perlage()
  const ribs = stripes()
  const metal = (o: ConstructorParameters<typeof MeshPhysicalMaterial>[0]): MeshPhysicalMaterial => new MeshPhysicalMaterial({ metalness: 1, roughness: 0.3, ...o })
  const m = {
    plate: metal({ color: '#565b64', roughness: 0.5, anisotropy: 0.32, anisotropyMap: spots }),
    bridge: metal({ color: '#e9ecf1', roughness: 0.36, normalMap: ribs }),
    polish: metal({ color: '#eceef2', roughness: 0.12 }),
    steel: metal({ color: STEEL, anisotropy: 0.85, anisotropyMap: sun }),
    wheelFace: metal({ color: '#ffffff', roughness: 0.29, anisotropy: 0.85, anisotropyMap: sun }),
    wheelEdge: metal({ color: '#ffffff', roughness: 0.16 }),
    gold: metal({ color: GILT, roughness: 0.28, anisotropy: 0.85, anisotropyMap: sun }),
    goldEdge: metal({ color: '#ffd29a', roughness: 0.16 }),
    dark: metal({ color: '#33363c', roughness: 0.38 }),
    blue: metal({ color: '#4a78ff', roughness: 0.24 }),
    ruby: new MeshPhysicalMaterial({ color: '#d1103f', roughness: 0.06, clearcoat: 1, emissive: '#7a0322', emissiveIntensity: 0.7 }),
    caseMetal: metal({ color: '#8b9099', roughness: 0.26 })
  }
  const textures: Texture[] = [sun, spots, ribs]
  return { ...m, dispose: () => { for (const x of Object.values(m)) x.dispose(); for (const t of textures) t.dispose() } }
}

// ── shapes ──────────────────────────────────────────────────────────────────

const V = (x: number, y: number): Vector2 => new Vector2(x, y)
const arc = (r: number, a0: number, a1: number, n: number): Vector2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return V(r * cos(a), r * sin(a)) })

export function circlePath(r: number, n = 40): Path {
  const p = new Path()
  p.setFromPoints(Array.from({ length: n }, (_, i) => V(r * cos((-i / n) * TAU), r * sin((-i / n) * TAU))))
  return p
}

export function slab(shape: Shape, depth: number, bevel = 0.015, seg = 1): ExtrudeGeometry {
  const g = new ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 8 })
  g.translate(0, 0, bevel)
  return g
}

/** UVs from the plan view, so a finish centred on the texture is centred on the wheel. */
export function planarUV<T extends BufferGeometry>(g: T, R: number): T {
  const p = g.getAttribute('position')
  const u = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * R) + 0.5, p.getY(i) / (2 * R) + 0.5)
  return g
}

/** One tooth, as angle (in pitches) and radius. */
const TOOTH = (r: number, m: number, ro: number, rr: number): [number, number][] => [[-0.32, rr], [-0.24, r - 0.2 * m], [-0.19, r + 0.3 * m], [-0.09, ro], [0.09, ro], [0.19, r + 0.3 * m], [0.24, r - 0.2 * m], [0.32, rr]]

export interface GearOptions { arms?: number; hub?: number; swirl?: number; rim?: number; coarse?: boolean }

export function gearShape(z: number, m: number, { arms = 5, hub = 0.2, swirl = 0, rim = 2.4, coarse = false }: GearOptions = {}): Shape {
  const r = (z * m) / 2
  const p = TAU / z
  const rr = r - 1.15 * m
  const pts: Vector2[] = []
  const ro = r + 0.92 * m
  const tooth: [number, number][] = coarse ? [[-0.28, rr], [-0.1, ro], [0.1, ro], [0.28, rr]] : TOOTH(r, m, ro, rr)
  for (let i = 0; i < z; i++) for (const [a, q] of tooth) pts.push(V(q * cos((i + a) * p), q * sin((i + a) * p)))
  const s = new Shape(pts)
  const ri = rr - rim * m
  if (arms > 0 && ri > hub * 1.6) {
    const w = max(0.035, r * 0.06)
    for (let k = 0; k < arms; k++) {
      const a = (k * TAU) / arms
      const b = a + TAU / arms
      const n = 8
      const bend = (t: number): number => swirl * (1 - t) ** 1.4
      const pt = [...arc(ri, a + w / ri + swirl, b - w / ri + swirl, 12)]
      for (let i = 1; i < n; i++) { const t = i / n; const q = ri + (hub - ri) * t; pt.push(V(q * cos(b - w / q + bend(t)), q * sin(b - w / q + bend(t)))) }
      pt.push(...arc(hub, b - w / hub, a + w / hub, 6))
      for (let i = 1; i < n; i++) { const t = 1 - i / n; const q = ri + (hub - ri) * t; pt.push(V(q * cos(a + w / q + bend(t)), q * sin(a + w / q + bend(t)))) }
      const hole = new Path()
      hole.setFromPoints(pt.reverse())
      s.holes.push(hole)
    }
  }
  return s
}

/** Face group, then edge group: every gear takes a [face, edge] material pair. */
export function gear(z: number, m: number, depth: number, opt?: GearOptions): BufferGeometry {
  return planarUV(slab(gearShape(z, m, opt), depth, min(0.018, m * 0.22)), (z * m) / 2 + m)
}

/** A great ring, toothed outside and in, so a seat may drive it from either side. */
export function ringGear(outer: number, inner: number, m: number, depth: number): BufferGeometry {
  const s = gearShape(outer, m, { arms: 0 })
  const r = (inner * m) / 2
  const p = TAU / inner
  const pts: Vector2[] = []
  // Teeth point inwards, so addendum and root change places.
  for (let i = 0; i < inner; i++) for (const [a, q] of TOOTH(r, -m, r - 0.92 * m, r + 1.15 * m)) pts.push(V(q * cos((i + a) * p), q * sin((i + a) * p)))
  const hole = new Path()
  hole.setFromPoints(pts.reverse())
  s.holes.push(hole)
  return planarUV(slab(s, depth, m * 0.22), (outer * m) / 2 + m)
}

export function escapeWheel(R: number): BufferGeometry {
  const p = TAU / 15
  const pts: Vector2[] = []
  for (let i = 0; i < 15; i++) for (const [a, q] of [[0, 0.76], [0.42, 0.79], [0.66, 0.88], [0.8, 1], [0.99, 0.965], [0.93, 0.86], [0.96, 0.76]] as [number, number][]) pts.push(V(R * q * cos((i + a) * p), R * q * sin((i + a) * p)))
  const s = new Shape(pts)
  s.holes = gearShape(15, (2 * R) / 15, { arms: 4, hub: R * 0.2, rim: 0.5 }).holes
  return planarUV(slab(s, 0.06, 0.01), R)
}

// ── traced shapes ───────────────────────────────────────────────────────────

type Field = (x: number, y: number) => number
type XY = readonly [number, number]

/** Marching squares: any field f(x, y) < 0 into a shape. Bridges, cocks, levers and the pallet fork come from this. */
export function trace(f: Field, [x0, y0, x1, y1]: readonly [number, number, number, number], h: number): Shape {
  const nx = Math.ceil((x1 - x0) / h)
  const ny = Math.ceil((y1 - y0) / h)
  const w = nx + 1
  const v = new Float64Array(w * (ny + 1))
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v[j * w + i] = f(x0 + i * h, y0 + j * h) || 1e-9
  const at = (i: number, j: number): number => v[j * w + i] as number
  const pts = new Map<number, Vector2>()
  const next = new Map<number, number>()
  const edge = (i: number, j: number, k: 0 | 1): number => {
    const id = (j * w + i) * 2 + k
    if (!pts.has(id)) {
      const a = at(i, j)
      const b = k === 1 ? at(i, j + 1) : at(i + 1, j)
      const t = a / (a - b)
      pts.set(id, V(x0 + (i + (k === 1 ? 0 : t)) * h, y0 + (j + (k === 1 ? t : 0)) * h))
    }
    return id
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = (at(i, j) < 0 ? 1 : 0) | (at(i + 1, j) < 0 ? 2 : 0) | (at(i + 1, j + 1) < 0 ? 4 : 0) | (at(i, j + 1) < 0 ? 8 : 0)
    if (c === 0 || c === 15) continue
    const side = { B: (): number => edge(i, j, 0), T: (): number => edge(i, j + 1, 0), L: (): number => edge(i, j, 1), R: (): number => edge(i + 1, j, 1) }
    for (const [a, b] of LINKS[c] as readonly (readonly [Side, Side])[]) next.set(side[a](), side[b]())
  }
  const loops: Vector2[][] = []
  while (next.size > 0) {
    let k = next.keys().next().value as number
    const loop: Vector2[] = []
    for (let n = next.get(k); n !== undefined; n = next.get(k)) { loop.push(pts.get(k) as Vector2); next.delete(k); k = n }
    if (loop.length > 8) loops.push(loop)
  }
  loops.sort((a, b) => abs(ShapeUtils.area(b)) - abs(ShapeUtils.area(a)))
  const s = new Shape(loops[0])
  s.holes = loops.slice(1).map((l) => { const p = new Path(); p.setFromPoints(l); return p })
  return s
}

type Side = 'B' | 'T' | 'L' | 'R'
/** Which cell edges the outline crosses, inside kept on one hand, by the corners that are inside. */
const LINKS: Record<number, readonly (readonly [Side, Side])[]> = {
  1: [['B', 'L']], 2: [['R', 'B']], 3: [['R', 'L']], 4: [['T', 'R']], 5: [['B', 'L'], ['T', 'R']], 6: [['T', 'B']], 7: [['T', 'L']],
  8: [['L', 'T']], 9: [['B', 'T']], 10: [['R', 'B'], ['L', 'T']], 11: [['R', 'T']], 12: [['L', 'R']], 13: [['B', 'R']], 14: [['L', 'B']]
}

/** Distance to a capsule from a to b of radius r. */
export function cap(x: number, y: number, a: XY, b: XY, r: number): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return hypot(x - a[0] - dx * t, y - a[1] - dy * t) - r
}

/** Smooth union: two shapes run into each other with a fillet of about k, as a filed bridge does. */
export function smin(a: number, b: number, k: number): number {
  const h = max(0, 1 - abs(a - b) / k)
  return min(a, b) - (h * h * k) / 4
}

export function traced(f: Field, box: readonly [number, number, number, number], depth: number, h = 0.055, bevel = 0.035): BufferGeometry {
  return slab(trace(f, box, h), depth, bevel, 2)
}

// ── small parts ─────────────────────────────────────────────────────────────

const turned = (pts: readonly XY[], n = 28): BufferGeometry => new LatheGeometry(pts.map((p) => V(p[0], p[1])).reverse(), n).rotateX(PI / 2)
export const arbor = (r: number, z0: number, z1: number, n = 16): BufferGeometry => new CylinderGeometry(r, r, z1 - z0, n).rotateX(PI / 2).translate(0, 0, (z0 + z1) / 2)
const merge = (parts: BufferGeometry[]): BufferGeometry => mergeGeometries(parts.map((g) => (g.index === null ? g : g.toNonIndexed())))

export const jewel = (): BufferGeometry => turned([[0, 0.01], [0.045, 0.012], [0.06, 0.035], [0.12, 0.05], [0.15, 0.03], [0.155, 0]], 28)
export const chaton = (): BufferGeometry => turned([[0.15, 0], [0.155, 0.045], [0.2, 0.045], [0.215, 0.02], [0.215, 0]], 32)
export const crownCap = (): BufferGeometry => turned([[0, 0.82], [0.5, 0.8], [0.78, 0.74], [0.82, 0.7]], 48)

export function screw(): BufferGeometry {
  const s = new Shape(circlePath(0.11, 28).getPoints().reverse())
  const slot = new Path()
  slot.setFromPoints([V(-0.092, -0.014), V(-0.092, 0.014), V(0.092, 0.014), V(0.092, -0.014)])
  s.holes.push(slot)
  return slab(s, 0.07, 0.016, 2)
}

/** The balance: three arms (face and edge groups) and, apart, the rim with its timing screws. Radius 1. */
export function balanceArms(): BufferGeometry {
  const f: Field = (x, y) => {
    let d = hypot(x, y) - 0.17
    for (let k = 0; k < 3; k++) { const t = (k * TAU) / 3; d = smin(d, cap(x, y, [0, 0], [0.9 * cos(t), 0.9 * sin(t)], 0.045), 0.12) }
    return d
  }
  return planarUV(slab(trace(f, [-1, -1, 1, 1], 0.03), 0.07, 0.015), 1)
}

export function balanceRim(): BufferGeometry {
  const parts = [turned([[0.86, 0], [0.86, 0.11], [1, 0.11], [1, 0], [0.86, 0]], 96)]
  for (let k = 0; k < 14; k++) parts.push(new CylinderGeometry(0.034, 0.034, 0.09, 10).rotateZ(PI / 2).translate(1.035, 0, 0.055).rotateZ(((k + 0.5) / 14) * TAU))
  return merge(parts)
}

/**
 * The hairspring, as a ribbon the vertex shader coils: `aT` runs from the
 * collet to the pinned outer end, `aH` is the ribbon's two edges. It breathes
 * by the instance's own swing (`movement-scene.ts`), so forty of them cost no
 * main-thread work.
 */
export function hairspring(points = 260): BufferGeometry {
  const t: number[] = []
  const h: number[] = []
  const idx: number[] = []
  for (let i = 0; i < points; i++) {
    t.push(i / (points - 1), i / (points - 1))
    h.push(0, 1)
    if (i < points - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(new Float32Array(points * 6), 3))
  g.setAttribute('normal', new Float32BufferAttribute(new Float32Array(points * 6).fill(1), 3))
  g.setAttribute('aT', new Float32BufferAttribute(t, 1))
  g.setAttribute('aH', new Float32BufferAttribute(h, 1))
  g.setIndex(idx)
  return g
}

/** The mainspring coil, cut for a full barrel (outer radius 0.78 of the drum). The instance scales it in as the context runs out. */
export function mainspring(R: number): BufferGeometry {
  const n = 420
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const a = t * 13 * TAU
    const r = R * (0.12 + 0.66 * t)
    for (const z of [0.1, 0.185]) { pos.push(r * cos(a), r * sin(a), z); nor.push(cos(a) * 0.75, sin(a) * 0.75, 0.66) }
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** The barrel's polished wall and its arbor. */
export function drumWall(R: number): BufferGeometry {
  return merge([turned([[R * 0.8, 0.1], [R * 0.8, 0.2], [R * 0.87, 0.2], [R * 0.87, 0.1]], 72), arbor(R * 0.17, 0.08, 0.22)])
}

/** The pallet fork, origin on its pivot, +x towards the balance. */
export function palletFork(): BufferGeometry {
  const f: Field = (x, y) => {
    let q = smin(cap(x, y, [0, 0], [0.52, 0], 0.05), hypot(x, y) - 0.12, 0.1)
    for (const t of [-1, 1]) {
      q = smin(q, cap(x, y, [0, 0], [-0.14, t * 0.34], 0.055), 0.08)
      q = min(q, cap(x, y, [-0.14, t * 0.34], [-0.3, t * 0.4], 0.05))
      q = min(q, cap(x, y, [0.52, 0], [0.6, t * 0.09], 0.035))
    }
    return q
  }
  return slab(trace(f, [-0.5, -0.6, 0.8, 0.6], 0.022), 0.07, 0.012, 2)
}

/** The cock that holds a balance, origin on the balance, foot along +x at 1.36. Every seat's is the same part turned to where its plate is open. */
export function cock(): BufferGeometry {
  return traced((x, y) => smin(smin(cap(x, y, [0, 0], [1.36, 0], 0.1), hypot(x, y) - 0.27, 0.3), hypot(x - 1.36, y) - 0.27, 0.5), [-0.5, -0.5, 1.9, 0.5], 0.13, 0.03)
}

/** The stop lever, origin on its pivot, balance centre along +x at 1.36: its tip rests on the rim. */
export function stopLever(): BufferGeometry {
  return traced((x, y) => {
    let q = smin(cap(x, y, [0, 0], [0.1, 0.42], 0.075), cap(x, y, [0.1, 0.42], [0.47, 0.6], 0.055), 0.16)
    q = smin(q, hypot(x, y) - 0.17, 0.14)
    return min(q, hypot(x - 0.49, y - 0.6) - 0.08)
  }, [-0.4, -0.4, 0.8, 0.9], 0.09, 0.022, 0.02)
}

/** One pallet stone, seen from the fork's pivot; `side` is 1 or -1. Two cuts rather than one mirrored: a negative instance scale turns a part inside out. */
export const palletStone = (side: number): BufferGeometry => new BoxGeometry(0.17, 0.07, 0.1).rotateZ(-0.3 * side).translate(-0.33, 0.4 * side, 0)

/** A rod one unit long from the origin along +x; the instance stretches it. */
export const rod = (): BufferGeometry => new CylinderGeometry(0.045, 0.045, 1, 12).rotateZ(-PI / 2).translate(0.5, 0, 0)

export function rounded<T extends Path>(w: number, h: number, r: number, s: T): T {
  const x = w / 2
  const y = h / 2
  s.moveTo(-x + r, -y)
  s.lineTo(x - r, -y)
  s.absarc(x - r, -y + r, r, -PI / 2, 0, false)
  s.lineTo(x, y - r)
  s.absarc(x - r, y - r, r, 0, PI / 2, false)
  s.lineTo(-x + r, y)
  s.absarc(-x + r, y - r, r, PI / 2, PI, false)
  s.lineTo(-x, -y + r)
  s.absarc(-x + r, -y + r, r, PI, 1.5 * PI, false)
  return s
}
