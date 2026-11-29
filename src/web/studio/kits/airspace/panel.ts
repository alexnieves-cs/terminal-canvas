/* Airspace kit (M704): the Airspace lens from the Studio prototype, as a
   kit. Wire the Agents panel's `table` into `agents` and every agent shows
   as a craft over the folder it works in. Amber craft want you and carry a
   beam down to their folder; cyan ones are working; grey ones have landed.
   `needs` sends how many want you, so a Chart can plot it.

   three.js draws it where the panel gets WebGL 2. Without it (no GPU, or a
   machine that refuses), a flat map from above draws the same plan, so the
   panel still says who needs you. Tags are built with textContent only:
   agent text never becomes markup.

   `tc airspace view all|needs|top`: every folder, the agent that has waited
   longest on you, or straight down. */
import * as THREE from 'three'
import { kindName, longestAsk, plan, readRows, statusText, waitedText, type AirLane, type Craft, type Plan } from './air-model'

type Mode = 'all' | 'needs' | 'top'
interface Screen { x: number; y: number; vis: boolean }
interface View {
  readonly kind: '3d' | '2d'
  setPlan(p: Plan): void
  look(mode: Mode, at: Craft | null): void
  /** Draws one frame; returns false when nothing moves and it can rest. */
  frame(t: number): boolean
  resize(w: number, h: number): void
  /** Where a craft's tag goes, in panel pixels. */
  screen(c: Craft): Screen
}

const COLOR: Record<AirLane, string> = { needs: '#F5A524', working: '#34C3C9', idle: '#86868D' }
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const cv = document.getElementById('c') as HTMLCanvasElement
const tagsEl = document.getElementById('tags') as HTMLDivElement
const hud = document.getElementById('hud') as HTMLDivElement
const empty = document.getElementById('empty') as HTMLDivElement

// ── The 3D view ────────────────────────────────────────────────────────────

const GROUND_VS = 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
const GROUND_FS = `
precision highp float;
varying vec3 vW; uniform float uTime; uniform float uR; uniform vec2 uC;
float line(float v, float w){ float d = abs(fract(v - 0.5) - 0.5) / fwidth(v); return 1.0 - min(d / w, 1.0); }
void main(){
  vec2 p = vW.xz - uC;
  float r = length(p);
  float g = line(vW.x / 8.0, 1.0) + line(vW.z / 8.0, 1.0);
  float rings = line(r / 30.0, 1.0);
  float s = mod(uTime * 0.32 - atan(p.y, p.x), 6.28318);
  float sweep = exp(-s * 2.6) * smoothstep(uR, uR * 0.15, r);
  float fade = smoothstep(uR, uR * 0.25, r);
  vec3 c = vec3(0.024, 0.024, 0.028) + vec3(0.05) * min(g, 1.0) * 0.6 + vec3(0.06) * rings + vec3(0.03, 0.065, 0.07) * sweep;
  gl_FragColor = vec4(c * fade + vec3(0.02) * (1.0 - fade), 1.0);
}`

interface Ship { g: THREE.Group; body: THREE.Mesh; ring: THREE.Mesh; beam: THREE.Mesh; pad: THREE.Mesh; lane: AirLane; to: THREE.Vector3 }

class Air3D implements View {
  readonly kind = '3d' as const
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(40, 1, 0.5, 3000)
  private ground: THREE.ShaderMaterial
  private plane: THREE.Mesh
  private city = new THREE.Group()
  private ships = new Map<string, Ship>()
  private geo = { body: new THREE.OctahedronGeometry(1.15), ring: new THREE.RingGeometry(1.9, 2.15, 40), beam: new THREE.CylinderGeometry(0.07, 0.07, 1, 8, 1, true), pad: new THREE.RingGeometry(2.4, 2.75, 40) }
  private target = new THREE.Vector3()
  private aim = { target: new THREE.Vector3(), dist: 120, tilt: 0.62, spin: true }
  private dist = 120
  private tilt = 0.62
  private angle = 0.7
  private last = 0
  private p: Plan | null = null
  private placed = false

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.scene.background = new THREE.Color(0x060607)
    this.scene.fog = new THREE.FogExp2(0x060607, 0.004)
    this.scene.add(new THREE.HemisphereLight(0xa4aab8, 0x050506, 0.8))
    const sun = new THREE.DirectionalLight(0xffffff, 1.2)
    sun.position.set(80, 160, 60)
    this.scene.add(sun)
    this.ground = new THREE.ShaderMaterial({ vertexShader: GROUND_VS, fragmentShader: GROUND_FS, uniforms: { uTime: { value: 0 }, uR: { value: 200 }, uC: { value: new THREE.Vector2() } } })
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.ground)
    this.plane.rotation.x = -Math.PI / 2
    this.scene.add(this.plane, this.city)
  }

  setPlan(p: Plan): void {
    const before = this.p
    this.p = p
    if (!before || before.blocks.map((b) => b.folder).join('\n') !== p.blocks.map((b) => b.folder).join('\n')) this.buildCity(p)
    const keep = new Set<string>()
    for (const c of p.crafts) {
      keep.add(c.key)
      let s = this.ships.get(c.key)
      const to = new THREE.Vector3(c.x, c.alt, c.z)
      if (!s) { s = this.makeShip(c.row.lane); s.g.position.copy(to); this.ships.set(c.key, s) }
      s.to = to
      if (s.lane !== c.row.lane) this.paint(s, c.row.lane)
    }
    for (const [k, s] of this.ships) if (!keep.has(k)) { this.scene.remove(s.g, s.beam, s.pad); for (const m of [s.body, s.ring, s.beam, s.pad]) (m.material as THREE.Material).dispose(); this.ships.delete(k) }
  }

  private buildCity(p: Plan): void {
    for (const o of [...this.city.children]) { this.city.remove(o); const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose() }
    const reach = p.reach
    this.plane.scale.set(reach * 4, reach * 4, 1)
    this.plane.position.set(p.cx, -0.02, p.cz)
    this.ground.uniforms.uR.value = reach * 1.6
    ;(this.ground.uniforms.uC.value as THREE.Vector2).set(p.cx, p.cz)
    const towers = p.blocks.flatMap((b) => b.towers)
    if (towers.length) {
      const box = new THREE.BoxGeometry(1, 1, 1)
      box.translate(0, 0.5, 0)
      const mesh = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.08 }), towers.length)
      const m = new THREE.Matrix4(), col = new THREE.Color()
      towers.forEach((t, i) => { m.makeScale(t.w, t.h, t.d); m.setPosition(t.x, 0.35, t.z); mesh.setMatrixAt(i, m); mesh.setColorAt(i, col.setScalar(0.1 + (t.h / 14) * 0.1)) })
      this.city.add(mesh)
    }
    const slabMat = new THREE.MeshStandardMaterial({ color: 0x101013, roughness: 1 })
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x2e2e33 })
    for (const b of p.blocks) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(b.size, 0.35, b.size), slabMat)
      slab.position.set(b.x + b.size / 2, 0.175, b.z + b.size / 2)
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(slab.geometry), edgeMat)
      e.position.copy(slab.position)
      this.city.add(slab, e)
    }
    this.aim.target.set(p.cx, 0, p.cz)
    this.aim.dist = reach * 1.9 + 40
    // The first plan places the camera at once; later ones glide.
    if (!this.placed) { this.placed = true; this.target.copy(this.aim.target); this.dist = this.aim.dist }
  }

  private makeShip(lane: AirLane): Ship {
    const g = new THREE.Group()
    const body = new THREE.Mesh(this.geo.body, new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.2 }))
    body.scale.y = 0.7
    const ring = new THREE.Mesh(this.geo.ring, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2
    g.add(body, ring)
    const beam = new THREE.Mesh(this.geo.beam, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }))
    const pad = new THREE.Mesh(this.geo.pad, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }))
    pad.rotation.x = -Math.PI / 2
    this.scene.add(g, beam, pad)
    const s: Ship = { g, body, ring, beam, pad, lane, to: new THREE.Vector3() }
    this.paint(s, lane)
    return s
  }

  private paint(s: Ship, lane: AirLane): void {
    s.lane = lane
    const col = new THREE.Color(COLOR[lane])
    const bm = s.body.material as THREE.MeshStandardMaterial
    bm.color.copy(col).multiplyScalar(0.5)
    bm.emissive.copy(col)
    bm.emissiveIntensity = lane === 'idle' ? 0.15 : lane === 'needs' ? 2.2 : 1.3
    for (const m of [s.ring, s.beam, s.pad]) (m.material as THREE.MeshBasicMaterial).color.copy(col)
    s.beam.visible = s.pad.visible = lane === 'needs'
  }

  look(mode: Mode, at: Craft | null): void {
    if (!this.p) return
    if (mode === 'needs' && at) { this.aim.target.set(at.x, at.alt * 0.4, at.z); this.aim.dist = 70; this.aim.tilt = 0.55; this.aim.spin = false }
    else { this.aim.target.set(this.p.cx, 0, this.p.cz); this.aim.dist = this.p.reach * 1.9 + 40; this.aim.tilt = mode === 'top' ? 1.45 : 0.62; this.aim.spin = mode === 'all' }
    if (reduced) { this.target.copy(this.aim.target); this.dist = this.aim.dist; this.tilt = this.aim.tilt }
  }

  frame(t: number): boolean {
    const dt = this.last ? Math.min(0.1, t - this.last) : 0
    this.last = t
    const k = reduced ? 1 : 1 - Math.exp(-dt * 3)
    this.target.lerp(this.aim.target, k)
    this.dist += (this.aim.dist - this.dist) * k
    this.tilt += (this.aim.tilt - this.tilt) * k
    if (this.aim.spin && !reduced) this.angle += dt * 0.06
    const flat = Math.cos(this.tilt) * this.dist
    this.camera.position.set(this.target.x + Math.cos(this.angle) * flat, this.target.y + Math.sin(this.tilt) * this.dist, this.target.z + Math.sin(this.angle) * flat)
    this.camera.lookAt(this.target)
    this.ground.uniforms.uTime.value = reduced ? 0 : t
    for (const s of this.ships.values()) {
      s.g.position.lerp(s.to, reduced ? 1 : 0.08)
      const bob = reduced || s.lane === 'idle' ? 0 : Math.sin(t * 1.6 + s.to.x) * 0.35
      s.body.position.y = bob
      s.ring.position.y = bob - 0.2
      if (!reduced && s.lane === 'working') s.body.rotation.y = t * 0.9
      if (s.lane === 'needs') {
        const ph = reduced ? 0.5 : (t * 0.8) % 1
        s.ring.scale.setScalar(1 + ph * 0.9)
        ;(s.ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - ph)
        s.beam.scale.y = Math.max(0.01, s.g.position.y)
        s.beam.position.set(s.g.position.x, s.g.position.y / 2, s.g.position.z)
        s.pad.position.set(s.g.position.x, 0.4, s.g.position.z)
      } else {
        s.ring.scale.setScalar(1)
        ;(s.ring.material as THREE.MeshBasicMaterial).opacity = s.lane === 'idle' ? 0.25 : 0.6
      }
    }
    this.renderer.render(this.scene, this.camera)
    return !reduced
  }

  resize(w: number, h: number): void {
    this.renderer.setSize(w, h, true)
    this.camera.aspect = w / Math.max(1, h)
    this.camera.updateProjectionMatrix()
  }

  screen(c: Craft): Screen {
    const s = this.ships.get(c.key)
    const v = (s ? s.g.position.clone() : new THREE.Vector3(c.x, c.alt, c.z)).setY((s?.g.position.y ?? c.alt) + 2.2).project(this.camera)
    const { w, h } = tc.size
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, vis: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 }
  }
}

// ── The flat view, for a panel without WebGL 2 ────────────────────────────

class AirMap implements View {
  readonly kind = '2d' as const
  private ctx: CanvasRenderingContext2D
  private p: Plan | null = null
  private view = { cx: 0, cz: 0, span: 100 }
  private aim = { cx: 0, cz: 0, span: 100 }
  private last = 0

  constructor(canvas: HTMLCanvasElement) { this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D }

  setPlan(p: Plan): void {
    const first = !this.p
    this.p = p
    if (first) { this.look('all', null); this.view = { ...this.aim } }
    else if (this.aim.span > 80 || p.reach > this.aim.span) this.look('all', null)
  }

  look(mode: Mode, at: Craft | null): void {
    if (!this.p) return
    if (mode === 'needs' && at) this.aim = { cx: at.x, cz: at.z, span: 60 }
    else this.aim = { cx: this.p.cx, cz: this.p.cz, span: this.p.reach + 30 }
    if (reduced) this.view = { ...this.aim }
  }

  private px(x: number, z: number): [number, number] {
    const { w, h } = tc.size
    const s = Math.min(w, h - 26) / this.view.span
    return [w / 2 + (x - this.view.cx) * s, (h - 26) / 2 + (z - this.view.cz) * s]
  }

  frame(t: number): boolean {
    const dt = this.last ? Math.min(0.1, t - this.last) : 0
    this.last = t
    const k = reduced ? 1 : 1 - Math.exp(-dt * 3)
    this.view.cx += (this.aim.cx - this.view.cx) * k
    this.view.cz += (this.aim.cz - this.view.cz) * k
    this.view.span += (this.aim.span - this.view.span) * k
    const { w, h } = tc.size
    const dpr = devicePixelRatio || 1
    const ctx = this.ctx
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#060607'
    ctx.fillRect(0, 0, w, h)
    const s = Math.min(w, h - 26) / this.view.span
    // the ground: a grid every 8 units, fading out
    ctx.strokeStyle = '#141417'
    ctx.lineWidth = 1
    const g = 8 * s
    if (g > 4) {
      const [ox, oz] = this.px(0, 0)
      ctx.beginPath()
      for (let x = ((ox % g) + g) % g; x < w; x += g) { ctx.moveTo(Math.round(x) + 0.5, 0); ctx.lineTo(Math.round(x) + 0.5, h) }
      for (let y = ((oz % g) + g) % g; y < h; y += g) { ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(w, Math.round(y) + 0.5) }
      ctx.stroke()
    }
    if (!this.p) return false
    for (const b of this.p.blocks) {
      const [x, y] = this.px(b.x, b.z)
      ctx.fillStyle = '#101013'
      ctx.fillRect(x, y, b.size * s, b.size * s)
      ctx.strokeStyle = '#2E2E33'
      ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(b.size * s), Math.round(b.size * s))
      for (const tw of b.towers) {
        const [tx, ty] = this.px(tw.x - tw.w / 2, tw.z - tw.d / 2)
        const l = Math.round(26 + (tw.h / 14) * 34)
        ctx.fillStyle = `rgb(${l},${l},${l + 4})`
        ctx.fillRect(tx, ty, tw.w * s, tw.d * s)
      }
      ctx.fillStyle = '#717177'
      ctx.font = '11px Instrument Sans, system-ui, sans-serif'
      const [lx, ly] = this.px(b.x, b.z + b.size)
      ctx.fillText(b.folder || 'No folder', lx, ly + 13)
    }
    for (const c of this.p.crafts) {
      const [x, y] = this.px(c.x, c.z)
      const col = COLOR[c.row.lane]
      if (c.row.lane === 'needs') {
        const ph = reduced ? 0.5 : (t * 0.8) % 1
        ctx.strokeStyle = col
        ctx.globalAlpha = 0.9 * (1 - ph)
        ctx.beginPath(); ctx.arc(x, y, 6 + ph * 10, 0, Math.PI * 2); ctx.stroke()
        ctx.globalAlpha = 1
      }
      ctx.fillStyle = col
      ctx.beginPath(); ctx.arc(x, y, c.row.lane === 'idle' ? 3 : 4.5, 0, Math.PI * 2); ctx.fill()
    }
    return !reduced && this.p.crafts.some((c) => c.row.lane === 'needs')
  }

  resize(w: number, h: number): void {
    const dpr = devicePixelRatio || 1
    const c = this.ctx.canvas
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
    c.style.width = `${w}px`; c.style.height = `${h}px`
  }

  screen(c: Craft): Screen {
    const [x, y] = this.px(c.x, c.z)
    const { w, h } = tc.size
    return { x, y: y - 8, vis: x > -20 && x < w + 20 && y > -20 && y < h + 20 }
  }
}

// ── Tags, the HUD and the wiring ───────────────────────────────────────────

const tagOf = new Map<string, { el: HTMLDivElement; key: string; w: number; h: number }>()

/** Tags in order of who matters most. One that would cover a tag already
    placed moves up a step, or hides; a needs-you tag never hides. */
function placeTags(p: Plan, view: View): void {
  const keep = new Set<string>()
  const placedR: Array<[number, number, number, number]> = []
  let others = 0
  for (const c of p.crafts) {
    keep.add(c.key)
    let t = tagOf.get(c.key)
    const key = `${c.row.lane}|${c.row.kind}|${c.row.task}|${c.row.lane === 'needs' ? waitedText(c.row.waited) : ''}`
    if (!t) { const el = document.createElement('div'); el.className = 'tag'; tagsEl.appendChild(el); t = { el, key: '', w: 0, h: 0 }; tagOf.set(c.key, t) }
    if (t.key !== key) {
      t.key = key
      t.el.replaceChildren()
      t.el.classList.toggle('need', c.row.lane === 'needs')
      const who = document.createElement('b'); who.textContent = kindName(c.row.kind)
      const task = document.createElement('span'); task.textContent = c.row.task || c.row.folder || 'No task'
      t.el.append(who, task)
      if (c.row.lane === 'needs') { const wt = document.createElement('span'); wt.className = 'w'; wt.textContent = waitedText(c.row.waited); t.el.append(wt) }
      t.w = 0
    }
    const must = c.row.lane === 'needs'
    const at = view.screen(c)
    if (!at.vis || (!must && (c.row.lane === 'idle' || others >= 6))) { t.el.style.display = 'none'; continue }
    t.el.style.display = ''
    if (!t.w) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight }
    const { w } = tc.size
    const x = Math.min(Math.max(at.x, t.w / 2 + 6), w - t.w / 2 - 6)
    let y = at.y - t.h - 4
    let ok = false
    for (let step = 0; step < (must ? 5 : 2); step++) {
      const r: [number, number, number, number] = [x - t.w / 2, y, x + t.w / 2, y + t.h]
      if (!placedR.some((q) => r[0] < q[2] + 4 && r[2] + 4 > q[0] && r[1] < q[3] + 3 && r[3] + 3 > q[1])) { placedR.push(r); ok = true; break }
      y -= t.h + 4
    }
    if (!ok && !must) { t.el.style.display = 'none'; continue }
    if (!must) others++
    t.el.style.transform = `translate(${Math.round(x - t.w / 2)}px,${Math.round(y)}px)`
  }
  for (const [k, t] of tagOf) if (!keep.has(k)) { t.el.remove(); tagOf.delete(k) }
}

function writeHud(p: Plan | null, view: View): void {
  hud.replaceChildren()
  if (!p) return
  const add = (n: number, words: string, cls = ''): void => { const s = document.createElement('span'); const b = document.createElement('b'); if (cls) b.className = cls; b.textContent = String(n); s.append(b, ` ${words}`); hud.append(s) }
  add(p.counts.needs, 'need you', p.counts.needs ? 'n' : '')
  add(p.counts.working, 'working')
  add(p.blocks.length, p.blocks.length === 1 ? 'folder' : 'folders')
  if (p.hidden) { const s = document.createElement('span'); s.textContent = `${p.hidden} more not drawn`; hud.append(s) }
  if (view.kind === '2d') { const s = document.createElement('span'); s.textContent = 'flat map, no WebGL 2 here'; hud.append(s) }
}

function makeView(): View {
  const probe = document.createElement('canvas').getContext('webgl2')
  if (probe) {
    probe.getExtension('WEBGL_lose_context')?.loseContext()
    try { return new Air3D(cv) } catch { /* fall through to the flat map */ }
  }
  return new AirMap(cv)
}

const view = makeView()
let current: Plan | null = null
let skipped = 0
let needsSent = -1
let awake = true
let raf = 0

function sendNeeds(n: number): void { if (n !== needsSent) { needsSent = n; tc.send('needs', n) } }

function show(p: Plan | null): void {
  current = p
  if (p) view.setPlan(p)
  const total = p ? p.counts.needs + p.counts.working + p.counts.idle : 0
  empty.textContent = !p ? 'Wire the Agents panel’s table into agents.' : total === 0 ? (skipped ? 'This table has no agent rows. Wire the Agents panel’s table here.' : 'No agents on the canvas right now.') : ''
  empty.style.display = empty.textContent ? '' : 'none'
  writeHud(p, view)
  tc.status(statusText(p, skipped))
  sendNeeds(p ? p.counts.needs : 0)
  wake()
}

tc.input('agents', (v) => {
  const r = readRows(v)
  skipped = r.skipped
  show(plan(r.rows))
})

tc.verb('view', (args) => {
  const mode = (args[0] ?? 'all') as Mode
  if (mode !== 'all' && mode !== 'needs' && mode !== 'top') return 'tc airspace view all|needs|top'
  if (!current) return 'nothing to show yet: wire the Agents table into agents'
  if (mode === 'needs') {
    const c = longestAsk(current)
    if (!c) return 'nobody needs you right now'
    view.look('needs', c)
    wake()
    return `showing ${kindName(c.row.kind)} in ${c.row.folder || 'no folder'}, waiting ${waitedText(c.row.waited)}`
  }
  if (current.blocks.length === 0) return 'no agents to show yet'
  view.look(mode, null)
  wake()
  return mode === 'top' ? 'looking straight down' : `showing ${current.blocks.length} ${current.blocks.length === 1 ? 'folder' : 'folders'}`
})

// About 30 frames a second while something moves; none while the panel rests.
let lastDraw = 0
function loop(ms: number): void {
  raf = 0
  if (tc.paused) return
  if (ms - lastDraw >= 32) {
    lastDraw = ms
    const moving = view.frame(ms / 1000)
    if (current) placeTags(current, view)
    if (!moving) { settle--; if (settle <= 0) return } else settle = 40
  }
  raf = requestAnimationFrame(loop)
}
let settle = 40
function wake(): void { settle = 40; if (!raf && awake) raf = requestAnimationFrame(loop) }

function fit(w: number, h: number): void { view.resize(w, h); for (const t of tagOf.values()) t.w = 0; wake() }
tc.onResize(fit)
tc.onPause((p) => { awake = !p; if (!p) wake() })
fit(tc.size.w, tc.size.h)
show(null)
tc.ready()

export {}
