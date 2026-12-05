import * as THREE from 'three';
import { BASE_ELEV, RUNWAY } from './noise.js';

function runwayTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 2048;
  const c = cv.getContext('2d');
  c.fillStyle = '#3a3c3f'; c.fillRect(0, 0, 128, 2048);
  for (let i = 0; i < 4000; i++) { // asphalt grain
    c.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},0.05)`;
    c.fillRect(Math.random() * 128, Math.random() * 2048, 2, 2);
  }
  c.fillStyle = '#e8e8e2';
  c.fillRect(3, 0, 3, 2048); c.fillRect(122, 0, 3, 2048); // edge lines
  for (let y = 120; y < 2048 - 120; y += 40) c.fillRect(62, y, 4, 22); // centre dashes
  for (const y0 of [8, 2048 - 8 - 50]) for (let x = 12; x < 116; x += 10) if (Math.abs(x - 62) > 8) c.fillRect(x, y0, 6, 50); // thresholds
  for (const y0 of [260, 2048 - 260 - 30]) { c.fillRect(30, y0, 14, 30); c.fillRect(84, y0, 14, 30); } // aiming points
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Airbase {
  constructor(scene) {
    this.group = new THREE.Group();
    const rw = new THREE.Mesh(
      new THREE.PlaneGeometry(RUNWAY.halfWidth * 2, RUNWAY.halfLength * 2).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ map: runwayTexture(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    );
    rw.position.set(0, BASE_ELEV + 0.02, 0);
    this.group.add(rw);

    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 600).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0x55585c, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    );
    apron.position.set(-150, BASE_ELEV + 0.015, 300);
    const taxi = new THREE.Mesh(new THREE.PlaneGeometry(70, 16).rotateX(-Math.PI / 2), apron.material);
    taxi.position.set(-65, BASE_ELEV + 0.015, 300);
    this.group.add(apron, taxi);

    // hangars: one instanced draw call
    const hg = new THREE.CylinderGeometry(14, 14, 40, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2);
    const hangars = new THREE.InstancedMesh(hg, new THREE.MeshLambertMaterial({ color: 0x7b8086 }), 5);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 5; i++) { m.makeRotationY(Math.PI / 2); m.setPosition(-250, BASE_ELEV, 120 + i * 90); hangars.setMatrixAt(i, m); }
    this.group.add(hangars);

    const tower = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(8, 22, 8), new THREE.MeshLambertMaterial({ color: 0xd9d4c8 }));
    base.position.y = 11;
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(7, 6, 5, 8), new THREE.MeshLambertMaterial({ color: 0x223344 }));
    cab.position.y = 24.5;
    tower.add(base, cab);
    tower.position.set(-120, BASE_ELEV, -150);
    this.group.add(tower);
    scene.add(this.group);
  }

  // Spawn on the south end of the runway, facing north (-Z).
  static runwaySpawn() {
    return { position: new THREE.Vector3(0, BASE_ELEV, RUNWAY.halfLength - 120), heading: 0 };
  }
}
