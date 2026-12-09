import { useEffect, useMemo, useRef, type JSX, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getAgent, getJournal, worldNow } from './agent-world-store'
import { getWorldContext } from './world-context-store'
import { robotTint, toneHex } from './world-palette'
import { ROBOT_HEAD_Y, standsAt, type Station } from './world-scene'
import type { CameraApi } from './world-set'
import { getCityMap, getLens, lensPose, lensSwitch, morphProgress, MORPH_MS, MORPH_STAGGER_MS, REDUCED_FADE_MS, sceneryIn, staggerDelays, type Lens } from './world-lens'
import {
  activeFrame, cityLayout, cityTrail, crystalOf, DONE_MAX, FILE_TOKENS_MAX, hallLayout, lensFacts, riverGates, riverGlyphs, riverLayout, riverZ,
  webEdges, webLayout, webMemory, type Layout, type LensFacts, type Place, type RepoFile
} from './world-lens-layout'
import { FLOW_FRAGMENT, FLOW_VERTEX, GRID_FRAGMENT, GRID_VERTEX, MORPH_FRAGMENT, MORPH_VERTEX } from './world-shaders'
import { agentHeat, districtLabel, getFind, getPick, heatOf, inspectVersion, litKeys, litLevel, pickNearest, setPick, type LensPick, type PickKind, type ScreenToken } from './world-lens-inspect'
import type { Activity } from './world-activity'
import type { Tone } from '@renderer/panels/panel-state'

/**
 * M706–M710. The four lenses past the Studio (docs/build-log/m706-m713-world-lenses.md).
 *
 * ONE token set — agents, the files they touched this hour, the things they
 * finished — drawn as three instanced meshes whose every vertex is placed by
 * `MORPH_VERTEX`. A lens is only a new `aTo`; the flight between lenses is a
 * single uniform (`uElapsed`) on the GPU, so the morph costs one draw per kind
 * and no per-frame JavaScript for the tokens themselves.
 *
 * What each lens adds is SCENERY, built when the lens is entered (and on its
 * slow refresh), faded in after the tokens land: the Web's flow lines and task
 * shells, the City's districts, footprints and drone routes, the River's
 * lanes, glyphs and approval gates, the Hall's plinths.
 *
 * Load-bearing, each silent if broken:
 * (1) Every state colour is `toneHex(tone)` (`wl.tone.1` reads this file).
 * (2) The lens group sits at the ORIGIN, outside the Studio's shifted group;
 *     the camera's `apply` adds the shift back, so a pose here subtracts it.
 * (3) Every geometry, material and texture allocated here is disposed — the
 *     kit in the unmount cleanup, each lens's scenery when it is rebuilt.
 *     A scenery that is replaced and not disposed leaks a buffer per refresh.
 * (4) Labels are DOM, placed in `useFrame` by projection into a layer the
 *     view owns, never drei `<Html>` (one React root per label, per refresh).
 * (5) Under reduced motion there is no flight: tokens jump and the mesh
 *     cross-fades over REDUCED_FADE_MS; scenery fades with it.
 */

const MAX_AGENTS = 32
const REFRESH_MS = 3000
const FACTS_MS = 1000
const STUDIO_FADE_MS = 160

const WAIT = toneHex('needs-you')
const DONE = toneHex('done')
const FAIL = toneHex('exited')
const FILE_PALE = '#c9d6e8'
const FILE_READ = '#6f7d93'

/** River glyph colours: the room's own verbs, never a state (`state.2`), except a stop and a test, which are tones. */
const GLYPH: Readonly<Record<Activity, string>> = {
  read: '#7fa8ff', search: '#a98bff', edit: '#f4f1ea', test: DONE, shell: '#9aa7b8', web: '#6fd3c6',
  delegate: '#e8eef8', think: '#5c6a80', talk: '#c7b5ff', wait: WAIT, stuck: FAIL, quiet: '#3d4656', rest: '#3d4656'
}

interface Props {
  stations: readonly Station[]
  shift: readonly [number, number, number] | null
  reduced: boolean
  api: RefObject<CameraApi | null>
  labels: RefObject<HTMLDivElement | null>
}

interface TokenSet {
  mesh: THREE.InstancedMesh
  from: THREE.InstancedBufferAttribute
  to: THREE.InstancedBufferAttribute
  tall: THREE.InstancedBufferAttribute
  delay: THREE.InstancedBufferAttribute
  tint: THREE.InstancedBufferAttribute
  /** M714: x heat, y lit level (world-lens-inspect.ts). */
  state: THREE.InstancedBufferAttribute
  kind: PickKind
  keys: string[]
}

interface Label { text: string; x: number; y: number; z: number; kind: string; tone?: Tone }

interface Scenery {
  group: THREE.Group
  labels: Label[]
  dispose: () => void
}

function tokenSet(kind: PickKind, geometry: THREE.BufferGeometry, cap: number, uniforms: Record<string, THREE.IUniform>): TokenSet {
  const attr = (size: number): THREE.InstancedBufferAttribute => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size)
    a.setUsage(THREE.DynamicDrawUsage)
    return a
  }
  const from = attr(4), to = attr(4), tall = attr(2), delay = attr(1), tint = attr(3), state = attr(2)
  state.array.fill(1)
  geometry.setAttribute('aFrom', from)
  geometry.setAttribute('aTo', to)
  geometry.setAttribute('aTall', tall)
  geometry.setAttribute('aDelay', delay)
  geometry.setAttribute('aTint', tint)
  geometry.setAttribute('aState', state)
  const KIND = kind === 'agent' ? 0 : kind === 'file' ? 1 : 2
  const material = new THREE.ShaderMaterial({ uniforms, defines: { KIND }, vertexShader: MORPH_VERTEX, fragmentShader: MORPH_FRAGMENT, transparent: true, toneMapped: false })
  const mesh = new THREE.InstancedMesh(geometry, material, cap)
  mesh.count = 0
  mesh.frustumCulled = false
  return { mesh, from, to, tall, delay, tint, state, kind, keys: [] }
}

/** Where a token is drawn `elapsed` ms into its morph — the CPU twin of MORPH_VERTEX (without the arc). */
function placeAt(set: TokenSet, i: number, elapsed: number, reduced: boolean): Place & { t: number } {
  const f = set.from.array as Float32Array, t = set.to.array as Float32Array, h = set.tall.array as Float32Array
  const k = morphProgress(elapsed, (set.delay.array as Float32Array)[i]!, reduced)
  const m = (a: number, b: number): number => a + (b - a) * k
  return { x: m(f[i * 4]!, t[i * 4]!), y: m(f[i * 4 + 1]!, t[i * 4 + 1]!), z: m(f[i * 4 + 2]!, t[i * 4 + 2]!), s: m(f[i * 4 + 3]!, t[i * 4 + 3]!), t: m(h[i * 2]!, h[i * 2 + 1]!) }
}

/**
 * Point a token set at new places. Each token starts from where it is DRAWN
 * now (keyed by identity, so a refresh that reorders nothing jumps nothing);
 * a token new to the set grows out of its own target.
 */
function retarget(set: TokenSet, keys: readonly string[], places: readonly Place[], tints: readonly string[], delays: readonly number[], heats: readonly number[], elapsed: number, reduced: boolean): void {
  const now = new Map<string, Place & { t: number }>()
  set.keys.forEach((key, i) => now.set(key, placeAt(set, i, elapsed, reduced)))
  const f = set.from.array as Float32Array, t = set.to.array as Float32Array, h = set.tall.array as Float32Array
  const d = set.delay.array as Float32Array, c = set.tint.array as Float32Array
  const n = Math.min(keys.length, set.mesh.instanceMatrix.count)
  for (let i = 0; i < n; i++) {
    const p = places[i]!
    const was = now.get(keys[i]!) ?? { ...p, s: 0, t: p.t ?? 1 }
    f.set([was.x, was.y, was.z, was.s], i * 4)
    t.set([p.x, p.y, p.z, p.s], i * 4)
    h.set([was.t, p.t ?? 1], i * 2)
    d[i] = delays[i] ?? 0
    const col = new THREE.Color(tints[i] ?? FILE_PALE)
    c.set([col.r, col.g, col.b], i * 3)
    ;(set.state.array as Float32Array)[i * 2] = heats[i] ?? 0
  }
  set.keys = keys.slice(0, n)
  set.mesh.count = n
  for (const a of [set.from, set.to, set.tall, set.delay, set.tint, set.state]) a.needsUpdate = true
}

/** M714. Each token's lit level for the current pick and find: one attribute write per set. */
function relight(set: TokenSet, lit: Set<string> | null, pick: LensPick | null): void {
  const a = set.state.array as Float32Array
  set.keys.forEach((key, i) => { a[i * 2 + 1] = litLevel(lit, pick, set.kind, key) })
  set.state.needsUpdate = true
}

/** The Studio as a layout: agents where their robots stand, files folded into the desk that last wrote them. */
function studioLayout(facts: LensFacts, stations: readonly Station[], shift: readonly [number, number, number] | null): Layout {
  const sx = shift?.[0] ?? 0, sz = shift?.[2] ?? 0
  const at = new Map(stations.map((s) => {
    const p = standsAt(s)
    return [s.agentId, { x: p.x + sx, z: p.z + sz }] as const
  }))
  const agents = facts.agents.map((a): Place => {
    const p = at.get(a.id) ?? { x: 0, z: 0 }
    return { x: p.x, y: ROBOT_HEAD_Y * 0.75, z: p.z, s: 0.5 }
  })
  const files = facts.files.map((f): Place => {
    const last = f.touches[f.touches.length - 1]
    const p = (last && at.get(last.agentId)) ?? { x: 0, z: 0 }
    return { x: p.x, y: 0.9, z: p.z, s: 0 }
  })
  const done = facts.done.map((): Place => ({ x: 0, y: 0.5, z: 0, s: 0 }))
  return { agents, files, done, span: 8 }
}

const hsl = { h: 0, s: 0, l: 0 }
function lifted(hex: string): string {
  const c = new THREE.Color(hex)
  c.getHSL(hsl)
  return c.setHSL(hsl.h, hsl.s, Math.max(hsl.l, 0.62)).getStyle()
}

function basic(color: string, opacity: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, ...extra })
  m.userData['base'] = opacity
  return m
}

/** A disposable scenery: every geometry and material in the group is freed with it. */
function scenery(group: THREE.Group, labels: Label[]): Scenery {
  return {
    group,
    labels,
    dispose: () => group.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      for (const x of mats) x.dispose()
    })
  }
}

function webScenery(facts: LensFacts, layout: Layout, tints: readonly string[]): Scenery {
  const group = new THREE.Group()
  const labels: Label[] = []
  const edges = webEdges(facts)
  const n = edges.length + facts.handoffs.length
  const pos = new Float32Array(n * 6), t = new Float32Array(n * 2), alpha = new Float32Array(n * 2), color = new Float32Array(n * 6)
  const index = new Map(facts.agents.map((a, i) => [a.id, i]))
  let k = 0
  const push = (a: Place, b: Place, w: number, hex: string): void => {
    pos.set([a.x, a.y, a.z, b.x, b.y, b.z], k * 6)
    t.set([0, 1], k * 2)
    alpha.set([w, w], k * 2)
    const c = new THREE.Color(hex)
    color.set([c.r, c.g, c.b, c.r, c.g, c.b], k * 6)
    k++
  }
  for (const e of edges) {
    const a = layout.agents[e.agent]!, f = layout.files[e.file]!
    // The dash runs the way the work went: a write agent → file, a read file → agent.
    if (e.write) push(a, f, 0.5 + e.weight * 0.5, tints[e.agent]!)
    else push(f, a, 0.3 + e.weight * 0.5, tints[e.agent]!)
  }
  for (const h of facts.handoffs) {
    const i = index.get(h.from), j = index.get(h.to)
    if (i === undefined || j === undefined) continue
    push(layout.agents[i]!, layout.agents[j]!, 0.9, DONE)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, k * 6), 3))
  geo.setAttribute('aT', new THREE.BufferAttribute(t.subarray(0, k * 2), 1))
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha.subarray(0, k * 2), 1))
  geo.setAttribute('aColor', new THREE.BufferAttribute(color.subarray(0, k * 6), 3))
  const flow = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
    vertexShader: FLOW_VERTEX, fragmentShader: FLOW_FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
  })
  flow.userData['flow'] = true
  const lines = new THREE.LineSegments(geo, flow)
  lines.frustumCulled = false
  group.add(lines)

  // A task is a shell round the agents on it: the cluster the force layout pulled together.
  const tasks = new Map<string, number[]>()
  facts.agents.forEach((a, i) => { if (a.taskId !== null) tasks.set(a.taskId, [...(tasks.get(a.taskId) ?? []), i]) })
  const ctxTasks = new Map(getWorldContext().tasks.map((x) => [x.id, x.title]))
  for (const [id, members] of tasks) {
    if (members.length < 2) continue
    const pts = members.map((i) => layout.agents[i]!)
    const c = pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, y: s.y + p.y / pts.length, z: s.z + p.z / pts.length }), { x: 0, y: 0, z: 0 })
    const r = Math.max(...pts.map((p) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z))) + 1.3
    const shell = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16), basic('#9feaf2', 0.05, { side: THREE.BackSide }))
    shell.position.set(c.x, c.y, c.z)
    group.add(shell)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.02, 6, 96), basic('#9feaf2', 0.35))
    rim.rotation.x = Math.PI / 2
    rim.position.set(c.x, c.y, c.z)
    group.add(rim)
    labels.push({ text: ctxTasks.get(id) ?? id, x: c.x, y: c.y + r, z: c.z, kind: 'task' })
  }
  // A conflict is a binary star: a red ring round the file two agents wrote.
  facts.files.forEach((f, i) => {
    if (!f.conflict) return
    const p = layout.files[i]!
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.04, 8, 48), basic(FAIL, 0.85))
    ring.position.set(p.x, p.y, p.z)
    ring.userData['spin'] = 1.4
    group.add(ring)
    labels.push({ text: f.name, x: p.x, y: p.y + 1, z: p.z, kind: 'conflict', tone: 'exited' })
  })
  const busiest = facts.files.map((f, i) => ({ f, i })).filter(({ f }) => !f.conflict).sort((a, b) => b.f.touches.length - a.f.touches.length).slice(0, 6)
  for (const { f, i } of busiest) {
    const p = layout.files[i]!
    labels.push({ text: f.name, x: p.x, y: p.y + 0.5, z: p.z, kind: 'file' })
  }
  return scenery(group, labels)
}

function cityScenery(facts: LensFacts, repo: readonly RepoFile[], tints: readonly string[]): Scenery {
  const group = new THREE.Group()
  const labels: Label[] = []
  const plan = cityLayout(facts, repo)
  for (const d of plan.districts) {
    const r = d.rect
    if (r.w <= 0 || r.d <= 0) continue
    const plate = new THREE.Mesh(new THREE.BoxGeometry(r.w - 0.12, 0.06, r.d - 0.12), basic('#1d2533', 0.9, { depthWrite: true }))
    plate.position.set(r.x + r.w / 2, 0.03, r.z + r.d / 2)
    group.add(plate)
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(plate.geometry), basic('#4fd0d8', 0.35) as unknown as THREE.LineBasicMaterial)
    edge.position.copy(plate.position)
    group.add(edge)
    labels.push({ text: districtLabel(d.name, facts.files), x: r.x + 0.4, y: 0.2, z: r.z + 0.4, kind: 'district' })
  }
  if (plan.footprints.length > 0) {
    // M714. The dormant city: every file nobody touched this hour, a low block whose height is the
    // lines it changed earlier; shades vary by path so a district reads as many buildings, not a slab.
    const foot = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), basic('#ffffff', 0.9, { depthWrite: true }), plan.footprints.length)
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    plan.footprints.forEach((r, i) => {
      o.position.set(r.x, 0.06 + r.h / 2, r.z)
      o.scale.set(r.w * 0.86, r.h, r.d * 0.86)
      o.updateMatrix()
      foot.setMatrixAt(i, o.matrix)
      let hash = 0
      for (let k = 0; k < r.path.length; k++) hash = (hash * 31 + r.path.charCodeAt(k)) | 0
      const shade = ((hash >>> 0) % 1000) / 1000
      foot.setColorAt(i, c.set(r.lines > 0 ? '#3b4a63' : '#253041').offsetHSL(0, 0, (shade - 0.5) * 0.05))
    })
    group.add(foot)
  }
  // Each drone's route this hour, a thread at its flying height through the lots it touched.
  facts.agents.forEach((a, i) => {
    const trail = cityTrail(facts, plan, a.id)
    if (trail.length < 2) return
    const alt = 3.2 + (i % 4) * 0.35
    const pts = trail.map((p) => new THREE.Vector3(p.x, alt, p.z))
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: tints[i]!, transparent: true, opacity: 0.55, toneMapped: false }))
    line.material.userData['base'] = 0.55
    group.add(line)
  })
  facts.files.forEach((f, i) => {
    const p = plan.layout.files[i]!
    if (f.conflict) {
      const top = p.s * (p.t ?? 1)
      const storm = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.2, 12, 1, true), basic(FAIL, 0.4, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
      storm.position.set(p.x, top + 0.9, p.z)
      storm.rotation.x = Math.PI
      storm.userData['spin'] = 2
      group.add(storm)
      labels.push({ text: f.name, x: p.x, y: top + 1.6, z: p.z, kind: 'conflict', tone: 'exited' })
    }
  })
  return scenery(group, labels)
}

function riverScenery(facts: LensFacts): Scenery {
  const group = new THREE.Group()
  const labels: Label[] = []
  const n = facts.agents.length
  const far = riverZ(60 * 60_000)
  const layout = riverLayout(facts)
  facts.agents.forEach((_, i) => {
    const x = layout.agents[i]!.x
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, -far + 1.2), basic('#1b2a3d', 0.75))
    lane.rotation.x = -Math.PI / 2
    lane.position.set(x, 0.02, (far + 1.2) / 2)
    group.add(lane)
  })
  const glyphs = riverGlyphs(facts)
  if (glyphs.length > 0) {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), glyphs.length)
    const o = new THREE.Object3D()
    const c = new THREE.Color()
    glyphs.forEach((g, i) => {
      o.position.set(g.x + (((i * 37) % 7) - 3) * 0.05, 0.18, g.z)
      o.scale.setScalar(Math.min(2.2, 1 + Math.log2(g.count) * 0.35))
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
      mesh.setColorAt(i, c.set(GLYPH[g.activity]))
    })
    ;(mesh.material as THREE.MeshBasicMaterial).transparent = true
    mesh.material.userData['base'] = 1
    group.add(mesh)
  }
  // A wait is a gate across the lane, as deep as the wait was long; an open one stands at the head.
  for (const g of riverGates(facts)) {
    const depth = Math.max(0.15, g.z1 - g.z0)
    const gate = new THREE.Mesh(new THREE.BoxGeometry(1.2, g.open ? 1.2 : 0.5, depth), basic(WAIT, g.open ? 0.75 : 0.45))
    gate.position.set(g.x, g.open ? 0.6 : 0.25, (g.z0 + g.z1) / 2)
    group.add(gate)
  }
  const width = n * 1.5 + 3
  for (const [label, ms] of [['now', 0], ['5 min', 5 * 60_000], ['15 min', 15 * 60_000], ['30 min', 30 * 60_000], ['1 h', 60 * 60_000]] as const) {
    const z = riverZ(ms)
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.03), basic('#9feaf2', 0.3))
    tick.rotation.x = -Math.PI / 2
    tick.position.set(0, 0.04, z)
    group.add(tick)
    // On the right bank (M714): the left one sits under the lens bar and its key.
    labels.push({ text: label, x: width / 2 + 0.6, y: 0.1, z, kind: 'tick' })
  }
  return scenery(group, labels)
}

function hallScenery(facts: LensFacts): Scenery {
  const group = new THREE.Group()
  const labels: Label[] = []
  const layout = hallLayout(facts)
  const order = facts.done.map((d, i) => ({ d, i })).sort((a, b) => b.d.at - a.d.at)
  order.forEach(({ d, i }, k) => {
    const p = layout.done[i]!
    const c = crystalOf(d)
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(c.radius * 1.5, c.radius * 1.8, 0.25, 24), basic('#2a3242', 0.95, { depthWrite: true }))
    plinth.position.set(p.x, 0.125, p.z)
    group.add(plinth)
    const halo = new THREE.Mesh(new THREE.RingGeometry(c.radius * 1.6, c.radius * 1.9, 40), basic(DONE, 0.35, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }))
    halo.rotation.x = -Math.PI / 2
    halo.position.set(p.x, 0.27, p.z)
    group.add(halo)
    if (k < 8) labels.push({ text: d.title, x: p.x, y: 0.25 + c.height + 0.45, z: p.z, kind: 'done' })
  })
  if (facts.done.length === 0) labels.push({ text: 'Nothing finished yet this hour', x: 0, y: 1, z: 0, kind: 'empty' })
  return scenery(group, labels)
}

export function WorldLenses({ stations, shift, reduced, api, labels }: Props): JSX.Element {
  const camera = useThree((s) => s.camera)
  const kit = useMemo(() => {
    const uniforms: Record<string, THREE.IUniform> = {
      uElapsed: { value: 1e9 }, uFly: { value: MORPH_MS - MORPH_STAGGER_MS }, uStagger: { value: MORPH_STAGGER_MS },
      uTime: { value: 0 }, uBob: { value: 1 }, uOpacity: { value: 0 }
    }
    const agentGeo = new THREE.IcosahedronGeometry(0.5, 1)
    const fileGeo = new THREE.BoxGeometry(1, 1, 1)
    const doneGeo = new THREE.OctahedronGeometry(1, 0)
    doneGeo.scale(1, 0.5, 1)
    const beaconGeo = new THREE.CylinderGeometry(0.02, 0.06, 4.5, 12, 1, true)
    beaconGeo.translate(0, 2.25, 0)
    const beacons = new THREE.InstancedMesh(beaconGeo, new THREE.MeshBasicMaterial({ color: WAIT, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), MAX_AGENTS)
    beacons.frustumCulled = false
    beacons.count = 0
    // M714. The lens floor, under every lens's scenery and faded with it.
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 0 }, uRadius: { value: 40 }, uColor: { value: new THREE.Color('#4fd0d8') } },
      vertexShader: GRID_VERTEX, fragmentShader: GRID_FRAGMENT, transparent: true, depthWrite: false, toneMapped: false
    }))
    grid.rotation.x = -Math.PI / 2
    grid.position.y = 0.004
    grid.frustumCulled = false
    grid.renderOrder = -1
    return {
      uniforms,
      agents: tokenSet('agent', agentGeo, MAX_AGENTS, uniforms),
      files: tokenSet('file', fileGeo, FILE_TOKENS_MAX, uniforms),
      done: tokenSet('done', doneGeo, DONE_MAX, uniforms),
      beacons,
      grid
    }
  }, [])
  const group = useRef<THREE.Group>(null)
  const sceneryRef = useRef<Scenery | null>(null)
  const gl = useThree((s) => s.gl)
  // M714. The pointer over the lens layer: where it is (for the hover), and where a press began (a click, not a drag).
  const pointer = useRef({ x: -1, y: -1, inside: false, downX: 0, downY: 0, down: false, click: null as { x: number; y: number } | null, hover: null as LensPick | null, litAt: -1, span: 8, pose: null as ReturnType<typeof lensPose> | null, framedAt: -1 })
  const state = useRef({ morphAt: -Infinity, switchAt: NaN, refreshAt: -Infinity, factsAt: -Infinity, facts: null as LensFacts | null, web: undefined as Map<string, { x: number; y: number; z: number }> | undefined, to: 'studio' as Lens, from: 'studio' as Lens })
  const pool = useRef<HTMLSpanElement[]>([])
  const v = useMemo(() => new THREE.Vector3(), [])
  const stationsRef = useRef(stations)
  stationsRef.current = stations
  const shiftRef = useRef(shift)
  shiftRef.current = shift

  useEffect(() => () => {
    for (const s of [kit.agents, kit.files, kit.done]) { s.mesh.geometry.dispose(); (s.mesh.material as THREE.Material).dispose() }
    kit.beacons.geometry.dispose()
    ;(kit.beacons.material as THREE.Material).dispose()
    kit.grid.geometry.dispose()
    ;(kit.grid.material as THREE.Material).dispose()
    sceneryRef.current?.dispose()
    sceneryRef.current = null
    for (const el of pool.current) el.remove()
    pool.current = []
  }, [kit])

  // M714. A click on a token in a lens picks it; a click on nothing lets the pick go. A press that
  // travelled is the camera being dragged, never a pick. Resolved in the frame, where the tokens'
  // drawn places are known (they are placed on the GPU, so a raycast would hit nothing).
  useEffect(() => {
    const el = gl.domElement
    const local = (e: PointerEvent): { x: number; y: number } => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const move = (e: PointerEvent): void => { const p = local(e); pointer.current.x = p.x; pointer.current.y = p.y; pointer.current.inside = true }
    const leave = (): void => { pointer.current.inside = false }
    const down = (e: PointerEvent): void => { if (e.button !== 0) return; const p = local(e); pointer.current.downX = p.x; pointer.current.downY = p.y; pointer.current.down = true }
    const up = (e: PointerEvent): void => {
      if (!pointer.current.down || e.button !== 0) return
      pointer.current.down = false
      const p = local(e)
      if (Math.hypot(p.x - pointer.current.downX, p.y - pointer.current.downY) < 5) pointer.current.click = p
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up)
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointerup', up)
      el.style.cursor = ''
    }
  }, [gl])

  useFrame((frame, delta) => {
    const g = group.current
    if (!g) return
    const now = performance.now()
    const sw = lensSwitch()
    const st = state.current
    const lens = getLens()
    const elapsedSince = now - st.morphAt
    // At rest in the Studio the lens layer does nothing at all.
    if (lens === 'studio' && st.to === 'studio' && elapsedSince > MORPH_MS + STUDIO_FADE_MS) {
      if (g.visible) {
        g.visible = false
        sceneryRef.current?.dispose()
        if (sceneryRef.current) g.remove(sceneryRef.current.group)
        sceneryRef.current = null
        for (const el of pool.current) el.style.opacity = '0'
      }
      if (sw.at === st.switchAt) return
    }
    g.visible = true

    const switched = sw.at !== st.switchAt
    if (switched || now - st.factsAt > FACTS_MS || st.facts === null) {
      const ctx = getWorldContext()
      const ids = stationsRef.current.map((s) => s.agentId).slice(0, MAX_AGENTS)
      const taskOf = new Map<string, string>()
      for (const t of ctx.tasks) if (t.state !== 'done') for (const m of t.members) if (!taskOf.has(m)) taskOf.set(m, t.id)
      const wnow = worldNow()
      const map = getCityMap()
      st.facts = lensFacts({
        root: map.root,
        lines: new Map(map.files.map((f) => [f.path, f.lines])),
        agents: ids.map((id) => {
          const r = getAgent(id)
          return { id, name: r?.name ?? id, status: r?.status ?? 'idle', taskId: taskOf.get(id) ?? null }
        }),
        journal: getJournal().filter((e) => e.at <= wnow),
        tasks: ctx.tasks,
        handoffs: ctx.handoffs,
        now: wnow
      })
      st.factsAt = now
    }
    const facts = st.facts!
    const repo: readonly RepoFile[] = getCityMap().files
    const order = stationsRef.current.map((s) => s.agentId)
    // A token is a lamp, not a shell: a dark shell tint is lifted so every agent reads on the night floor.
    const agentTints = facts.agents.map((a) => lifted(robotTint(a.id, order)))

    if (switched || (lens !== 'studio' && now - st.refreshAt > REFRESH_MS)) {
      const elapsed = now - st.morphAt
      let layout: Layout
      if (lens === 'web') { layout = webLayout(facts, st.web, st.web ? 60 : 200); st.web = webMemory(facts, layout) }
      else if (lens === 'city') layout = cityLayout(facts, repo).layout
      else if (lens === 'river') layout = riverLayout(facts)
      else if (lens === 'hall') layout = hallLayout(facts)
      else layout = studioLayout(facts, stationsRef.current, shiftRef.current)
      // A switch ripples out from the middle; a refresh inside a lens moves everything at once.
      const ripple = (places: readonly Place[]): number[] => (switched ? staggerDelays(places, { x: 0, z: 0 }, reduced) : places.map(() => 0))
      const fileTints = facts.files.map((f) => {
        if (f.conflict) return FAIL
        const w = [...f.touches].reverse().find((x) => x.write)
        if (!w) return FILE_READ
        const i = facts.agents.findIndex((a) => a.id === w.agentId)
        return new THREE.Color(FILE_PALE).lerp(new THREE.Color(agentTints[i] ?? FILE_PALE), 0.45).getStyle()
      })
      retarget(kit.agents, facts.agents.map((a) => a.id), layout.agents, agentTints, ripple(layout.agents), facts.agents.map((a) => agentHeat(facts, a.id, facts.now)), elapsed, reduced)
      retarget(kit.files, facts.files.map((f) => f.path), layout.files, fileTints, ripple(layout.files), facts.files.map((f) => heatOf(f, facts.now)), elapsed, reduced)
      retarget(kit.done, facts.done.map((d) => d.id), layout.done, facts.done.map(() => DONE), ripple(layout.done), facts.done.map(() => 1), elapsed, reduced)
      pointer.current.litAt = -1
      pointer.current.span = layout.span
      st.morphAt = now
      st.refreshAt = now
      if (switched) {
        st.from = sw.from
        st.to = lens
        st.switchAt = sw.at
        // (2) apply adds the Studio's shift back; a lens is centred on the origin.
        if (lens !== 'studio') {
          // M714. The City frames the busy blocks and the drones over them, not the whole repository.
          const busy = lens === 'city' ? activeFrame([...layout.files, ...layout.agents]) : null
          const pose = lensPose(lens, busy?.span ?? layout.span)
          if (busy) pose.target = { x: busy.x, z: busy.z }
          pointer.current.pose = pose
          const cam = { tier: 'plan' as const, target: { x: pose.target.x - (shiftRef.current?.[0] ?? 0), z: pose.target.z - (shiftRef.current?.[2] ?? 0) }, distance: pose.distance, pitch: pose.pitch }
          if (pose.azimuth !== null && api.current?.look) api.current.look(cam, pose.azimuth)
          else api.current?.apply(cam)
        } else api.current?.fit()
      }
      // (3) the old scenery is freed before the new one is built.
      if (sceneryRef.current) { g.remove(sceneryRef.current.group); sceneryRef.current.dispose(); sceneryRef.current = null }
      const next = lens === 'web' ? webScenery(facts, layout, agentTints)
        : lens === 'city' ? cityScenery(facts, repo, agentTints)
          : lens === 'river' ? riverScenery(facts)
            : lens === 'hall' ? hallScenery(facts) : null
      if (next) { g.add(next.group); sceneryRef.current = next }
    }

    // The tokens: one uniform write each.
    const elapsed = now - st.morphAt
    const u = kit.uniforms
    u['uElapsed']!.value = elapsed
    u['uFly']!.value = reduced ? 1 : MORPH_MS - MORPH_STAGGER_MS
    u['uTime']!.value = frame.clock.elapsedTime
    u['uBob']!.value = reduced ? 0 : 1
    const sinceSwitch = now - st.switchAt
    let opacity = 1
    if (st.to === 'studio') opacity = 1 - Math.min(1, Math.max(0, (sinceSwitch - (reduced ? 0 : MORPH_MS - STUDIO_FADE_MS)) / (reduced ? REDUCED_FADE_MS : STUDIO_FADE_MS)))
    else if (st.from === 'studio' && reduced) opacity = Math.min(1, sinceSwitch / REDUCED_FADE_MS)
    u['uOpacity']!.value = opacity

    // The lens's own scenery, faded in after the tokens land.
    const fade = st.to === 'studio' ? 0 : sceneryIn(sinceSwitch, reduced)
    const sc = sceneryRef.current
    if (sc) {
      sc.group.visible = fade > 0.001
      sc.group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined
        if (m && (m as THREE.ShaderMaterial).userData['flow']) {
          const sm = m as THREE.ShaderMaterial
          sm.uniforms['uOpacity']!.value = fade
          sm.uniforms['uTime']!.value = reduced ? 0 : frame.clock.elapsedTime
        } else if (m && typeof m.userData['base'] === 'number') m.opacity = m.userData['base'] * fade
        const spin = o.userData['spin'] as number | undefined
        if (spin !== undefined && !reduced) o.rotation.y += spin * delta
      })
    }

    // M714. The floor grid fades with the scenery and reaches as far as the lens's layout does.
    const gm = kit.grid.material as THREE.ShaderMaterial
    gm.uniforms['uOpacity']!.value = fade
    gm.uniforms['uRadius']!.value = Math.max(24, pointer.current.span * 2.2)
    kit.grid.visible = fade > 0.001

    // M714. Re-light the tokens when the pick or the find moved, or the tokens were retargeted.
    const pick = getPick()
    if (pointer.current.litAt !== inspectVersion()) {
      const lit = litKeys(facts, pick, getFind())
      for (const set of [kit.agents, kit.files, kit.done]) relight(set, lit, pick)
      pointer.current.litAt = inspectVersion()
      // A pick out of frame (a link in the card, a find) is brought into view; one in view is left where it is.
      // Once per pick, never on a refresh: a person who panned away from it has their reason.
      const framed = pointer.current.framedAt === inspectVersion()
      pointer.current.framedAt = inspectVersion()
      if (!framed && pick !== null && st.to !== 'studio' && pointer.current.pose) {
        const set = pick.kind === 'agent' ? kit.agents : pick.kind === 'file' ? kit.files : kit.done
        const i = set.keys.indexOf(pick.key)
        if (i >= 0) {
          const p = placeAt(set, i, elapsed, reduced)
          v.set(p.x, p.y, p.z).project(camera)
          if (v.z > 1 || Math.abs(v.x) > 0.8 || Math.abs(v.y) > 0.8) {
            const pose = pointer.current.pose
            api.current?.apply({ tier: 'plan', target: { x: p.x - (shiftRef.current?.[0] ?? 0), z: p.z - (shiftRef.current?.[2] ?? 0) }, distance: pose.distance, pitch: pose.pitch })
          }
        }
      }
    }

    // M714. Hover and click, tested in screen space against where each token is drawn now.
    const pt = pointer.current
    const fw = frame.size.width, fh = frame.size.height
    const tokens = (): ScreenToken[] => {
      const out: ScreenToken[] = []
      for (const set of [kit.agents, kit.files, kit.done]) {
        for (let i = 0; i < set.mesh.count; i++) {
          const p = placeAt(set, i, elapsed, reduced)
          if (p.s <= 0.001) continue
          const half = (p.s * Math.max(1, p.t)) / 2
          v.set(p.x, p.y, p.z).project(camera)
          if (v.z > 1) continue
          const cx = ((v.x + 1) / 2) * fw, cy = ((1 - v.y) / 2) * fh
          v.set(p.x + half, p.y, p.z).project(camera)
          const r = Math.hypot(((v.x + 1) / 2) * fw - cx, ((1 - v.y) / 2) * fh - cy)
          out.push({ kind: set.kind, key: set.keys[i]!, x: cx, y: cy, r })
        }
      }
      return out
    }
    if (st.to !== 'studio' && opacity > 0.5) {
      if (pt.click) setPick(pickNearest(tokens(), pt.click.x, pt.click.y))
      pt.hover = pt.inside && !pt.down ? pickNearest(tokens(), pt.x, pt.y) : null
    } else pt.hover = null
    pt.click = null
    const cursor = pt.hover ? 'pointer' : ''
    if (gl.domElement.style.cursor !== cursor) gl.domElement.style.cursor = cursor

    // Beacons over every agent waiting on a person, wherever the lens put it.
    let b = 0
    const dummy = new THREE.Object3D()
    facts.agents.forEach((a, i) => {
      if (a.status !== 'waiting_approval' || st.to === 'studio' || i >= kit.agents.mesh.count) return
      const p = placeAt(kit.agents, i, elapsed, reduced)
      dummy.position.set(p.x, p.y, p.z)
      dummy.scale.set(1, reduced ? 1 : 0.92 + 0.08 * Math.sin(frame.clock.elapsedTime * 2), 1)
      dummy.updateMatrix()
      kit.beacons.setMatrixAt(b++, dummy.matrix)
    })
    kit.beacons.count = b
    kit.beacons.instanceMatrix.needsUpdate = true
    ;(kit.beacons.material as THREE.MeshBasicMaterial).opacity = 0.5 * opacity

    // (4) Labels: agents follow their tokens; scenery labels wait for the scenery.
    const layer = labels.current
    if (!layer) return
    const all: (Label & { alpha: number })[] = []
    if (st.to !== 'studio') {
      facts.agents.forEach((a, i) => {
        if (i >= kit.agents.mesh.count) return
        const p = placeAt(kit.agents, i, elapsed, reduced)
        // M714. An agent outside the answer keeps its name, faintly, so the picture is still navigable.
        const dim = (set: TokenSet): number => ((set.state.array as Float32Array)[i * 2 + 1]! < 0.5 ? 0.35 : 1)
        all.push({ text: a.name, x: p.x, y: p.y + p.s * 0.9 + 0.25, z: p.z, kind: 'agent', ...(a.status === 'waiting_approval' ? { tone: 'needs-you' as const } : {}), alpha: opacity * dim(kit.agents) })
      })
      for (const l of sc?.labels ?? []) all.push({ ...l, alpha: fade })
      // M714. The answer, named: the files and finished things a pick or a find lights (up to a dozen).
      const asked = getFind().trim() !== ''
      if (pick !== null || asked) {
        const lit = litKeys(facts, pick, getFind())
        let named = 0
        for (const set of [kit.files, kit.done]) {
          set.keys.forEach((key, i) => {
            if (named >= 12 || !lit?.has(`${set.kind}:${key}`)) return
            const p = placeAt(set, i, elapsed, reduced)
            const text = set.kind === 'file' ? (facts.files.find((f) => f.path === key)?.name ?? key) : (facts.done.find((d) => d.id === key)?.title ?? key)
            all.push({ text, x: p.x, y: p.y + (p.s * (p.t ?? 1)) / 2 + 0.35, z: p.z, kind: 'lit', alpha: fade })
            named++
          })
        }
      }
      const hv = pt.hover
      if (hv !== null && hv.kind !== 'agent') {
        const set = hv.kind === 'file' ? kit.files : kit.done
        const i = set.keys.indexOf(hv.key)
        if (i >= 0) {
          const p = placeAt(set, i, elapsed, reduced)
          const text = hv.kind === 'file' ? hv.key : (facts.done.find((d) => d.id === hv.key)?.title ?? hv.key)
          all.push({ text, x: p.x, y: p.y + (p.s * (p.t ?? 1)) / 2 + 0.5, z: p.z, kind: 'hover', alpha: 1 })
        }
      }
    }
    const w = frame.size.width, h = frame.size.height
    while (pool.current.length < all.length) {
      const el = document.createElement('span')
      el.className = 'world-lenses-label'
      layer.appendChild(el)
      pool.current.push(el)
    }
    pool.current.forEach((el, i) => {
      const l = all[i]
      if (!l || l.alpha <= 0.01) { if (el.style.opacity !== '0') el.style.opacity = '0'; return }
      v.set(l.x, l.y, l.z).project(camera)
      if (v.z > 1) { el.style.opacity = '0'; return }
      if (el.textContent !== l.text) el.textContent = l.text
      if (el.dataset['kind'] !== l.kind) el.dataset['kind'] = l.kind
      if (l.tone === undefined) delete el.dataset['tone']
      else if (el.dataset['tone'] !== l.tone) el.dataset['tone'] = l.tone
      el.style.opacity = String(l.alpha)
      el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`
    })
  })

  return (
    <group ref={group} visible={false}>
      <primitive object={kit.agents.mesh} />
      <primitive object={kit.files.mesh} />
      <primitive object={kit.done.mesh} />
      <primitive object={kit.beacons} />
      <primitive object={kit.grid} />
    </group>
  )
}
