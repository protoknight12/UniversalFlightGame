import * as THREE from 'three';

const _l = new THREE.Vector3(), _iq = new THREE.Quaternion(), _v = new THREE.Vector3();
const _tp = new THREE.Vector3(), _lead = new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;

// Simple bank-and-pull autopilot used by AI aircraft.
export class AIPilot {
  constructor(aircraft, ground) {
    this.ac = aircraft;
    this.ground = ground;
    this.waypoint = new THREE.Vector3();
    this.speed = 220;
    this.skill = 0.7;
    this.state = 'wander';
    this.timer = 0;
  }

  steer(point, dt) {
    const ac = this.ac, fm = ac.fm, ctl = ac.ctl;
    _iq.copy(fm.quat).invert();
    _l.copy(point).sub(fm.pos).applyQuaternion(_iq);
    const len = _l.length() || 1;
    const att = fm.attitude();
    // terrain avoidance first: look ahead along velocity
    _v.copy(fm.vel).multiplyScalar(4).add(fm.pos);
    const ahead = this.ground(_v.x, _v.z).h;
    const floor = Math.max(this.ground(fm.pos.x, fm.pos.z).h, ahead);
    if (fm.pos.y - floor < 300 || _v.y - ahead < 150) {
      ctl.roll = clamp(att.roll * 2.5, -1, 1);
      ctl.pitch = Math.abs(att.roll) < 1.2 ? 1 : 0.2;
      ctl.yaw = 0;
    } else {
      const rollErr = Math.atan2(_l.x, Math.max(_l.y, -_l.z * 0.15 + 1e-3));
      const offAxis = Math.acos(clamp(-_l.z / len, -1, 1));
      const wantRoll = offAxis < 0.08 ? 0 : rollErr;
      ctl.roll = clamp(wantRoll * 2.2 * this.skill + (offAxis < 0.08 ? att.roll * 1.5 : 0), -1, 1);
      ctl.pitch = clamp((_l.y / len) * 5 * Math.max(0, Math.cos(rollErr)), -0.4, 1) * this.skill;
      ctl.yaw = clamp((_l.x / len) * 3, -1, 1);
    }
    const dv = this.speed - fm.speed;
    fm.throttle = clamp(fm.throttle + dv * 0.01 * dt * 10, 0.3, 1);
    fm.gear = false;
  }

  // Dogfight behaviour: wander, then engage or evade the player.
  update(dt, player, fireGun) {
    const ac = this.ac, fm = ac.fm;
    this.timer -= dt;
    const toPlayer = _tp.copy(player.position).sub(fm.pos);
    const dist = toPlayer.length();
    if (this.timer <= 0) {
      this.timer = 4 + Math.random() * 6;
      const r = Math.random();
      this.state = dist < 4000 ? (r < 0.55 ? 'attack' : 'evade') : (r < 0.5 ? 'attack' : 'wander');
      if (this.state !== 'attack') {
        const base = this.state === 'evade' ? fm.pos : player.position;
        this.waypoint.set(base.x + (Math.random() - 0.5) * 6000, 0, base.z + (Math.random() - 0.5) * 6000);
        this.waypoint.y = Math.max(this.ground(this.waypoint.x, this.waypoint.z).h + 600, 1200 + Math.random() * 1500);
      }
    }
    if (this.state === 'attack' && player.alive && !player.fm.crashed) {
      const lead = _lead.copy(player.velocity).multiplyScalar(Math.min(2, dist / 900)).add(player.position);
      this.steer(lead, dt);
      const fwd = fm.forward;
      const dir = toPlayer.divideScalar(dist || 1);
      if (dist < 900 && fwd.dot(dir) > 0.985 && fireGun) fireGun(ac, dt);
    } else this.steer(this.waypoint, dt);
  }
}
