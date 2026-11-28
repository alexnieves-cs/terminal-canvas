/* Shader kit: one fragment shader over the frames on its input. A new
   `code` value recompiles it; a compile error keeps the last good program
   running and shows the error line, so a bad edit never blanks the panel. */
declare const __EDGES__: string

const cv = document.getElementById('c') as HTMLCanvasElement
const err = document.getElementById('err') as HTMLDivElement
err.style.cssText = 'position:absolute;left:0;right:0;bottom:0;padding:6px 12px;font:11.5px Geist Mono,ui-monospace,monospace;color:#F28B8E;background:rgba(15,15,17,.88);display:none'
const gl = cv.getContext('webgl', { antialias: false, preserveDrawingBuffer: false }) as WebGLRenderingContext
let source = __EDGES__
let prog: WebGLProgram | null = null
let uRes: WebGLUniformLocation | null = null, uTime: WebGLUniformLocation | null = null, uCountLoc: WebGLUniformLocation | null = null
let count = 0
let hasFrame = false
let reloadedAt = 0
const t0 = performance.now()

const VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }'
function compile(type: number, src: string): WebGLShader {
  const s = gl.createShader(type) as WebGLShader
  gl.shaderSource(s, src); gl.compileShader(s)
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) ?? 'compile failed'; gl.deleteShader(s); throw new Error(log.trim().split('\n')[0]) }
  return s
}
function build(src: string): string | null {
  try {
    const fs = compile(gl.FRAGMENT_SHADER, `precision highp float;\n${src}`)
    const vs = compile(gl.VERTEX_SHADER, VS)
    const p = gl.createProgram() as WebGLProgram
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link failed')
    if (prog) gl.deleteProgram(prog)
    prog = p
    gl.useProgram(p)
    uRes = gl.getUniformLocation(p, 'iResolution'); uTime = gl.getUniformLocation(p, 'iTime'); uCountLoc = gl.getUniformLocation(p, 'uCount')
    gl.uniform1i(gl.getUniformLocation(p, 'iChannel0'), 0)
    source = src
    reloadedAt = performance.now()
    err.style.display = 'none'
    return null
  } catch (e) {
    // The compiler counts the precision line we add, so line numbers are
    // shifted back by one to match the file the person is editing.
    const raw = e instanceof Error ? e.message : String(e)
    const msg = raw.replace(/^ERROR:\s*\d+:(\d+):\s*/, (_m, n: string) => `line ${Number(n) - 1}: `)
    err.textContent = prog ? `${msg} (showing the last version that compiled)` : msg
    err.style.display = 'block'
    return msg
  }
}

const buf = gl.createBuffer()
gl.bindBuffer(gl.ARRAY_BUFFER, buf)
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
gl.enableVertexAttribArray(0)
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
const tex = gl.createTexture()
gl.bindTexture(gl.TEXTURE_2D, tex)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 10, 12, 255]))
build(source)

tc.input('frames', (v) => {
  const bmp = v as ImageBitmap
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp)
  bmp.close?.()
  hasFrame = true
})
tc.input('uCount', (v) => { count = Number(v) || 0 })
tc.input('code', (v) => { if (typeof v === 'string' && v !== source) build(v) })
tc.verb('reload', () => build(source) ?? 'reloaded, no errors')
tc.verb('source', () => `${source.split('\n').length} lines`)

let lastStatus = ''
function frame(): void {
  requestAnimationFrame(frame)
  if (tc.paused || !prog) return
  const { w, h } = tc.size
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; cv.style.width = `${w}px`; cv.style.height = `${h}px` }
  gl.viewport(0, 0, w, h)
  gl.uniform2f(uRes, w, h)
  gl.uniform1f(uTime, (performance.now() - t0) / 1000)
  gl.uniform1f(uCountLoc, count)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}
setInterval(() => {
  const broken = err.style.display === 'block'
  const s = broken ? (prog ? 'error, kept last' : 'error, nothing compiled yet') : !hasFrame ? 'waiting for frames' : performance.now() - reloadedAt < 5000 ? 'compiled just now' : 'live'
  if (s !== lastStatus) { lastStatus = s; tc.status(s) }
}, 1000)
requestAnimationFrame(frame)
tc.ready()

// A module, so each kit's names stay its own.
export {}
