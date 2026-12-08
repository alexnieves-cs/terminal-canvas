/**
 * Stage 1 prototype (M704). The Airspace lens: your repos as a city at night
 * and every agent as a craft over the folder it works in. Amber craft want
 * you, cyan ones are working, green ones wait for review. This module is the
 * only place three.js loads for the deck, and it loads lazily.
 *
 * The scene is built from world.json (git ls-files of this repo and its
 * siblings, sized by lines) and from the deck's agents. Nothing here decides
 * a lane; laneOf does.
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { agentName, laneOf, type DeckAgent, type Lane } from '@shared/studio/command-lanes'

export interface Tower { p: string; n: number; x: number; z: number; w: number; d: number }
export interface District { name: string; x: number; z: number; w: number; d: number; files: number; lines: number }
export interface City { name: string; ox: number; oz: number; W: number; H: number; files: number; lines: number; districts: District[]; towers: Tower[] }
export interface World { cities: City[] }

const LANE_COLOR: Record<Lane, number> = { needs: 0xf5a524, working: 0x34c3c9, review: 0x3fbf7f, queued: 0x86868d }
const H = (n: number): number => 0.2 + Math.pow(Math.max(1, n), 0.46) / 8
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

interface Area { x: number; z: number; w: number; d: number }
interface Craft { tw: number; th: number; id: string; g: THREE.Group; body: THREE.Mesh; ring: THREE.Mesh; beam: THREE.Mesh; pad: THREE.Mesh; tag: HTMLDivElement; lane: Lane; to: THREE.Vector3; key: string }
interface Hooks { focus(id: string): void; answer(id: string, choice: string): void }

const GROUND_VS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const GROUND_FS = `
precision highp float;
varying vec3 vW; uniform float uTime; uniform float uR; uniform vec2 uC;
float line(float v, float w){ float d = abs(fract(v - 0.5) - 0.5) / fwidth(v); return 1.0 - min(d / w, 1.0); }
void main(){
  vec2 p = vW.xz - uC;
  float r = length(p);
  float g1 = line(vW.x / 10.0, 1.0) + line(vW.z / 10.0, 1.0);
  float g2 = line(vW.x / 50.0, 1.2) + line(vW.z / 50.0, 1.2);
  float rings = line(r / 40.0, 1.0);
  float a = atan(p.y, p.x);
  float s = mod(uTime * 0.32 - a, 6.28318) ;
  float sweep = exp(-s * 2.6) * smoothstep(uR, uR * 0.15, r);
  float fade = smoothstep(uR, uR * 0.25, r);
  vec3 c = vec3(0.024, 0.024, 0.028);
  c += vec3(0.05) * min(g1, 1.0) * 0.55 + vec3(0.09) * min(g2, 1.0) + vec3(0.07) * rings;
  c += vec3(0.035, 0.07, 0.075) * sweep;
  gl_FragColor = vec4(c * fade + vec3(0.02) * (1.0 - fade), 1.0);
}`

export class Airspace {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private composer: EffectComposer
  private ground: THREE.ShaderMaterial
  private crafts = new Map<string, Craft>()
  private cityTags: Array<{ el: HTMLDivElement; at: THREE.Vector3 }> = []
  private raf = 0
  private t0 = performance.now()
  private fly: { from: THREE.Vector3; to: THREE.Vector3; camFrom: THREE.Vector3; camTo: THREE.Vector3; t0: number } | null = null
  private ro: ResizeObserver
  private focus: string | null = null
  private ray = new THREE.Raycaster()
  readonly towers: number
  private towerMesh!: THREE.InstancedMesh
  private towerBase: number[] = []
  private tint = ''
  private home = { target: new THREE.Vector3(), cam: new THREE.Vector3() }
  frameMs = 0

  constructor(private host: HTMLElement, private tags: HTMLElement, private world: World, private hooks: Hooks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(this.renderer.domElement)
    this.scene.background = new THREE.Color(0x060607)
    this.scene.fog = new THREE.FogExp2(0x060607, 0.0036)

    const all = world.cities.flatMap((c) => c.towers)
    this.towers = all.length
    const xs = all.map((t) => t.x), zs = all.map((t) => t.z)
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
    const reach = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 4000)
    // Far enough back that every repo is on screen at first.
    const back = new THREE.Vector3(0.35, 0.62, 0.78).normalize().multiplyScalar(reach * 1.55)
    this.camera.position.set(cx + back.x, back.y, cz + back.z)
    this.home.target.set(cx, 0, cz)
    this.home.cam.copy(this.camera.position)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(cx, 0, cz)
    this.controls.enableDamping = true
    this.controls.maxPolarAngle = Math.PI * 0.46
    this.controls.minDistance = 20
    this.controls.maxDistance = reach * 2.6
    this.controls.autoRotate = !reduced
    this.controls.autoRotateSpeed = 0.18

    this.scene.add(new THREE.HemisphereLight(0xa4aab8, 0x050506, 0.7))
    const sun = new THREE.DirectionalLight(0xffffff, 1.25)
    sun.position.set(80, 160, 60)
    this.scene.add(sun)

    this.ground = new THREE.ShaderMaterial({ vertexShader: GROUND_VS, fragmentShader: GROUND_FS, uniforms: { uTime: { value: 0 }, uR: { value: reach * 1.3 }, uC: { value: new THREE.Vector2(cx, cz) } } })
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(reach * 3, reach * 3), this.ground)
    plane.rotation.x = -Math.PI / 2
    plane.position.set(cx, -0.02, cz)
    this.scene.add(plane)

    this.buildCities()

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.55, 0.78))
    this.composer.addPass(new OutputPass())

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
    this.renderer.domElement.addEventListener('pointerup', this.pick)
    this.renderer.domElement.addEventListener('pointerdown', () => { this.controls.autoRotate = false })
    this.loop()
  }

  private buildCities(): void {
    const box = new THREE.BoxGeometry(1, 1, 1)
    box.translate(0, 0.5, 0)
    const all = this.world.cities.flatMap((c) => c.towers)
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.08 })
    const mesh = new THREE.InstancedMesh(box, mat, all.length)
    const m = new THREE.Matrix4()
    const col = new THREE.Color()
    all.forEach((t, i) => {
      m.makeScale(t.w, H(t.n), t.d)
      m.setPosition(t.x, 0.35, t.z)
      mesh.setMatrixAt(i, m)
      const h = ((t.p.length * 2654435761) >>> 0) / 4294967296
      this.towerBase.push(0.1 + h * 0.08)
      col.setScalar(this.towerBase[i])
      mesh.setColorAt(i, col)
    })
    this.scene.add(mesh)
    this.towerMesh = mesh

    const edge = new THREE.LineBasicMaterial({ color: 0x2e2e33 })
    const dist = new THREE.LineBasicMaterial({ color: 0x3a3a40 })
    for (const c of this.world.cities) {
      const x0 = Math.min(...c.districts.map((d) => d.x)), z0 = Math.min(...c.districts.map((d) => d.z))
      const x1 = Math.max(...c.districts.map((d) => d.x + d.w)), z1 = Math.max(...c.districts.map((d) => d.z + d.d))
      const slab = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 4, 0.35, z1 - z0 + 4), new THREE.MeshStandardMaterial({ color: 0x101013, roughness: 1 }))
      slab.position.set((x0 + x1) / 2, 0.175, (z0 + z1) / 2)
      this.scene.add(slab)
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(slab.geometry), edge)
      e.position.copy(slab.position)
      this.scene.add(e)
      for (const d of c.districts) {
        const pts = [[d.x, d.z], [d.x + d.w, d.z], [d.x + d.w, d.z + d.d], [d.x, d.z + d.d]].map(([x, z]) => new THREE.Vector3(x, 0.37, z))
        this.scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), dist))
      }
      const el = document.createElement('div')
      el.className = 'airtag city'
      el.textContent = c.name
      this.tags.appendChild(el)
      this.cityTags.push({ el, at: new THREE.Vector3((x0 + x1) / 2, 0.4, z1 + 4) })
    }
  }

  /** The ground a folder covers: the deepest matching district of the city named by its first segment, or the whole city. */
  private area(folder: string): Area | null {
    const city = this.world.cities.find((c) => folder === c.name || folder.startsWith(`${c.name}/`))
    if (!city) return null
    const rest = folder.slice(city.name.length + 1)
    const d = city.districts.filter((x) => rest === x.name || rest.startsWith(`${x.name}/`)).sort((a, b) => b.name.length - a.name.length)[0]
    return d ?? { x: city.ox - city.W / 2, z: city.oz - city.H / 2, w: city.W, d: city.H }
  }

  /** Where a folder's craft flies: over its area, clear of the tallest tower there, or on the pad by the main city. */
  private place(folder: string): { at: THREE.Vector3; top: number } {
    const area = this.area(folder)
    const city = this.world.cities.find((c) => folder === c.name || folder.startsWith(`${c.name}/`))
    if (!area || !city) { const c = this.world.cities[0]; return { at: new THREE.Vector3(Math.min(...c.districts.map((d) => d.x)) - 14, 0, 0), top: 0 } }
    const inside = city.towers.filter((t) => t.x >= area.x && t.x <= area.x + area.w && t.z >= area.z && t.z <= area.z + area.d)
    const top = inside.reduce((m, t) => Math.max(m, H(t.n)), 0)
    return { at: new THREE.Vector3(area.x + area.w / 2, 0, area.z + area.d / 2), top }
  }

  setAgents(agents: readonly DeckAgent[]): void {
    const seen = new Set<string>()
    const areas: Array<{ area: Area | null; lane: Lane }> = []
    const byPlace = new Map<string, number>()
    for (const a of agents) {
      const lane = laneOf(a)
      if (!lane) continue
      seen.add(a.id)
      const { at, top } = this.place(a.folder)
      const k = `${Math.round(at.x)},${Math.round(at.z)}`
      const i = byPlace.get(k) ?? 0
      byPlace.set(k, i + 1)
      const ang = i * 2.1
      const alt = lane === 'queued' ? 1.2 : top + (lane === 'needs' ? 9 : lane === 'review' ? 5 : 7)
      const to = new THREE.Vector3(at.x + (i ? Math.cos(ang) * 5 : 0), alt, at.z + (i ? Math.sin(ang) * 5 : 0))
      let c = this.crafts.get(a.id)
      if (!c) { c = this.makeCraft(a.id, lane); c.g.position.copy(to); this.crafts.set(a.id, c) }
      c.to = to
      if (c.lane !== lane) this.paint(c, lane)
      areas.push({ area: this.area(a.folder), lane })
      this.writeTag(c, a, lane)
    }
    for (const [id, c] of this.crafts) if (!seen.has(id)) { this.scene.remove(c.g, c.beam, c.pad); c.tag.remove(); this.crafts.delete(id) }
    this.tintTowers(areas)
  }

  /** The code an agent is in lights up faintly in its lane colour, so busy
      districts read at a glance. Needs-you wins over the other lanes. */
  private tintTowers(areas: ReadonlyArray<{ area: Area | null; lane: Lane }>): void {
    const rank: Record<Lane, number> = { needs: 3, working: 2, review: 1, queued: 0 }
    const key = areas.map((a) => (a.area ? `${a.area.x},${a.area.z},${a.lane}` : '')).sort().join('|')
    if (key === this.tint) return
    this.tint = key
    const all = this.world.cities.flatMap((c) => c.towers)
    const col = new THREE.Color(), lc = new THREE.Color()
    all.forEach((t, i) => {
      let best: Lane | null = null
      for (const { area, lane } of areas) {
        if (!area || lane === 'queued') continue
        if (t.x >= area.x && t.x <= area.x + area.w && t.z >= area.z && t.z <= area.z + area.d && (!best || rank[lane] > rank[best])) best = lane
      }
      col.setScalar(this.towerBase[i])
      if (best) col.lerp(lc.set(LANE_COLOR[best]), best === 'needs' ? 0.32 : 0.2)
      this.towerMesh.setColorAt(i, col)
    })
    if (this.towerMesh.instanceColor) this.towerMesh.instanceColor.needsUpdate = true
  }

  /** Back to the view of every repo. */
  overview(): void {
    this.fly = { from: this.controls.target.clone(), to: this.home.target.clone(), camFrom: this.camera.position.clone(), camTo: this.home.cam.clone(), t0: performance.now() }
  }

  private makeCraft(id: string, lane: Lane): Craft {
    const g = new THREE.Group()
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.15), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }))
    body.scale.y = 0.7
    body.userData.id = id
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.15, 48), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    g.add(body, ring)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }))
    const pad = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.75, 48), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
    pad.rotation.x = -Math.PI / 2
    this.scene.add(g, beam, pad)
    const tag = document.createElement('div')
    tag.className = 'airtag'
    tag.addEventListener('click', () => this.hooks.focus(id))
    this.tags.appendChild(tag)
    const c: Craft = { tw: 0, th: 0, id, g, body, ring, beam, pad, tag, lane, to: new THREE.Vector3(), key: '' }
    this.paint(c, lane)
    return c
  }

  private paint(c: Craft, lane: Lane): void {
    c.lane = lane
    const col = new THREE.Color(LANE_COLOR[lane])
    const bm = c.body.material as THREE.MeshStandardMaterial
    bm.color.copy(col).multiplyScalar(0.5)
    bm.emissive.copy(col)
    bm.emissiveIntensity = lane === 'queued' ? 0.15 : lane === 'needs' ? 2.2 : 1.4
    ;(c.ring.material as THREE.MeshBasicMaterial).color.copy(col)
    ;(c.beam.material as THREE.MeshBasicMaterial).color.copy(col)
    ;(c.pad.material as THREE.MeshBasicMaterial).color.copy(col)
    c.beam.visible = lane === 'needs'
    c.pad.visible = lane === 'needs'
    c.tag.classList.toggle('need', lane === 'needs')
  }

  /** The tag over a craft. Built with textContent only: agent text never becomes markup. */
  private writeTag(c: Craft, a: DeckAgent, lane: Lane): void {
    const key = `${lane}|${a.task}|${a.ask?.text ?? ''}|${a.ask?.choices.join(',') ?? ''}`
    if (key === c.key) return
    c.key = key
    c.tag.replaceChildren()
    const mk = document.createElement('span')
    mk.className = `mk ${['claude', 'codex', 'shell'].includes(a.agent) ? a.agent : 'other'}`
    const who = document.createElement('b')
    who.textContent = agentName(a)
    const task = document.createElement('span')
    task.textContent = lane === 'needs' && a.ask ? a.ask.text : a.task
    c.tag.append(mk, who, task)
    if (lane === 'needs' && a.ask) {
      const pi = a.ask.primary ?? a.ask.choices.length - 1
      a.ask.choices.forEach((ch, i) => {
        const b = document.createElement('button')
        b.className = `btn sm ${i === pi ? 'p' : 's'}`
        b.textContent = ch
        b.addEventListener('click', (e) => { e.stopPropagation(); this.hooks.answer(a.id, ch) })
        c.tag.append(b)
      })
    }
    c.tw = 0
  }

  setFocus(id: string | null, fly: boolean): void {
    this.focus = id
    for (const c of this.crafts.values()) c.tag.classList.toggle('sel', c.id === id)
    const c = id ? this.crafts.get(id) : undefined
    if (!c || !fly) return
    this.controls.autoRotate = false
    const to = c.to.clone().setY(c.to.y * 0.4)
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    const camTo = to.clone().add(dir.multiplyScalar(70)).setY(Math.max(to.y + 38, 40))
    if (reduced) { this.controls.target.copy(to); this.camera.position.copy(camTo); return }
    this.fly = { from: this.controls.target.clone(), to, camFrom: this.camera.position.clone(), camTo, t0: performance.now() }
  }

  private pick = (e: PointerEvent): void => {
    const r = this.renderer.domElement.getBoundingClientRect()
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera)
    const hit = this.ray.intersectObjects([...this.crafts.values()].map((c) => c.body))[0]
    if (hit) this.hooks.focus(hit.object.userData.id as string)
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop)
    const f0 = performance.now()
    const t = (f0 - this.t0) / 1000
    this.ground.uniforms.uTime.value = reduced ? 0 : t
    if (this.fly) {
      const k = Math.min(1, (f0 - this.fly.t0) / 900)
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      this.controls.target.lerpVectors(this.fly.from, this.fly.to, e)
      this.camera.position.lerpVectors(this.fly.camFrom, this.fly.camTo, e)
      if (k >= 1) this.fly = null
    }
    this.controls.update()
    const w = this.host.clientWidth, h = this.host.clientHeight
    const v = new THREE.Vector3()
    for (const c of this.crafts.values()) {
      c.g.position.lerp(c.to, 0.06)
      const bob = reduced || c.lane === 'queued' ? 0 : Math.sin(t * 1.6 + c.to.x) * 0.35
      c.body.position.y = bob
      c.ring.position.y = bob - 0.2
      if (!reduced && c.lane === 'working') c.body.rotation.y = t * 0.9
      if (c.lane === 'needs') {
        const p = reduced ? 0.5 : (t * 0.8) % 1
        c.ring.scale.setScalar(1 + p * 0.9)
        ;(c.ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - p)
        c.beam.scale.y = c.g.position.y
        c.beam.position.set(c.g.position.x, c.g.position.y / 2, c.g.position.z)
        c.pad.position.set(c.g.position.x, 0.4, c.g.position.z)
      } else {
        c.ring.scale.setScalar(1)
        ;(c.ring.material as THREE.MeshBasicMaterial).opacity = c.lane === 'queued' ? 0.25 : 0.6
      }
    }
    this.placeTags(w, h)
    for (const ct of this.cityTags) {
      v.copy(ct.at).project(this.camera)
      const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05
      ct.el.style.display = vis ? '' : 'none'
      if (vis) ct.el.style.transform = `translate(${((v.x + 1) / 2) * w}px,${((1 - v.y) / 2) * h}px) translate(-50%,0)`
    }
    this.composer.render()
    this.frameMs = this.frameMs * 0.9 + (performance.now() - f0) * 0.1
  }

  /** Tags in order of who matters most: the focused craft, then needs you,
      then working and review. A tag that would cover one already placed
      moves up a step or two, or hides; its craft stays visible. */
  private placeTags(w: number, h: number): void {
    const v = new THREE.Vector3()
    const order: Record<Lane, number> = { needs: 0, working: 1, review: 2, queued: 3 }
    const list = [...this.crafts.values()].sort((a, b) => (a.id === this.focus ? -1 : b.id === this.focus ? 1 : order[a.lane] - order[b.lane]))
    const placed: Array<[number, number, number, number]> = []
    for (const c of list) {
      v.copy(c.g.position).setY(c.g.position.y + 2.2).project(this.camera)
      if (!(v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15)) { c.tag.style.display = 'none'; continue }
      if (!c.tw) { c.tag.style.display = ''; c.tw = c.tag.offsetWidth; c.th = c.tag.offsetHeight }
      const must = c.id === this.focus || c.lane === 'needs'
      let x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h - c.th - 6
      x = Math.min(Math.max(x, c.tw / 2 + 8), w - c.tw / 2 - 8)
      let ok = false
      for (let step = 0; step < (must ? 6 : 3); step++) {
        const r: [number, number, number, number] = [x - c.tw / 2, y, x + c.tw / 2, y + c.th]
        if (!placed.some((q) => r[0] < q[2] + 4 && r[2] + 4 > q[0] && r[1] < q[3] + 3 && r[3] + 3 > q[1])) { placed.push(r); ok = true; break }
        y -= c.th + 4
      }
      if (!ok && !must) { c.tag.style.display = 'none'; continue }
      c.tag.style.display = ''
      c.tag.style.transform = `translate(${Math.round(x - c.tw / 2)}px,${Math.round(y)}px)`
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.controls.dispose()
    this.renderer.domElement.removeEventListener('pointerup', this.pick)
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose()
    })
    this.composer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.tags.replaceChildren()
  }
}
