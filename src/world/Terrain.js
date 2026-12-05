import * as THREE from 'three';
import { NOISE_GLSL, getNoiseTexture, terrainHeight } from './noise.js';

// Geometry-clipmap terrain. Each level is a ring of a 64x64 grid whose cell size
// doubles per level. Heights are computed on the GPU from the shared noise table,
// so the CPU never builds or uploads terrain meshes: 1 draw call per level and no
// streaming hitches. Outer cells morph towards the next coarser grid (CDLOD style)
// so levels line up without visible seams.

const CELLS = 64;

function buildRing(hole) {
  const verts = (CELLS + 1) * (CELLS + 1);
  const pos = new Float32Array(verts * 3);
  let k = 0;
  for (let j = 0; j <= CELLS; j++) {
    for (let i = 0; i <= CELLS; i++) {
      pos[k++] = i - CELLS / 2; pos[k++] = 0; pos[k++] = j - CELLS / 2;
    }
  }
  const idx = [];
  const h0 = CELLS / 4 + 1, h1 = (CELLS * 3) / 4 - 1; // 1-cell overlap with the finer level
  for (let j = 0; j < CELLS; j++) {
    for (let i = 0; i < CELLS; i++) {
      if (hole && i >= h0 && i < h1 && j >= h0 && j < h1) continue;
      const a = j * (CELLS + 1) + i, b = a + 1, c = a + CELLS + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const vert = /* glsl */ `
${NOISE_GLSL}
uniform float uSpacing;
uniform vec2 uCenter;
uniform vec3 uCam;
uniform float uDetail;
varying vec3 vWorld;
void main() {
  vec2 grid = position.xz;               // integer cell coords, -32..32
  vec2 world = uCenter + grid * uSpacing;
  // morph odd vertices onto the coarser grid near the ring's outer edge
  vec2 dc = abs(world - uCam.xz) / (uSpacing * ${(CELLS / 2).toFixed(1)});
  float t = clamp((max(dc.x, dc.y) - 0.72) / 0.22, 0.0, 1.0);
  vec2 odd = mod(grid, 2.0);
  world -= odd * uSpacing * t;
  float h = terrainHeight(world, uDetail);
  vWorld = vec3(world.x, h, world.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

const frag = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uCam;
varying vec3 vWorld;
float lat(int i, int j) { return texelFetch(uNoise, ivec2(i & 255, j & 255), 0).r; }
float vn(vec2 p) {
  vec2 ip = floor(p); vec2 f = p - ip; vec2 u = f * f * (3.0 - 2.0 * f);
  int ix = int(ip.x), iz = int(ip.y);
  float a = lat(ix, iz), b = lat(ix + 1, iz), c = lat(ix, iz + 1), d = lat(ix + 1, iz + 1);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
void main() {
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (n.y < 0.0) n = -n;
  float slope = 1.0 - n.y;
  float h = vWorld.y;
  float var = vn(vWorld.xz / 40.0) * 0.6 + vn(vWorld.xz / 400.0) * 0.4;
  vec3 sand = vec3(0.76, 0.70, 0.52);
  vec3 grass = mix(vec3(0.24, 0.40, 0.16), vec3(0.38, 0.47, 0.22), var);
  vec3 forest = vec3(0.13, 0.27, 0.12);
  vec3 rock = mix(vec3(0.38, 0.35, 0.32), vec3(0.50, 0.47, 0.43), var);
  vec3 snow = vec3(0.93, 0.95, 0.98);
  vec3 col = mix(grass, forest, smoothstep(0.45, 0.7, var) * (1.0 - smoothstep(600.0, 1100.0, h)));
  col = mix(sand, col, smoothstep(4.0, 14.0, h));
  col = mix(col, rock, smoothstep(0.28, 0.45, slope + var * 0.1));
  col = mix(col, snow, smoothstep(1350.0, 1550.0, h + var * 120.0) * (1.0 - smoothstep(0.45, 0.6, slope)));
  float diff = max(dot(n, uSunDir), 0.0);
  vec3 amb = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5);
  vec3 lit = col * (uSunColor * diff + amb);
  float dist = length(vWorld - uCam);
  float fog = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
  gl_FragColor = vec4(mix(lit, uFogColor, fog), 1.0);
  #include <colorspace_fragment>
}
`;

export class Terrain {
  constructor(scene, env, levels = 9, baseSpacing = 4) {
    this.group = new THREE.Group();
    this.levels = [];
    const shared = {
      uNoise: { value: getNoiseTexture() },
      uCam: { value: new THREE.Vector3() },
      ...env.uniforms,
    };
    const ringFull = buildRing(false), ringHole = buildRing(true);
    for (let L = 0; L < levels; L++) {
      const spacing = baseSpacing * 2 ** L;
      const mat = new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          ...shared,
          uSpacing: { value: spacing },
          uCenter: { value: new THREE.Vector2() },
          uDetail: { value: spacing <= 32 ? 1 : 0 },
        },
        polygonOffset: L > 0,
        polygonOffsetFactor: L,
        polygonOffsetUnits: L * 2,
      });
      const mesh = new THREE.Mesh(L === 0 ? ringFull : ringHole, mat);
      mesh.frustumCulled = false; // positions are computed in the shader
      mesh.renderOrder = L;
      this.group.add(mesh);
      this.levels.push({ mesh, spacing, mat });
    }
    this.shared = shared;
    scene.add(this.group);
  }

  setLevelCount(n) {
    this.levels.forEach((l, i) => { l.mesh.visible = i < n; });
  }

  update(camPos) {
    this.shared.uCam.value.copy(camPos);
    for (const l of this.levels) {
      const s2 = l.spacing * 2;
      l.mat.uniforms.uCenter.value.set(Math.round(camPos.x / s2) * s2, Math.round(camPos.z / s2) * s2);
    }
  }

  heightAt(x, z) { return terrainHeight(x, z); }
}
