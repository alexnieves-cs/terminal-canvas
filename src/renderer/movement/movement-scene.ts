import {
  ACESFilmicToneMapping, AdditiveBlending, CanvasTexture, CircleGeometry, Color, DirectionalLight, DoubleSide, Group, HalfFloatType,
  InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, Plane,
  PlaneGeometry, PMREMGenerator, PointLight, Raycaster, RingGeometry, Scene, Shape, SphereGeometry, SRGBColorSpace, Vector2, Vector3,
  WebGLRenderer, WebGLRenderTarget, type BufferGeometry, type Material, type Object3D
} from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { StateTone } from '@shared/redesign-contracts'
import { STATE_PALETTE, TONE_TO_TOKEN } from '@shared/state-palette'
import {
  bearing, ESCAPE_PER_LAST, GREAT_M, GREAT_TEETH, greatAngle, pinionAngle, REACH, ringTeeth, TRAIN, trainAngles,
  type MovementLayout, type MovementSeat, type Pt
} from '@shared/movement/layout'
import { isQuiet, type CheckLamp, type Drive } from '@shared/movement/state'
import * as P from './parts'
import { caseSize, ease, faceTransform, flushDistance, FOV, isBack, restOf, TURN_MS, turnedBy } from './turn'

/**
 * M920. The watch movement on the back of the window: one three.js scene, held
 * by MovementView and driven by nothing but `drive()`. It reads no store and
 * knows no panel: what a part does is `Drive` (`@shared/movement/state.ts`),
 * where it stands is the solved plate (`@shared/movement/layout.ts`).
 *
 * Raw three rather than React Three Fiber, because nothing here is a tree that
 * React would reconcile: the parts are instances in a few dozen meshes and one
 * loop writes their matrices.
 *
 * - One draw call per PART TYPE, not per agent. A plate of twenty-four costs
 *   the same meshes as a plate of one; only the bridges (each traced around its
 *   own pivots) and the name plates are one per agent.
 * - It DRAWS ONLY WHEN SOMETHING MOVES. A crew of stopped balances is a still
 *   picture, and a still picture costs nothing.
 * - Instance matrices are 2D: a turn about z, a scale and a height. They are
 *   written straight into the buffer (`write`), never through an Object3D.
 */
const { PI, sin, cos, floor, min, max, abs, hypot, exp } = Math
const TAU = 2 * PI
const damp = (a: number, b: number, k: number, dt: number): number => a + (b - a) * (1 - exp(-k * dt))
const clamp = (v: number, a: number, b: number): number => max(a, min(b, v))
const smooth = (t: number): number => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c) }

/** Heights above the plate, back to front: the two wheel storeys and the escapement, the great wheel, the bridges, the balances, their cocks. */
const LZ = [0.12, 0.36, 0.6] as const
const MAINZ = 0.86
const BRZ = 1.02
const BALZ = 1.3
const COCKZ = 1.56
/** The case wall around the window. */
const RIM = 0.9
const LIGHTS = 6
/** Parts whose own shadow nobody would miss, left out of the shadow pass. */
const SMALL = /^(jewel|chaton|screw|coil|stone|pin1)/

/** One instance: where it rests, and what the loop turns or lifts. */
interface Part { mesh: InstancedMesh | null; i: number; x: number; y: number; z: number; storey: number; rot: number; sx: number; sy: number; sz: number; on: boolean }
/** A drawn object that is not an instance but lifts with its agent. */
interface Loose { o: Object3D; z: number; storey: number }

interface Rig {
  id: string | null
  seat: MovementSeat | null
  parts: Part[]
  loose: Loose[]
  /** Taken apart: 1 lifted into its storeys, -1 sunk through the plate so another can be read. */
  e: number
  eTo: number
  dirty: boolean
}

interface Seated extends Rig {
  id: string
  seat: MovementSeat
  s: number
  drive: Drive
  tone: StateTone
  beats: number
  amp: number
  swing: number
  escape: number
  /** The great wheel's angle when this pinion came down on it. */
  met: number | null
  drop: number
  leverAt: number
  gilt: [number, number, number]
  light: Color
  glow: number
  centre: Pt
  p: {
    escape: Part; escapePinion: Part; w1: Part; p1: Part; tall: Part; w2: Part; p2: Part; w3: Part; pinion: Part
    drum: Part; wall: Part; coil: Part; forkBody: Part; stones: Part[]; arms: Part; rim: Part; roller: Part; spring: Part
    halo: Part; spill: Part; lamps: Part[]; lever: Part; rod: Part
  }
}

/** `under` is a second, smaller line: what tells two of one name apart. */
export interface CrewMember { id: string; seat: number; name: string; under?: string }

export interface SceneEvents {
  /** The window's face for this frame: the transform that lays the live DOM on the case, or null when it faces away. */
  onFace(css: string | null, sheen: number): void
  /** A turn has come to rest on one side. */
  onRest(side: 'front' | 'back'): void
  /** Any frame that moved the camera or the board: labels follow. */
  onMove(): void
  /** One beat of one agent's escapement, for sound. `pan` is -1 to 1 across the plate. */
  onTick?(id: string, pan: number): void
  onLost(): void
}

const LAMP: Record<CheckLamp, string> = {
  passed: STATE_PALETTE.dark['--state-done'],
  failed: STATE_PALETTE.dark['--state-failed'],
  running: STATE_PALETTE.dark['--state-working'],
  stale: '#3a3d44'
}

const FONT = "'Instrument Serif', Georgia, serif"
const UNDER_FONT = "'Geist', system-ui, sans-serif"

export class MovementScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly cam = new PerspectiveCamera(FOV, 1, 1, 200)
  private readonly board = new Group()
  private readonly back = new Group()
  /** Rebuilt with the crew; everything else stands. */
  private crewGroup = new Group()
  private readonly m = P.metals()
  private readonly composer: EffectComposer
  private readonly bloom: UnrealBloomPass
  private readonly key: DirectionalLight
  private readonly geometries = new Map<string, BufferGeometry>()
  private readonly owned: { dispose(): void }[] = []
  private crewOwned: { dispose(): void }[] = []
  private readonly crown = new Group()
  private caseParts: Mesh[] = []
  private readonly pointLights: PointLight[] = []

  private layout: MovementLayout | null = null
  private rigs: Seated[] = []
  private hub: Rig = this.rig(null, null)
  private byId = new Map<string, Seated>()
  private great: Part[] = []
  private greatAt = 0
  private greatTo = 0
  private springWind: InstancedBufferAttribute | null = null
  private crewKey = ''

  private vw = 1
  private vh = 1
  private dpr = 1
  private w = 21.6
  private h = 13.6

  private yaw = 0
  private pitch = 0
  private velocity = 0
  private rest = 0
  private tween: { from: number; to: number; at: number; ms: number } | null = null
  private dragging = false
  private lean: [number, number] = [0, 0]
  private dist = 30
  private look = new Vector3()
  private shift: [number, number] = [0, 0]
  private inset = { l: 0, r: 0, t: 0, b: 0 }
  private focused: string | null = null
  private apart = false
  private crownAt = 0

  private raf = 0
  private last = 0
  private quietFor = 0
  private slow = 0
  private frames = 0
  private dead = false
  private readonly v = new Vector3()
  private readonly mvp = new Matrix4()

  constructor(private readonly canvas: HTMLCanvasElement, private readonly on: SceneEvents, private readonly calm: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    canvas.addEventListener('webglcontextlost', this.lost)
    this.studio()
    this.key = new DirectionalLight('#fff6ea', 2.6)
    this.key.position.set(-9, 13, 20)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    Object.assign(this.key.shadow.camera, { left: -14, right: 14, top: 10, bottom: -10, near: 5, far: 45 })
    this.key.shadow.bias = -0.0006
    this.key.shadow.normalBias = 0.03
    this.key.shadow.radius = 3
    this.scene.add(this.key, this.board)
    this.board.add(this.back)
    this.back.rotation.y = PI
    this.back.position.z = -0.25
    this.back.add(this.crewGroup)
    for (let i = 0; i < LIGHTS; i++) {
      const l = new PointLight('#ffffff', 0, 3.4, 1.6)
      this.pointLights.push(l)
      this.back.add(l)
    }
    this.buildCrown()
    this.composer = new EffectComposer(this.renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }))
    this.bloom = new UnrealBloomPass(new Vector2(4, 4), 0.2, 0.5, 1)
    this.composer.addPass(new RenderPass(this.scene, this.cam))
    // A polished edge that catches the key light square on is thousands of times brighter than the metal
    // beside it, and bloom turns one such pixel into a white blob. Highlights stop at a ceiling first.
    this.composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 u; void main(){ vec3 c = texture2D(tDiffuse, u).rgb; if (!(c.r + c.g + c.b < 1e4)) c = vec3(0.); gl_FragColor = vec4(min(c, vec3(2.6)), 1.); }'
    }))
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
    this.dpr = min(window.devicePixelRatio || 1, 1.75)
    this.resize()
  }

  // ── the room ──────────────────────────────────────────────────────────────

  /** A photographer's light tent, built from glowing cards and baked into the reflections. */
  private studio(): void {
    const room = new Scene()
    room.background = new Color('#07080a')
    const made: { dispose(): void }[] = []
    const card = (w: number, h: number, x: number, y: number, z: number, c: string, k: number): void => {
      const g = new PlaneGeometry(w, h)
      const mat = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k), side: DoubleSide })
      const o = new Mesh(g, mat)
      o.position.set(x, y, z)
      o.lookAt(0, 0, 0)
      room.add(o)
      made.push(g, mat)
    }
    card(14, 5, 0, 12, 7, '#ffffff', 7)
    card(3, 14, -12, 2, 7, '#dfe8ff', 6)
    card(2, 12, 12, 0, 8, '#fff0dc', 6)
    card(9, 2, 3, -10, 8, '#ffffff', 2.5)
    card(11, 8, -3, 3, 15, '#ffffff', 1.25)
    card(1, 9, 5, 2, 14, '#ffffff', 3)
    card(24, 16, 0, 0, -14, '#6d7788', 0.6)
    const pmrem = new PMREMGenerator(this.renderer)
    const env = pmrem.fromScene(room, 0.025)
    this.scene.environment = env.texture
    this.owned.push(env)
    pmrem.dispose()
    for (const x of made) x.dispose()

    const c = document.createElement('canvas')
    c.width = c.height = 512
    const x = c.getContext('2d') as CanvasRenderingContext2D
    const g = x.createRadialGradient(256, 235, 20, 256, 256, 370)
    g.addColorStop(0, '#4b5058')
    g.addColorStop(0.45, '#25282d')
    g.addColorStop(1, '#101114')
    x.fillStyle = g
    x.fillRect(0, 0, 512, 512)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    this.scene.background = t
    this.owned.push(t)
  }

  private buildCrown(): void {
    const knurl = new Mesh(this.geo('crown', () => P.gear(36, 0.05, 0.75, { arms: 0 })), [this.m.gold, this.m.goldEdge])
    const stem = new Mesh(this.geo('stem', () => P.arbor(0.3, -0.4, 0.1)), this.m.polish)
    const dome = new Mesh(this.geo('dome', P.crownCap), this.m.goldEdge)
    this.crown.add(knurl, stem, dome)
    this.crown.traverse((o) => { o.castShadow = true })
    // On the board's own left, so it is under the right hand once the window is turned over.
    this.crown.rotation.y = -PI / 2
    this.board.add(this.crown)
  }

  /** The case is as wide as the window: rebuilt when the window's shape changes, and only then. */
  private buildCase(): void {
    for (const o of this.caseParts) { o.removeFromParent(); o.geometry.dispose() }
    const { w, h } = this
    const put = (g: BufferGeometry, mat: Material | Material[], z: number): void => {
      const o = new Mesh(g, mat)
      o.position.z = z
      o.receiveShadow = true
      this.back.add(o)
      this.caseParts.push(o)
    }
    this.caseParts = []
    const wall = P.rounded(w + RIM, h + RIM, 1.1, new Shape())
    wall.holes.push(P.rounded(w, h, 0.72, new Shape()))
    put(P.slab(wall, 1.75, 0.09, 3), this.m.caseMetal, -0.3)
    put(P.slab(P.rounded(w + RIM - 0.2, h + RIM - 0.2, 1, new Shape()), 0.14, 0.02), this.m.dark, -0.24)
    put(P.planarUV(P.slab(P.rounded(w, h, 0.72, new Shape()), 0.06, 0.01), 1.05), [this.m.plate, this.m.dark], -0.06)
    this.crown.position.set(-(w + RIM) / 2 - 0.02, 1.2, -0.85)
  }

  // ── building a crew ───────────────────────────────────────────────────────

  private geo(key: string, make: () => BufferGeometry): BufferGeometry {
    let g = this.geometries.get(key)
    if (g === undefined) { g = make(); this.geometries.set(key, g) }
    return g
  }

  private rig(id: string | null, seat: MovementSeat | null): Rig {
    return { id, seat, parts: [], loose: [], e: 0, eTo: 0, dirty: true }
  }

  /**
   * Lays out a plate. Only a change of plate, of who sits where, or of a name
   * rebuilds it; everything an agent DOES goes through `drive`.
   */
  crew(layout: MovementLayout, members: readonly CrewMember[], names: { workspace: string }): void {
    const key = JSON.stringify([layout.n, members, names])
    if (key === this.crewKey) return
    this.crewKey = key
    const before = this.byId
    this.crewGroup.removeFromParent()
    for (const x of this.crewOwned) x.dispose()
    this.crewOwned = []
    this.crewGroup = new Group()
    this.back.add(this.crewGroup)
    this.layout = layout
    this.hub = this.rig(null, null)
    const m = this.m
    const s = layout.s
    // On a crowded plate a tooth is a few pixels, so it is cut with half the corners.
    const cut = layout.n >= 12 ? { coarse: true } : {}
    const lod = layout.n >= 12 ? '~' : ''

    const trays = new Map<string, { geo: BufferGeometry; mat: Material | Material[]; parts: Part[]; shadow: boolean; tinted: boolean }>()
    const add = (rig: Rig, name: string, make: () => BufferGeometry, mat: Material | Material[], [x, y]: Pt, z: number, storey: number, o: { rot?: number; k?: number; sx?: number; sy?: number; sz?: number; shadow?: boolean; tinted?: boolean; on?: boolean } = {}): Part => {
      let tray = trays.get(name)
      if (tray === undefined) { tray = { geo: this.geo(name, make), mat, parts: [], shadow: o.shadow ?? true, tinted: o.tinted ?? false }; trays.set(name, tray) }
      const part: Part = { mesh: null, i: tray.parts.length, x, y, z, storey, rot: o.rot ?? 0, sx: o.sx ?? o.k ?? s, sy: o.sy ?? o.k ?? s, sz: o.sz ?? 1, on: o.on ?? true }
      tray.parts.push(part)
      rig.parts.push(part)
      return part
    }
    const steel = [m.steel, m.polish]
    const wheel = [m.wheelFace, m.wheelEdge]
    const arborOf = (rig: Rig, p: Pt, top: number, storey: number): void => { add(rig, `arbor${top}`, () => P.arbor(0.055, 0.02, top), m.polish, p, 0, storey) }
    const jewelOf = (rig: Rig, p: Pt, z: number, storey: number, k: number): void => {
      add(rig, 'chaton', P.chaton, m.goldEdge, p, z, storey, { k })
      add(rig, 'jewel', P.jewel, m.ruby, p, z, storey, { k })
    }
    const screwOf = (rig: Rig, p: Pt, z: number, storey: number, k: number): void => { add(rig, 'screw', P.screw, m.blue, p, z, storey, { k, rot: p[0] * 3.1 + p[1] }) }

    const glowMat = this.glowMaterial(false)
    const spillMat = this.glowMaterial(true)
    const lampMat = this.glowMaterial(false)
    const seated: Seated[] = []

    for (const member of members) {
      const seat = layout.seats[member.seat]
      if (seat === undefined) continue
      const base = this.rig(member.id, seat)
      const [p1, p2, p3] = seat.P
      const { B, E, BR } = seat
      const z1 = LZ[seat.f]
      const z2 = LZ[(1 - seat.f) as 0 | 1]
      const dir = bearing(E, B)
      const pin = { arms: 0, ...cut }
      const forkAt: Pt = [E[0] + cos(dir) * 0.82 * s, E[1] + sin(dir) * 0.82 * s]

      const p: Seated['p'] = {
        escape: add(base, 'escape', () => P.escapeWheel(0.56), steel, E, LZ[2], 1.7),
        escapePinion: add(base, `pin10${lod}`, () => P.gear(TRAIN.escape, 0.055, 0.2, pin), steel, E, z1 - 0.04, 1.7),
        w1: add(base, `w1${lod}`, () => P.gear(TRAIN.w1, 0.055, 0.1, { arms: 5, hub: 0.24, ...cut }), wheel, p1, z1, 1, { tinted: true }),
        p1: add(base, `pin12${lod}`, () => P.gear(TRAIN.p1, 0.06, 0.2, pin), steel, p1, z2 - 0.02, 1),
        tall: add(base, `pin12t${lod}`, () => P.gear(TRAIN.p1, 0.06, 0.3, pin), steel, p1, LZ[1], 1.2),
        w2: add(base, `w2${lod}`, () => P.gear(TRAIN.w2, 0.06, 0.1, { arms: 4, hub: 0.24, swirl: 0.5, ...cut }), wheel, p2, z2, 1.35, { tinted: true }),
        p2: add(base, `pin14${lod}`, () => P.gear(TRAIN.p2, 0.06, 0.2, pin), steel, p2, z1 - 0.02, 1.35),
        w3: add(base, `w3${lod}`, () => P.gear(TRAIN.w3, 0.06, 0.1, { arms: 6, hub: 0.24, ...cut }), wheel, p3, z1, 1, { tinted: true }),
        pinion: add(base, `great${layout.pin}${lod}`, () => P.gear(layout.pin, GREAT_M, 0.12, pin), [m.gold, m.goldEdge], p3, MAINZ, 2.2, { k: 1 }),
        drum: add(base, `drum${lod}`, () => P.gear(TRAIN.barrel, 0.06, 0.1, pin), [m.gold, m.goldEdge], BR, LZ[2], 1.5),
        wall: add(base, 'drumwall', () => P.drumWall(1.32), m.polish, BR, LZ[2], 1.5),
        coil: add(base, 'coil', () => P.mainspring(1.32), this.ribbon('#b9c2d4'), BR, LZ[2], 1.5),
        forkBody: add(base, 'fork', P.palletFork, steel, forkAt, LZ[2] + 0.1, 2.1),
        stones: [-1, 1].map((t) => add(base, `stone${t}`, () => P.palletStone(t), m.ruby, forkAt, LZ[2] + 0.14, 2.1)),
        arms: add(base, 'balarms', P.balanceArms, [m.gold, m.goldEdge], B, BALZ + 0.02, 4.2, { k: 1.02 * s }),
        rim: add(base, 'balrim', P.balanceRim, m.goldEdge, B, BALZ, 4.2, { k: 1.02 * s }),
        roller: add(base, 'jewel', P.jewel, m.ruby, B, BALZ - 0.03, 4.2, { k: 0.45 * s }),
        spring: add(base, 'hairspring', P.hairspring, this.hairMaterial(), B, BALZ + 0.15, 4.7, { k: 0.632 * s, shadow: false }),
        halo: add(base, 'halo', () => new RingGeometry(1.17, 1.235, 96), glowMat, B, BALZ - 0.12, 4.2, { shadow: false, tinted: true }),
        spill: add(base, 'spill', () => new CircleGeometry(2.1, 48), spillMat, B, 0.035, 0, { shadow: false, tinted: true }),
        lamps: this.lampSpots(seat, s).map((at) => add(base, 'lamp', () => new SphereGeometry(0.085, 16, 10), lampMat, at, BALZ - 0.1, 4.2, { k: max(0.62, s), sz: 0.5, shadow: false, tinted: true, on: false })),
        lever: add(base, 'lever', P.stopLever, m.blue, B, BALZ + 0.01, 4.2, { on: false }),
        rod: add(base, 'rod', P.rod, m.blue, B, COCKZ + 0.2, 5.6, { on: false })
      }
      add(base, 'well', () => new CircleGeometry(1.17, 64), m.dark, B, 0.012, 0, { shadow: false })
      for (const at of [E, p1, p2, p3, BR]) arborOf(base, at, BRZ + 0.02, 1.2)
      arborOf(base, B, COCKZ, 3.6)
      add(base, 'cock', P.cock, [m.bridge, m.polish], B, COCKZ, 5.4, { rot: seat.foot })
      const foot: Pt = [B[0] + cos(seat.foot) * 1.36 * s, B[1] + sin(seat.foot) * 1.36 * s]
      screwOf(base, foot, COCKZ + 0.11, 5.4, clamp(s, 0.55, 1))
      jewelOf(base, B, COCKZ + 0.13, 5.4, 1.05 * s)

      const { mesh: bridge, half, tall } = this.bridge(seat, s)
      this.crewGroup.add(bridge)
      base.loose.push({ o: bridge, z: BRZ, storey: 3 })
      const plaque = this.engrave(member.name, (half - (s < 0.7 ? 0 : tall * 0.55)) * 2, tall * (s < 0.7 ? 1.8 : 1.62), member.under)
      plaque.position.set(BR[0], BR[1], BRZ + 0.158)
      this.crewGroup.add(plaque)
      base.loose.push({ o: plaque, z: BRZ + 0.158, storey: 3 })
      for (const at of [p1, p2]) jewelOf(base, at, BRZ + 0.15, 3, 0.9 * s)
      for (const at of [E, p3]) jewelOf(base, at, BRZ + 0.15, 3, 0.75 * s)
      // On a small plate the name has the whole bridge: a screw there would cost it three letters.
      if (s >= 0.7) for (const side of [-1, 1]) screwOf(base, [BR[0] + side * half, BR[1]], BRZ + 0.13, 3, clamp(s, 0.5, 0.85))

      const all = [B, E, p1, p2, p3, BR]
      const mid = (k: 0 | 1): number => (min(...all.map((q) => q[k])) + max(...all.map((q) => q[k]))) / 2
      const old = before.get(member.id)
      seated.push({
        ...base, id: member.id, seat, s, p, centre: [mid(0), mid(1)],
        drive: old?.drive ?? { running: false, rate: 0, gilded: null, barrel: null, lamps: [], engaged: false, stopped: false, calling: false },
        tone: old?.tone ?? 'none', beats: old?.beats ?? member.seat * 0.37, amp: old?.amp ?? 0, swing: 0, escape: old?.escape ?? 0,
        met: null, drop: old?.drop ?? 1, leverAt: -0.5, gilt: old?.gilt ?? [0, 0, 0], light: old?.light.clone() ?? new Color('#000000'), glow: old?.glow ?? 0,
        e: old?.e ?? 0
      })
    }

    // The great wheels: the main branch, in gold, that every accepted task turns one notch.
    const { outer, inner } = ringTeeth(layout)
    this.great = layout.hubs.map((h) => add(this.hub, `greatwheel${layout.ring ?? 0}`, () => (layout.ring === undefined
      ? P.gear(GREAT_TEETH, GREAT_M, 0.12, { arms: 9, hub: 0.95, swirl: 0.45, rim: 3.4 })
      : P.ringGear(outer, inner, GREAT_M, 0.12)), [m.gold, m.goldEdge], h, MAINZ, 2.2, { k: 1 }))
    const named = (at: Pt, z: number, w: number, h: number, text: string): void => {
      const o = this.engrave(text, w, h)
      o.position.set(at[0], at[1], z)
      this.crewGroup.add(o)
      this.hub.loose.push({ o, z, storey: 2.6 })
    }
    if (layout.ring === undefined) {
      const [hx, hy] = layout.hubs[0] as Pt
      add(this.hub, 'hubcap', () => P.planarUV(P.slab(new Shape(P.circlePath(0.92, 90).getPoints().reverse()), 0.16, 0.04, 3), 0.95), steel, [hx, hy], MAINZ + 0.13, 2.6, { k: 1 })
      named([hx, hy], MAINZ + 0.295, 1.6, 0.46, names.workspace)
      for (let i = 0; i < 3; i++) { const t = (i * TAU) / 3 + PI / 2; screwOf(this.hub, [hx + cos(t) * 0.72, hy + sin(t) * 0.72], MAINZ + 0.27, 2.6, 0.62) }
    } else {
      add(this.hub, 'plaque', () => P.slab(P.rounded(3.4, 0.56, 0.28, new Shape()), 0.12, 0.03, 2), [m.bridge, m.polish], [0, -5.65], MAINZ + 0.2, 2.6, { k: 1 })
      named([0, -5.65], MAINZ + 0.326, 2.9, 0.42, names.workspace)
      for (const x of [-1.5, 1.5]) screwOf(this.hub, [x, -5.65], MAINZ + 0.3, 2.6, 0.7)
    }
    // Plate screws stay put when the rest is lifted.
    for (const x of [-9.95, 9.95]) for (const y of [-5.95, 5.95]) if (layout.seats.every((q) => hypot(q.B[0] - x, q.B[1] - y) > 1.5 * s + 0.3)) screwOf(this.hub, [x, y], 0, 0, 1.15)

    for (const [name, tray] of trays) {
      const mesh = new InstancedMesh(name === 'hairspring' ? tray.geo.clone() : tray.geo, tray.mat, tray.parts.length)
      mesh.castShadow = tray.shadow && !SMALL.test(name)
      mesh.receiveShadow = tray.shadow || name === 'well'
      mesh.frustumCulled = false
      for (const part of tray.parts) part.mesh = mesh
      if (tray.tinted) for (let i = 0; i < tray.parts.length; i++) mesh.setColorAt(i, new Color('#000000'))
      if (name === 'hairspring') {
        this.springWind = new InstancedBufferAttribute(new Float32Array(tray.parts.length), 1)
        mesh.geometry.setAttribute('aWind', this.springWind)
        this.crewOwned.push(mesh.geometry)
      }
      if (name === 'spill' || name === 'halo' || name === 'lamp') mesh.renderOrder = 1
      this.crewOwned.push(mesh)
      this.crewGroup.add(mesh)
    }
    this.rigs = seated
    this.byId = new Map(seated.map((r) => [r.id, r]))
    if (this.focused !== null && !this.byId.has(this.focused)) this.focused = null
    for (const r of [this.hub, ...this.rigs]) this.layRig(r, 0)
    this.wake()
  }

  /** Additive light: a halo or lamp that takes its instance's colour, or (soft) the pool of it on the plate. */
  private glowMaterial(soft: boolean): MeshBasicMaterial {
    const mat = new MeshBasicMaterial({ color: '#ffffff', toneMapped: false, ...(soft ? { transparent: true, blending: AdditiveBlending, depthWrite: false } : {}) })
    if (soft) {
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const x = c.getContext('2d') as CanvasRenderingContext2D
      const g = x.createRadialGradient(64, 64, 30, 64, 64, 64)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.35, '#6a6a6a')
      g.addColorStop(1, '#000000')
      x.fillStyle = g
      x.fillRect(0, 0, 128, 128)
      mat.map = new CanvasTexture(c)
      this.crewOwned.push(mat.map)
    }
    this.crewOwned.push(mat)
    return mat
  }

  private ribbon(color: string): MeshStandardMaterial {
    const mat = new MeshStandardMaterial({ color, metalness: 1, roughness: 0.22, side: DoubleSide })
    this.crewOwned.push(mat)
    return mat
  }

  /** Coils the hairspring in the vertex shader, wound by the instance's swing. The outer end stays pinned while the inside turns. */
  private hairMaterial(): MeshStandardMaterial {
    const mat = this.ribbon('#8fb0ff')
    mat.emissive.set('#1a2f80')
    mat.emissiveIntensity = 0.5
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
attribute float aT; attribute float aH; attribute float aWind;
vec2 coilAt() { float r = (.14 + .86 * aT) * (1. + .05 * aWind * sin(aT * 3.14159265)); float q = aT * 50.265482 + aWind * (1. - aT); return r * vec2(cos(q), sin(q)); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(normalize(coilAt() + 1e-5) * .8, .6);')
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(coilAt(), aH * .05);')
    }
    return mat
  }

  /** The bridge, traced around the pivots it holds, with a lobe for the engraved name. */
  private bridge(seat: MovementSeat, s: number): { mesh: Mesh; half: number; tall: number } {
    const [p1, p2, p3] = seat.P
    const { E, BR } = seat
    const tall = 0.36 * min(1, s + 0.1)
    const half = 1.3 * s
    const k = 0.42 * min(1, s + 0.1)
    const rad = 0.3 * s + 0.05
    const w = min(1, s + 0.25)
    const field = (x: number, y: number): number => {
      const c = (a: Pt, b: Pt, r: number): number => P.cap(x, y, a, b, r * w)
      let d = P.smin(c(p1, BR, 0.15), c(p1, p2, 0.15), k)
      d = P.smin(d, c(E, p1, 0.12), k)
      d = P.smin(d, c(p2, p3, 0.13), k)
      for (const q of [p1, p2, BR]) d = P.smin(d, hypot(x - q[0], y - q[1]) - rad, k)
      for (const q of [E, p3]) d = P.smin(d, hypot(x - q[0], y - q[1]) - rad * 0.85, k)
      return P.smin(d, P.cap(x, y, [BR[0] - half, BR[1]], [BR[0] + half, BR[1]], tall), 0.3 * w)
    }
    const pts = [E, p1, p2, p3, BR]
    const xs = pts.map((q) => q[0])
    const ys = pts.map((q) => q[1])
    const g = P.traced(field, [min(...xs, BR[0] - half) - 0.8, min(...ys) - 0.8, max(...xs, BR[0] + half) + 0.8, max(...ys) + 0.8], 0.15, 0.05 * clamp(s, 0.6, 1.2))
    this.crewOwned.push(g)
    const mesh = new Mesh(g, [this.m.bridge, this.m.polish])
    mesh.castShadow = mesh.receiveShadow = true
    return { mesh, half, tall }
  }

  /** Dark ink cut into a pale plate. */
  private engrave(text: string, w: number, h: number, under?: string): Mesh {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = max(32, Math.round((512 * h) / w))
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    const paint = (): void => {
      const x = c.getContext('2d') as CanvasRenderingContext2D
      x.clearRect(0, 0, c.width, c.height)
      x.fillStyle = '#e4e6ea'
      x.beginPath()
      x.roundRect(3, 3, c.width - 6, c.height - 6, c.height / 2)
      x.fill()
      x.fillStyle = '#08090c'
      x.textAlign = 'center'
      x.textBaseline = 'middle'
      const room = c.width - c.height * 0.7
      const y = c.height * (under === undefined ? 0.53 : 0.36)
      let size = c.height * (under === undefined ? 0.8 : 0.58)
      x.font = `italic ${size}px ${FONT}`
      // Small print is worse than a shorter name: shrink to just over half, then cut.
      const wide = x.measureText(text).width
      if (wide > room) { size = max(size * 0.56, (size * room) / wide); x.font = `italic ${size}px ${FONT}` }
      let said = text
      while (said.length > 2 && x.measureText(said).width > room * 1.02) said = `${said.slice(0, -2).trimEnd()}…`
      x.fillText(said, c.width / 2, y)
      // The face is a display serif: its hairlines vanish at this size without a little more ink.
      x.strokeStyle = x.fillStyle
      x.lineWidth = size * 0.022
      x.strokeText(said, c.width / 2, y)
      if (under !== undefined) {
        x.font = `500 ${c.height * 0.3}px ${UNDER_FONT}`
        x.fillText(under, c.width / 2, c.height * 0.76, room)
      }
      t.needsUpdate = true
      this.wake()
    }
    paint()
    void document.fonts.load(`italic 40px ${FONT}`).then(() => { if (!this.dead) paint() }, () => undefined)
    // Ink stays ink. A surface with a highlight lays the lamp's own white over the letters, and a plate
    // lit past the bloom's threshold glows over what is written on it: so no highlight, and a plate
    // that stays under the threshold in the brightest spot on the board.
    const mat = new MeshLambertMaterial({ map: t, transparent: true, color: '#a9abb0' })
    const g = new PlaneGeometry(w, h)
    this.crewOwned.push(t, mat, g)
    const o = new Mesh(g, mat)
    o.receiveShadow = true
    return o
  }

  /** Beads around the halo, on the arc furthest from the cock's foot and the escape wheel. */
  private lampSpots({ B, E, foot }: MovementSeat, s: number): Pt[] {
    const away = [foot, bearing(B, E)]
    let mid = 0
    let best = -1
    for (let k = 0; k < 36; k++) {
      const a = (k * TAU) / 36
      const room = min(...away.map((b) => abs(Math.atan2(sin(a - b), cos(a - b)))))
      const on = min(REACH[0] + 0.3 - abs(B[0] + cos(a) * 1.36 * s), REACH[1] + 0.3 - abs(B[1] + sin(a) * 1.36 * s))
      const score = on < 0 ? -1 + on : room
      if (score > best) { best = score; mid = a }
    }
    return [0, 1, -1, 2, -2].map((i) => [B[0] + cos(mid + i * 0.19) * 1.36 * s, B[1] + sin(mid + i * 0.19) * 1.36 * s])
  }

  // ── what the crew is doing ────────────────────────────────────────────────

  drive(crew: ReadonlyMap<string, { drive: Drive; tone: StateTone; heldBy?: string }>, accepted: number): void {
    for (const r of this.rigs) {
      const next = crew.get(r.id)
      if (next === undefined) continue
      r.drive = next.drive
      r.tone = next.tone
      r.dirty = true
      const holder = next.heldBy === undefined ? undefined : this.byId.get(next.heldBy)
      r.p.lever.on = next.drive.stopped
      r.p.rod.on = next.drive.stopped && holder !== undefined
      if (next.drive.stopped) this.setLever(r, holder)
      r.p.drum.on = r.p.wall.on = r.p.coil.on = next.drive.barrel !== null
      const k = 0.52 + 0.48 * (next.drive.barrel ?? 1)
      r.p.coil.sx = r.p.coil.sy = r.s * k
      r.p.lamps.forEach((lamp, i) => {
        const state = next.drive.lamps[i]
        lamp.on = state !== undefined
        if (state !== undefined) this.tint(lamp, this.paint.set(LAMP[state]).multiplyScalar(state === 'stale' ? 1 : 1.1))
      })
    }
    const notch = (this.layout?.ring === undefined ? 6 : 4) * (TAU / (this.layout?.ring === undefined ? GREAT_TEETH : ringTeeth(this.layout).outer))
    this.greatTo = accepted * notch
    if (this.last === 0) this.greatAt = this.greatTo
    this.wake()
  }

  private readonly paint = new Color()

  /** The blue arm on a held balance, and the rod back to the agent that holds it. */
  private setLever(r: Seated, holder: Seated | undefined): void {
    const { B, foot } = r.seat
    let turn = 0
    let best = -Infinity
    for (let k = 0; k < 24; k++) {
      const a = (k * TAU) / 24
      const at: Pt = [B[0] + cos(a) * 1.36 * r.s, B[1] + sin(a) * 1.36 * r.s]
      const clear = min(1.2, ...[r.seat.E, ...r.seat.P, r.seat.BR].map((q) => hypot(q[0] - at[0], q[1] - at[1])))
      const off = min(0, REACH[0] + 0.2 - abs(at[0]), REACH[1] + 0.2 - abs(at[1]))
      const from = holder === undefined ? 0 : -0.06 * hypot(holder.seat.B[0] - at[0], holder.seat.B[1] - at[1])
      const score = clear + off * 9 + from - (abs(Math.atan2(sin(a - foot), cos(a - foot))) < 0.7 ? 5 : 0)
      if (score > best) { best = score; turn = a }
    }
    const at: Pt = [B[0] + cos(turn) * 1.36 * r.s, B[1] + sin(turn) * 1.36 * r.s]
    Object.assign(r.p.lever, { x: at[0], y: at[1], rot: turn + PI })
    if (holder !== undefined) {
      const f = holder.seat.foot
      const from: Pt = [holder.seat.B[0] + cos(f) * 1.36 * r.s, holder.seat.B[1] + sin(f) * 1.36 * r.s]
      Object.assign(r.p.rod, { x: from[0], y: from[1], rot: bearing(from, at), sx: hypot(at[0] - from[0], at[1] - from[1]), sy: max(0.55, r.s) })
    }
  }

  private tint(p: Part, c: Color): void {
    p.mesh?.setColorAt(p.i, c)
    if (p.mesh?.instanceColor) p.mesh.instanceColor.needsUpdate = true
  }

  // ── the loop ──────────────────────────────────────────────────────────────

  /** How high a storey stands when its agent is taken apart. */
  private lift(r: Rig, storey: number): number {
    return r.e < 0 ? r.e * 2.6 : smooth(clamp(r.e * 1.35 - storey * 0.06, 0, 1)) * storey * 1.15
  }

  private write(r: Rig, p: Part): void {
    const mesh = p.mesh
    if (mesh === null) return
    const a = mesh.instanceMatrix.array as Float32Array
    const o = p.i * 16
    const show = p.on && r.e > -0.93
    const c = cos(p.rot)
    const s = sin(p.rot)
    const sx = show ? p.sx : 0
    const sy = show ? p.sy : 0
    a[o] = c * sx; a[o + 1] = s * sx; a[o + 2] = 0; a[o + 3] = 0
    a[o + 4] = -s * sy; a[o + 5] = c * sy; a[o + 6] = 0; a[o + 7] = 0
    a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = show ? p.sz : 0; a[o + 11] = 0
    a[o + 12] = p.x; a[o + 13] = p.y; a[o + 14] = p.z + this.lift(r, p.storey); a[o + 15] = 1
    mesh.instanceMatrix.needsUpdate = true
  }

  /** Returns true while the rig is still on its way somewhere. */
  private layRig(r: Rig, dt: number): boolean {
    r.eTo = this.apart ? (this.focused === null || r.id === this.focused ? 1 : -1) : 0
    const moving = r.e !== r.eTo
    if (moving) r.e = abs(r.e - r.eTo) < 0.002 ? r.eTo : damp(r.e, r.eTo, this.calm ? 60 : 2.6, dt)
    if (moving || r.dirty) {
      for (const p of r.parts) this.write(r, p)
      for (const l of r.loose) { l.o.position.z = l.z + this.lift(r, l.storey); l.o.visible = r.e > -0.93 }
      r.dirty = false
    }
    return moving
  }

  private step(r: Seated, dt: number, now: number): boolean {
    const { p, drive: d, seat } = r
    let busy = false
    // Reduce Motion: nothing runs for ever. The light and the words still say who is working.
    const run = d.running && !this.calm
    const wantAmp = run ? 1 : 0
    if (r.amp !== wantAmp) { r.amp = abs(r.amp - wantAmp) < 0.004 ? wantAmp : damp(r.amp, wantAmp, run ? 2.4 : 5, dt); busy = true }
    if (run) {
      const was = floor(r.beats)
      r.beats += d.rate * dt
      busy = true
      if (floor(r.beats) !== was) this.on.onTick?.(r.id, clamp(-r.centre[0] / 9, -1, 1))
    }
    const n = floor(r.beats)
    const k = smooth((r.beats - n) / 0.5)
    const layout = this.layout as MovementLayout
    const pin = pinionAngle(layout, seat, this.greatAt)
    if (d.engaged && r.met === null) r.met = pin
    if (!d.engaged && r.met !== null) { r.escape += (pin - r.met) * ESCAPE_PER_LAST; r.met = null }
    const E = ((n + k) * PI) / 15 + r.escape + (r.met === null ? 0 : (pin - r.met) * ESCAPE_PER_LAST)
    const t = trainAngles(seat, E)
    p.escape.rot = p.escapePinion.rot = E
    p.w1.rot = p.p1.rot = p.tall.rot = t.w1
    p.w2.rot = p.p2.rot = t.w2
    p.w3.rot = t.w3
    p.pinion.rot = pin
    p.drum.rot = p.wall.rot = p.coil.rot = t.barrel
    r.swing = 2.2 * r.amp * sin(PI * r.beats)
    const dir = bearing(seat.E, seat.B)
    p.arms.rot = p.rim.rot = dir + PI + r.swing
    p.roller.x = seat.B[0] + cos(dir + PI + r.swing) * 0.286 * r.s
    p.roller.y = seat.B[1] + sin(dir + PI + r.swing) * 0.286 * r.s
    p.forkBody.rot = dir + (n % 2 === 0 ? -1 : 1) * 0.16 * (2 * k - 1)
    for (const stone of p.stones) stone.rot = p.forkBody.rot
    p.spring.rot = 0
    this.springWind?.setX(p.spring.i, r.swing)
    if (this.springWind) this.springWind.needsUpdate = true
    // The pinion rides above the great wheel and drops onto it when the work is accepted.
    const drop = d.engaged ? 0 : 1
    if (r.drop !== drop) { r.drop = abs(r.drop - drop) < 0.004 ? drop : damp(r.drop, drop, 6, dt); busy = true }
    p.pinion.sx = p.pinion.sy = 1 - r.drop * 0.3
    p.pinion.z = MAINZ + r.drop * 0.07
    const lever = d.stopped ? 0 : -0.5
    if (r.leverAt !== lever) { r.leverAt = abs(r.leverAt - lever) < 0.003 ? lever : damp(r.leverAt, lever, 9, dt); busy = true }
    const leverRest = p.lever.rot
    p.lever.rot = leverRest + r.leverAt
    // Light: the state, in the app's own colour.
    const breathe = d.calling && !this.calm ? 0.75 + 0.25 * sin(now / 420) : 1
    if (d.calling && !this.calm) busy = true
    const quiet = isQuiet(r.tone)
    const strength = d.stopped ? 0.55 : quiet ? 0.4 : 1
    this.paint.set(STATE_PALETTE.dark[TONE_TO_TOKEN[r.tone]])
    if (!r.light.equals(this.paint)) { r.light.lerp(this.paint, 1 - exp(-7 * dt)); if (abs(r.light.r - this.paint.r) + abs(r.light.g - this.paint.g) + abs(r.light.b - this.paint.b) < 0.01) r.light.copy(this.paint); busy = true }
    r.glow = strength * breathe * (r.e < 0 ? 1 + r.e : 1)
    this.tint(p.halo, this.paint.copy(r.light).multiplyScalar(1.25 * r.glow))
    this.tint(p.spill, this.paint.copy(r.light).multiplyScalar(0.14 * r.glow * (1 - max(0, r.e))))
    ;[p.w1, p.w2, p.w3].forEach((w, j) => {
      const want = d.gilded !== null && d.gilded > j ? 1 : 0
      const had = r.gilt[j as 0 | 1 | 2]
      if (had !== want) { r.gilt[j as 0 | 1 | 2] = abs(had - want) < 0.004 ? want : damp(had, want, 3, dt); busy = true }
      this.tint(w, this.paint.set(P.STEEL).lerp(this.gilt, r.gilt[j as 0 | 1 | 2]))
    })
    const lifting = r.e !== r.eTo
    if (!lifting && !r.dirty) {
      for (const q of [p.escape, p.escapePinion, p.w1, p.p1, p.tall, p.w2, p.p2, p.w3, p.pinion, p.drum, p.wall, p.coil, p.arms, p.rim, p.roller, p.forkBody, ...p.stones, p.lever]) this.write(r, q)
    }
    if (this.layRig(r, dt)) busy = true
    p.lever.rot = leverRest
    return busy
  }

  private readonly gilt = new Color(P.GILT)

  /** The six lights go where they are needed: who is asking, then who is picked, then who is working. */
  private placeLights(): void {
    const rank = (r: Seated): number => (r.drive.calling ? 3 : 0) + (r.id === this.focused ? 2 : 0) + (r.drive.running ? 1 : 0) + r.glow * 0.1
    const lit = [...this.rigs].sort((a, b) => rank(b) - rank(a))
    this.pointLights.forEach((l, i) => {
      const r = lit[i]
      l.intensity = r === undefined ? 0 : 3.6 * r.glow * r.s * (1 - max(0, r.e))
      if (r === undefined) return
      l.color.copy(r.light)
      l.distance = 3.6 * max(0.6, r.s)
      l.position.set(r.seat.B[0], r.seat.B[1], 0.55)
    })
  }

  private update(now: number, dt: number): boolean {
    let busy = this.dragging
    let rested = false
    const back = isBack(this.rest)
    if (this.tween !== null) {
      const t = (now - this.tween.at) / this.tween.ms
      this.yaw = this.tween.from + (this.tween.to - this.tween.from) * ease(t)
      if (t >= 1) { this.yaw = this.tween.to; this.tween = null; rested = true }
      busy = true
    }
    const p = turnedBy(this.yaw)
    // Room to swing is made EARLY in the turn: a case that is still filling the view when it stands edge-on is cut off by it.
    const settle = smooth(min(1, p * 1.8))
    // On the back the board leans a little with the pointer, so the light moves over it.
    const wantPitch = (this.apart ? 0.34 : 0.1 + this.lean[1] * 0.07) * (back ? 1 : 0)
    const wantLean = back && this.tween === null && !this.dragging ? (this.apart ? (this.focused === null ? -0.72 : -0.92) : 0.05 + this.lean[0] * 0.09) : 0
    const k = this.calm ? 60 : 3.4
    const go = (a: number, b: number, speed = k): number => { const v = abs(a - b) < 0.0004 ? b : damp(a, b, speed, dt); if (v !== a) busy = true; return v }
    if (!this.dragging) {
      this.pitch = this.tween !== null && !back ? this.pitch * (1 - ease((now - this.tween.at) / this.tween.ms)) : go(this.pitch, wantPitch)
      this.yawLean = go(this.yawLean, wantLean)
    }
    this.board.rotation.set(this.pitch, this.yaw + this.yawLean * settle, 0, 'XYZ')
    this.board.updateMatrixWorld()

    // Flush with the window at the front; pulled back far enough to see the whole case behind it.
    const tan = Math.tan((FOV * PI) / 360)
    const uw = max(240, this.vw - this.inset.l - this.inset.r)
    const uh = max(200, this.vh - this.inset.t - this.inset.b)
    const fit = (w: number, h: number): number => max(((h / 2 / tan) * this.vh) / uh, ((w / 2 / tan / this.cam.aspect) * this.vw) / uw)
    let want = fit(this.w + RIM + 2.6, this.h + RIM + (this.apart ? 5 : 2.2)) * (this.apart ? 1.06 : 1)
    this.v.set(0, 0, 0)
    const f = this.focused === null ? undefined : this.byId.get(this.focused)
    if (f !== undefined) {
      const box = f.s * (this.apart ? 9.8 : 7.4) + 1.2
      want = fit(box * 1.15, box * 0.86)
      this.board.localToWorld(this.v.set(-f.centre[0], f.centre[1], -1.1 - (this.apart ? 2.5 : 0)))
    }
    this.look.set(go(this.look.x, this.v.x), go(this.look.y, this.v.y), go(this.look.z, this.v.z))
    this.dist = go(this.dist, want)
    this.shift = [go(this.shift[0], (this.inset.l - this.inset.r) / 2), go(this.shift[1], (this.inset.t - this.inset.b) / 2)]
    const flush = flushDistance(this.h)
    const d = flush + (this.dist - flush) * settle + sin(p * PI) * 6
    this.cam.position.set(this.look.x * settle, this.look.y * settle, this.look.z * settle + d)
    this.cam.lookAt(this.look.x * settle, this.look.y * settle, this.look.z * settle)
    this.cam.setViewOffset(this.vw, this.vh, -this.shift[0] * settle, -this.shift[1] * settle, this.vw, this.vh)
    this.cam.updateMatrixWorld()

    if (this.greatAt !== this.greatTo) { this.greatAt = abs(this.greatAt - this.greatTo) < 0.0008 ? this.greatTo : damp(this.greatAt, this.greatTo, 1.6, dt); busy = true; this.hub.dirty = true }
    if (this.layout !== null) this.great.forEach((g, i) => { g.rot = greatAngle(this.layout as MovementLayout, i, this.greatAt) })
    if (this.layRig(this.hub, dt)) busy = true
    for (const r of this.rigs) if (this.step(r, dt, now)) busy = true
    this.placeLights()
    this.crown.rotation.z = this.crownAt

    this.mvp.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).multiply(this.board.matrixWorld)
    const face = faceTransform(this.mvp.elements, this.vw, this.vh, this.w, this.h)
    this.on.onFace(face.facing ? face.css : null, sin(p * PI))
    this.on.onMove()
    // LAST: coming to rest on the front takes the face's styles off, and a face written after that would stay on the live window.
    if (rested) this.on.onRest(back ? 'back' : 'front')
    return busy
  }

  private yawLean = 0

  private readonly frame = (now: number): void => {
    this.raf = 0
    if (this.dead || document.hidden) { this.last = 0; return }
    const raw = this.last === 0 ? 16 : now - this.last
    const dt = clamp(raw / 1000, 0, 0.05)
    this.last = now
    // Drop the resolution before the frame rate drops.
    if (this.frames++ > 40 && raw < 500) {
      this.slow = damp(this.slow, raw > 26 ? 1 : 0, 1.2, raw / 1000)
      if (this.slow > 0.75 && this.dpr > 0.8) { this.dpr = max(0.8, this.dpr * 0.8); this.slow = 0; if (this.dpr < 1.05) this.bloom.enabled = false; this.resize() }
    }
    const busy = this.update(now, dt)
    this.renderer.shadowMap.needsUpdate = this.tween !== null || this.dragging || this.frames % 2 === 0 || !busy
    this.composer.render(dt)
    this.quietFor = busy ? 0 : this.quietFor + 1
    if (this.quietFor < 3) this.raf = requestAnimationFrame(this.frame)
    else this.last = 0
  }

  /** Draws again until nothing moves. */
  wake(): void {
    this.quietFor = 0
    if (this.raf === 0 && !this.dead) this.raf = requestAnimationFrame(this.frame)
  }

  // ── doors ─────────────────────────────────────────────────────────────────

  /** Compiles every shader before the first visible frame, so the turn does not start with a stall. */
  async ready(): Promise<void> {
    this.update(performance.now(), 0)
    await this.renderer.compileAsync(this.scene, this.cam)
    this.renderer.shadowMap.needsUpdate = true
    this.composer.render(0)
  }

  turn(side: 'front' | 'back', instant = false): void {
    const want = side === 'back'
    let to = this.rest
    if (isBack(to) !== want) to = this.yaw > to ? to + PI : to === 0 ? PI : to - PI
    this.rest = to
    if (!want) { this.apart = false; this.focused = null }
    if (instant) { this.yaw = to; this.tween = null; this.pitch = want ? 0.1 : 0; this.on.onRest(side) } else this.tween = { from: this.yaw, to, at: performance.now(), ms: TURN_MS }
    this.wake()
  }

  focus(id: string | null): void { this.focused = id !== null && this.byId.has(id) ? id : null; this.relift() }
  takeApart(on: boolean): void { this.apart = on; this.relift() }
  private relift(): void { for (const r of [this.hub, ...this.rigs]) r.dirty = true; this.wake() }

  insets(next: { l: number; r: number; t: number; b: number }): void { this.inset = next; this.wake() }
  leanTo(x: number, y: number): void { if (this.calm) return; this.lean = [clamp(x, -1, 1), clamp(y, -1, 1)]; this.wake() }

  /** Winding back turns the working trains back with the crown. */
  wind(seconds: number, crown: number): void {
    this.crownAt = crown
    for (const r of this.rigs) if (r.drive.running) r.beats = max(0, r.beats + clamp(seconds, -8, 8) * r.drive.rate)
    this.wake()
  }

  grab(): void { this.dragging = true; this.tween = null; this.yaw += this.yawLean; this.yawLean = 0; this.velocity = 0; this.wake() }
  dragBy(dx: number, dy: number): void {
    this.yaw += dx * 0.0062
    this.pitch = clamp(this.pitch + dy * 0.0045, -0.9, 0.9)
    this.velocity = dx * 0.0062 * 60
    this.wake()
  }

  /** Stops part way round, for a picture of the turn. `release` lets it go on. */
  hold(yaw: number): void { this.grab(); this.yaw = yaw }

  release(): void {
    if (!this.dragging) return
    this.dragging = false
    this.rest = restOf(this.yaw, this.velocity)
    this.tween = { from: this.yaw, to: this.rest, at: performance.now(), ms: this.calm ? 1 : 520 }
    if (!isBack(this.rest)) { this.apart = false; this.focused = null }
    this.wake()
  }

  private readonly ray = new Raycaster()
  private readonly plane = new Plane()

  pick(clientX: number, clientY: number): string | null {
    const box = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(new Vector2(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1), this.cam)
    if (this.ray.intersectObject(this.crown, true).length > 0) return CROWN
    if (Math.cos(this.yaw) > 0) return null
    const at = this.v
    this.back.getWorldDirection(this.normal)
    this.back.localToWorld(at.set(0, 0, 0.9))
    this.plane.setFromNormalAndCoplanarPoint(this.normal, at)
    if (this.ray.ray.intersectPlane(this.plane, at) === null) return null
    this.back.worldToLocal(at)
    let best: string | null = null
    let near = Infinity
    for (const r of this.rigs) {
      for (const q of [r.seat.B, r.seat.E, r.seat.P[0], r.seat.P[1], r.seat.BR]) {
        const d = hypot(q[0] - at.x, q[1] - at.y)
        if (d < near && d < 1.6 * r.s) { near = d; best = r.id }
      }
    }
    return best
  }

  private readonly normal = new Vector3()

  /** Where an agent's balance is on the page, and how big it is there. */
  spot(id: string): { x: number; y: number; r: number } | null {
    const r = this.byId.get(id)
    if (r === undefined) return null
    const z = BALZ + this.lift(r, 4.2)
    const at = this.page(r.seat.B[0], r.seat.B[1], z)
    const edge = this.page(r.seat.B[0], r.seat.B[1] + 1.24 * r.s, z)
    return { ...at, r: hypot(edge.x - at.x, edge.y - at.y) }
  }

  /** Where each named part of an agent is on the page, for the labels of a movement taken apart. */
  anchors(id: string): { part: string; x: number; y: number }[] {
    const r = this.byId.get(id)
    if (r === undefined) return []
    const { B, E, P: train, BR } = r.seat
    const s = r.s
    const at = (part: string, x: number, y: number, z: number, storey: number): { part: string; x: number; y: number } => ({ part, ...this.page(x, y, z + this.lift(r, storey)) })
    return [
      at('balance', B[0] + 0.9 * s, B[1], BALZ, 4.2),
      at('bridge', BR[0] - 0.6 * s, BR[1], BRZ + 0.15, 3),
      ...(r.drive.barrel === null ? [] : [at('barrel', BR[0] + 0.9 * s, BR[1], LZ[2] + 0.2, 1.5)]),
      at('escape', E[0], E[1], LZ[2], 1.7),
      at('train', train[1][0], train[1][1], 0.4, 1.35)
    ]
  }

  private page(x: number, y: number, z: number): { x: number; y: number } {
    this.back.localToWorld(this.v.set(x, y, z)).project(this.cam)
    return { x: (this.v.x * 0.5 + 0.5) * this.vw, y: (-this.v.y * 0.5 + 0.5) * this.vh }
  }

  resize(): void {
    this.vw = this.canvas.clientWidth || window.innerWidth || 1
    this.vh = this.canvas.clientHeight || window.innerHeight || 1
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(this.vw, this.vh, false)
    this.composer.setPixelRatio(this.dpr)
    this.composer.setSize(this.vw, this.vh)
    this.cam.aspect = this.vw / this.vh
    this.cam.updateProjectionMatrix()
    const size = caseSize(this.vw, this.vh)
    if (abs(size.w - this.w) + abs(size.h - this.h) > 0.001 || this.caseParts.length === 0) { this.w = size.w; this.h = size.h; this.buildCase() }
    this.wake()
  }

  /** Draw calls and triangles of the last frame, for the budget check. */
  cost(): { calls: number; triangles: number } {
    const i = this.renderer.info
    i.autoReset = false
    i.reset()
    this.renderer.shadowMap.needsUpdate = true
    this.composer.render(0)
    const out = { calls: i.render.calls, triangles: i.render.triangles }
    i.autoReset = true
    return out
  }

  private readonly lost = (event: Event): void => { event.preventDefault(); if (!this.dead) this.on.onLost() }

  dispose(): void {
    if (this.dead) return
    this.dead = true
    cancelAnimationFrame(this.raf)
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    for (const x of [...this.crewOwned, ...this.owned, ...this.geometries.values()]) x.dispose()
    for (const o of this.caseParts) o.geometry.dispose()
    this.m.dispose()
    this.key.shadow.map?.dispose()
    this.bloom.dispose()
    this.composer.dispose()
    this.renderer.dispose()
    // The page's context budget is shared with every terminal's own WebGL.
    this.renderer.forceContextLoss()
  }
}

/** What `pick` says for the crown, which is a control and not an agent. A panel id never holds a colon pair. */
export const CROWN = '::crown'
