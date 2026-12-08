import { useEffect, useMemo, useRef, type JSX } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { getAgent, worldNow } from './agent-world-store'
import { getWorldContext } from './world-context-store'
import { standsAt, ROBOT_HEAD_Y, type Station } from './world-scene'
import { toneHex } from './world-palette'
import { agentWord } from '@renderer/panels/panel-state'
import { ACTIVITY_VERB } from './world-activity'
import { agentMoments, DRONE_MAX, momentProgress, TEST_TICKS, type AgentMoments, type Hologram } from './world-moments'
import { HOLO_FRAGMENT, HOLO_VERTEX, holoUniforms } from './world-shaders'

/**
 * M707. The room made alive: what leaves a robot's body when the store says so
 * (world-moments.ts decides; this only draws). One component, a handful of
 * instanced meshes and one texture atlas, so twenty robots cost the same few
 * draw calls as two:
 *
 * - the BEACON, an amber column into the sky over a robot that waits on a
 *   person — seen from anywhere in the room, and from the minimap;
 * - the HOLOGRAM over the desk, the verb and the file the hands are on, painted
 *   into one 2048×1024 atlas (16 slots of 512×256) at most 4 times a second and
 *   only when its words change;
 * - DRONES, one per sub-agent out, tethered to the head, parked under reduced motion;
 * - the TEST RING, a tick per finished test run (pass or fail tone) and a
 *   pulsing one while a run is open;
 * - MOTES round a thinking head, SPARKS for a stop, the ARRIVAL column, the
 *   handoff PACKET flying its arc;
 * - the BACKPACK (context used) and the FUEL RING (spent of the cap), the
 *   inspector layer worn on the body; no cap, no ring.
 *
 * Load-bearing, each silent if broken:
 * (1) Every state colour is `toneHex(tone)` — the Tone through state-palette —
 *     never a literal (`wl.tone.1` reads this file).
 * (2) The atlas is ONE CanvasTexture for every hologram; a texture per desk
 *     uploads per desk and is the leak the soak caught in December (M706 build log).
 *     Everything allocated here is disposed in the effect cleanup.
 * (3) Nothing here writes React state per frame: the moments are recomputed
 *     into refs 10 times a second and the meshes are written in `useFrame`.
 */

const MAX = 32
const HOLO_SLOTS = 16
const SLOT_W = 512
const SLOT_H = 256
const BEACON_H = 14
const TICK_R = 1.15
const MOTES = 6
const FUEL_SEGS = 24
const FUEL_R = 0.78

const WAIT = toneHex('needs-you')
const BUSY = toneHex(agentWord('busy').tone)
const DONE = toneHex('done')
const FAIL = toneHex('exited')

interface Props {
  stations: readonly Station[]
  reduced: boolean
  /** The tier lets particles run (motes, sparks). Flat draws their still end state. */
  particles: boolean
  /** Hidden while another lens shows (the lens draws its own beacons over its tokens). */
  visible: boolean
}

const dummy = new THREE.Object3D()
const col = new THREE.Color()
const failCol = new THREE.Color(FAIL)

function forward(facing: number): { x: number; z: number } {
  return { x: Math.sin(facing), z: Math.cos(facing) }
}

/** Paint one hologram slot: the verb large, the file under it, the folder small. */
function paintSlot(ctx: CanvasRenderingContext2D, slot: number, h: Hologram): void {
  const x0 = (slot % 4) * SLOT_W
  const y0 = Math.floor(slot / 4) * SLOT_H
  ctx.clearRect(x0, y0, SLOT_W, SLOT_H)
  ctx.save()
  ctx.translate(x0, y0)
  ctx.strokeStyle = 'rgba(166,246,255,0.9)'
  ctx.lineWidth = 4
  ctx.strokeRect(10, 10, SLOT_W - 20, SLOT_H - 20)
  ctx.fillStyle = 'rgba(91,225,230,0.12)'
  ctx.fillRect(12, 12, SLOT_W - 24, SLOT_H - 24)
  ctx.fillStyle = '#dffcff'
  ctx.font = '600 44px Inter, system-ui, sans-serif'
  ctx.textBaseline = 'top'
  ctx.fillText(ACTIVITY_VERB[h.activity] ?? '', 34, 34, SLOT_W - 68)
  ctx.font = '600 52px Inter, system-ui, sans-serif'
  ctx.fillText(h.line, 34, 104, SLOT_W - 68)
  if (h.dir !== '') {
    ctx.fillStyle = 'rgba(223,252,255,0.7)'
    ctx.font = '400 32px Inter, system-ui, sans-serif'
    ctx.fillText(h.dir, 34, 176, SLOT_W - 68)
  }
  ctx.restore()
}

export function WorldMoments({ stations, reduced, particles, visible }: Props): JSX.Element {
  const camera = useThree((s) => s.camera)
  const kit = useMemo(() => {
    const beaconGeo = new THREE.CylinderGeometry(0.05, 0.16, BEACON_H, 16, 1, true)
    beaconGeo.translate(0, BEACON_H / 2, 0)
    const beaconMat = new THREE.MeshBasicMaterial({ color: WAIT, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })
    const beacons = new THREE.InstancedMesh(beaconGeo, beaconMat, MAX)
    beacons.frustumCulled = false

    const canvas = document.createElement('canvas')
    canvas.width = SLOT_W * 4
    canvas.height = SLOT_H * 4
    const atlas = new THREE.CanvasTexture(canvas)
    atlas.colorSpace = THREE.SRGBColorSpace
    const holoGeo = new THREE.PlaneGeometry(1.5, 0.75)
    const slotAttr = new THREE.InstancedBufferAttribute(new Float32Array(HOLO_SLOTS), 1)
    holoGeo.setAttribute('aSlot', slotAttr)
    const holoMat = new THREE.ShaderMaterial({
      uniforms: holoUniforms(atlas),
      vertexShader: HOLO_VERTEX,
      fragmentShader: HOLO_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false
    })
    const holos = new THREE.InstancedMesh(holoGeo, holoMat, HOLO_SLOTS)
    holos.frustumCulled = false

    const droneGeo = new THREE.OctahedronGeometry(0.13, 0)
    const droneMat = new THREE.MeshStandardMaterial({ color: '#e8eef8', emissive: '#9feaf2', emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.4 })
    const drones = new THREE.InstancedMesh(droneGeo, droneMat, MAX * DRONE_MAX)
    drones.frustumCulled = false
    const tetherGeo = new THREE.BufferGeometry()
    const tetherPos = new Float32Array(MAX * DRONE_MAX * 6)
    tetherGeo.setAttribute('position', new THREE.BufferAttribute(tetherPos, 3))
    const tethers = new THREE.LineSegments(tetherGeo, new THREE.LineBasicMaterial({ color: '#e8eef8', transparent: true, opacity: 0.45, toneMapped: false }))
    tethers.frustumCulled = false

    const tickGeo = new THREE.BoxGeometry(0.16, 0.05, 0.08)
    const tickMat = new THREE.MeshBasicMaterial({ toneMapped: false })
    const ticks = new THREE.InstancedMesh(tickGeo, tickMat, MAX * (TEST_TICKS + 1))
    ticks.frustumCulled = false

    const pointsGeo = new THREE.BufferGeometry()
    const pointPos = new Float32Array(MAX * (MOTES + 12) * 3)
    const pointCol = new Float32Array(MAX * (MOTES + 12) * 3)
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(pointPos, 3))
    pointsGeo.setAttribute('color', new THREE.BufferAttribute(pointCol, 3))
    const points = new THREE.Points(pointsGeo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }))
    points.frustumCulled = false

    const packGeo = new THREE.BoxGeometry(0.22, 0.34, 0.12)
    packGeo.translate(0, 0.17, 0)
    const packs = new THREE.InstancedMesh(packGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX)
    packs.frustumCulled = false

    const columnGeo = new THREE.CylinderGeometry(0.55, 0.55, 3, 24, 1, true)
    columnGeo.translate(0, 1.5, 0)
    const columns = new THREE.InstancedMesh(columnGeo, new THREE.MeshBasicMaterial({ color: '#9feaf2', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }), MAX)
    columns.frustumCulled = false

    const packetGeo = new THREE.SphereGeometry(0.14, 12, 8)
    const packets = new THREE.InstancedMesh(packetGeo, new THREE.MeshBasicMaterial({ color: '#dffcff', toneMapped: false }), MAX)
    packets.frustumCulled = false

    // The fuel ring: FUEL_SEGS short arcs round the feet, lit up to spent / cap. One mesh for every robot.
    const fuelGeo = new THREE.BoxGeometry(0.12, 0.03, 0.05)
    const fuel = new THREE.InstancedMesh(fuelGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), MAX * FUEL_SEGS)
    fuel.frustumCulled = false
    // Each tinted mesh has its colour buffer before the first draw: one made later is never compiled in.
    const white = new THREE.Color('#ffffff')
    for (const [mesh, n] of [[ticks, MAX * (TEST_TICKS + 1)], [packs, MAX], [fuel, MAX * FUEL_SEGS]] as const) for (let i = 0; i < n; i++) mesh.setColorAt(i, white)
    return { beacons, holos, slotAttr, atlas, canvas, drones, tethers, tetherPos, ticks, points, pointPos, pointCol, packs, columns, packets, fuel }
  }, [])

  // (2): everything above is ours to free.
  useEffect(() => () => {
    for (const o of [kit.beacons, kit.holos, kit.drones, kit.ticks, kit.packs, kit.columns, kit.packets, kit.fuel]) {
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
      o.dispose()
    }
    kit.tethers.geometry.dispose(); (kit.tethers.material as THREE.Material).dispose()
    kit.points.geometry.dispose(); (kit.points.material as THREE.Material).dispose()
    kit.atlas.dispose()
  }, [kit])

  const stationsRef = useRef(stations)
  stationsRef.current = stations
  const moments = useRef<AgentMoments[]>([])
  const lastCompute = useRef(-Infinity)
  const lastPaint = useRef(-Infinity)
  const seen = useRef<Map<string, number>>(new Map())
  const slots = useRef<Map<string, { slot: number; key: string }>>(new Map())
  const opened = useRef(true)

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const all = [kit.beacons, kit.holos, kit.drones, kit.tethers, kit.ticks, kit.points, kit.packs, kit.columns, kit.packets, kit.fuel]
    for (const o of all) o.visible = visible
    if (!visible) return
    const now = worldNow()
    const list = stationsRef.current
    // (3) Recompute the facts ten times a second; animate every frame.
    if (t - lastCompute.current > 0.1) {
      lastCompute.current = t
      const ctx = getWorldContext()
      const next: AgentMoments[] = []
      for (const station of list) {
        const record = getAgent(station.agentId)
        if (record === undefined) continue
        if (!seen.current.has(station.agentId)) seen.current.set(station.agentId, opened.current ? -Infinity : now)
        next.push(agentMoments({
          record,
          now,
          firstSeenAt: seen.current.get(station.agentId),
          handoffs: ctx.handoffs
        }))
      }
      opened.current = false
      moments.current = next
    }
    const byId = new Map(list.map((s) => [s.agentId, s]))
    const breath = reduced ? 1 : 0.75 + Math.sin(t * Math.PI) * 0.25

    // Beacons.
    let nb = 0
    for (const m of moments.current) {
      if (!m.beacon) continue
      const s = byId.get(m.agentId)
      if (s === undefined || nb >= MAX) continue
      const at = standsAt(s)
      dummy.position.set(at.x, ROBOT_HEAD_Y + 0.6, at.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      kit.beacons.setMatrixAt(nb++, dummy.matrix)
    }
    kit.beacons.count = nb
    kit.beacons.instanceMatrix.needsUpdate = true
    ;(kit.beacons.material as THREE.MeshBasicMaterial).opacity = 0.32 * breath

    // Holograms: a stable slot per agent while it has one; repaint on change, at most 4 Hz.
    const want = new Map<string, Hologram>()
    for (const m of moments.current) if (m.hologram !== null) want.set(m.agentId, m.hologram)
    for (const [id] of slots.current) if (!want.has(id)) slots.current.delete(id)
    const used = new Set([...slots.current.values()].map((v) => v.slot))
    const paint = t - lastPaint.current > 0.25
    const g = kit.canvas.getContext('2d')
    let dirty = false
    for (const [id, h] of want) {
      const key = `${h.activity}|${h.line}|${h.dir}`
      let entry = slots.current.get(id)
      if (entry === undefined) {
        let free = 0
        while (used.has(free) && free < HOLO_SLOTS) free++
        if (free >= HOLO_SLOTS) continue
        used.add(free)
        entry = { slot: free, key: '' }
        slots.current.set(id, entry)
      }
      if (entry.key !== key && paint && g !== null) {
        paintSlot(g, entry.slot, h)
        entry.key = key
        dirty = true
      }
    }
    if (dirty) { kit.atlas.needsUpdate = true; lastPaint.current = t }
    let nh = 0
    for (const [id, entry] of slots.current) {
      const s = byId.get(id)
      if (s === undefined || entry.key === '') continue
      const desk = s.desk ?? standsAt(s)
      const f = forward(standsAt(s).facing)
      dummy.position.set(desk.x + f.x * 0.25, 2.25 + (reduced ? 0 : Math.sin(t * 1.3 + entry.slot) * 0.04), desk.z + f.z * 0.25)
      dummy.quaternion.copy(camera.quaternion)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      kit.holos.setMatrixAt(nh, dummy.matrix)
      kit.slotAttr.setX(nh, entry.slot)
      nh++
    }
    kit.holos.count = nh
    kit.holos.instanceMatrix.needsUpdate = true
    kit.slotAttr.needsUpdate = true
    ;(kit.holos.material as THREE.ShaderMaterial).uniforms.uTime!.value = reduced ? 0 : t

    // Drones and their tethers; test ticks; packs; motes and sparks; arrival columns; packets.
    let nd = 0
    let nt = 0
    let np = 0
    let npk = 0
    let nc = 0
    let npt = 0
    let nf = 0
    for (const m of moments.current) {
      const s = byId.get(m.agentId)
      if (s === undefined) continue
      const at = standsAt(s)
      const f = forward(at.facing)
      for (let i = 0; i < Math.min(DRONE_MAX, m.drones) && nd < MAX * DRONE_MAX; i++) {
        const a = (reduced ? 0 : t * 0.9) + (i / Math.max(1, Math.min(DRONE_MAX, m.drones))) * Math.PI * 2
        const r = reduced ? 0.5 + i * 0.3 : 1.0
        const x = at.x + Math.cos(a) * r
        const z = at.z + Math.sin(a) * r
        const y = reduced ? 0.3 : ROBOT_HEAD_Y + 1.1 + i * 0.25
        dummy.position.set(x, y, z)
        dummy.rotation.set(0, reduced ? 0 : t * 2 + i, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        kit.drones.setMatrixAt(nd, dummy.matrix)
        kit.tetherPos.set([at.x, ROBOT_HEAD_Y + 0.25, at.z, x, y, z], nd * 6)
        nd++
      }
      const total = m.ticks.length + (m.testing ? 1 : 0)
      for (let i = 0; i < total && nt < MAX * (TEST_TICKS + 1); i++) {
        const a = Math.atan2(f.x, f.z) + Math.PI + ((i - (total - 1) / 2) * Math.PI) / (TEST_TICKS + 2)
        dummy.position.set(at.x + Math.sin(a) * TICK_R, 0.05, at.z + Math.cos(a) * TICK_R)
        dummy.rotation.set(0, a, 0)
        const pending = i === m.ticks.length
        const s2 = pending && !reduced ? 0.7 + Math.sin(t * 6) * 0.3 : 1
        dummy.scale.set(s2, 1, s2)
        dummy.updateMatrix()
        kit.ticks.setMatrixAt(nt, dummy.matrix)
        kit.ticks.setColorAt(nt, col.set(pending ? BUSY : m.ticks[i]!.ok ? DONE : FAIL))
        nt++
      }
      // The backpack: context used, from the publisher's facts; absent when the feed never said.
      const facts = getWorldContext().facts[m.agentId]
      if (facts?.contextPct !== undefined && np < MAX) {
        const pct = Math.min(1, Math.max(0.04, facts.contextPct / 100))
        dummy.position.set(at.x - f.x * 0.32, 0.72, at.z - f.z * 0.32)
        dummy.rotation.set(0, at.facing, 0)
        dummy.scale.set(1, pct, 1)
        dummy.updateMatrix()
        kit.packs.setMatrixAt(np, dummy.matrix)
        kit.packs.setColorAt(np, col.set(facts.held !== undefined ? WAIT : facts.contextPct >= 80 ? '#dffcff' : '#6f8aa0'))
        np++
      }
      // The fuel ring: only with a cap (rest never states a zero, and no cap is no ring).
      if (facts?.spentUsd !== undefined && facts.capUsd !== undefined && facts.capUsd > 0) {
        const lit = Math.round(Math.min(1, facts.spentUsd / facts.capUsd) * FUEL_SEGS)
        for (let i = 0; i < FUEL_SEGS && nf < MAX * FUEL_SEGS; i++) {
          const a = (i / FUEL_SEGS) * Math.PI * 2
          dummy.position.set(at.x + Math.sin(a) * FUEL_R, 0.03, at.z + Math.cos(a) * FUEL_R)
          dummy.rotation.set(0, a + Math.PI / 2, 0)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          kit.fuel.setMatrixAt(nf, dummy.matrix)
          kit.fuel.setColorAt(nf, col.set(i < lit ? (lit >= FUEL_SEGS ? WAIT : '#dffcff') : '#2a3242'))
          nf++
        }
      }
      if (particles && m.motes > 0) {
        for (let i = 0; i < m.motes && npt < MAX * (MOTES + 12); i++) {
          const a = (reduced ? 0 : t * 1.4) + (i / m.motes) * Math.PI * 2
          kit.pointPos.set([at.x + Math.cos(a) * 0.5, ROBOT_HEAD_Y + 0.45 + Math.sin(a * 2) * 0.08, at.z + Math.sin(a) * 0.5], npt * 3)
          kit.pointCol.set([0.85, 0.97, 1], npt * 3)
          npt++
        }
      }
      for (const p of m.playing) {
        const k = momentProgress(p, now)
        if (k === null) continue
        if (p.kind === 'spark' && particles) {
          for (let i = 0; i < 12 && npt < MAX * (MOTES + 12); i++) {
            const a = i * 2.399
            const r = reduced ? 0.4 : 0.2 + k * 0.9
            const c = failCol
            kit.pointPos.set([at.x + Math.cos(a) * r, ROBOT_HEAD_Y + 0.3 + (reduced ? 0 : (1 - k) * 0.6 - k * k * 0.8), at.z + Math.sin(a) * r], npt * 3)
            kit.pointCol.set([c.r * (1 - k), c.g * (1 - k), c.b * (1 - k)], npt * 3)
            npt++
          }
        } else if (p.kind === 'arrive' && nc < MAX) {
          dummy.position.set(at.x, 0, at.z)
          dummy.rotation.set(0, 0, 0)
          dummy.scale.set(1, reduced ? 1 : 0.3 + k, 1)
          dummy.updateMatrix()
          kit.columns.setMatrixAt(nc++, dummy.matrix)
        } else if (p.kind === 'packet-out' && p.peer !== undefined && npk < MAX) {
          const other = byId.get(p.peer)
          if (other === undefined) continue
          const to = standsAt(other)
          const e = reduced ? 1 : k
          dummy.position.set(at.x + (to.x - at.x) * e, ROBOT_HEAD_Y + 0.4 + Math.sin(Math.PI * e) * 2.2, at.z + (to.z - at.z) * e)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          kit.packets.setMatrixAt(npk++, dummy.matrix)
        }
      }
    }
    kit.drones.count = nd
    kit.drones.instanceMatrix.needsUpdate = true
    kit.tethers.geometry.setDrawRange(0, nd * 2)
    kit.tethers.geometry.attributes.position!.needsUpdate = true
    kit.ticks.count = nt
    kit.ticks.instanceMatrix.needsUpdate = true
    if (kit.ticks.instanceColor) kit.ticks.instanceColor.needsUpdate = true
    kit.packs.count = np
    kit.packs.instanceMatrix.needsUpdate = true
    if (kit.packs.instanceColor) kit.packs.instanceColor.needsUpdate = true
    kit.points.geometry.setDrawRange(0, npt)
    kit.points.geometry.attributes.position!.needsUpdate = true
    kit.points.geometry.attributes.color!.needsUpdate = true
    kit.columns.count = nc
    kit.columns.instanceMatrix.needsUpdate = true
    kit.packets.count = npk
    kit.packets.instanceMatrix.needsUpdate = true
    kit.fuel.count = nf
    kit.fuel.instanceMatrix.needsUpdate = true
    if (kit.fuel.instanceColor) kit.fuel.instanceColor.needsUpdate = true
  })

  return (
    <group name="world-moments">
      <primitive object={kit.beacons} />
      <primitive object={kit.holos} />
      <primitive object={kit.drones} />
      <primitive object={kit.tethers} />
      <primitive object={kit.ticks} />
      <primitive object={kit.points} />
      <primitive object={kit.packs} />
      <primitive object={kit.columns} />
      <primitive object={kit.packets} />
      <primitive object={kit.fuel} />
    </group>
  )
}
