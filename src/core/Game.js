import * as THREE from 'three';
import { Environment } from '../world/Environment.js';
import { Terrain } from '../world/Terrain.js';
import { Airbase } from '../world/Airbase.js';
import { Particles } from '../weapons/Particles.js';
import { Weapons } from '../weapons/Weapons.js';
import { Audio } from '../audio/Audio.js';
import { Input } from '../input/Input.js';
import { HUD } from '../ui/HUD.js';
import { CameraRig } from '../camera/CameraRig.js';
import { Aircraft } from '../aircraft/Aircraft.js';
import { AIRCRAFT, MODELS } from '../aircraft/defs.js';
import { loadModel } from './Assets.js';

const PHYS_DT = 1 / 120;
const QUALITY = {
  low: { levels: 7, maxDpr: 1.0, minDpr: 0.5 },
  medium: { levels: 8, maxDpr: 1.25, minDpr: 0.6 },
  high: { levels: 9, maxDpr: 2.0, minDpr: 0.75 },
};

export class Game {
  constructor() {
    const canvas = document.getElementById('gl');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 60000);
    this.env = new Environment(this.scene);
    this.terrain = new Terrain(this.scene, this.env);
    this.airbase = new Airbase(this.scene);
    this.particles = new Particles(this.scene);
    this.audio = new Audio();
    this.input = new Input(canvas);
    this.hud = new HUD(document.getElementById('hud'));
    this.rig = new CameraRig(this.camera);
    this._g = { h: 0, water: false };
    this.ground = (x, z) => {
      const h = this.terrain.heightAt(x, z);
      this._g.water = h < 0; this._g.h = Math.max(h, 0);
      return this._g;
    };
    this.paused = true;
    this.acc = 0;
    this.fps = 60; this.frameMs = 16;
    this.dpr = 1; this.dprTimer = 0;
    this.respawnTimer = 0;
    this.lock = { target: null, progress: 0 };
    this.selected = null;
    this.setQuality('medium');
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  async init() {
    const [f16, missile, tank] = await Promise.all([loadModel(AIRCRAFT.f16.model), loadModel(MODELS.missile), loadModel(MODELS.tank)]);
    this.models = { f16, missile, tank };
    this.weapons = new Weapons(this.scene, this.particles, this.models, this.ground, this.audio);
    this.weapons.onKill = (t, team, weapon) => this.onKill(t, team, weapon);
    this.player = new Aircraft(AIRCRAFT.f16, f16, { team: 'blue' });
    this.player.isPlayer = true;
    this.scene.add(this.player.object);
    this.renderer.compile(this.scene, this.camera);
  }

  setQuality(q) {
    this.quality = QUALITY[q] ? q : 'medium';
    const Q = QUALITY[this.quality];
    this.terrain.setLevelCount(Q.levels);
    this.env.setQuality(this.quality);
    this.dpr = Math.min(Q.maxDpr, devicePixelRatio || 1);
    this.renderer.setPixelRatio(this.dpr);
    this.resize();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.particles.setViewport(innerHeight * this.dpr, this.camera.fov);
  }

  startMode(ModeClass, spawnWhere) {
    if (this.mode) this.mode.end();
    this.weapons.clear();
    this.mode = new ModeClass(this);
    this.spawnWhere = spawnWhere;
    this.mode.start();
    this.respawn();
    this.paused = false;
    this.last = performance.now();
  }

  respawn() {
    const s = this.mode.spawn(this.spawnWhere);
    this.player.spawn(s.position, s.heading, s.speed, s.onGround);
    this.player.model.visible = true;
    this.respawnTimer = 0;
    this.lock.target = null; this.lock.progress = 0; this.selected = null;
    this.rig.first = true;
    this.mode.onRespawn?.();
  }

  onKill(t, team, weapon) {
    if (t === this.player) {
      if (!this.player.fm.crashed) { this.player.fm.crash('Shot down'); }
      return;
    }
    if (t.fm) this.particles.explosion(t.position, 1.4);
    if (team === 'blue') this.hud.flash(t.kind === 'ground' ? 'Target destroyed' : 'Splash one!', 2, '#ffd34d');
    this.mode.onKill?.(t, weapon);
    if (this.selected === t) this.selected = null;
  }

  // ---- per-frame player logic ----
  handleInput(dt, c) {
    const p = this.player, fm = p.fm;
    if (c.pressed.has('pause')) { this.openMenu?.(); return; }
    if (c.pressed.has('camera')) this.rig.next();
    if (c.pressed.has('respawn')) { this.weapons.clear(); this.respawn(); return; }
    if (fm.crashed) return;
    p.ctl.pitch = c.pitch; p.ctl.roll = c.roll; p.ctl.yaw = c.yaw;
    fm.throttle = THREE.MathUtils.clamp(fm.throttle + c.throttle * 0.55 * dt, 0, 1);
    fm.brake = c.brake;
    if (c.pressed.has('gear')) {
      if (fm.onGround) this.hud.flash('Gear locked on the ground', 1.5);
      else { fm.gear = !fm.gear; this.hud.flash(fm.gear ? 'Gear down' : 'Gear up', 1.2); }
    }
    if (c.gun) this.weapons.fireGun(p, dt); else this.weapons.stopGun(p);
    if (c.pressed.has('target')) this.cycleTarget();
    if (c.pressed.has('missile')) {
      const t = this.lock.progress >= 1 ? this.lock.target : null;
      if (!this.weapons.fireMissile(p, t)) this.hud.flash('No missiles', 1.2);
      else if (!t) this.hud.flash('Missile fired (no lock)', 1.2);
    }
    if (c.pressed.has('bomb') && !this.weapons.dropBomb(p)) this.hud.flash('No bombs', 1.2);
  }

  liveTargets() { return (this.mode?.targets || []).filter((t) => t.alive && t.damage); }

  cycleTarget() {
    const list = this.liveTargets().sort((a, b) => a.position.distanceToSquared(this.player.position) - b.position.distanceToSquared(this.player.position));
    if (!list.length) { this.selected = null; return; }
    const i = list.indexOf(this.selected);
    this.selected = list[(i + 1) % list.length];
    this.lock.progress = 0;
  }

  updateLock(dt) {
    const p = this.player;
    if (this.selected && !this.selected.alive) this.selected = null;
    if (!this.selected) {
      // auto-pick the target closest to the nose
      let best = null, bestDot = 0.9;
      const fwd = p.fm.forward;
      for (const t of this.liveTargets()) {
        const d = t.position.clone().sub(p.position);
        const dist = d.length();
        if (dist > 12000) continue;
        const dot = fwd.dot(d.divideScalar(dist));
        if (dot > bestDot) { bestDot = dot; best = t; }
      }
      this.selected = best;
    }
    const t = this.selected;
    let state = 0;
    if (t && p.ammo.missiles > 0 && !p.fm.crashed) {
      const d = t.position.clone().sub(p.position);
      const dist = d.length();
      const inCone = p.fm.forward.dot(d.divideScalar(dist)) > Math.cos(0.38) && dist < 8000 && dist > 150;
      if (this.lock.target !== t) { this.lock.target = t; this.lock.progress = 0; }
      this.lock.progress = inCone ? Math.min(1, this.lock.progress + dt / 1.2) : Math.max(0, this.lock.progress - dt * 2);
      state = this.lock.progress >= 1 ? 2 : this.lock.progress > 0 ? 1 : 0;
    } else { this.lock.target = null; this.lock.progress = 0; }
    this.audio.lockTone(state);
  }

  frame(now) {
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    this.frameMs += (dt * 1000 - this.frameMs) * 0.05;
    this.fps = 1000 / Math.max(1, this.frameMs);

    if (!this.paused) {
      const c = this.input.poll(dt);
      this.handleInput(dt, c);
      // fixed-step physics
      this.acc += dt;
      while (this.acc >= PHYS_DT) {
        this.player.step(PHYS_DT, this.ground);
        this.mode.fixedUpdate?.(PHYS_DT);
        this.acc -= PHYS_DT;
      }
      const fm = this.player.fm;
      if (fm.crashed && this.respawnTimer === 0) {
        this.respawnTimer = 4;
        this.particles.explosion(fm.pos, 2);
        this.audio.boom();
        this.weapons.stopGun(this.player);
        this.player.model.visible = false;
      }
      if (this.respawnTimer > 0) { this.respawnTimer -= dt; if (this.respawnTimer <= 0) { this.respawnTimer = 0; this.respawn(); } }
      this.player.sync(dt);
      if (fm.crashed) this.player.flame.visible = this.player.flameCore.visible = false;
      this.weapons.targets = [this.player, ...this.liveTargets()];
      this.weapons.update(dt);
      this.mode.update(dt);
      this.updateLock(dt);
      this.particles.update(dt);
      // dust / vapour
      if (fm.onGround && fm.speed > 20 && Math.random() < 0.3) this.particles.emit(fm.pos.clone().setY(fm.pos.y - 2), new THREE.Vector3(0, 1, 0), 2.5, 1, [0.6, 0.55, 0.5, 0.25], [0.7, 0.7, 0.7], 2);
      if (!fm.crashed && fm.gLoad > 6 && fm.speed > 120) {
        for (const s of [-1, 1]) this.particles.emit(this.player.worldPoint([s * 4.9, 0, 2.6]), fm.vel.clone().multiplyScalar(0.3), 1.2, 0.5, [1, 1, 1, 0.35], [1, 1, 1], 1);
      }
      this.rig.update(dt, this.player, this.input.mouse);
      this.audio.engine(fm.crashed ? 0 : fm.throttle, fm.speed, this.rig.mode === 'cockpit');
      this.input.endFrame();
    }

    // keep the camera above ground
    const cam = this.camera;
    const gh = this.ground(cam.position.x, cam.position.z).h + 1.5;
    if (cam.position.y < gh) cam.position.y = gh;
    this.terrain.update(cam.position);
    this.env.update(dt, cam.position);
    this.particles.setViewport(innerHeight * this.dpr, cam.fov);
    this.renderer.render(this.scene, cam);
    if (!this.paused) {
      this.hud.draw(dt, {
        camera: cam, player: this.player, mode: this.mode, fps: this.fps, targets: this.mode.targets,
        selected: this.selected, lock: this.lock, cameraName: this.rig.modeName,
      });
    } else this.hud.draw(dt, null);
    this.adaptResolution(dt);
  }

  // Dynamic resolution: drop render scale when frames are slow, raise it when there is headroom.
  adaptResolution(dt) {
    if (this.paused) return;
    this.dprTimer += dt;
    if (this.dprTimer < 1.5) return;
    this.dprTimer = 0;
    const Q = QUALITY[this.quality];
    const maxDpr = Math.min(Q.maxDpr, devicePixelRatio || 1);
    let d = this.dpr;
    if (this.frameMs > 21) d = Math.max(Q.minDpr, d - 0.1);
    else if (this.frameMs < 14) d = Math.min(maxDpr, d + 0.05);
    if (Math.abs(d - this.dpr) > 0.01) { this.dpr = d; this.renderer.setPixelRatio(d); this.resize(); }
  }

  run() {
    const loop = (t) => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}
