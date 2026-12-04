import { OpticalConfig, WallLightConfig } from './types';

const fmt = (n: number): string => n.toFixed(5);
const vec3Str = (v: [number, number, number]): string =>
  `vec3(${fmt(v[0])}, ${fmt(v[1])}, ${fmt(v[2])})`;

export function buildCommonHeader(wallLight: WallLightConfig): string {
  return `precision highp float;
precision highp int;
precision highp sampler2D;
const vec3 SUN = ${vec3Str(wallLight.sunDirection)};
const vec3 SHADE = ${vec3Str(wallLight.shadeColor)};
const vec3 SUNNY = ${vec3Str(wallLight.sunnyColor)};
`;
}

export function buildWindowRoomChunk(wallLight: WallLightConfig): string {
  const [kx, ky, kz] = wallLight.sunDirection;
  const gx = -kx;
  const gy = -ky;
  const gz = -kz;
  const lt = Math.hypot(gz, gx) || 1;
  const ux = gz / lt;
  const uy = 0;
  const uz = -gx / lt;
  const vx = gy * uz - gz * uy;
  const vy = gz * ux - gx * uz;
  const vz = gx * uy - gy * ux;

  return `
const vec3 WIN_W = ${vec3Str([gx, gy, gz])};
const vec3 WIN_U = ${vec3Str([ux, uy, uz])};
const vec3 WIN_V = ${vec3Str([vx, vy, vz])};

float box(float x, float a, float b, float s) {
  return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x));
}

float pane(vec3 d, float s) {
  float a = dot(d, WIN_W);
  if (a < 0.05) return 0.0;
  vec2 q = vec2(dot(d, WIN_U), dot(d, WIN_V)) / a;
  float w = box(q.x, -0.42, 0.42, s) * box(q.y, -0.5, 0.85, s);
  w *= 1.0 - 0.9 * box(q.x, -0.035, 0.035, s * 0.6);
  w *= 1.0 - 0.9 * box(q.y, -0.085, -0.015, s * 0.6);
  return w * (1.0 - 0.9 * box(q.y, 0.385, 0.455, s * 0.6));
}

vec3 room(vec3 d) {
  vec3 c = mix(vec3(0.36, 0.35, 0.34), vec3(0.8, 0.79, 0.77), smoothstep(-0.6, 0.6, d.y));
  return c + vec3(0.16, 0.15, 0.13) * smoothstep(0.2, 0.9, d.x);
}
`;
}

export const CRYSTAL_IMPERFECTIONS_GLSL = `
vec3 ripple(vec3 p) {
  vec3 g = vec3(23.0, 9.0, 14.0) * cos(dot(p, vec3(23.0, 9.0, 14.0)) + 0.6)
    + 0.7 * vec3(-15.0, 31.0, 8.0) * cos(dot(p, vec3(-15.0, 31.0, 8.0)) + 2.2)
    + 0.5 * vec3(12.0, -20.0, 37.0) * cos(dot(p, vec3(12.0, -20.0, 37.0)) + 4.1);
  // CORDS
  float u = (p.x * 0.8 + p.z * 0.6 - 0.04 - 0.018 * sin(p.y * 11.0)) / 0.011;
  float w = (p.x * -0.5 + p.z * 0.85 + 0.05 - 0.014 * sin(p.y * 8.0 + 1.0)) / 0.009;
  return g * 0.04 + vec3(0.8, 0.0, 0.6) * u * exp(-u * u) * 1.6 + vec3(-0.5, 0.0, 0.85) * w * exp(-w * w) * 1.3;
}

// CLOUD: smooth warped wisps round a denser core
float cloud(vec3 p) {
  vec3 q = p + vec3(0.0, 0.1, 0.0);
  vec3 w = p + 0.06 * sin(p.yzx * vec3(15.0, 12.0, 17.0) + vec3(0.3, 2.1, 4.0));
  w += 0.02 * sin(w.zxy * vec3(37.0, 33.0, 29.0) + 1.7);
  float a = 0.5 + 0.5 * sin(dot(w, vec3(31.0, 11.0, -24.0)) + 0.6);
  float b = 0.5 + 0.5 * sin(dot(w, vec3(-20.0, 25.0, 29.0)) + 2.3);
  float c = 0.5 + 0.5 * sin(dot(w, vec3(43.0, -22.0, 17.0)) + 4.4);
  float wisp = pow(a, 8.0) * (0.15 + 0.85 * b) + 0.9 * pow(b, 9.0) * c;
  vec3 k = q * vec3(6.2, 3.4, 6.2);
  float core = exp(-dot(k, k));
  return core * (0.1 + 2.5 * wisp) + 0.06 * wisp;
}

// CUT: each face leans a little off true
vec3 lean(int j) {
  float k = float(j);
  return fract(sin(vec3(k * 12.99, k * 78.23, k * 37.72) + 1.3) * vec3(437.5, 317.1, 271.9)) - 0.5;
}

// FLECKS: mineral inclusions
vec4 fleck(int i) {
  if (i == 0) return vec4(0.02, -0.02, 0.05, 0.0034);
  if (i == 1) return vec4(-0.06, -0.14, 0.02, 0.0026);
  if (i == 2) return vec4(0.05, -0.22, -0.03, 0.003);
  return vec4(-0.015, 0.06, -0.015, 0.0022);
}

// SEEDS: internal air bubbles
vec4 seed(int i) {
  if (i == 0) return vec4(-0.05, 0.03, 0.06, 0.0075);
  if (i == 1) return vec4(0.04, -0.12, 0.07, 0.0105);
  if (i == 2) return vec4(0.07, -0.2, -0.02, 0.006);
  if (i == 3) return vec4(-0.08, -0.16, -0.03, 0.0085);
  if (i == 4) return vec4(0.0, -0.05, -0.08, 0.007);
  if (i == 5) return vec4(-0.02, -0.25, 0.04, 0.005);
  return vec4(0.03, 0.08, -0.02, 0.0055);
}
`;

export function buildSpectrumChunk(bandCount: number): string {
  return `
vec3 hue(float x) {
  vec3 d = (x - vec3(0.18, 0.5, 0.82)) / vec3(0.2, 0.17, 0.19);
  return exp(-d * d);
}
vec3 band(float x) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${bandCount}; i++) sum += hue((float(i) + 0.5) / ${fmt(bandCount)});
  return hue(x) / sum;
}
`;
}

export function buildPolyhedronTraceChunk(faceCount: number): string {
  return `
#define FACES ${faceCount}
uniform vec4 uPlanes[FACES];

int leave(vec3 p, vec3 d, out float t) {
  t = 1e3;
  int k = 0;
  for (int j = 0; j < FACES; j++) {
    float dn = dot(d, uPlanes[j].xyz);
    if (dn < 1e-4) continue;
    float s = (uPlanes[j].w - dot(p, uPlanes[j].xyz)) / dn;
    if (s < t) {
      t = s;
      k = j;
    }
  }
  t = max(t, 0.0);
  return k;
}

float fresnel(float c, float ior) {
  float g = ior * ior - 1.0 + c * c;
  if (g < 0.0) return 1.0;
  g = sqrt(g);
  float a = (g - c) / (g + c);
  float b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}
`;
}

export function buildWallBakeVert(wallLight: WallLightConfig): string {
  return `${buildCommonHeader(wallLight)}
uniform vec2 uHalf;
out vec2 vWall;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  vWall = p * uHalf;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;
}

export function buildWallBakeFrag(wallLight: WallLightConfig): string {
  const [sx, sy] = wallLight.slope;
  const q = Math.hypot(sx, sy) || 1;
  const dt0 = sy / q;
  const dt1 = -sx / q;
  const ft0 = sx / q;
  const ft1 = sy / q;

  const bandsGlsl = wallLight.bands
    .map(
      ([a, b, s, w]) =>
        `lit += ${fmt(w)} * band(u, ${fmt(a)}, ${fmt(b)}, ${fmt(s)} * pen);`
    )
    .join('\n  ');
  const [gt, _t, vt, yt] = wallLight.upright;

  return `${buildCommonHeader(wallLight)}
in vec2 vWall;
out vec4 o;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    a *= 0.5;
  }
  return s;
}

float band(float u, float a, float b, float s) {
  return smoothstep(a - s, a + s, u) * (1.0 - smoothstep(b - s, b + s, u));
}

void main() {
  vec2 p = vWall;
  float wob = (fbm(p * 2.2) - 0.5) * 0.035;
  float u = dot(p, vec2(${fmt(dt0)}, ${fmt(dt1)})) + wob;
  float v = dot(p, vec2(${fmt(ft0)}, ${fmt(ft1)}));
  float pen = 1.0 + 0.6 * smoothstep(1.5, -2.0, v);
  float lit = 0.0;
  ${bandsGlsl}
  lit += ${fmt(yt)} * band(p.x + wob, ${fmt(gt)}, ${fmt(_t)}, ${fmt(vt)});
  lit = clamp(lit * (0.92 + 0.08 * smoothstep(-1.5, 1.5, v)), 0.0, 1.0);

  // PLASTER micro-relief
  float blot = fbm(p * 1.3 + 3.1);
  float skim = fbm(vec2(p.x * 7.0 - p.y * 3.0, p.y * 2.2) + 11.0);
  float grain = noise(p * 260.0) * 0.6 + noise(p * 90.0) * 0.4;
  float tex = (blot - 0.5) * 0.05 + (skim - 0.5) * 0.035 + (grain - 0.5) * 0.03;
  vec3 c = mix(SHADE, SUNNY, lit) * (1.0 + tex * (1.0 + 1.6 * lit));
  o = vec4(c, lit);
}
`;
}

export function buildWallCompositeVert(wallLight: WallLightConfig): string {
  return `${buildCommonHeader(wallLight)}
uniform mat4 projectionMatrix;
uniform mat4 modelViewMatrix;
uniform mat4 modelMatrix;
in vec3 position;
out vec2 vWall;
void main() {
  vWall = (modelMatrix * vec4(position, 1.0)).xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
}

export function buildWallCompositeFrag(
  wallLight: WallLightConfig
): string {
  return `${buildCommonHeader(wallLight)}
const vec3 HOT = vec3(1.0, 0.99, 0.95);
uniform float uGain;
uniform float uGlow;
uniform float uChroma;
uniform float uShade;
uniform int uPassMode;
uniform vec2 uMaskPx;
uniform sampler2D uPatch;
uniform sampler2D uMask;
uniform sampler2D uBake;
out vec4 o;

void main() {
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(uBake, 0));
  vec4 base = texelFetch(uBake, ivec2(gl_FragCoord.xy), 0);

  if (uPassMode == 3) {
    // Pass 1 inspection: Baked plaster wall & sunlight alpha
    o = vec4(base.rgb, 1.0);
    return;
  }

  vec2 m = vec2(0.0);
  vec3 ca = vec3(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      float k = (x == 0 ? 0.5 : 0.25) * (y == 0 ? 0.5 : 0.25);
      vec2 s = vec2(x, y) * uMaskPx;
      m += texture(uMask, uv + s).rg * k;
      ca += textureLod(uPatch, uv + s * 0.80000, 0.00000).rgb * k;
    }
  vec3 glow = textureLod(uPatch, uv, 3.5).rgb * 0.5 + textureLod(uPatch, uv, 5.0).rgb * 0.5;

  if (uPassMode == 1) {
    // Pass 2 inspection: Polychromatic Caustic Beams buffer (on dark inspection slate)
    vec3 rawCaustic = ca * uGain + glow * uGlow;
    float g = dot(rawCaustic, vec3(0.3, 0.5, 0.2));
    rawCaustic = g + (rawCaustic - g) * uChroma;
    vec3 mapped = 1.0 - exp(-max(rawCaustic, 0.0) * 1.35);
    o = vec4(vec3(0.08, 0.075, 0.07) + mapped * 0.95, 1.0);
    return;
  }

  if (uPassMode == 2) {
    // Pass 3 inspection: Dual-channel RG Solar Shadow Mask
    vec3 maskVis = vec3(0.94, 0.92, 0.88);
    maskVis = mix(maskVis, vec3(0.24, 0.55, 0.42), clamp(m.g, 0.0, 1.0));
    maskVis = mix(maskVis, vec3(0.78, 0.22, 0.20), clamp(m.r, 0.0, 1.0));
    o = vec4(maskVis, 1.0);
    return;
  }

  vec3 sh = max(
    vec3(m.g) * vec3(uShade, max(0.0, uShade - 0.035), max(0.0, uShade - 0.02)),
    m.r * 1.5
  );
  vec3 x = base.a * (1.0 - sh) + (ca * uGain + glow * uGlow);
  float grey = dot(x, vec3(0.3, 0.5, 0.2));
  x = grey + (x - grey) * uChroma;
  vec3 over = 1.0 - exp(-max(x - 1.0, 0.0) * 1.1);
  vec3 tone = mix(SHADE, SUNNY, clamp(x, 0.0, 1.0)) + (HOT - SUNNY) * over;
  tone *= 1.0 + 0.24 * min(x, 0.0);
  o = vec4(base.rgb * tone / mix(SHADE, SUNNY, base.a), 1.0);
}
`;
}

export function buildSilverVert(
  wallLight: WallLightConfig,
  instanced: boolean
): string {
  return `${buildCommonHeader(wallLight)}
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
uniform sampler2D uWide;
in vec3 position;
in vec3 normal;
${instanced ? 'in mat4 instanceMatrix;' : ''}
out vec3 vN;
out vec3 vP;
out float vLit;
void main() {
  mat4 m = modelMatrix${instanced ? ' * instanceMatrix' : ''};
  vec4 w = m * vec4(position, 1.0);
  vN = mat3(m) * normal;
  vP = w.xyz;
  vec2 s = w.xy + SUN.xy * (w.z / -SUN.z);
  vLit = textureLod(uWide, s / 10.00000 + 0.5, 0.0).a;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
}

export function buildSilverFrag(wallLight: WallLightConfig): string {
  return `${buildCommonHeader(wallLight)}
${buildWindowRoomChunk(wallLight)}
uniform vec3 uEye;
in vec3 vN;
in vec3 vP;
in float vLit;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  vec3 r = reflect(normalize(vP - uEye), n);
  vec3 c = room(r) * vec3(0.82, 0.82, 0.84);
  c *= mix(1.0, 0.5, smoothstep(0.25, -0.5, r.z));
  float sun = max(dot(n, -SUN), 0.0);
  c += vec3(1.0, 0.95, 0.85) * vLit * (0.16 * sun + 0.9 * pow(max(dot(r, -SUN), 0.0), 18.0));
  o = vec4(c / (1.0 + 0.25 * max(c - 0.7, 0.0)), 1.0);
}
`;
}

export function buildShadowMaskVert(
  wallLight: WallLightConfig,
  instanced: boolean
): string {
  return `${buildCommonHeader(wallLight)}
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
in vec3 position;
${instanced ? 'in mat4 instanceMatrix;' : ''}
void main() {
  vec4 w = modelMatrix${instanced ? ' * instanceMatrix' : ''} * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(w.xy + SUN.xy * (w.z / -SUN.z), 0.0, 1.0);
}
`;
}

export const SHADOW_MASK_OPAQUE_FRAG = `precision mediump float;
out vec4 o;
void main() {
  o = vec4(1.0);
}
`;

export const SHADOW_MASK_CRYSTAL_FRAG = `precision mediump float;
out vec4 o;
void main() {
  o = vec4(0.0, 1.0, 0.0, 1.0);
}
`;

export function buildCausticBeamVert(
  wallLight: WallLightConfig,
  bandCount: number
): string {
  return `${buildCommonHeader(wallLight)}
${CRYSTAL_IMPERFECTIONS_GLSL}
${buildSpectrumChunk(bandCount)}
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat3 uRot;
uniform vec3 uBall;
uniform float uWave;
in vec3 position;
in vec3 aA;
in vec3 aB;
in vec3 aC;
in vec3 aRed;
in vec3 aViolet;
in vec3 aIn;
in vec3 aLight;
in vec3 aBand;
out vec2 vFlat;
out vec2 vLand;
out vec3 vAt;
flat out vec3 vIn;
flat out vec3 vLight;
void main() {
  vec3 p = aA + (aB - aA) * position.x + (aC - aA) * position.y;
  float t = aBand.x + aBand.y * position.z;
  vec3 d = mix(aRed, aViolet, t);
  vec3 at = uRot * p + uBall;
  vec3 e = uRot * d;
  vFlat = at.xy + e.xy * (at.z / -e.z);
  e = uRot * (d + ripple(p) * (uWave * 0.55));
  vLand = at.xy + e.xy * (at.z / max(-e.z, 0.03));
  vAt = p;
  vIn = aIn;
  vLight = aLight * band(t);
  gl_Position = projectionMatrix * viewMatrix * vec4(vLand, 0.0, 1.0);
}
`;
}

export function buildCausticBeamFrag(wallLight: WallLightConfig): string {
  return `${buildCommonHeader(wallLight)}
${CRYSTAL_IMPERFECTIONS_GLSL}
uniform float uBubbles;
in vec2 vFlat;
in vec2 vLand;
in vec3 vAt;
flat in vec3 vIn;
flat in vec3 vLight;
out vec4 o;
void main() {
  vec3 c = vLight;
  // FOLD: Jacobian area compression brightens caustic folds
  vec2 a = dFdx(vFlat);
  vec2 b = dFdy(vFlat);
  vec2 s = dFdx(vLand);
  vec2 t = dFdy(vLand);
  c *= min(abs(a.x * b.y - a.y * b.x) / max(abs(s.x * t.y - s.y * t.x), 1e-12), 5.0);
  for (int i = 0; i < 7; i++) {
    vec4 bub = seed(i) * vec4(1.0, 1.0, 1.0, max(uBubbles, 0.001));
    vec3 q = bub.xyz - vAt;
    float d = length(q - vIn * dot(q, vIn)) / bub.w;
    c *= mix(0.3, 1.0, smoothstep(0.6, 1.4, d));
  }
  o = vec4(c, 0.0);
}
`;
}

export function buildCrystalRaytraceVert(wallLight: WallLightConfig): string {
  return `${buildCommonHeader(wallLight)}
uniform mat4 projectionMatrix;
uniform mat4 viewMatrix;
uniform mat4 modelMatrix;
in vec3 position;
in vec3 normal;
out vec3 vP;
flat out vec3 vN;
void main() {
  vP = position;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;
}

export function buildCrystalRaytraceFrag(
  faceCount: number,
  sampleCount: number,
  optical: OpticalConfig,
  wallLight: WallLightConfig
): string {
  return `${buildCommonHeader(wallLight)}
${buildPolyhedronTraceChunk(faceCount)}
${buildWindowRoomChunk(wallLight)}
${CRYSTAL_IMPERFECTIONS_GLSL}
${buildSpectrumChunk(sampleCount)}
const float REACH = 2.60000;
const vec3 FAR = vec3(0.53, 0.52, 0.505);
uniform float uIor;
uniform float uSpread;
uniform float uWave;
uniform float uBevel;
uniform float uBubbles;
uniform float uCloud;
uniform float uContrast;
uniform float uPrism;
uniform float uInner;
uniform vec3 uAbsorb;
uniform mat3 uRot;
uniform vec3 uBall;
uniform vec3 uEye;
uniform float uLit;
uniform sampler2D uWide;
in vec3 vP;
flat in vec3 vN;
out vec4 o;

float gRun = 0.0;

vec3 stage(vec3 d) {
  vec3 c = mix(vec3(0.56000) * vec3(1.0, 0.98, 0.95), vec3(0.78, 0.77, 0.75), smoothstep(-0.5, 0.7, d.y));
  c *= 1.0 - 0.3 * box(d.x, -0.8, -0.35, 0.08);
  c += vec3(1.1, 1.07, 0.99) * pane(d, 0.04) * (0.55 + 0.45 * uLit);
  float s = max(dot(d, -SUN), 0.0);
  return c + vec3(1.0, 0.96, 0.88) * uLit * (pow(s, 90.0) * 3.20000 + pow(s, 12.0) * 0.12);
}

vec3 env(vec3 p, vec3 d, float lod) {
  vec3 r = stage(d);
  if (d.z > -0.04) return r;
  vec3 a = uRot * p;
  vec2 w = uBall.xy + (a.xy + d.xy * ((a.z + uBall.z) / -d.z)) * REACH;
  vec3 c = textureLod(uWide, w / 10.00000 + 0.5, lod).rgb;
  c = mix(c, FAR, smoothstep(1.4, 4.2, distance(w, uBall.xy)));
  return mix(r, c, smoothstep(-0.04, -0.16, d.z));
}

vec3 bent(vec3 n, vec3 p) {
  vec3 k = ripple(p) * uWave;
  return normalize(n + k - n * dot(k, n));
}

vec3 inside(vec3 p, vec3 v, vec3 n, float ior) {
  vec3 d = refract(v, bent(n, p), 1.0 / ior);
  vec3 q = p;
  float w = 1.0;
  float run = 0.0;
  vec3 col = vec3(0.0);

  for (int b = 0; b < 7; b++) {
    float t;
    int j = leave(q, d, t);
    if (b == 0 && uBubbles > 0.01) {
      for (int i = 0; i < 7; i++) {
        vec4 s = seed(i) * vec4(1.0, 1.0, 1.0, uBubbles);
        vec3 k = s.xyz - q;
        float a = dot(k, d);
        if (a < 0.0 || a > t) continue;
        vec3 off = k - d * a;
        float e = length(off) / s.w;
        if (e > 1.15) continue;
        float in1 = 1.0 - smoothstep(0.85 - a, 1.05, e);
        d = normalize(d + (off / s.w) * in1 * 0.75);
        w *= 1.0 - 0.22 * smoothstep(0.55, 1.0, e) * (1.0 - smoothstep(0.95, 1.15, e));
        vec3 lamp = off + d * s.w * 0.3 - transpose(uRot) * WIN_V * s.w * 0.4;
        col += vec3(0.22) * exp(-dot(lamp, lamp) / (s.w * s.w * 0.05));
        j = leave(q, d, t);
      }
    }
    if (b == 0) {
      for (int i = 0; i < 4; i++) {
        vec4 s = fleck(i);
        vec3 k = s.xyz - q;
        vec3 c = k - d * clamp(dot(k, d), 0.0, t);
        w *= 1.0 - 0.6 * exp(-dot(c, c) / (s.w * s.w));
      }
    }
    q += d * t;
    run += t;
    vec3 m = uPlanes[j].xyz;
    if (j == 0) {
      col += w * mix(vec3(0.5, 0.49, 0.475), stage(uRot * reflect(d, m)), 0.35);
      return col;
    }
    vec3 k = bent(m, q);
    vec3 e = refract(d, -k, ior);
    if (dot(e, e) > 0.5) {
      float fi = fresnel(max(dot(e, k), 0.02), ior);
      fi = b < 2 ? max(fi, uInner) : fi;
      gRun += w * (1.0 - fi) * run;
      e = normalize(e + lean(j) * uPrism);
      col += w * (1.0 - fi) * env(q, uRot * e, 1.6);
      w *= fi;
      if (w < 0.06) break;
    }
    d = reflect(d, k);
    float back = dot(d, m);
    if (back > -0.01) d = normalize(d - m * (back + 0.01));
  }
  return col + w * stage(uRot * d) * 0.6;
}

vec3 drift(vec3 p, vec3 d, float t, inout float pass) {
  vec3 sun = transpose(uRot) * SUN;
  float back = 0.65 + 0.35 * dot(uRot * d, SUN);
  vec3 sum = vec3(0.0);
  float h = t / 6.0;
  for (int i = 0; i < 6; i++) {
    vec3 q = p + d * h * (float(i) + 0.5);
    float s;
    leave(q, -sun, s);
    float a = exp(-cloud(q) * h * (uCloud * 2.0));
    vec3 lit = vec3(0.62, 0.64, 0.64) + uLit * vec3(0.72, 0.69, 0.6) * exp(-s * 8.0) * back;
    sum += pass * (1.0 - a) * lit;
    pass *= a;
  }
  return sum;
}

void main() {
  vec3 eye = transpose(uRot) * (uEye - uBall);
  vec3 v = normalize(vP - eye);

  // EDGE normal blending near facet boundaries
  vec3 n = vN;
  vec3 h = vN;
  float width = max(uBevel, length(dFdx(vP)) * 1.1);
  float edge = 0.0;
  for (int j = 0; j < FACES; j++) {
    vec3 m = uPlanes[j].xyz;
    float nm = dot(vN, m);
    if (nm > 0.9995) continue;
    float e = (uPlanes[j].w - dot(vP, m)) / sqrt(1.0 - nm * nm);
    if (e > width) continue;
    float k = 1.0 - smoothstep(0.0, width, e);
    h += m * k;
    edge = max(edge, k);
  }
  h = normalize(h);
  if (dot(v, n) > -0.02) n = vN;

  // Sub-pixel + wavelength spectral ray sampling
  vec3 dx = dFdx(vP);
  vec3 dy = dFdy(vP);
  vec3 col = vec3(0.0);
  for (int i = 0; i < ${sampleCount}; i++) {
    float t = (float(i) + 0.5) / ${fmt(sampleCount)};
    vec2 j = vec2(t - 0.5, fract(t * ${fmt(sampleCount / 2)} + 0.25) - 0.5) * 0.7;
    vec3 p = vP + dx * j.x + dy * j.y;
    float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    float x = clamp(t + g / ${fmt(sampleCount)}, 0.0, 1.0);
    col += max(inside(p, normalize(p - eye), n, uIor + (x - 0.5) * uSpread), 0.0) * band(t);
  }
  col = mix(vec3(0.74, 0.735, 0.72), col, uContrast);

  float lum = dot(col, vec3(0.3, 0.5, 0.2));
  col = mix(vec3(lum), col, mix(0.08, 1.0, smoothstep(0.76, 0.97, max(col.r, max(col.g, col.b)))));
  col *= mix(1.0, 1.12, smoothstep(0.1, 0.35, max(col.r, max(col.g, col.b)) - lum));

  // Beer-Lambert body tint & cloud scattering
  col *= exp(-gRun / ${fmt(sampleCount)} * uAbsorb);
  vec3 d0 = refract(v, n, 1.0 / uIor);
  float t0;
  float pass = 1.0;
  int j0 = leave(vP, d0, t0);
  vec3 sc = drift(vP, d0, t0, pass);
  vec3 q0 = vP + d0 * t0;
  vec3 m0 = uPlanes[j0].xyz;
  vec3 e0 = refract(d0, -m0, uIor);
  if (dot(e0, e0) < 0.5) {
    vec3 d1 = reflect(d0, m0);
    leave(q0, d1, t0);
    sc += pass * drift(q0, d1, t0, pass) * 0.8;
  }
  col = max(col, 0.0) * pass + sc;

  // Exterior Fresnel reflection & sun specular highlight
  vec3 r = reflect(v, bent(n, vP));
  float fr = fresnel(max(-dot(v, n), 0.02), uIor);
  col = mix(max(col, 0.0), env(vP, uRot * r, 2.0), fr);
  vec3 br = uRot * reflect(v, h);
  col = mix(col, col * 0.82 + stage(br) * 0.2, edge * 0.45000);
  float s = max(dot(uRot * r, -SUN), 0.0);
  col += vec3(1.0, 0.97, 0.9) * uLit * (1.0 - 0.8 * edge) * (pow(s, 160.0) * 0.9 + pow(s, 24.0) * 0.1);
  vec3 over = max(col - 0.85, 0.0);
  col = min(col, 0.85) + 0.15 * (1.0 - exp(-over / 0.16));
  o = vec4(col, 1.0);
}
`;
}

/**
 * Generates subdivided triangle template geometry for caustic beam instancing (`Pt` in Codevember 018).
 */
export function buildCausticSubdivisionTemplate(
  lite: boolean,
  totalBands = 24
): { data: Float32Array; bands: number } {
  const subdiv = lite ? 4 : 7;
  const bands = lite ? Math.ceil(totalBands / 2) : totalBands;
  const verts: number[] = [];

  for (let b = 0; b < bands; b++) {
    const bandZ = (b + 0.5) / bands;
    const pushVert = (u: number, v: number) => {
      verts.push(u / subdiv, v / subdiv, bandZ);
    };
    for (let u = 0; u < subdiv; u++) {
      for (let v = 0; v < subdiv - u; v++) {
        pushVert(u, v);
        pushVert(u + 1, v);
        pushVert(u, v + 1);
        if (u + v + 2 <= subdiv) {
          pushVert(u + 1, v);
          pushVert(u + 1, v + 1);
          pushVert(u, v + 1);
        }
      }
    }
  }

  return { data: new Float32Array(verts), bands };
}
