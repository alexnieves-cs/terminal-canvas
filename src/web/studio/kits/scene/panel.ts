/* Scene kit: three.js in the kit's own sandbox. The ground is the kit's
   photo (0.6 m a pixel, 2800 px wide at source), the track comes in on a
   wire from the flight log, the drone sits where the video's time says, and
   boxes from Vision become pins on the ground under the camera's footprint.
   Views: chase (default), top, orbit. */
import * as THREE from 'three'

const GW = 2800 * 0.6, GH = 1466 * 0.6
const FOOT_K = 7.0 * 0.6 // footprint width in metres per metre of altitude (the footage's camera)
interface P { t: number; x: number; y: number; z: number }

const cv = document.getElementById('c') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1))
renderer.toneMapping = THREE.ACESFilmicToneMapping
const scene = new THREE.Scene()
scene.background = new THREE.Color('#05070a')
scene.fog = new THREE.FogExp2('#0a1318', 0.0011)
const camera = new THREE.PerspectiveCamera(38, 1, 1, 6000)
scene.add(new THREE.HemisphereLight('#c8d6e0', '#0b0d10', 1.1))

const tex = new THREE.TextureLoader().load('ground.jpg', () => { tc.status('live') })
tex.colorSpace = THREE.SRGBColorSpace
tex.anisotropy = 8
const ground = new THREE.Mesh(new THREE.PlaneGeometry(GW, GH), new THREE.MeshBasicMaterial({ map: tex, color: '#9aa7ad' }))
ground.rotation.x = -Math.PI / 2
scene.add(ground)
// a dark apron past the photo so the edge reads as the edge of the data
const apron = new THREE.Mesh(new THREE.PlaneGeometry(GW * 4, GH * 4), new THREE.MeshBasicMaterial({ color: '#06090c' }))
apron.rotation.x = -Math.PI / 2; apron.position.y = -0.5; scene.add(apron)
const grid = new THREE.GridHelper(GW * 3, 60, '#16313a', '#0f1d22'); grid.position.y = -0.4; scene.add(grid)

const trackMat = new THREE.LineBasicMaterial({ color: '#34C3C9', transparent: true, opacity: 0.9 })
const shadowMat = new THREE.LineBasicMaterial({ color: '#34C3C9', transparent: true, opacity: 0.28 })
let trackLine: THREE.Line | null = null
let trackShadow: THREE.Line | null = null
let track: P[] = []
const drone = new THREE.Group()
const body = new THREE.Mesh(new THREE.OctahedronGeometry(5), new THREE.MeshBasicMaterial({ color: '#EDEDEE' }))
drone.add(body)
const ring = new THREE.Mesh(new THREE.RingGeometry(7, 8.4, 32), new THREE.MeshBasicMaterial({ color: '#34C3C9', side: THREE.DoubleSide }))
ring.rotation.x = -Math.PI / 2; drone.add(ring)
scene.add(drone)
const footMat = new THREE.LineBasicMaterial({ color: '#34C3C9', transparent: true, opacity: 0.85 })
const foot = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3].map(() => new THREE.Vector3())), footMat)
scene.add(foot)
const rays = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 8 }, () => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: '#34C3C9', transparent: true, opacity: 0.25 }))
scene.add(rays)
const pinGeo = new THREE.CylinderGeometry(0.9, 0.9, 1, 6); pinGeo.translate(0, 0.5, 0)
const pins = new THREE.InstancedMesh(pinGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }), 600)
pins.count = 0; scene.add(pins)
const kept: Array<{ x: number; z: number; label: string; at: number }> = []

let time = 0
let view: 'chase' | 'top' | 'orbit' = 'chase'
const toWorld = (p: P): THREE.Vector3 => new THREE.Vector3(p.x, p.y, p.z)

function sample(t: number): P | null {
  if (track.length === 0) return null
  if (t <= track[0].t) return track[0]
  for (let i = 1; i < track.length; i++) if (track[i].t >= t) {
    const a = track[i - 1], b = track[i], u = (t - a.t) / (b.t - a.t || 1)
    return { t, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u }
  }
  return track[track.length - 1]
}

tc.input('track', (v) => {
  track = (v as P[]).slice().sort((a, b) => a.t - b.t)
  for (const l of [trackLine, trackShadow]) if (l) { scene.remove(l); l.geometry.dispose() }
  trackLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(track.map(toWorld)), trackMat)
  trackShadow = new THREE.Line(new THREE.BufferGeometry().setFromPoints(track.map((p) => new THREE.Vector3(p.x, 0.6, p.z))), shadowMat)
  scene.add(trackLine, trackShadow)
})
tc.input('time', (v) => { time = Number(v) || 0 })
tc.input('boxes', (v) => {
  const p = sample(time)
  if (!p) return
  const fw = p.y * FOOT_K, fh = fw * 9 / 16
  const now = performance.now()
  for (const b of v as Array<{ x: number; y: number; w: number; h: number; label: string }>) {
    if (b.label === 'roof' && Math.random() > 0.25) continue
    const x = p.x + (b.x + b.w / 2 - 0.5) * fw
    const z = p.z + (b.y + b.h / 2 - 0.5) * fh
    if (kept.some((k) => Math.abs(k.x - x) < 6 && Math.abs(k.z - z) < 6)) continue
    kept.push({ x, z, label: b.label, at: now })
    if (kept.length > 600) kept.shift()
  }
})
tc.verb('view', (args) => {
  const v = args[0]
  if (v !== 'chase' && v !== 'top' && v !== 'orbit') return 'tc scene view chase|top|orbit'
  view = v
  return `view ${v}`
})

const m4 = new THREE.Matrix4()
const col = new THREE.Color()
let orbitA = 0.6
function frame(): void {
  requestAnimationFrame(frame)
  if (tc.paused) return
  const { w, h } = tc.size
  const dpr = renderer.getPixelRatio()
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
  const p = sample(time) ?? { t: 0, x: 0, y: 100, z: 0 }
  drone.position.set(p.x, p.y, p.z)
  ring.scale.setScalar(1 + 0.15 * Math.sin(performance.now() / 300))
  const fw = p.y * FOOT_K, fh = fw * 9 / 16
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => new THREE.Vector3(p.x + sx * fw / 2, 0.8, p.z + sz * fh / 2))
  foot.geometry.setFromPoints(c)
  rays.geometry.setFromPoints(c.flatMap((q) => [new THREE.Vector3(p.x, p.y, p.z), q]))
  const now = performance.now()
  kept.forEach((k, i) => {
    const age = Math.min(1, (now - k.at) / 600)
    m4.makeScale(1, (k.label === 'roof' ? 8 : 16) * age, 1).setPosition(k.x, 0, k.z)
    pins.setMatrixAt(i, m4)
    pins.setColorAt(i, col.set(k.label === 'roof' ? '#EDEDEE' : '#F5A524'))
  })
  pins.count = kept.length
  pins.instanceMatrix.needsUpdate = true
  if (pins.instanceColor) pins.instanceColor.needsUpdate = true
  if (view === 'top') { camera.position.set(p.x, 900, p.z + 1); camera.lookAt(p.x, 0, p.z) }
  else if (view === 'orbit') { orbitA += 0.002; camera.position.set(Math.sin(orbitA) * 900, 520, Math.cos(orbitA) * 900); camera.lookAt(0, 0, 0) }
  else {
    const q = sample(Math.max(0, time - 2.5)) ?? p
    const dir = new THREE.Vector3(p.x - q.x, 0, p.z - q.z)
    if (dir.lengthSq() < 1) dir.set(0, 0, -1)
    dir.normalize()
    camera.position.set(p.x - dir.x * 330 + 120, p.y + 210, p.z - dir.z * 330 + 60)
    camera.lookAt(p.x + dir.x * 120, 0, p.z + dir.z * 120)
  }
  renderer.render(scene, camera)
}
requestAnimationFrame(frame)
tc.status('loading the ground')
tc.ready()

// A module, so each kit's names stay its own.
export {}
