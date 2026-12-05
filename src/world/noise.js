import * as THREE from 'three';

// Deterministic value-noise lattice shared by the CPU (physics, placement) and the
// GPU (terrain vertex shader). Both sides read the exact same 256x256 table, so the
// terrain you see and the terrain you collide with match.

export const NOISE_SIZE = 256;
const table = new Float32Array(NOISE_SIZE * NOISE_SIZE);
(function fill(seed) {
  let a = seed >>> 0;
  for (let i = 0; i < table.length; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    table[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
})(1337);

let texture = null;
export function getNoiseTexture() {
  if (!texture) {
    texture = new THREE.DataTexture(table, NOISE_SIZE, NOISE_SIZE, THREE.RedFormat, THREE.FloatType);
    texture.minFilter = texture.magFilter = THREE.NearestFilter;
    texture.needsUpdate = true;
  }
  return texture;
}

const lat = (i, j) => table[((j & 255) << 8) | (i & 255)];

function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = lat(ix, iz), b = lat(ix + 1, iz), c = lat(ix, iz + 1), d = lat(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

// Octaves are rotated (0.8,-0.6 / 0.6,0.8) and offset to hide lattice artifacts.
function fbm(x, z, oct) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(x, z);
    tot += amp;
    const nx = 0.8 * x - 0.6 * z, nz = 0.6 * x + 0.8 * z;
    x = nx * 2.03 + 17.1; z = nz * 2.03 - 9.3;
    amp *= 0.5;
  }
  return sum / tot;
}

function ridged(x, z, oct) {
  let sum = 0, amp = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(2 * vnoise(x, z) - 1);
    sum += amp * n * n;
    tot += amp;
    const nx = 0.8 * x - 0.6 * z, nz = 0.6 * x + 0.8 * z;
    x = nx * 2.03 + 17.1; z = nz * 2.03 - 9.3;
    amp *= 0.5;
  }
  return sum / tot;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Airbase: runway centred on the origin, running along Z.
export const BASE_ELEV = 40;
export const RUNWAY = { halfWidth: 30, halfLength: 1500 };

export function terrainHeight(x, z) {
  const len = Math.hypot(x, z);
  let c = fbm(x / 9000 + 3.1, z / 9000 - 1.7, 3) + 0.22 * (1 - smooth(6000, 30000, len));
  const m = smooth(0.48, 0.68, c);
  const r = ridged(x / 2600, z / 2600, 5);
  let h = (c - 0.45) * 2200 + r * 1600 * m;
  h += (fbm(x / 220, z / 220, 2) - 0.5) * 30 * (0.3 + m);
  const dx = Math.max(Math.abs(x) - 250, 0), dz = Math.max(Math.abs(z) - 1800, 0);
  const dd = Math.hypot(dx, dz);
  const f = smooth(0, 2200, dd + (fbm(x / 1500, z / 1500, 2) - 0.5) * 2400 * smooth(0, 800, dd));
  return BASE_ELEV + (h - BASE_ELEV) * f;
}

// GLSL twin of the functions above. Needs `uniform sampler2D uNoise;` (WebGL2).
export const NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoise;
float lat(int i, int j) { return texelFetch(uNoise, ivec2(i & 255, j & 255), 0).r; }
float vnoise(vec2 p) {
  vec2 ip = floor(p); vec2 f = p - ip;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  int ix = int(ip.x), iz = int(ip.y);
  float a = lat(ix, iz), b = lat(ix + 1, iz), c = lat(ix, iz + 1), d = lat(ix + 1, iz + 1);
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
}
vec2 octStep(vec2 p) { return vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) * 2.03 + vec2(17.1, -9.3); }
float fbm(vec2 p, int oct) {
  float sum = 0.0, amp = 0.5, tot = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; sum += amp * vnoise(p); tot += amp; p = octStep(p); amp *= 0.5; }
  return sum / tot;
}
float ridged(vec2 p, int oct) {
  float sum = 0.0, amp = 0.5, tot = 0.0;
  for (int i = 0; i < 8; i++) { if (i >= oct) break; float n = 1.0 - abs(2.0 * vnoise(p) - 1.0); sum += amp * n * n; tot += amp; p = octStep(p); amp *= 0.5; }
  return sum / tot;
}
float terrainHeight(vec2 p, float detail) {
  float len = length(p);
  float c = fbm(p / 9000.0 + vec2(3.1, -1.7), 3) + 0.22 * (1.0 - smoothstep(6000.0, 30000.0, len));
  float m = smoothstep(0.48, 0.68, c);
  float r = ridged(p / 2600.0, detail > 0.5 ? 5 : 4);
  float h = (c - 0.45) * 2200.0 + r * 1600.0 * m;
  if (detail > 0.5) h += (fbm(p / 220.0, 2) - 0.5) * 30.0 * (0.3 + m);
  vec2 d = max(abs(p) - vec2(250.0, 1800.0), 0.0);
  float dd = length(d);
  float f = smoothstep(0.0, 2200.0, dd + (fbm(p / 1500.0, 2) - 0.5) * 2400.0 * smoothstep(0.0, 800.0, dd));
  return ${BASE_ELEV.toFixed(1)} + (h - ${BASE_ELEV.toFixed(1)}) * f;
}
`;
