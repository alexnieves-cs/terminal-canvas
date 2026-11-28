// edges.frag: glow the edges in a frame, warming from cool to amber toward
// the east and lifting with the count wired into uCount.
uniform sampler2D iChannel0;
uniform vec2 iResolution;
uniform float iTime;
uniform float uCount;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  vec2 uv = gl_FragCoord.xy / iResolution;
  uv.y = 1.0 - uv.y;
  vec2 px = 1.0 / iResolution;
  float tl = luma(texture2D(iChannel0, uv + px * vec2(-1, -1)).rgb);
  float t  = luma(texture2D(iChannel0, uv + px * vec2( 0, -1)).rgb);
  float tr = luma(texture2D(iChannel0, uv + px * vec2( 1, -1)).rgb);
  float l  = luma(texture2D(iChannel0, uv + px * vec2(-1,  0)).rgb);
  float r  = luma(texture2D(iChannel0, uv + px * vec2( 1,  0)).rgb);
  float bl = luma(texture2D(iChannel0, uv + px * vec2(-1,  1)).rgb);
  float b  = luma(texture2D(iChannel0, uv + px * vec2( 0,  1)).rgb);
  float br = luma(texture2D(iChannel0, uv + px * vec2( 1,  1)).rgb);
  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  float edge = smoothstep(0.08, 0.6, length(vec2(gx, gy)));
  vec3 cool = vec3(0.20, 0.76, 0.79);
  vec3 amber = vec3(0.96, 0.65, 0.14);
  vec3 tint = mix(cool, amber, smoothstep(0.2, 1.0, uv.x));
  float glow = edge * (1.0 + 0.004 * uCount) * (0.85 + 0.15 * sin(iTime * 2.0));
  vec3 base = texture2D(iChannel0, uv).rgb * 0.18;
  gl_FragColor = vec4(base * vec3(0.5, 0.7, 0.75) + tint * glow, 1.0);
}
