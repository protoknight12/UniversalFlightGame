import * as THREE from 'three';
import { instantiate } from '../core/Assets.js';

// All projectiles for every shooter. Targets implement:
//   { position, velocity, radius, alive, team, damage(n) -> killed? }

const MAX_BULLETS = 400;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);

export class Weapons {
  constructor(scene, particles, models, ground, audio) {
    this.scene = scene;
    this.fx = particles;
    this.ground = ground;
    this.audio = audio;
    this.models = models;
    this.targets = [];
    this.onKill = null; // (target, shooterTeam, weapon)
    this.onHit = null;

    // bullets
    this.b = [];
    const tg = new THREE.BoxGeometry(0.12, 0.12, 9);
    this.tracers = new THREE.InstancedMesh(tg, new THREE.MeshBasicMaterial({ color: 0xffe08a, fog: false }), MAX_BULLETS);
    this.tracers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tracers.frustumCulled = false;
    this.tracers.count = 0;
    scene.add(this.tracers);

    this.missiles = [];
    this.bombs = [];
    this.gunCooldown = new Map();
  }

  fireGun(shooter, dt) {
    let cd = (this.gunCooldown.get(shooter) || 0) - dt;
    while (cd <= 0) {
      if (shooter.ammo.gun <= 0 || this.b.length >= MAX_BULLETS) { cd = 0; break; }
      shooter.ammo.gun--;
      cd += 1 / 50;
      const p = shooter.worldPoint(shooter.def.gun);
      const dir = _v.set((Math.random() - 0.5) * 0.006, (Math.random() - 0.5) * 0.006 + 0.012, -1).normalize().applyQuaternion(shooter.fm.quat);
      // advance by a random fraction of the frame so bursts don't clump
      const vel = dir.clone().multiplyScalar(1050).add(shooter.velocity);
      p.addScaledVector(vel, Math.random() * dt);
      this.b.push({ p, prev: p.clone(), v: vel, life: 2.2, team: shooter.team, owner: shooter });
    }
    this.gunCooldown.set(shooter, cd);
    if (this.audio && shooter.isPlayer) this.audio.gun(true);
  }

  stopGun(shooter) { if (this.audio && shooter.isPlayer) this.audio.gun(false); }

  fireMissile(shooter, target) {
    if (shooter.ammo.missiles <= 0) return false;
    shooter.ammo.missiles--;
    const hp = shooter.def.hardpoints[shooter.ammo.missiles % shooter.def.hardpoints.length];
    const obj = instantiate(this.models.missile);
    this.scene.add(obj);
    const p = shooter.worldPoint(hp);
    p.addScaledVector(_v.set(0, -1, 0).applyQuaternion(shooter.fm.quat), 0.6);
    this.missiles.push({ obj, p, v: shooter.velocity.clone(), target, life: 14, age: 0, team: shooter.team, owner: shooter, speed: shooter.fm.speed, dir: shooter.fm.forward });
    if (this.audio) this.audio.whoosh();
    return true;
  }

  dropBomb(shooter) {
    if (shooter.ammo.bombs <= 0) return false;
    shooter.ammo.bombs--;
    const obj = instantiate(this.models.tank);
    obj.scale.setScalar(0.55);
    this.scene.add(obj);
    const p = shooter.worldPoint([0, -1.4, 0]);
    this.bombs.push({ obj, p, v: shooter.velocity.clone(), team: shooter.team, owner: shooter });
    return true;
  }

  explodeAt(p, radius, dmg, team, weapon, scale = 1) {
    this.fx.explosion(p, scale);
    if (this.audio) this.audio.boom(p);
    for (const t of this.targets) {
      if (!t.alive || t.team === team) continue;
      const d = t.position.distanceTo(p) - t.radius;
      if (d < radius) {
        const killed = t.damage(dmg * (1 - Math.max(0, d) / radius));
        if (killed && this.onKill) this.onKill(t, team, weapon);
      }
    }
  }

  update(dt) {
    // bullets
    let n = 0;
    for (let i = this.b.length - 1; i >= 0; i--) {
      const b = this.b[i];
      b.prev.copy(b.p);
      b.v.y -= 9.81 * dt;
      b.p.addScaledVector(b.v, dt);
      b.life -= dt;
      let dead = b.life <= 0;
      if (!dead) {
        for (const t of this.targets) {
          if (!t.alive || t.team === b.team) continue;
          if (segSphere(b.prev, b.p, t.position, t.radius)) {
            dead = true;
            this.fx.emit(b.p, t.velocity || _s.set(0, 0, 0), 2, 0.4, [1, 0.8, 0.4, 1], [0.3, 0.3, 0.3], 2);
            if (this.onHit) this.onHit(t, b.team);
            if (t.damage(6) && this.onKill) this.onKill(t, b.team, 'gun');
            break;
          }
        }
      }
      if (!dead && b.p.y < 3000) {
        const g = this.ground(b.p.x, b.p.z);
        if (b.p.y < g.h) {
          dead = true;
          _v.set(0, 6, 0);
          this.fx.emit(b.p, _v, 3, 1.2, g.water ? [0.9, 0.95, 1, 0.8] : [0.55, 0.48, 0.38, 0.8], [0.6, 0.6, 0.6], 2);
        }
      }
      if (dead) { this.b[i] = this.b[this.b.length - 1]; this.b.pop(); continue; }
    }
    for (const b of this.b) {
      _q.setFromUnitVectors(_z, _v.copy(b.v).normalize());
      _m.compose(b.p, _q, _s.set(1, 1, 1));
      this.tracers.setMatrixAt(n++, _m);
    }
    this.tracers.count = n;
    this.tracers.instanceMatrix.needsUpdate = true;

    // missiles
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt; m.life -= dt;
      const burning = m.age < 3;
      m.speed = burning ? Math.min(820, m.speed + 260 * dt) : Math.max(150, m.speed - 40 * dt);
      const t = m.target;
      if (t && t.alive && m.age > 0.25) {
        const rel = _v.copy(t.position).sub(m.p);
        const dist = rel.length();
        const closing = Math.max(50, m.speed - (t.velocity ? _v2.copy(t.velocity).dot(rel) / dist : 0));
        const tgo = Math.min(6, dist / closing);
        const aim = _v2.copy(t.position);
        if (t.velocity) aim.addScaledVector(t.velocity, tgo);
        aim.sub(m.p).normalize();
        const maxTurn = (35 * 9.81 / m.speed) * dt;
        const ang = m.dir.angleTo(aim);
        if (ang > 1.4) m.target = null; // lost it (target is behind)
        else if (ang > 1e-4) m.dir.lerp(aim, Math.min(1, maxTurn / ang)).normalize();
        if (dist < 14 + t.radius * 0.5) { this.explodeAt(m.p, 25, 140, m.team, 'missile', 1.2); this.removeMissile(i); continue; }
      }
      if (m.age < 0.25) m.v.y -= 9.81 * dt; // drop clear of the rail
      m.v.lerp(_v.copy(m.dir).multiplyScalar(m.speed), m.age < 0.25 ? 0.05 : 1);
      m.p.addScaledVector(m.v, dt);
      m.obj.position.copy(m.p);
      m.obj.quaternion.setFromUnitVectors(_v.set(0, 0, -1), m.dir);
      if (burning && m.age > 0.2) this.fx.emit(m.p, _v.copy(m.dir).multiplyScalar(-20), 1.6, 2.2, [0.95, 0.95, 0.95, 0.55], [0.75, 0.75, 0.75], 2.5);
      const g = this.ground(m.p.x, m.p.z);
      if (m.p.y < g.h + 1) { this.explodeAt(m.p, 25, 140, m.team, 'missile', 1.2); this.removeMissile(i); continue; }
      if (m.life <= 0) { this.fx.explosion(m.p, 0.5); this.removeMissile(i); }
    }

    // bombs
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.v.y -= 9.81 * dt;
      b.v.multiplyScalar(1 - 0.02 * dt);
      b.p.addScaledVector(b.v, dt);
      b.obj.position.copy(b.p);
      if (b.v.lengthSq() > 1) b.obj.quaternion.setFromUnitVectors(_v.set(0, 0, -1), _v2.copy(b.v).normalize());
      const g = this.ground(b.p.x, b.p.z);
      if (b.p.y < g.h + 0.5) {
        this.explodeAt(b.p, 45, 250, b.team, 'bomb', 2);
        this.scene.remove(b.obj);
        this.bombs.splice(i, 1);
      }
    }
  }

  removeMissile(i) { this.scene.remove(this.missiles[i].obj); this.missiles.splice(i, 1); }

  clear() {
    this.b.length = 0;
    for (const m of this.missiles) this.scene.remove(m.obj);
    for (const b of this.bombs) this.scene.remove(b.obj);
    this.missiles.length = 0; this.bombs.length = 0;
  }
}

function segSphere(a, b, c, r) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
  const ab2 = abx * abx + aby * aby + abz * abz;
  let t = ab2 > 0 ? (acx * abx + acy * aby + acz * abz) / ab2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = a.x + abx * t - c.x, dy = a.y + aby * t - c.y, dz = a.z + abz * t - c.z;
  return dx * dx + dy * dy + dz * dz < r * r;
}
