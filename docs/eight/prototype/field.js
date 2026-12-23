/* The canvas under everything: a dotted sheet you can zoom forever, with slow colour where agents
   are working. Every pool of colour is one agent. A wave is one accepted piece of work. */
const compile = (gl, fs) => {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(x)); return x }
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); gl.useProgram(p)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  return (n) => gl.getUniformLocation(p, n)
}
const Field = (() => {
  const c = document.getElementById('field'), gl = c.getContext('webgl', { antialias: false, alpha: false }), N = 24
  const lights = new Float32Array(N * 4), cols = new Float32Array(N * 3), rip = [0, 0, -9], cam = [0, 0, 1], o = { N, lights, cols, cam, dark: 0, think: 0, ripple() {}, draw() {}, size() {} }
  if (!gl) return o
  const u = compile(gl, `precision highp float;uniform vec2 R;uniform vec3 C;uniform vec4 L[${N}];uniform vec3 K[${N}];uniform vec3 P;uniform float T,D,Q;
  void main(){vec2 s=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);
    vec2 v=s;for(int i=0;i<3;i++){float f=float(i);v+=46.*vec2(sin(v.y*.0052*(1.+f*.6)+T*.33+f*2.1),cos(v.x*.0047*(1.+f*.5)-T*.27+f*1.3));}
    vec3 acc=vec3(0.);float w=0.;for(int i=0;i<${N};i++){vec4 l=L[i];if(l.w<=0.)continue;vec2 d=v-l.xy;float a=l.w*exp(-dot(d,d)/(l.z*l.z));acc+=K[i]*a;w+=a;}
    float up=(s.y/R.y),lo=pow(up,3.2)*(.42+.55*Q);float m=.5+.5*sin(v.x*.0042+T*.45),n2=.5+.5*sin(v.x*.0067-T*.36+2.);vec3 g=mix(mix(vec3(.20,.50,1.),vec3(.55,.36,1.),m),vec3(.20,.80,.95),n2*.55);g=mix(g,vec3(1.,.45,.66),pow(m*n2,3.)*.7);acc+=g*lo;w+=lo;
    float age=T-P.z;if(age>0.&&age<2.4){float rr=length(P.xy-s),wv=exp(-pow((rr-age*900.)/120.,2.))*exp(-age*1.3)*1.4;acc+=vec3(.16,.78,.42)*wv;w+=wv;}
    vec3 bg=mix(vec3(.972,.980,.996),vec3(.055,.059,.075),D),k=acc/max(w,1e-3);float a=1.-exp(-w);vec3 col=mix(bg,mix(mix(vec3(1.),k,.62),k*.62,D),a*mix(.62,.58,D));
    float oct=log2(C.z),fl=floor(oct+.5),cell=30.*C.z/exp2(fl);vec2 q=mod(s-C.xy,cell)-cell*.5;float dt=smoothstep(1.5,.7,length(q));col=mix(col,mix(vec3(.30,.38,.55),vec3(.8,.86,1.),D),dt*mix(.20,.17,D));
    float n=fract(sin(dot(s,vec2(12.9898,78.233)))*43758.5453);col+=(n-.5)*.010;gl_FragColor=vec4(col,1.);}`)
  const U = {}; for (const n of 'RCLKPTDQ') U[n] = u(n); let q = 0
  o.ripple = (x, y) => { rip[0] = x; rip[1] = y; rip[2] = performance.now() / 1000 }
  o.size = () => { c.width = innerWidth; c.height = innerHeight; gl.viewport(0, 0, c.width, c.height) }
  o.draw = () => { q += (o.think - q) * .05; gl.uniform2f(U.R, c.width, c.height); gl.uniform3fv(U.C, cam); gl.uniform4fv(U.L, lights); gl.uniform3fv(U.K, cols); gl.uniform3fv(U.P, rip); gl.uniform1f(U.T, performance.now() / 1000); gl.uniform1f(U.D, o.dark); gl.uniform1f(U.Q, q); gl.drawArrays(gl.TRIANGLES, 0, 3) }
  return o
})()

/* The lead: colour moving inside a drop. It speeds up when it is thinking or listening. */
const Orb = (() => {
  const c = document.getElementById('orb'), gl = c.getContext('webgl', { alpha: true, premultipliedAlpha: true }); if (!gl) return { draw() {}, set() {} }
  const u = compile(gl, `precision highp float;uniform float T,A;
  void main(){vec2 p=(gl_FragCoord.xy/66.-1.)*1.16;float an=atan(p.y,p.x),r=length(p),e=1.+(.018+.075*A)*sin(an*3.+T*1.3)+.05*A*sin(an*5.-T*2.);float al=smoothstep(e,e-.035,r);
    vec2 q=p*1.15;for(int i=0;i<4;i++){float f=float(i);q+=.42*vec2(sin(q.y*2.1+T*.8+f*1.7),cos(q.x*1.9-T*.65+f*2.3));}
    float a=.5+.5*sin(q.x*1.6),b=.5+.5*sin(q.y*1.7+1.);vec3 k=mix(vec3(.10,.42,1.),vec3(.52,.30,1.),a);k=mix(k,vec3(.18,.82,.98),smoothstep(.55,1.,b));k=mix(k,vec3(1.,.48,.66),smoothstep(.72,1.,a*b*1.5));
    float z=sqrt(max(0.,1.-r*r));k=mix(k,vec3(1.),pow(max(0.,dot(normalize(vec3(p,z+.001)),normalize(vec3(-.4,.6,.7)))),14.)*.65);k+=.22*pow(1.-z,3.);gl_FragColor=vec4(k*al,al);}`)
  const T = u('T'), A = u('A'); let amp = 0, want = 0, clock = 0, lt = 0
  return { set(v) { want = v; Field.think = v }, draw(t) { amp += (want - amp) * .08; clock += Math.min(.1, t - lt) * (1 + amp * 2.6); lt = t; gl.uniform1f(T, clock); gl.uniform1f(A, amp); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3) } }
})()
