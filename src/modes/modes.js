import * as THREE from 'three';
import { Aircraft } from '../aircraft/Aircraft.js';
import { AIPilot } from '../aircraft/AIPilot.js';
import { AIRCRAFT } from '../aircraft/defs.js';
import { Airbase } from '../world/Airbase.js';
import { RUNWAY, BASE_ELEV } from '../world/noise.js';

// Game modes share one small interface so new ones (recon, refuelling, carrier ops…)
// can be dropped in:
//   start(), update(dt), hud() -> string[], targets[], spawn() -> {position, heading, speed, onGround}, end()

const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

class Mode {
  constructor(game) { this.game = game; this.targets = []; }
  start() {}
  update() {}
  end() {}
  hud() { return []; }
  spawn(where) {
    if (where === 'runway') return { ...Airbase.runwaySpawn(), speed: 0, onGround: true };
    return { position: new THREE.Vector3(0, 1500, 6000), heading: 0, speed: 210, onGround: false };
  }
}

export class FreeFlight extends Mode {
  static id = 'free'; static title = 'Free flight'; static desc = 'Fly anywhere. Take off, explore the mountains and coast, land back on the runway.'; static defaultSpawn = 'runway';
  start() { this.wasAirborne = false; this.landed = 0; }
  update() {
    const fm = this.game.player.fm;
    if (!fm.onGround && fm.agl > 30) this.wasAirborne = true;
    if (this.wasAirborne && fm.onGround && Math.abs(fm.pos.x) < RUNWAY.halfWidth && Math.abs(fm.pos.z) < RUNWAY.halfLength && fm.speed < 3) {
      this.wasAirborne = false; this.landed++;
      this.game.hud.flash('Nice landing!', 3);
    }
  }
  hud() { return ['Free flight', this.landed ? `Landings: ${this.landed}` : 'Tip: R throttle up, S to pull up at ~150 kt']; }
}

export class Racing extends Mode {
  static id = 'race'; static title = 'Air race'; static desc = 'Fly through the rings in order as fast as you can.'; static defaultSpawn = 'air';
  start() {
    const g = this.game;
    const N = 14;
    this.rings = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const r = 5200 + Math.sin(i * 2.7) * 1600;
      const x = Math.sin(a) * r, z = -Math.cos(a) * r + 2000;
      const h = Math.max(g.ground(x, z).h, 0) + 160 + ((i * 97) % 5) * 70;
      this.rings.push({ c: new THREE.Vector3(x, h, z), n: new THREE.Vector3(), radius: 32 });
    }
    for (let i = 0; i < N; i++) this.rings[i].n.copy(this.rings[(i + 1) % N].c).sub(this.rings[(i + N - 1) % N].c).normalize();
    // make sure the run-in to ring 1 is clear of terrain
    const r0 = this.rings[0];
    for (let d = 0; d <= 1000; d += 100) {
      const q = r0.c.clone().addScaledVector(r0.n, -d);
      r0.c.y = Math.max(r0.c.y, g.ground(q.x, q.z).h + 120);
    }
    const geo = new THREE.TorusGeometry(32, 2.2, 8, 32);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x3fa9ff }), N);
    this.next = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    g.scene.add(this.mesh, this.next);
    this.reset();
    this.best = Number(localStorage.getItem('ufg.race.best')) || 0;
  }
  reset() {
    this.idx = 0; this.time = 0; this.running = false; this.finished = false;
    this.prevSide = null;
    this.layout();
  }
  layout() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), s = new THREE.Vector3(1, 1, 1);
    this.rings.forEach((r, i) => {
      q.setFromUnitVectors(z, r.n);
      const sc = i <= this.idx && !this.finished ? 0.0001 : 1;
      m.compose(r.c, q, s.setScalar(sc));
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    const cur = this.rings[this.idx % this.rings.length];
    this.next.position.copy(cur.c);
    this.next.quaternion.setFromUnitVectors(z, cur.n);
    this.next.visible = !this.finished;
    this.targets = this.finished ? [] : [{ kind: 'checkpoint', position: cur.c, alive: true, team: 'none' }];
  }
  spawn() {
    const r0 = this.rings[0];
    const p = r0.c.clone().addScaledVector(r0.n, -1000);
    p.y = r0.c.y; // level run-in straight through the ring
    return { position: p, heading: Math.atan2(-r0.n.x, -r0.n.z), speed: 200, onGround: false };
  }
  onRespawn() { this.reset(); }
  update(dt) {
    if (this.finished) return;
    if (this.running) this.time += dt;
    const fm = this.game.player.fm, r = this.rings[this.idx];
    const rel = fm.pos.clone().sub(r.c);
    const side = Math.sign(rel.dot(r.n));
    if (this.prevSide !== null && this.prevSide < 0 && side >= 0) {
      const inPlane = rel.addScaledVector(r.n, -rel.dot(r.n)).length();
      if (inPlane < r.radius + 4) {
        if (this.idx === 0) this.running = true;
        this.idx++;
        this.game.audio.burst?.(0.15, 4000, 0.2);
        if (this.idx >= this.rings.length) {
          this.finished = true;
          const t = this.time;
          const isBest = !this.best || t < this.best;
          if (isBest) { this.best = t; localStorage.setItem('ufg.race.best', String(t)); }
          this.game.hud.flash(`Finished ${fmtTime(t)}${isBest ? '  NEW BEST!' : ''}`, 6, '#ffd34d');
        } else this.game.hud.flash(`Ring ${this.idx}/${this.rings.length}`, 1.2, '#ffd34d');
        this.layout();
        this.prevSide = null;
        return;
      }
    }
    this.prevSide = rel.length() < 400 ? side : (side < 0 ? -1 : null);
  }
  hud() {
    return ['Air race', `Ring ${Math.min(this.idx + 1, this.rings.length)}/${this.rings.length}`, `Time ${fmtTime(this.time)}`,
      this.best ? `Best ${fmtTime(this.best)}` : '', this.finished ? 'Press K to race again' : ''];
  }
  end() { this.game.scene.remove(this.mesh, this.next); }
}

export class Dogfight extends Mode {
  static id = 'dogfight'; static title = 'Dogfight (air-to-air)'; static desc = 'Waves of enemy fighters. Guns (Space) and lock-on missiles (T to pick target, V to fire).'; static defaultSpawn = 'air';
  start() { this.wave = 0; this.kills = 0; this.ai = []; this.nextWave(); }
  nextWave() {
    const g = this.game;
    for (const a of this.ai) g.scene.remove(a.ac.object);
    this.ai = [];
    this.wave++;
    const n = 1 + this.wave;
    const p = g.player.position;
    for (let i = 0; i < n; i++) {
      const ac = new Aircraft(AIRCRAFT.f16, g.models.f16, { tint: 0x8a5a4a, team: 'red' });
      const ang = Math.random() * Math.PI * 2, d = 5000 + Math.random() * 3000;
      const pos = new THREE.Vector3(p.x + Math.sin(ang) * d, 0, p.z + Math.cos(ang) * d);
      pos.y = Math.max(g.ground(pos.x, pos.z).h + 800, 1500 + Math.random() * 1000);
      ac.spawn(pos, ang, 200, false);
      const pilot = new AIPilot(ac, g.ground);
      pilot.skill = Math.min(1, 0.55 + this.wave * 0.08);
      g.scene.add(ac.object);
      this.ai.push({ ac, pilot });
    }
    this.targets = this.ai.map((a) => a.ac);
    g.hud.flash(`Wave ${this.wave}: ${n} bandits`, 3, '#ff8a7a');
  }
  fixedUpdate(dt) {
    const g = this.game;
    for (const a of this.ai) {
      if (!a.ac.alive) continue;
      a.pilot.update(dt, g.player, null);
      a.ac.step(dt, g.ground);
      if (a.ac.fm.crashed) { a.ac.alive = false; g.onKill(a.ac, 'none', 'terrain'); }
    }
  }
  update(dt) {
    const g = this.game;
    for (const a of this.ai) {
      if (a.ac.alive) {
        a.ac.sync(dt);
        // AI gunfire is decided per render frame (weapons run per frame)
        const toP = g.player.position.clone().sub(a.ac.position);
        const dist = toP.length();
        if (a.pilot.state === 'attack' && dist < 900 && a.ac.fm.forward.dot(toP.divideScalar(dist)) > 0.985 && !g.player.fm.crashed) g.weapons.fireGun(a.ac, dt);
      } else if (a.ac.object.visible) {
        // falling wreck
        a.wreckT = (a.wreckT || 0) + dt;
        const fm = a.ac.fm;
        fm.vel.y -= 9.81 * dt; fm.pos.addScaledVector(fm.vel, dt);
        a.ac.object.position.copy(fm.pos);
        a.ac.object.rotateZ(dt * 2);
        if (Math.random() < 0.6) g.particles.emit(fm.pos, new THREE.Vector3(0, 2, 0), 5, 2.5, [0.2, 0.2, 0.2, 0.7], [0.4, 0.4, 0.4], 2);
        if (fm.pos.y < g.ground(fm.pos.x, fm.pos.z).h || a.wreckT > 20) { g.particles.explosion(fm.pos, 1.5); a.ac.object.visible = false; }
      }
    }
    if (this.ai.every((a) => !a.ac.alive) && !this.waveTimer) this.waveTimer = 4;
    if (this.waveTimer) { this.waveTimer -= dt; if (this.waveTimer <= 0) { this.waveTimer = 0; this.nextWave(); } }
  }
  onKill(t) { if (this.targets.includes(t)) { this.kills++; t.ammo.gun = 0; } }
  onRespawn() { this.game.player.ammo.missiles = this.game.player.def.missiles; }
  hud() { return ['Dogfight', `Wave ${this.wave}`, `Bandits left ${this.ai.filter((a) => a.ac.alive).length}`, `Kills ${this.kills}`]; }
  end() { for (const a of this.ai) this.game.scene.remove(a.ac.object); }
}

// Ground vehicle built from boxes (placeholder art).
function makeVehicleGeo() {
  const parts = [new THREE.BoxGeometry(3.4, 1.4, 6.5).translate(0, 0.9, 0), new THREE.BoxGeometry(2.2, 1, 2.6).translate(0, 2.1, 0.3),
    new THREE.CylinderGeometry(0.18, 0.18, 4, 6).rotateX(Math.PI / 2).translate(0, 2.2, -2.6)];
  return mergeGeos(parts);
}
function mergeGeos(geos) {
  const pos = [], nor = [], idx = [];
  let off = 0;
  for (const g of geos) {
    const gi = g.index ? g : g.toNonIndexed();
    pos.push(...gi.attributes.position.array); nor.push(...gi.attributes.normal.array);
    if (gi.index) idx.push(...Array.from(gi.index.array, (i) => i + off));
    off += gi.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

export class Strike extends Mode {
  static id = 'strike'; static title = 'Ground strike (air-to-ground)'; static desc = 'Take off and destroy the enemy armour column in the valley north-west of the base. Bombs (X), missiles and gun.'; static defaultSpawn = 'runway';
  start() {
    const g = this.game;
    this.geo = this.geo || makeVehicleGeo();
    this.matAlive = new THREE.MeshLambertMaterial({ color: 0x6b6a3e });
    this.matDead = new THREE.MeshLambertMaterial({ color: 0x1d1b19 });
    this.time = 0; this.done = false;
    this.targets = [];
    const cx = -6200, cz = -5250;
    for (let i = 0; i < 10; i++) {
      const x = cx + (i % 5) * 70 + Math.sin(i) * 30, z = cz + Math.floor(i / 5) * 120 + i * 18;
      const gh = g.ground(x, z);
      const mesh = new THREE.Mesh(this.geo, this.matAlive);
      mesh.position.set(x, gh.h, z);
      mesh.rotation.y = 0.4 + Math.sin(i * 3) * 0.3;
      g.scene.add(mesh);
      const t = {
        kind: 'ground', team: 'red', radius: 6, alive: true, mesh, hp: 30,
        position: mesh.position.clone().setY(gh.h + 1.5), velocity: new THREE.Vector3(),
        damage(n) { if (!this.alive) return false; this.hp -= n; if (this.hp <= 0) { this.alive = false; return true; } return false; },
      };
      this.targets.push(t);
    }
  }
  onKill(t) {
    if (t.mesh) { t.mesh.material = this.matDead; t.smoke = 15; }
  }
  update(dt) {
    if (!this.done) this.time += dt;
    for (const t of this.targets) {
      if (t.smoke > 0) {
        t.smoke -= dt;
        if (Math.random() < 0.3) this.game.particles.emit(t.position, new THREE.Vector3((Math.random() - 0.5) * 2, 6, 0), 6, 4, [0.15, 0.15, 0.15, 0.6], [0.45, 0.45, 0.45], 1.5);
      }
    }
    if (!this.done && this.targets.every((t) => !t.alive)) {
      this.done = true;
      this.game.hud.flash(`All targets destroyed in ${fmtTime(this.time)}. RTB and land!`, 6, '#ffd34d');
    }
  }
  hud() {
    const left = this.targets.filter((t) => t.alive).length;
    return ['Ground strike', `Targets left ${left}/${this.targets.length}`, `Time ${fmtTime(this.time)}`, left ? 'Target area: ~8 km north-west (heading 310)' : 'Return to base'];
  }
  end() { for (const t of this.targets) this.game.scene.remove(t.mesh); }
}

export const MODES = [FreeFlight, Racing, Dogfight, Strike];
export const PLANNED_MODES = ['Recon (photo targets)', 'Air-to-air refuelling', 'Carrier landing', 'Formation flying'];
export { BASE_ELEV };
