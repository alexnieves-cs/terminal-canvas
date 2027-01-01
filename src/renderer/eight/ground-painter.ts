/**
 * M1041. THE GROUND: dots you can zoom for ever, and slow colour where agents are.
 *
 * WHAT KEEPS IT CHEAP under thirty live screens:
 *  - The colour is drawn an eighth of the size in each direction and stretched: it
 *    is all slow blur, so nobody can see it, and the loop over lights runs for a
 *    sixty-fourth of the pixels. Only the dots are drawn at full size.
 *  - It draws when something changed, and otherwise 24 times a second while somebody
 *    is at work. When nobody is, the drift slows to a stop and drawing stops with
 *    it. Hidden, sizeless, or under Reduce Motion, it draws once per change.
 *  - One WebGL context, low-power. A page is allowed about sixteen, and the
 *    terminals want theirs.
 *
 * Lights are in WORLD coordinates and the camera is set apart from them, so a pan
 * or a pinch is one setCamera() call and no React.
 */
import { BASE_RGB, GROUND, LIGHT_RGB, WAVES, type WaveKind } from './ground-colour'
import type { EightTheme, Mark, Rgb } from './palette'

export interface GroundLight {
  /** Who is shining. Given, a light glides to a new place and colour; absent, its place in the list stands in. */
  id?: string
  x: number
  y: number
  state: Mark
  /** 0..1, how much of the ground this one is worth. */
  weight: number
  /** World units, before the camera. Default 300. */
  radius?: number
}
export interface GroundCamera { x: number; y: number; scale: number }

export const MAX_LIGHTS = 32
const SHRINK = 8
const DRIFT_MS = 1000 / 24
/** Something waiting for you breathes this long, then glows steadily: it may wait all night. */
const CALL_MS = 20_000

const glsl = (c: Rgb): string => `vec3(${c.map((n) => n.toFixed(4)).join(',')})`
const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

/** Colour only, small. `P` is CSS pixels from the top left, the space the lights are in. */
const COLOUR = `precision highp float;
uniform vec2 R,S;uniform vec4 L[${MAX_LIGHTS}];uniform vec3 K[${MAX_LIGHTS}];uniform vec3 W,V;uniform vec4 U;uniform float T,D,Q;
void main(){
  vec2 s=vec2(gl_FragCoord.x,S.y-gl_FragCoord.y)/S*R,v=s;
  for(int i=0;i<3;i++){float f=float(i);v+=46.*vec2(sin(v.y*.0052*(1.+f*.6)+T*.33+f*2.1),cos(v.x*.0047*(1.+f*.5)-T*.27+f*1.3));}
  vec3 acc=vec3(0.);float w=0.;
  for(int i=0;i<${MAX_LIGHTS};i++){vec4 l=L[i];if(l.w<=0.)continue;vec2 d=v-l.xy;float a=l.w*exp(-dot(d,d)/(l.z*l.z));acc+=K[i]*a;w+=a;}
  float lo=pow(s.y/R.y,3.2)*(.42+.55*Q),m=.5+.5*sin(v.x*.0042+T*.45),n=.5+.5*sin(v.x*.0067-T*.36+2.);
  vec3 g=mix(mix(${glsl(BASE_RGB[0]!)},${glsl(BASE_RGB[1]!)},m),${glsl(BASE_RGB[2]!)},n*.55);g=mix(g,${glsl(BASE_RGB[3]!)},pow(m*n,3.)*.7);acc+=g*lo;w+=lo;
  if(W.z>=0.){float r=(length(W.xy-s)-W.z*U.x)/U.y,b=exp(-r*r)*exp(-W.z*U.z)*U.w*min(1.,W.z*6.);acc+=V*b;w+=b;}
  vec3 k=acc/max(w,1e-3);float a=1.-exp(-w);
  vec3 light=mix(${glsl(GROUND.light.paper)},mix(vec3(1.),k,${GROUND.light.tint}),a*${GROUND.light.amount});
  vec3 dark=mix(${glsl(GROUND.dark.paper)},k*${GROUND.dark.tint},a*${GROUND.dark.amount});
  gl_FragColor=vec4(mix(light,dark,D),1.);
}`

/** The colour stretched, the dots, and a grain that hides the steps of eight-bit colour.
 *  Two sizes of dot grid, the finer fading in as you zoom, so an octave never pops. */
const PAPER = `precision highp float;
uniform sampler2D F;uniform vec2 R,O;uniform float P,C,A,D;
float dots(vec2 s,float cell){vec2 q=mod(s+cell*.5,cell)-cell*.5;return smoothstep(1.5,.7,length(q));}
void main(){
  vec2 px=gl_FragCoord.xy,s=vec2(px.x,R.y*P-px.y)/P;
  vec3 c=texture2D(F,px/(R*P)).rgb;
  float d=max(dots(s-O,C),dots(s-O,C*.5)*A);
  // Where light falls the dots catch it, so the ground reads as a surface and not as wallpaper.
  vec3 p0=mix(${glsl(GROUND.light.paper)},${glsl(GROUND.dark.paper)},D),away=c-p0;float lit=min(1.,length(away)*2.6);
  vec3 ink=mix(mix(${glsl(GROUND.light.dot)},${glsl(GROUND.dark.dot)},D),clamp(mix(c*c*.62,c*2.6+.12,D),0.,1.),lit*.75);
  c=mix(c,ink,d*(.8+lit*.5)*mix(${GROUND.light.dotAmount.toFixed(3)},${GROUND.dark.dotAmount.toFixed(3)},D));
  c+=(fract(sin(dot(px,vec2(12.9898,78.233)))*43758.5453)-.5)*.012;
  gl_FragColor=vec4(c,1.);
}`

function program(gl: WebGLRenderingContext, fragment: string): WebGLProgram | null {
  const p = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)
    if (s === null || p === null) return null
    gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s)
  }
  if (p === null) return null
  gl.bindAttribLocation(p, 0, 'a')
  gl.linkProgram(p)
  if (gl.getProgramParameter(p, gl.LINK_STATUS) !== true) { console.error('[ground]', gl.getProgramInfoLog(p)); return null }
  return p
}

interface Shining { x: number; y: number; r: number; w: number; c: [number, number, number]; to: GroundLight | null; state: Mark; since: number }
interface Gpu {
  gl: WebGLRenderingContext
  colour: WebGLProgram; paper: WebGLProgram
  u: (p: WebGLProgram, name: string) => WebGLUniformLocation | null
  texture: WebGLTexture; frame: WebGLFramebuffer
}

/** Coarse dot spacing in CSS pixels, 30 up to 60, and how far the grid between has faded in. */
export function dotGrid(scale: number): { cell: number; between: number } {
  const o = Math.log2(Math.max(scale, 1e-6))
  const f = o - Math.floor(o)
  const t = Math.min(1, Math.max(0, (f - 0.25) / 0.7))
  return { cell: 30 * 2 ** f, between: t * t * (3 - 2 * t) }
}
const finite = (v: number, otherwise: number): number => Number.isFinite(v) ? v : otherwise
const wrap = (v: number, by: number): number => v - Math.floor(v / by) * by

export class GroundPainter {
  /** Frames drawn since it was made: what a check reads to know it has stopped. */
  frames = 0
  private gpu: Gpu | null = null
  private readonly shining = new Map<string, Shining>()
  private camera: GroundCamera = { x: 0, y: 0, scale: 1 }
  private theme: EightTheme = 'light'
  private still = false
  private thinking = 0
  private think = 0
  private pace = 0
  private drift = 40
  private wave: { x: number; y: number; at: number; mark: Mark; kind: WaveKind } | null = null
  private width = 0
  private height = 0
  private ratio = 1
  private last = 0
  private raf = 0
  private timer = 0
  private dirty = true
  private gone = false
  private readonly lights = new Float32Array(MAX_LIGHTS * 4)
  private readonly colours = new Float32Array(MAX_LIGHTS * 3)

  /** The canvas is this painter's for good. Null when this machine gives no WebGL: the caller leaves its CSS ground showing. */
  static on(canvas: HTMLCanvasElement): GroundPainter | null {
    const painter = new GroundPainter(canvas)
    if (painter.boot()) return painter
    painter.dispose()
    return null
  }

  private constructor(private readonly canvas: HTMLCanvasElement) {
    canvas.addEventListener('webglcontextlost', this.onLost)
    canvas.addEventListener('webglcontextrestored', this.onRestored)
    document.addEventListener('visibilitychange', this.wake)
  }

  private boot(): boolean {
    const gl = this.canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' })
    if (gl === null) return false
    const colour = program(gl, COLOUR), paper = program(gl, PAPER), texture = gl.createTexture(), frame = gl.createFramebuffer(), buffer = gl.createBuffer()
    if (colour === null || paper === null || texture === null || frame === null || buffer === null) return false
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.disable(gl.DITHER)
    const known = new Map<string, WebGLUniformLocation | null>()
    const u = (p: WebGLProgram, name: string): WebGLUniformLocation | null => {
      const key = (p === colour ? 'c' : 'p') + name
      if (!known.has(key)) known.set(key, gl.getUniformLocation(p, name))
      return known.get(key) ?? null
    }
    this.gpu = { gl, colour, paper, u, texture, frame }
    if (this.width > 0) this.allocate()
    return true
  }

  private readonly onLost = (event: Event): void => { event.preventDefault(); this.gpu = null; this.cancel() }
  private readonly onRestored = (): void => { if (!this.gone && this.boot()) this.wake() }

  private allocate(): void {
    if (this.gpu === null) return
    const { gl, texture, frame } = this.gpu
    this.canvas.width = Math.round(this.width * this.ratio)
    this.canvas.height = Math.round(this.height * this.ratio)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.smallWidth, this.smallHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  }
  private get smallWidth(): number { return Math.max(1, Math.ceil(this.width / SHRINK)) }
  private get smallHeight(): number { return Math.max(1, Math.ceil(this.height / SHRINK)) }

  setSize(width: number, height: number, ratio = 1): void {
    const r = Math.min(2, Math.max(1, ratio))
    if (width === this.width && height === this.height && r === this.ratio) return
    this.width = width; this.height = height; this.ratio = r
    if (width > 0 && height > 0) this.allocate()
    // A resized canvas is blank until it is drawn on: now, not a frame from now.
    this.dirty = true
    if (width > 0 && height > 0 && this.gpu !== null && !document.hidden) this.draw(performance.now())
    this.wake()
  }
  setCamera(camera: GroundCamera): void {
    if (camera.x === this.camera.x && camera.y === this.camera.y && camera.scale === this.camera.scale) return
    if (![camera.x, camera.y, camera.scale].every(Number.isFinite)) return
    this.camera = { ...camera }
    this.wake()
  }
  setTheme(theme: EightTheme): void { if (theme !== this.theme) { this.theme = theme; this.wake() } }
  /** 0..1: the glow under the prompt rises while the lead is thinking. */
  setThinking(value: number): void { const v = finite(value, 0); if (v !== this.thinking) { this.thinking = Math.min(1, Math.max(0, v)); this.wake() } }
  /** Reduce Motion: nothing drifts, glides or waves; a change is simply there. */
  setStill(still: boolean): void { if (still !== this.still) { this.still = still; this.wave = null; this.wake() } }
  /** Light that leaves a point, in CSS pixels on the canvas. One at a time: the newest. A small one does not cut off a wide one. */
  ripple(x: number, y: number, mark: Mark = 'done', kind: WaveKind = 'wide'): void {
    if (this.still || document.hidden || (kind === 'small' && this.wave?.kind === 'wide' && performance.now() - this.wave.at < 900)) return
    this.wave = { x, y, at: performance.now(), mark, kind }
    this.wake()
  }

  setLights(list: readonly GroundLight[]): void {
    for (const s of this.shining.values()) s.to = null
    list.forEach((given, i) => {
      // A number that is not one never settles: it would draw for ever, and stay after it was put right.
      if (!Number.isFinite(given.x) || !Number.isFinite(given.y)) return
      const light = { ...given, weight: finite(given.weight, 0), radius: finite(given.radius ?? 300, 300) }
      const key = light.id ?? `#${i}`
      const s = this.shining.get(key)
      if (s === undefined) {
        const c = LIGHT_RGB[light.state]
        this.shining.set(key, { x: light.x, y: light.y, r: light.radius ?? 300, w: 0, c: [c[0], c[1], c[2]], to: light, state: light.state, since: performance.now() })
      } else { if (s.state !== light.state) s.since = performance.now(); s.to = light; s.state = light.state }
    })
    this.wake()
  }

  /** Every light a step nearer to where it should be. True while any still has a way to go. */
  private glide(dt: number): boolean {
    const k = this.still ? 1 : 1 - Math.exp(-dt * 3.2)
    let moving = false
    for (const [key, s] of this.shining) {
      const to = s.to
      const w = to === null ? 0 : Math.min(1, Math.max(0, to.weight)) * (to.state === 'idle' ? 0.3 : 1)
      const near = (from: number, goal: number, by: number): number => {
        if (Math.abs(goal - from) < by) return goal
        moving = true
        return from + (goal - from) * k
      }
      s.w = near(s.w, w, 0.004)
      if (to !== null) {
        s.x = near(s.x, to.x, 0.5); s.y = near(s.y, to.y, 0.5); s.r = near(s.r, to.radius ?? 300, 0.5)
        LIGHT_RGB[to.state].forEach((v, i) => { s.c[i] = near(s.c[i]!, v, 0.004) })
      } else if (s.w === 0) this.shining.delete(key)
    }
    const q = this.thinking
    if (Math.abs(q - this.think) < 0.004) this.think = q
    else { moving = true; this.think += (q - this.think) * k }
    return moving
  }

  private get busy(): boolean {
    if (this.thinking > 0) return true
    const calling = performance.now() - CALL_MS
    for (const s of this.shining.values()) if (s.to !== null && s.to.weight > 0 && (s.state === 'build' || s.state === 'check' || (s.state === 'need' && s.since > calling))) return true
    return false
  }

  readonly wake = (): void => {
    this.dirty = true
    if (this.timer !== 0) { clearTimeout(this.timer); this.timer = 0 }
    if (this.raf === 0 && this.able) this.raf = requestAnimationFrame(this.tick)
  }
  private get able(): boolean { return !this.gone && this.gpu !== null && this.width > 0 && this.height > 0 && !document.hidden }

  private readonly tick = (now: number): void => {
    this.raf = 0
    if (!this.able) { this.last = 0; return }
    const more = this.draw(now)
    // A glide or a wave wants every frame; the drift alone does not.
    if (more === 'now') this.raf = requestAnimationFrame(this.tick)
    else if (more === 'soon') this.timer = window.setTimeout(() => { this.timer = 0; if (this.raf === 0) this.raf = requestAnimationFrame(this.tick) }, DRIFT_MS - 9)
    else this.last = 0
  }

  private draw(now: number): 'now' | 'soon' | 'rest' {
    const gpu = this.gpu
    if (gpu === null) return 'rest'
    const dt = this.last === 0 ? 0.016 : Math.min(0.1, Math.max(0, (now - this.last) / 1000))
    this.last = now
    const gliding = this.glide(dt)
    const want = this.busy && !this.still ? 1 : 0
    this.pace = this.still ? 0 : Math.abs(want - this.pace) < 0.02 ? want : this.pace + (want - this.pace) * (1 - Math.exp(-dt * 1.4))
    this.drift += dt * this.pace * (1 + this.think)
    if (this.wave !== null && (now - this.wave.at) / 1000 > WAVES[this.wave.kind].lasts) this.wave = null
    this.dirty = false

    const { gl, colour, paper, u, frame, texture } = gpu
    const { x, y, scale } = this.camera
    const dark = this.theme === 'dark' ? 1 : 0
    // The ones that reach this view, the heaviest first when there are too many.
    const seen: { s: Shining; x: number; y: number; r: number; w: number }[] = []
    for (const s of this.shining.values()) {
      const at = { s, x: s.x * scale + x, y: s.y * scale + y, r: Math.max(90, Math.min(700, s.r * scale)), w: s.w }
      const reach = at.r * 2.4 + 120
      if (at.w > 0 && at.x > -reach && at.y > -reach && at.x < this.width + reach && at.y < this.height + reach) seen.push(at)
    }
    if (seen.length > MAX_LIGHTS) seen.sort((a, b) => b.w - a.w)
    this.lights.fill(0)
    seen.slice(0, MAX_LIGHTS).forEach((l, i) => {
      // It comes to rest at its brightest, not wherever the beat was, and does so while others still work.
      const fresh = Math.min(1, Math.max(0, (CALL_MS - (performance.now() - l.s.since)) / 2000))
      const beat = l.s.state === 'need' ? 1 - this.pace * fresh * (0.2 - 0.2 * Math.sin(this.drift * 2.4)) : 1
      this.lights.set([l.x, l.y, l.r, l.w * beat], i * 4)
      this.colours.set(l.s.c, i * 3)
    })

    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.viewport(0, 0, this.smallWidth, this.smallHeight)
    gl.useProgram(colour)
    gl.uniform2f(u(colour, 'R'), this.width, this.height)
    gl.uniform2f(u(colour, 'S'), this.smallWidth, this.smallHeight)
    gl.uniform4fv(u(colour, 'L'), this.lights)
    gl.uniform3fv(u(colour, 'K'), this.colours)
    gl.uniform3f(u(colour, 'W'), this.wave?.x ?? 0, this.wave?.y ?? 0, this.wave === null ? -1 : Math.max(0, now - this.wave.at) / 1000)
    const wave = WAVES[this.wave?.kind ?? 'wide'], hue = LIGHT_RGB[this.wave?.mark ?? 'done']
    gl.uniform3f(u(colour, 'V'), hue[0], hue[1], hue[2])
    gl.uniform4f(u(colour, 'U'), wave.speed, wave.width, wave.fades, wave.amount)
    gl.uniform1f(u(colour, 'T'), this.drift)
    gl.uniform1f(u(colour, 'D'), dark)
    gl.uniform1f(u(colour, 'Q'), this.think)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    const grid = dotGrid(scale)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.useProgram(paper)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform2f(u(paper, 'R'), this.canvas.width / this.ratio, this.canvas.height / this.ratio)
    // Wrapped here, in doubles: far out on the canvas a float has no room left for a dot.
    gl.uniform2f(u(paper, 'O'), wrap(x, grid.cell), wrap(y, grid.cell))
    gl.uniform1f(u(paper, 'P'), this.ratio)
    gl.uniform1f(u(paper, 'C'), grid.cell)
    gl.uniform1f(u(paper, 'A'), grid.between)
    gl.uniform1f(u(paper, 'D'), dark)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    this.frames += 1
    // The slow one is as smooth at the drift's own pace.
    if (this.dirty || gliding || (this.wave !== null && this.wave.kind !== 'slow')) return 'now'
    return this.pace > 0 || this.wave !== null ? 'soon' : 'rest'
  }

  private cancel(): void {
    cancelAnimationFrame(this.raf); clearTimeout(this.timer)
    this.raf = 0; this.timer = 0; this.last = 0
  }
  dispose(): void {
    this.gone = true
    this.cancel()
    this.canvas.removeEventListener('webglcontextlost', this.onLost)
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored)
    document.removeEventListener('visibilitychange', this.wake)
    // Given back at once and not when the canvas is collected: the browser allows about sixteen.
    this.gpu?.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.gpu = null
  }
}
