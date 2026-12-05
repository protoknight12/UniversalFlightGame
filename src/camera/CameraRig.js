import * as THREE from 'three';

const MODES = ['chase', 'cockpit', 'orbit', 'flyby'];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'chase';
    this.lookYaw = 0; this.lookPitch = 0;
    this.orbitYaw = 0.6; this.orbitPitch = 0.25; this.orbitDist = 30;
    this.flybyPos = new THREE.Vector3();
    this.smoothUp = new THREE.Vector3(0, 1, 0);
    this.pos = new THREE.Vector3();
    this.first = true;
  }

  get modeName() { return { chase: 'Chase', cockpit: 'Cockpit', orbit: 'Orbit', flyby: 'Fly-by' }[this.mode]; }

  next() {
    this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
    this.first = true;
    this.lookYaw = this.lookPitch = 0;
  }

  update(dt, target, mouse) {
    const cam = this.camera, fm = target.fm, def = target.def;
    target.model.visible = true;
    if (mouse.dragging || mouse.dx || mouse.dy) {
      this.lookYaw -= mouse.dx * 0.005; this.lookPitch -= mouse.dy * 0.005;
      this.lookPitch = THREE.MathUtils.clamp(this.lookPitch, -1.2, 1.2);
    } else if (this.mode !== 'orbit') {
      const k = Math.min(1, dt * 2.5); this.lookYaw -= this.lookYaw * k; this.lookPitch -= this.lookPitch * k;
    }

    if (this.mode === 'chase') {
      const back = _v.set(0, 0, 1).applyQuaternion(fm.quat);
      // use velocity direction a bit so the camera swings into turns
      if (fm.speed > 20) back.lerp(_v2.copy(fm.vel).normalize().negate(), 0.35).normalize();
      _q.setFromAxisAngle(_up.set(0, 1, 0), this.lookYaw);
      back.applyQuaternion(_q);
      const want = _v2.copy(fm.pos).addScaledVector(back, def.chase.distance);
      _up.set(0, 1, 0).applyQuaternion(fm.quat);
      want.addScaledVector(_up, def.chase.height + this.lookPitch * -20);
      if (this.first) this.pos.copy(want);
      this.pos.lerp(want, 1 - Math.exp(-dt * 10));
      cam.position.copy(this.pos);
      this.smoothUp.lerp(_up, 1 - Math.exp(-dt * 3)).normalize();
      cam.up.copy(this.smoothUp).lerp(_v.set(0, 1, 0), 0.5).normalize();
      cam.lookAt(_v.set(0, 0, -30).applyQuaternion(fm.quat).add(fm.pos));
      cam.fov = 62 + Math.min(10, Math.max(0, fm.speed - 150) * 0.03);
    } else if (this.mode === 'cockpit') {
      target.model.visible = false; // HUD-only cockpit for now (no interior model yet)
      target.worldPoint(def.cockpit, cam.position);
      cam.quaternion.copy(fm.quat);
      cam.rotateY(this.lookYaw); cam.rotateX(this.lookPitch);
      cam.fov = 75;
    } else if (this.mode === 'orbit') {
      this.orbitYaw = this.lookYaw; this.orbitPitch = THREE.MathUtils.clamp(0.25 + this.lookPitch, -1.4, 1.4);
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist * (1 + mouse.wheel * 0.1), 12, 300);
      cam.position.set(
        Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch),
        Math.sin(this.orbitPitch),
        Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch),
      ).multiplyScalar(this.orbitDist).add(fm.pos);
      cam.up.set(0, 1, 0);
      cam.lookAt(fm.pos);
      cam.fov = 60;
    } else {
      // fly-by: park a camera ahead of the plane, re-park when it has passed
      if (this.first || this.flybyPos.distanceTo(fm.pos) > 900) {
        const ahead = _v.copy(fm.vel).setLength(Math.max(300, fm.speed * 3));
        if (fm.speed < 5) ahead.set(0, 0, -150).applyQuaternion(fm.quat);
        this.flybyPos.copy(fm.pos).add(ahead).add(_v2.set(40, 12, 0).applyQuaternion(fm.quat));
      }
      cam.position.copy(this.flybyPos);
      cam.up.set(0, 1, 0);
      cam.lookAt(fm.pos);
      cam.fov = THREE.MathUtils.clamp(2400 / this.flybyPos.distanceTo(fm.pos), 8, 60);
    }
    this.first = false;
    cam.updateProjectionMatrix();
  }
}
