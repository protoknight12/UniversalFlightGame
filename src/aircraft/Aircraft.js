import * as THREE from 'three';
import { FlightModel } from './FlightModel.js';
import { instantiate } from '../core/Assets.js';

const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa24a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const coreMat = new THREE.MeshBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const flameGeo = new THREE.ConeGeometry(0.5, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);

// An aircraft = data def + flight model + visual. Used for the player and AI.
export class Aircraft {
  constructor(def, srcModel, { tint, team = 'blue' } = {}) {
    this.def = def;
    this.team = team;
    this.fm = new FlightModel(def);
    this.object = new THREE.Group();
    this.model = instantiate(srcModel, tint);
    this.object.add(this.model);
    this.parts = {};
    this.model.traverse((o) => { if (o.name) this.parts[o.name] = o; });
    this.rest = {};
    for (const n of ['StabL', 'StabR', 'AileronL', 'AileronR', 'Rudder']) if (this.parts[n]) this.rest[n] = this.parts[n].quaternion.clone();

    // afterburner flame
    this.flame = new THREE.Mesh(flameGeo, flameMat);
    this.flameCore = new THREE.Mesh(flameGeo, coreMat);
    this.flame.position.fromArray(def.nozzle);
    this.flameCore.position.fromArray(def.nozzle);
    this.object.add(this.flame, this.flameCore);

    this.health = 100;
    this.alive = true;
    this.ammo = { gun: def.gunRounds, missiles: def.missiles, bombs: def.bombs };
    this.ctl = { pitch: 0, roll: 0, yaw: 0 };
    this.smoothCtl = { pitch: 0, roll: 0, yaw: 0 };
    this._q = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
  }

  get position() { return this.fm.pos; }
  get velocity() { return this.fm.vel; }
  get radius() { return this.def.radius; }

  spawn(pos, heading, speed, onGround) {
    this.fm.reset(pos, heading, speed, onGround);
    this.health = 100;
    this.alive = true;
    this.object.visible = true;
    this.ammo = { gun: this.def.gunRounds, missiles: this.def.missiles, bombs: this.def.bombs };
    this.sync(0);
  }

  step(dt, ground) { this.fm.step(dt, this.ctl, ground); }

  sync(dt) {
    this.object.position.copy(this.fm.pos);
    this.object.quaternion.copy(this.fm.quat);
    // control surface animation
    const s = this.smoothCtl, k = Math.min(1, dt * 12);
    s.pitch += (this.ctl.pitch - s.pitch) * k; s.roll += (this.ctl.roll - s.roll) * k; s.yaw += (this.ctl.yaw - s.yaw) * k;
    const X = this._axis.set(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
    const set = (n, axis, ang) => { const p = this.parts[n]; if (p) p.quaternion.copy(this.rest[n]).multiply(this._q.setFromAxisAngle(axis, ang)); };
    set('StabL', X, (s.pitch + s.roll * 0.5) * 0.35);
    set('StabR', X, (s.pitch - s.roll * 0.5) * 0.35);
    set('AileronL', X, s.roll * 0.4);
    set('AileronR', X, -s.roll * 0.4);
    set('Rudder', Y, -s.yaw * 0.4);
    // flame
    const t = this.fm.throttle;
    const ab = Math.max(0, (t - 0.9) / 0.1);
    const len = 0.6 + t * 2 + ab * 4 * (0.9 + Math.random() * 0.2);
    this.flame.visible = this.flameCore.visible = t > 0.05 && !this.fm.crashed;
    this.flame.scale.set(0.9 + ab * 0.3, 0.9 + ab * 0.3, len);
    this.flameCore.scale.set(0.6, 0.6, len * 0.5);
    flameMat.opacity = 0.35 + ab * 0.5;
  }

  damage(n) {
    if (!this.alive) return false;
    this.health -= n;
    if (this.health <= 0) { this.alive = false; return true; }
    return false;
  }

  worldPoint(local, out = new THREE.Vector3()) {
    return out.fromArray(local).applyQuaternion(this.fm.quat).add(this.fm.pos);
  }
}
