import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const base = import.meta.env.BASE_URL;
// three bundles the Draco WASM decoder (fetched only when a compressed mesh is loaded).
const draco = new DRACOLoader();
const loader = new GLTFLoader().setDRACOLoader(draco);
const cache = new Map();

export async function loadModel(file) {
  if (!cache.has(file)) {
    cache.set(file, loader.loadAsync(`${base}models/${file}`).then((g) => {
      g.scene.traverse((o) => {
        if (o.isMesh) {
          o.material.side = THREE.FrontSide;
          // Blender's metallic values look too dark without an env map: tone them down.
          if (o.material.metalness !== undefined) o.material.metalness *= 0.4;
        }
      });
      return g.scene;
    }));
  }
  return cache.get(file);
}

// Clone that shares geometry/materials (cheap). Pass tint to get a recoloured copy.
export function instantiate(src, tint) {
  const c = src.clone(true);
  if (tint) {
    const mats = new Map();
    c.traverse((o) => {
      if (o.isMesh && o.material.name === 'Body') {
        if (!mats.has(o.material)) { const m = o.material.clone(); m.color.set(tint); mats.set(o.material, m); }
        o.material = mats.get(o.material);
      }
    });
  }
  return c;
}
