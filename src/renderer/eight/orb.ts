/**
 * M1041, M1282. The lead: colour moving inside a drop of glass.
 *
 * Every orb on the page is drawn by ONE WebGL context and copied into its own small
 * canvas. A page may hold about sixteen contexts before the browser takes the oldest
 * away, and the oldest is likely to be a terminal somebody is reading.
 */
const FRAGMENT = `precision highp float;uniform float T,A,R;
vec3 hue(float t){t=fract(t);vec3 a=vec3(.07,.30,1.),b=vec3(.16,.84,1.),c=vec3(.50,.26,1.),d=vec3(1.,.42,.66);
  return t<.3?mix(a,b,smoothstep(0.,.3,t)):t<.55?mix(b,c,smoothstep(.3,.55,t)):t<.8?mix(c,d,smoothstep(.55,.8,t)):mix(d,a,smoothstep(.8,1.,t));}
float gleam(float a,float r){return 1.-smoothstep(a,1.,r);}
float flow(vec3 q,float t){for(int i=0;i<2;i++){float f=float(i);q+=.55*sin(q.yzx*(1.35+f*.5)+vec3(t,-t*.8,t*.6)+f*2.1);}return .5+.5*sin(q.x+q.y*.7+q.z*.5);}
void main(){
  vec2 p=(gl_FragCoord.xy/R*2.-1.)*1.16;float an=atan(p.y,p.x),r=length(p),e=1.+(.018+.075*A)*sin(an*3.+T*1.3)+.05*A*sin(an*5.-T*2.),al=1.-smoothstep(e-.035,e,r);
  vec2 s=p/e;float rr=min(1.,dot(s,s)),z=sqrt(1.-rr);vec3 n=vec3(s,z);
  // What is seen through the front is bent, and the far side shows inside the near one.
  float near=flow(n*1.5,T*.55),far=flow(vec3(-s*.9,-z)*1.9+3.,T*.4);
  vec3 k=mix(hue(near*.42+.02+.1*sin(T*.05)),hue(far*.3+.5),.12+.5*smoothstep(.45,.85,far));
  // Lit from the upper left; it gathers at the lower right, as light does in glass.
  vec3 l=normalize(vec3(-.5,.62,.6));float d=dot(n,l),rim=pow(1.-z,2.6);
  k*=.72+.42*smoothstep(-.7,.9,d);
  k+=hue(near*.5+.18)*.55*pow(max(0.,dot(n,normalize(vec3(.55,-.62,.42)))),5.);
  k=mix(k,mix(vec3(.62,.86,1.),vec3(1.,.74,.9),.5+.5*s.x),rim*.62);
  k+=(.5+.2*A)*exp(-pow(length(s-vec2(.05,-.08))*2.1,2.))*hue(far*.4+.22)*.42;
  vec2 g=mat2(.82,.57,-.57,.82)*(s-vec2(-.36,.44));k=mix(k,vec3(1.),.9*gleam(.3,length(g/vec2(.34,.19))));
  k=mix(k,vec3(1.),.5*gleam(.2,length((s-vec2(.40,-.52))/vec2(.13,.09))));
  gl_FragColor=vec4(min(k,1.)*al,al);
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
