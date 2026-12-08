import { useEffect, useMemo, useRef, type JSX } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { agentWord } from '@renderer/panels/panel-state'
import { getWorldContext } from './world-context-store'
import { toneHex } from './world-palette'
import { ROBOT_HEAD_Y, standsAt, type Station } from './world-scene'
import { arenaLayout, dockLayout, skyNight, standingOf } from './world-sets'
import { SKY_FRAGMENT, SKY_VERTEX } from './world-shaders'

/**
 * M712. The set pieces: the room's own weather, read from what the canvas
 * publishes (`ctx.stage`, `ctx.peers`) and drawn only while it is true.
 *
 * - the SKY, a dome whose night is the person's clock (and full night while a
 *   Tonight batch runs), stars and all; by day it IS the background colour, so
 *   the room looks as it always did;
 * - the ARENA, a ring of podiums over the table while a tournament runs, one
 *   per entrant, raised when it passes the check and sunk when it is out, each
 *   tethered to its robot;
 * - TERRARIUMS, a glass case round every robot whose agent runs in a sandboxed
 *   VM lane;
 * - the DOCK, a ring of ships above the room, one per cloud lane;
 * - TEAMMATES, a ring in a teammate's colour over the robot they are looking at.
 *
 * Load-bearing: every state colour is `toneHex` (`wl.tone.1`); every geometry
 * and material is built once and disposed with the component; instance counts
 * are written in `useFrame` from refs, never React state per frame.
 */

const MAX = 32
const PASS = toneHex('done')
const FAIL = toneHex('exited')
const RUN = toneHex(agentWord('busy').tone)

interface Props {
  stations: readonly Station[]
  /** The room's background, which the day sky equals. */
  ground: THREE.Color
  reduced: boolean
  /** The arc's radius: how far out the dock flies. */
  arcRadius: number
  /** False while another lens shows: the Studio's sets hide with it (the sky stays). */
  studio: boolean
  /** The Studio's shift: the sets stand in station coordinates, the sky round the origin. */
  shift: readonly [number, number, number] | null
}

export function WorldSets({ stations, ground, reduced, arcRadius, studio, shift }: Props): JSX.Element {
  const kit = useMemo(() => {
    const skyMat = new THREE.ShaderMaterial({
      uniforms: { uNight: { value: 0 }, uGround: { value: new THREE.Color() } },
      vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, toneMapped: false
    })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 48, 24), skyMat)
    sky.renderOrder = -10
    sky.frustumCulled = false

    const podium = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.55, 0.7, 0.35, 24), new THREE.MeshStandardMaterial({ color: '#d8dee9', roughness: 0.4, metalness: 0.3 }), MAX)
    podium.count = 0
    const crown = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX)
    crown.count = 0
    const tetherGeo = new THREE.BufferGeometry()
    tetherGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 6), 3))
    const tethers = new THREE.LineSegments(tetherGeo, new THREE.LineBasicMaterial({ color: '#9feaf2', transparent: true, opacity: 0.35, toneMapped: false }))
    tethers.frustumCulled = false

    const glass = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 2.2, 1.6), new THREE.MeshPhysicalMaterial({ color: '#bfefff', transparent: true, opacity: 0.12, roughness: 0.05, transmission: 0, depthWrite: false }), MAX)
    glass.count = 0
    const ship = new THREE.InstancedMesh(new THREE.ConeGeometry(0.35, 1.1, 6), new THREE.MeshStandardMaterial({ color: '#e8eef8', emissive: '#4fd0d8', emissiveIntensity: 0.5, roughness: 0.3, metalness: 0.6 }), 16)
    ship.count = 0
    const halo = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.035, 8, 40), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX)
    halo.count = 0
    for (const m of [podium, crown, glass, ship, halo]) m.frustumCulled = false
    // The colour buffer exists before the first draw, or the material compiles without it and never shows a tint.
    const white = new THREE.Color('#ffffff')
    for (let i = 0; i < MAX; i++) { crown.setColorAt(i, white); halo.setColorAt(i, white) }
    return { sky, podium, crown, tethers, glass, ship, halo }
  }, [])

  useEffect(() => () => {
    for (const o of [kit.sky, kit.podium, kit.crown, kit.tethers, kit.glass, kit.ship, kit.halo]) {
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
    }
  }, [kit])

  const stationsRef = useRef(stations)
  stationsRef.current = stations
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])

  useFrame((frame) => {
    const ctx = getWorldContext()
    const stage = ctx.stage
    const t = frame.clock.elapsedTime
    const u = (kit.sky.material as THREE.ShaderMaterial).uniforms
    u['uNight']!.value = stage?.tonight === true ? 1 : skyNight(Date.now())
    ;(u['uGround']!.value as THREE.Color).copy(ground)

    const at = new Map(stationsRef.current.map((s) => [s.agentId, standsAt(s)] as const))

    // The arena.
    const entrants = studio ? stage?.tournament?.entrants ?? [] : []
    const ring = arenaLayout(entrants.map((e) => ({ id: e.agentId, status: standingOf(e.state) })))
    const tpos = kit.tethers.geometry.getAttribute('position') as THREE.BufferAttribute
    let n = 0
    ring.forEach((p, i) => {
      if (n >= MAX) return
      const y = 5 + p.y + (reduced ? 0 : Math.sin(t * 1.2 + i) * 0.08)
      dummy.position.set(p.x, y, p.z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      kit.podium.setMatrixAt(n, dummy.matrix)
      dummy.position.y = y + 0.55
      dummy.rotation.y = reduced ? 0 : t * 0.8
      dummy.updateMatrix()
      kit.crown.setMatrixAt(n, dummy.matrix)
      const standing = standingOf(entrants[i]!.state)
      kit.crown.setColorAt(n, col.set(standing === 'passed' ? PASS : standing === 'failed' ? FAIL : RUN))
      const robot = at.get(entrants[i]!.agentId)
      if (robot) tpos.array.set([p.x, y - 0.2, p.z, robot.x, ROBOT_HEAD_Y + 0.3, robot.z], n * 6)
      else tpos.array.set([p.x, y, p.z, p.x, y, p.z], n * 6)
      n++
    })
    kit.podium.count = n
    kit.crown.count = n
    kit.podium.instanceMatrix.needsUpdate = true
    kit.crown.instanceMatrix.needsUpdate = true
    if (kit.crown.instanceColor) kit.crown.instanceColor.needsUpdate = true
    kit.tethers.geometry.setDrawRange(0, n * 2)
    tpos.needsUpdate = true

    // Terrariums.
    let g = 0
    for (const id of studio ? stage?.sandboxed ?? [] : []) {
      const p = at.get(id)
      if (!p || g >= MAX) continue
      dummy.position.set(p.x, 1.1, p.z)
      dummy.rotation.set(0, p.facing, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      kit.glass.setMatrixAt(g++, dummy.matrix)
    }
    kit.glass.count = g
    kit.glass.instanceMatrix.needsUpdate = true

    // The dock.
    const ships = dockLayout(studio ? Math.min(16, stage?.cloud ?? 0) : 0, arcRadius + 4)
    const turn = reduced ? 0 : t * 0.05
    ships.forEach((p, i) => {
      const c = Math.cos(turn), s = Math.sin(turn)
      dummy.position.set(p.x * c - p.z * s, p.y + (reduced ? 0 : Math.sin(t + i) * 0.15), p.x * s + p.z * c)
      dummy.rotation.set(Math.PI, 0, 0)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      kit.ship.setMatrixAt(i, dummy.matrix)
    })
    kit.ship.count = ships.length
    kit.ship.instanceMatrix.needsUpdate = true

    // Teammates looking at an agent.
    let h = 0
    for (const peer of studio ? ctx.peers : []) {
      if (!peer.active || peer.panelId === null || h >= MAX) continue
      const p = at.get(peer.panelId)
      if (!p) continue
      dummy.position.set(p.x, ROBOT_HEAD_Y + 0.75 + h * 0.02, p.z)
      dummy.rotation.set(Math.PI / 2, 0, reduced ? 0 : t * 0.6)
      dummy.scale.setScalar(1)
      dummy.updateMatrix()
      kit.halo.setMatrixAt(h, dummy.matrix)
      kit.halo.setColorAt(h, col.set(peer.color))
      h++
    }
    kit.halo.count = h
    kit.halo.instanceMatrix.needsUpdate = true
    if (kit.halo.instanceColor) kit.halo.instanceColor.needsUpdate = true
  })

  return (
    <>
      <primitive object={kit.sky} />
      <group position={shift ?? [0, 0, 0]} visible={studio}>
        <primitive object={kit.podium} />
        <primitive object={kit.crown} />
        <primitive object={kit.tethers} />
        <primitive object={kit.glass} />
        <primitive object={kit.ship} />
        <primitive object={kit.halo} />
      </group>
    </>
  )
}
