/**
 * M706–M707. The vision's shaders, as GLSL strings with no three.js import, so
 * the pure side (and `verify:world-lens`) can read them and the scene files
 * stay the only three importers (`world.door.1`). Every colour that means a
 * STATE enters as a uniform the scene fills from `toneHex` — no state hex is
 * written in GLSL (`wl.tone.1` reads this file too).
 *
 * WebGL2 / GLSL ES 3.0 through three's ShaderMaterial: three prepends the
 * matrices, `position`, `uv` and (for an InstancedMesh) `instanceMatrix`.
 */

/**
 * The hologram over a desk. Instanced: each instance carries `aSlot`, its cell
 * in the 4×4 atlas. Scan lines drift slowly (0.2 Hz; nothing here flashes),
 * the edge glows, and the whole plane is additive so it reads as light.
 */
export const HOLO_VERTEX = /* glsl */ `
attribute float aSlot;
varying vec2 vUv;
varying vec2 vLocal;
void main() {
  float col = mod(aSlot, 4.0);
  float row = floor(aSlot / 4.0);
  // The atlas is painted top-down; a texture's v runs bottom-up.
  vUv = vec2((col + uv.x) / 4.0, 1.0 - (row + 1.0 - uv.y) / 4.0);
  vLocal = uv;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`

export const HOLO_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uTime;
varying vec2 vUv;
varying vec2 vLocal;
void main() {
  vec4 ink = texture2D(uAtlas, vUv);
  float scan = 0.82 + 0.18 * sin((vLocal.y * 60.0) - uTime * 1.25);
  vec2 e = min(vLocal, 1.0 - vLocal);
  float edge = 1.0 - smoothstep(0.0, 0.06, min(e.x, e.y));
  vec3 glow = vec3(0.36, 0.88, 0.9) * edge * 0.35;
  float a = clamp(ink.a * scan + edge * 0.25, 0.0, 1.0);
  gl_FragColor = vec4(ink.rgb * scan + glow, a * 0.92);
}
`

export function holoUniforms(atlas: unknown): Record<string, { value: unknown }> {
  return { uAtlas: { value: atlas }, uTime: { value: 0 } }
}

/**
 * THE MORPH (M706). One instanced token set, two layouts: `aFrom` and `aTo`
 * (xyz position, w uniform scale) and `aDelay` (ms, the ripple). The CPU
 * uploads both layouts once per switch; the GPU blends every frame with ONE
 * uniform, `uElapsed`, so a hundred tokens morph for the cost of one draw and
 * no per-frame JavaScript. `aTint` is the token's own colour (identity or a
 * tone the scene resolved through the palette). The curve and the span equal
 * `morphProgress` in world-lens.ts (`wl.morph.glsl.1` pins the numbers).
 */
export const MORPH_VERTEX = /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aTo;
attribute float aDelay;
attribute vec3 aTint;
attribute vec2 aTall;
// M714: x = heat (how recently written or active, 0..1), y = lit (0 dimmed, 1 lit, 2 the pick).
attribute vec2 aState;
uniform float uElapsed;
uniform float uFly;
uniform float uStagger;
uniform float uTime;
uniform float uBob;
varying vec3 vTint;
varying vec3 vNormal2;
varying vec3 vLocal;
varying vec3 vObjNormal;
varying vec2 vSize;
varying vec2 vState;
float easeInOutCubic(float x) {
  x = clamp(x, 0.0, 1.0);
  return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0;
}
void main() {
  float k = easeInOutCubic((uElapsed - min(aDelay, uStagger)) / uFly);
  vec4 p = mix(aFrom, aTo, k);
  // A token in flight rises on a shallow arc, so crossing paths read as flight and not as a slide.
  p.y += sin(3.14159265 * k) * min(1.2, distance(aFrom.xyz, aTo.xyz) * 0.35);
  p.y += uBob * sin(uTime * 2.0 + aDelay * 0.05) * 0.06;
  // The pick breathes a little larger, so it is found again after a glance away.
  float grow = aState.y > 1.5 ? 1.0 + 0.08 * uBob * (0.5 + 0.5 * sin(uTime * 4.0)) : 1.0;
  vec3 local = position * p.w * grow;
  // A building or a crystal is taller than it is wide: the y stretch morphs too.
  float tall = mix(aTall.x, aTall.y, k);
  local.y *= tall;
  vTint = aTint;
  vNormal2 = normalize(normalMatrix * normal);
  vLocal = position;
  vObjNormal = normal;
  vSize = vec2(p.w, p.w * tall);
  vState = aState;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(local + p.xyz, 1.0);
}
`

export const MORPH_FRAGMENT = /* glsl */ `
// KIND is a define per token set (M714): 0 an agent, 1 a file, 2 a finished thing.
uniform float uOpacity;
uniform float uTime;
varying vec3 vTint;
varying vec3 vNormal2;
varying vec3 vLocal;
varying vec3 vObjNormal;
varying vec2 vSize;
varying vec2 vState;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 n = normalize(vNormal2);
  float light = 0.55 + 0.45 * max(dot(n, normalize(vec3(0.4, 0.8, 0.5))), 0.0);
  // A glass rim: the edge facing away from the eye glows in the token's own colour.
  float rim = pow(1.0 - abs(n.z), 2.0);
  vec3 col = vTint * light + (vTint * 0.6 + 0.25) * rim;
  float heat = vState.x;
#if KIND == 1
  // A building: a facade of windows, as many as its size holds, lit by how recently it was
  // written. The roof is a lighter slab with a rim, so the skyline reads from above.
  vec3 o = vObjNormal;
  if (abs(o.y) < 0.5) {
    float u = (abs(o.x) > 0.5 ? vLocal.z : vLocal.x) + 0.5;
    float v = vLocal.y + 0.5;
    vec2 grid = vec2(max(1.0, floor(vSize.x / 0.26)), max(1.0, floor(vSize.y / 0.3)));
    vec2 cell = vec2(u, v) * grid;
    vec2 f = fract(cell);
    float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.72);
    float on = step(hash(floor(cell) + o.xz * 7.0), heat * 0.85 + 0.06);
    vec3 facade = vTint * (0.32 + 0.25 * light);
    vec3 glass = mix(vec3(0.07, 0.09, 0.13), vTint * 1.25 + vec3(0.35, 0.3, 0.18), on);
    col = mix(facade, glass, win) + (vTint * 0.4 + 0.12) * rim * 0.6;
  } else if (o.y > 0.5) {
    float edge = max(abs(vLocal.x), abs(vLocal.z));
    col = vTint * 0.85 + step(0.44, edge) * 0.25;
  }
#elif KIND == 2
  // A crystal: a hard facet highlight that walks round as the light does.
  vec3 sun = normalize(vec3(sin(uTime * 0.4), 0.9, cos(uTime * 0.4)));
  col += pow(max(dot(n, sun), 0.0), 18.0) * 0.8;
#else
  // An agent: a lit core that pulses with how recently it acted.
  col += vTint * heat * (0.25 + 0.15 * sin(uTime * 3.0)) * (1.0 - rim);
#endif
  // Inspect (M714): what is not part of the answer recedes; the pick gets a bright rim.
  float lit = clamp(vState.y, 0.0, 1.0);
  col *= mix(0.22, 1.0, lit);
  if (vState.y > 1.5) col += vec3(0.9, 0.95, 1.0) * rim * 0.9;
  gl_FragColor = vec4(col, uOpacity * mix(0.35, 1.0, lit));
}
`

/**
 * M714. The lens floor: a fine grid with a major line every five, fading out
 * radially, so a token's place reads against something and the empty space
 * between districts and lanes is a measured space, not a void.
 */
export const GRID_VERTEX = /* glsl */ `
varying vec2 vXZ;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vXZ = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

export const GRID_FRAGMENT = /* glsl */ `
uniform float uOpacity;
uniform float uRadius;
uniform vec3 uColor;
varying vec2 vXZ;
float lineAt(vec2 p, float size) {
  vec2 q = p / size;
  vec2 g = abs(fract(q - 0.5) - 0.5) / fwidth(q);
  return 1.0 - min(min(g.x, g.y), 1.0);
}
void main() {
  // Quiet on purpose: the grid is a ruler under the work, never the brightest thing in the frame.
  float minor = lineAt(vXZ, 1.0) * 0.3;
  float major = lineAt(vXZ, 5.0);
  float fade = 1.0 - smoothstep(uRadius * 0.3, uRadius, length(vXZ));
  float a = max(minor, major) * fade * uOpacity * 0.16;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
}
`

/**
 * A flow line: each segment's `aT` runs 0 → 1 from its source to its target,
 * and a dash moves along it in the direction of the last action (a read flows
 * file → agent, a write agent → file). `aAlpha` is the edge's weight.
 */
export const FLOW_VERTEX = /* glsl */ `
attribute float aT;
attribute float aAlpha;
attribute vec3 aColor;
varying float vT;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vT = aT;
  vAlpha = aAlpha;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

export const FLOW_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
varying float vT;
varying float vAlpha;
varying vec3 vColor;
void main() {
  float dash = 0.55 + 0.45 * step(0.5, fract(vT * 6.0 - uTime * 0.8));
  gl_FragColor = vec4(vColor, vAlpha * dash * uOpacity);
}
`

/** The night sky (M712): a vertical gradient and seeded stars, all in the fragment. */
export const SKY_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

export const SKY_FRAGMENT = /* glsl */ `
uniform float uNight;
uniform vec3 uGround;
varying vec3 vDir;
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
void main() {
  float h = clamp(vDir.y, 0.0, 1.0);
  vec3 top = mix(uGround, vec3(0.02, 0.03, 0.08), uNight);
  vec3 c = mix(uGround, top, smoothstep(0.0, 0.6, h));
  vec3 cell = floor(vDir * 180.0);
  float star = step(0.9965, hash(cell)) * smoothstep(0.05, 0.3, h) * uNight;
  gl_FragColor = vec4(c + vec3(star), 1.0);
}
`
