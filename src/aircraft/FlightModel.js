import * as THREE from 'three';

// Arcade-leaning rigid-body flight model.
// Forces (thrust, lift, drag, side force, gravity) are physical enough that
// energy, stalls and turning feel right; rotation is rate-commanded (stick sets a
// target rotation rate) with weathervane stability, which keeps it forgiving.

const G = 9.81;
const _fwd = new THREE.Vector3(), _up = new THREE.Vector3(), _right = new THREE.Vector3();
const _vdir = new THREE.Vector3(), _vl = new THREE.Vector3(), _f = new THREE.Vector3();
const _lift = new THREE.Vector3(), _tmp = new THREE.Vector3(), _acc = new THREE.Vector3();
const _iq = new THREE.Quaternion(), _dq = new THREE.Quaternion(), _e = new THREE.Euler();

export class FlightModel {
  constructor(def) {
    this.def = def;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.w = new THREE.Vector3(); // body angular velocity (rad/s)
    this.throttle = 0;
    this.gear = true;
    this.brake = false;
    this.onGround = false;
    this.crashed = false;
    this.crashReason = '';
    this.aoa = 0; this.beta = 0; this.speed = 0; this.gLoad = 1; this.agl = 0;
    this.stalled = false;
  }

  reset(pos, heading, speed = 0, onGround = false) {
    this.pos.copy(pos);
    this.quat.setFromEuler(new THREE.Euler(0, heading, 0, 'YXZ'));
    this.vel.set(0, 0, -speed).applyQuaternion(this.quat);
    this.w.set(0, 0, 0);
    this.crashed = false;
    this.onGround = onGround;
    this.gear = onGround;
    this.throttle = onGround ? 0 : 0.75;
    if (onGround) this.pos.y += this.def.gearHeight;
  }

  get forward() { return _fwd.set(0, 0, -1).applyQuaternion(this.quat).clone(); }

  attitude() { // {heading, pitch, roll} radians
    _e.setFromQuaternion(this.quat, 'YXZ');
    return { heading: _e.y, pitch: _e.x, roll: _e.z };
  }

  thrustNow(rho) {
    const d = this.def, t = this.throttle;
    const base = t <= 0.9 ? (t / 0.9) * d.thrust : d.thrust + ((t - 0.9) / 0.1) * (d.abThrust - d.thrust);
    return base * Math.pow(rho / 1.225, 0.7);
  }

  // ctl: {pitch, roll, yaw} in [-1,1]; ground(x,z) -> {h, water}
  step(dt, ctl, ground) {
    if (this.crashed) return;
    const d = this.def;
    const q = this.quat;
    _fwd.set(0, 0, -1).applyQuaternion(q);
    _up.set(0, 1, 0).applyQuaternion(q);
    _right.set(1, 0, 0).applyQuaternion(q);

    const speed = this.vel.length();
    this.speed = speed;
    _iq.copy(q).invert();
    _vl.copy(this.vel).applyQuaternion(_iq);
    const aoa = speed > 2 ? Math.atan2(-_vl.y, -_vl.z) : 0;
    const beta = speed > 2 ? Math.atan2(_vl.x, -_vl.z) : 0;
    this.aoa = aoa; this.beta = beta;

    const rho = 1.225 * Math.exp(-Math.max(0, this.pos.y) / 8500);
    const qd = 0.5 * rho * speed * speed;
    const S = d.wingArea;

    // lift coefficient with a soft stall
    const a = Math.abs(aoa);
    let cl;
    if (a < d.stallAoA) cl = Math.min(d.clMax, d.cl0 + d.clAlpha * a);
    else cl = Math.min(d.clMax, d.clAlpha * d.stallAoA) * Math.max(0.3, 1 - (a - d.stallAoA) * 1.8);
    if (a > 1.4) cl *= Math.max(0, (1.75 - a) / 0.35);
    cl *= Math.sign(aoa) || 1;
    this.stalled = a > d.stallAoA && speed > 5;

    _f.set(0, -G * d.mass, 0);
    if (speed > 0.5) {
      _vdir.copy(this.vel).divideScalar(speed);
      _lift.crossVectors(_right, _vdir).normalize().multiplyScalar(qd * S * cl);
      _f.add(_lift);
      _f.addScaledVector(_right, -beta * qd * S * 0.45);
      const cd = d.cd0 + d.induced * cl * cl + (this.gear ? d.gearDrag : 0) + (this.brake ? d.brakeDrag : 0)
        + 0.4 * Math.sin(beta) ** 2;
      _f.addScaledVector(_vdir, -qd * S * cd);
    }
    _f.addScaledVector(_fwd, this.thrustNow(rho));

    _acc.copy(_f).divideScalar(d.mass);
    this.vel.addScaledVector(_acc, dt);
    this.pos.addScaledVector(this.vel, dt);
    // G felt by the pilot (along body up)
    const gNow = (_acc.y + G) * _up.y / G + (_acc.x * _up.x + _acc.z * _up.z) / G;
    this.gLoad += (gNow - this.gLoad) * Math.min(1, dt * 8);

    // ---- rotation: target body rates from stick + stability ----
    const auth = THREE.MathUtils.clamp(qd / (0.5 * 1.225 * d.authoritySpeed ** 2), 0.06, 1);
    const gLimitRate = speed > 1 ? (d.maxG * G) / speed : d.rates.pitch;
    const stab = Math.sqrt(auth);
    // auto-trim: the nose settles at the angle of attack that holds ~1 g, so hands-off flight is stable
    const needCl = (d.mass * G * Math.max(0, _up.y)) / (qd * S + 1);
    const trim = THREE.MathUtils.clamp((needCl - d.cl0) / d.clAlpha, -0.02, d.stallAoA * 0.6);
    const tx = ctl.pitch * Math.min(d.rates.pitch, gLimitRate) * auth - d.stability.pitch * (aoa - trim) * stab;
    const ty = -ctl.yaw * d.rates.yaw * auth - d.stability.yaw * beta * stab;
    const tz = -ctl.roll * d.rates.roll * auth;
    const k = Math.min(1, d.response * dt);
    this.w.x += (tx - this.w.x) * k;
    this.w.y += (ty - this.w.y) * k;
    this.w.z += (tz - this.w.z) * k;

    // ---- ground contact ----
    const g = ground(this.pos.x, this.pos.z);
    const contactH = this.gear ? d.gearHeight : d.bellyHeight;
    this.agl = this.pos.y - contactH - g.h;
    this.onGround = false;
    if (this.agl <= 0.02) {
      const att = this.attitude();
      const vs = this.vel.y;
      if (g.water) return this.crash('Ditched in the water');
      if (!this.gear && (speed > 25 || vs < -3)) return this.crash('Belly landing');
      if (vs < -8) return this.crash('Hit the ground too hard');
      if (Math.abs(att.roll) > 0.55 || att.pitch < -0.3 || att.pitch > 0.5) return this.crash('Crashed on landing');
      this.onGround = true;
      this.pos.y = g.h + contactH;
      if (this.vel.y < 0) this.vel.y = 0;
      // wheels: kill sideways slip, rolling resistance and brakes
      _tmp.set(_fwd.x, 0, _fwd.z).normalize();
      const along = this.vel.dot(_tmp);
      const latX = this.vel.x - _tmp.x * along, latZ = this.vel.z - _tmp.z * along;
      const kl = Math.min(1, 10 * dt);
      this.vel.x -= latX * kl; this.vel.z -= latZ * kl;
      const decel = (0.25 + (this.brake ? 7 : 0)) * dt;
      const newAlong = Math.abs(along) <= decel ? 0 : along - Math.sign(along) * decel;
      this.vel.x += _tmp.x * (newAlong - along); this.vel.z += _tmp.z * (newAlong - along);
      // attitude: wings level, nose wheel holds the nose up until rotation speed
      this.w.z = -att.roll * 5;
      if (att.pitch < 0) this.w.x = Math.max(this.w.x, -att.pitch * 5);
      else if (speed < d.rotateSpeed * 0.85) this.w.x = Math.min(this.w.x, -att.pitch * 2);
      this.w.y = -ctl.yaw * 0.7 * Math.min(1, speed / 6) * (speed < 50 ? 1 : 0.4);
    }

    if (this.onGround) this.gLoad = 1;
    _dq.setFromEuler(_e.set(this.w.x * dt, this.w.y * dt, this.w.z * dt, 'YXZ'));
    q.multiply(_dq).normalize();
  }

  crash(reason) {
    this.crashed = true;
    this.crashReason = reason;
    this.vel.set(0, 0, 0);
    this.w.set(0, 0, 0);
  }
}
