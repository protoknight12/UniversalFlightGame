// Keyboard + gamepad + mouse. Produces a normalised control frame each tick.
// Key bindings live in one table so a rebinding UI can be added later.

export const BINDINGS = {
  pitchDown: ['KeyW', 'ArrowUp'],
  pitchUp: ['KeyS', 'ArrowDown'],
  rollLeft: ['KeyA', 'ArrowLeft'],
  rollRight: ['KeyD', 'ArrowRight'],
  yawLeft: ['KeyQ'],
  yawRight: ['KeyE'],
  throttleUp: ['KeyR', 'ShiftLeft'],
  throttleDown: ['KeyF'],
  gun: ['Space'],
  missile: ['KeyV'],
  bomb: ['KeyX'],
  target: ['KeyT'],
  gear: ['KeyG'],
  brake: ['KeyB'],
  camera: ['KeyC'],
  respawn: ['KeyK'],
  pause: ['Escape'],
};

const PRESS_ACTIONS = ['missile', 'bomb', 'target', 'gear', 'camera', 'respawn', 'pause'];

export class Input {
  constructor(canvas) {
    this.down = new Set();
    this.pressed = new Set();
    this.invertPitch = false;
    this.axes = { pitch: 0, roll: 0, yaw: 0 };
    this.mouse = { dx: 0, dy: 0, dragging: false, wheel: 0 };
    this.keyToAction = new Map();
    for (const [act, keys] of Object.entries(BINDINGS)) for (const k of keys) this.keyToAction.set(k, act);
    this.padPrev = [];

    addEventListener('keydown', (e) => {
      const act = this.keyToAction.get(e.code);
      if (act) {
        e.preventDefault();
        if (!e.repeat && PRESS_ACTIONS.includes(act)) this.pressed.add(act);
        this.down.add(act);
      }
    });
    addEventListener('keyup', (e) => { const act = this.keyToAction.get(e.code); if (act) this.down.delete(act); });
    addEventListener('blur', () => this.down.clear());
    canvas.addEventListener('pointerdown', (e) => { this.mouse.dragging = true; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointerup', () => { this.mouse.dragging = false; });
    canvas.addEventListener('pointermove', (e) => { if (this.mouse.dragging) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    canvas.addEventListener('wheel', (e) => { this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
  }

  // Keyboard axes ramp in/out so taps give small corrections.
  ramp(cur, target, dt) {
    const rate = target === 0 ? 6 : (Math.sign(target) !== Math.sign(cur) && cur !== 0 ? 8 : 3.5);
    const d = target - cur, step = rate * dt;
    return Math.abs(d) <= step ? target : cur + Math.sign(d) * step;
  }

  poll(dt) {
    const a = this.axes, D = this.down;
    const kp = (D.has('pitchUp') ? 1 : 0) - (D.has('pitchDown') ? 1 : 0);
    const kr = (D.has('rollRight') ? 1 : 0) - (D.has('rollLeft') ? 1 : 0);
    const ky = (D.has('yawRight') ? 1 : 0) - (D.has('yawLeft') ? 1 : 0);
    a.pitch = this.ramp(a.pitch, kp * (this.invertPitch ? -1 : 1), dt);
    a.roll = this.ramp(a.roll, kr, dt);
    a.yaw = this.ramp(a.yaw, ky, dt);
    const out = {
      pitch: a.pitch, roll: a.roll, yaw: a.yaw,
      throttle: (D.has('throttleUp') ? 1 : 0) - (D.has('throttleDown') ? 1 : 0),
      gun: D.has('gun'), brake: D.has('brake'),
      pressed: this.pressed,
    };

    // gamepad (standard mapping)
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || p.mapping !== 'standard') continue;
      const dz = (v) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
      const lx = dz(p.axes[0]), ly = dz(p.axes[1]);
      if (lx || ly) { out.roll = lx; out.pitch = ly * (this.invertPitch ? -1 : 1); }
      const b = (i) => p.buttons[i] && p.buttons[i].pressed;
      const edge = (i) => b(i) && !this.padPrev[i];
      const rt = p.buttons[7]?.value || 0, lt = p.buttons[6]?.value || 0;
      if (rt > 0.1 || lt > 0.1) out.throttle = rt - lt;
      if (b(4) || b(5)) out.yaw = (b(5) ? 1 : 0) - (b(4) ? 1 : 0);
      if (b(2)) out.gun = true;
      if (b(12)) out.brake = true;
      if (edge(0)) this.pressed.add('missile');
      if (edge(1)) this.pressed.add('bomb');
      if (edge(3)) this.pressed.add('camera');
      if (edge(13)) this.pressed.add('gear');
      if (edge(14) || edge(15)) this.pressed.add('target');
      if (edge(9)) this.pressed.add('pause');
      if (edge(8)) this.pressed.add('respawn');
      this.mouse.dx += dz(p.axes[2]) * 12; this.mouse.dy += dz(p.axes[3]) * 12;
      this.padPrev = p.buttons.map((x) => x.pressed);
      break;
    }
    return out;
  }

  endFrame() { this.pressed.clear(); this.mouse.dx = this.mouse.dy = 0; this.mouse.wheel = 0; }
}
