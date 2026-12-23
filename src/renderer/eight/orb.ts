/**
 * M1041. The lead: colour moving inside a drop.
 *
 * Every orb on the page is drawn by ONE WebGL context and copied into its own small
 * canvas. A page may hold about sixteen contexts before the browser takes the oldest
 * away, and the oldest is likely to be a terminal somebody is reading.
 */
const FRAGMENT = `precision highp float;uniform float T,A,R;
void main(){
  vec2 p=(gl_FragCoord.xy/R*2.-1.)*1.16;float an=atan(p.y,p.x),r=length(p),e=1.+(.018+.075*A)*sin(an*3.+T*1.3)+.05*A*sin(an*5.-T*2.),al=smoothstep(e,e-.035,r);
  vec2 q=p*1.15;for(int i=0;i<4;i++){float f=float(i);q+=.42*vec2(sin(q.y*2.1+T*.8+f*1.7),cos(q.x*1.9-T*.65+f*2.3));}
  float a=.5+.5*sin(q.x*1.6),b=.5+.5*sin(q.y*1.7+1.);
  vec3 k=mix(vec3(.10,.42,1.),vec3(.52,.30,1.),a);k=mix(k,vec3(.18,.82,.98),smoothstep(.55,1.,b));k=mix(k,vec3(1.,.48,.66),smoothstep(.72,1.,a*b*1.5));
  float z=sqrt(max(0.,1.-r*r));k=mix(k,vec3(1.),pow(max(0.,dot(normalize(vec3(p,z+.001)),normalize(vec3(-.4,.6,.7)))),14.)*.65);k+=.22*pow(1.-z,3.);
  gl_FragColor=vec4(k*al,al);
}`

interface Brush { canvas: HTMLCanvasElement; gl: WebGLRenderingContext; t: WebGLUniformLocation | null; a: WebGLUniformLocation | null; r: WebGLUniformLocation | null }
let brush: Brush | null | undefined

function ready(): Brush | null {
  if (brush !== undefined) return brush
  brush = null
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'low-power' })
  const p = gl?.createProgram() ?? null
  if (gl === null || p === null) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const s = gl.createShader(type)
    if (s === null) return null
    gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(p, s)
  }
  gl.bindAttribLocation(p, 0, 'a')
  gl.linkProgram(p)
  if (gl.getProgramParameter(p, gl.LINK_STATUS) !== true) { console.error('[orb]', gl.getProgramInfoLog(p)); return null }
  gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  // Lost: every orb keeps the last picture it was given, and the next draw starts again.
  canvas.addEventListener('webglcontextlost', () => { brush = undefined }, { once: true })
  brush = { canvas, gl, t: gl.getUniformLocation(p, 'T'), a: gl.getUniformLocation(p, 'A'), r: gl.getUniformLocation(p, 'R') }
  return brush
}

/** One frame into `target`. False when this machine gives no WebGL, and the CSS orb stands in. */
export function paintOrb(target: HTMLCanvasElement, time: number, energy: number): boolean {
  const b = ready(), to = target.getContext('2d')
  if (b === null || to === null || b.gl.isContextLost()) return false
  const n = target.width
  if (b.canvas.width !== n) { b.canvas.width = n; b.canvas.height = n }
  b.gl.viewport(0, 0, n, n)
  b.gl.uniform1f(b.t, time); b.gl.uniform1f(b.a, energy); b.gl.uniform1f(b.r, n)
  b.gl.clearColor(0, 0, 0, 0); b.gl.clear(b.gl.COLOR_BUFFER_BIT)
  b.gl.drawArrays(b.gl.TRIANGLES, 0, 3)
  to.clearRect(0, 0, n, n)
  to.drawImage(b.canvas, 0, 0)
  return true
}
