import * as THREE from 'three';

const GREEN = '#5dff95';
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _c = new THREE.Vector3();
const MS_TO_KT = 1.94384, M_TO_FT = 3.28084;

export class HUD {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.messages = [];
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    this.dpr = dpr;
    this.cv.width = innerWidth * dpr; this.cv.height = innerHeight * dpr;
    this.w = innerWidth; this.h = innerHeight;
  }

  flash(text, secs = 2.5, color = GREEN) { this.messages.push({ text, t: secs, color }); }

  project(camera, p, out) {
    _v.copy(p).project(camera);
    out.x = (_v.x * 0.5 + 0.5) * this.w; out.y = (-_v.y * 0.5 + 0.5) * this.h; out.front = _v.z < 1;
    return out;
  }

  draw(dt, s) {
    const { ctx, w, h } = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!s) return;
    const { camera, player, mode, fps } = s;
    const fm = player.fm;
    ctx.font = '14px ui-monospace, Menlo, Consolas, monospace';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = ctx.fillStyle = GREEN;
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 3;

    if (!fm.crashed) {
      const att = fm.attitude();
      const camPos = camera.position;
      const P = { x: 0, y: 0, front: false }, P2 = { x: 0, y: 0, front: false };
      // ---- conformal pitch ladder ----
      const hd = att.heading;
      _r.set(Math.cos(hd), 0, -Math.sin(hd));
      ctx.save();
      ctx.beginPath(); ctx.rect(w * 0.25, h * 0.12, w * 0.5, h * 0.72); ctx.clip();
      for (let p = -85; p <= 85; p += 5) {
        const pr = (p * Math.PI) / 180;
        _d.set(-Math.sin(hd) * Math.cos(pr), Math.sin(pr), -Math.cos(hd) * Math.cos(pr));
        const half = p === 0 ? 240 : 110, gap = p === 0 ? 0 : 35;
        const c = _c.copy(camPos).addScaledVector(_d, 1000);
        const ends = [];
        for (const sgn of [-1, 1]) {
          const a = this.project(camera, c.clone().addScaledVector(_r, sgn * gap), { x: 0, y: 0, front: false });
          const b = this.project(camera, c.clone().addScaledVector(_r, sgn * half), { x: 0, y: 0, front: false });
          if (!a.front || !b.front) { ends.length = 0; break; }
          ends.push(a, b);
        }
        if (!ends.length) continue;
        ctx.setLineDash(p < 0 ? [6, 5] : []);
        ctx.beginPath();
        if (p === 0) { ctx.moveTo(ends[1].x, ends[1].y); ctx.lineTo(ends[3].x, ends[3].y); }
        else {
          for (const [a, b] of [[ends[0], ends[1]], [ends[2], ends[3]]]) {
            ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
            const nx = (b.x - a.x), ny = (b.y - a.y), L = Math.hypot(nx, ny) || 1;
            const tick = p > 0 ? 8 : -8; // tick points towards horizon
            ctx.lineTo(b.x - (ny / L) * tick, b.y + (nx / L) * tick);
          }
          ctx.fillText(String(Math.abs(p)), ends[3].x + 6, ends[3].y + 5);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();

      // waterline (boresight) and flight path marker
      this.project(camera, _v.copy(camPos).addScaledVector(fm.forward, 1000), P);
      if (P.front) {
        ctx.beginPath();
        ctx.moveTo(P.x - 22, P.y); ctx.lineTo(P.x - 10, P.y); ctx.lineTo(P.x - 5, P.y + 6); ctx.lineTo(P.x, P.y);
        ctx.lineTo(P.x + 5, P.y + 6); ctx.lineTo(P.x + 10, P.y); ctx.lineTo(P.x + 22, P.y); ctx.stroke();
      }
      if (fm.speed > 15) {
        this.project(camera, _v.copy(camPos).addScaledVector(_d.copy(fm.vel).normalize(), 1000), P2);
        if (P2.front) {
          ctx.beginPath(); ctx.arc(P2.x, P2.y, 7, 0, Math.PI * 2);
          ctx.moveTo(P2.x - 7, P2.y); ctx.lineTo(P2.x - 18, P2.y); ctx.moveTo(P2.x + 7, P2.y); ctx.lineTo(P2.x + 18, P2.y);
          ctx.moveTo(P2.x, P2.y - 7); ctx.lineTo(P2.x, P2.y - 14); ctx.stroke();
        }
      }

      // ---- speed / altitude / heading ----
      const kt = fm.speed * MS_TO_KT, ft = fm.pos.y * M_TO_FT;
      this.tape(w * 0.18, h * 0.5, kt, 10, 50, 'left');
      this.tape(w * 0.82, h * 0.5, ft, 100, 500, 'right');
      ctx.textAlign = 'center';
      ctx.fillText('KT', w * 0.18, h * 0.5 - 130);
      ctx.fillText('FT', w * 0.82, h * 0.5 - 130);
      const rad = fm.agl * M_TO_FT;
      if (rad < 5000) ctx.fillText(`R ${Math.max(0, rad).toFixed(0)}`, w * 0.82, h * 0.5 + 140);
      ctx.fillText(`VS ${(fm.vel.y * M_TO_FT * 60).toFixed(0)}`, w * 0.82, h * 0.5 + 158);
      const hdgDeg = ((-hd * 180) / Math.PI + 360) % 360;
      this.headingTape(w / 2, 42, hdgDeg);

      // ---- left info block ----
      ctx.textAlign = 'left';
      const mach = fm.speed / (340.3 - 0.004 * Math.max(0, fm.pos.y));
      const lines = [
        `M ${mach.toFixed(2)}   G ${fm.gLoad.toFixed(1)}`,
        `AOA ${((fm.aoa * 180) / Math.PI).toFixed(1)}`,
        `THR ${(fm.throttle * 100).toFixed(0)}%${fm.throttle > 0.9 ? ' AB' : ''}`,
        `${fm.gear ? 'GEAR DN' : 'GEAR UP'}${fm.brake ? '  BRK' : ''}`,
        `GUN ${player.ammo.gun}  MSL ${player.ammo.missiles}  BMB ${player.ammo.bombs}`,
      ];
      lines.forEach((l, i) => ctx.fillText(l, w * 0.12, h * 0.72 + i * 18));

      // ---- targets ----
      for (const t of s.targets) {
        if (!t.alive) continue;
        this.project(camera, t.position, P);
        const sel = t === s.selected;
        if (!P.front || P.x < 0 || P.x > w || P.y < 0 || P.y > h) {
          if (sel) this.edgeArrow(t, camera);
          continue;
        }
        const dist = t.position.distanceTo(fm.pos);
        ctx.strokeStyle = t.team === 'red' ? (sel ? '#ff6a5a' : 'rgba(255,120,100,0.8)') : GREEN;
        const sz = sel ? 16 : 10;
        if (t.kind === 'checkpoint') ctx.strokeStyle = '#ffd34d';
        ctx.strokeRect(P.x - sz, P.y - sz, sz * 2, sz * 2);
        if (sel) {
          ctx.fillStyle = ctx.strokeStyle;
          ctx.textAlign = 'center';
          ctx.fillText(dist > 1000 ? `${(dist / 1000).toFixed(1)}km` : `${dist.toFixed(0)}m`, P.x, P.y + sz + 16);
          if (s.lock && s.lock.target === t) {
            const k = s.lock.progress;
            const r = 40 - 22 * Math.min(1, k);
            ctx.beginPath(); ctx.moveTo(P.x, P.y - r); ctx.lineTo(P.x + r, P.y); ctx.lineTo(P.x, P.y + r); ctx.lineTo(P.x - r, P.y); ctx.closePath(); ctx.stroke();
            if (k >= 1) ctx.fillText('LOCK', P.x, P.y - r - 8);
          }
        }
        ctx.strokeStyle = ctx.fillStyle = GREEN;
      }

      // warnings
      ctx.textAlign = 'center';
      const tti = fm.vel.y < -5 ? fm.agl / -fm.vel.y : 99;
      if (!fm.onGround && (tti < 6 || (fm.agl < 60 && !fm.gear))) this.warn('PULL UP', h * 0.36);
      else if (fm.stalled && !fm.onGround) this.warn('STALL', h * 0.36);
    } else {
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.fillStyle = '#ff6b5b';
      ctx.fillText(fm.crashReason || 'Crashed', w / 2, h * 0.42);
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('Respawning… (K to respawn now)', w / 2, h * 0.42 + 32);
      ctx.fillStyle = GREEN;
    }

    // mode panel
    ctx.font = '15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    const ml = mode ? mode.hud() : [];
    ml.forEach((l, i) => ctx.fillText(l, 16, 28 + i * 20));
    ctx.textAlign = 'right';
    ctx.font = '12px ui-monospace, monospace';
    ctx.fillText(`${fps.toFixed(0)} fps  ${s.cameraName}`, w - 12, h - 12);

    // transient messages
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px system-ui, sans-serif';
    this.messages = this.messages.filter((m) => (m.t -= dt) > 0);
    this.messages.slice(-3).forEach((m, i) => { ctx.fillStyle = m.color; ctx.globalAlpha = Math.min(1, m.t); ctx.fillText(m.text, w / 2, h * 0.24 + i * 26); });
    ctx.globalAlpha = 1;
  }

  warn(text, y) {
    const { ctx } = this;
    if (Math.floor(performance.now() / 300) % 2) return;
    ctx.save(); ctx.font = 'bold 26px system-ui, sans-serif'; ctx.fillStyle = '#ff5544'; ctx.fillText(text, this.w / 2, y); ctx.restore();
  }

  tape(x, y, value, minor, major, side) {
    const { ctx } = this;
    const pxPer = 2.2 / minor * 10; // px per unit
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 60, y - 110, 120, 220); ctx.clip();
    ctx.textAlign = side === 'left' ? 'right' : 'left';
    const start = Math.floor((value - 110 / pxPer) / minor) * minor;
    for (let v = start; v < value + 110 / pxPer; v += minor) {
      const yy = y - (v - value) * pxPer;
      const isMajor = Math.round(v) % major === 0;
      const dir = side === 'left' ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(x + dir * 30, yy); ctx.lineTo(x + dir * (isMajor ? 18 : 24), yy); ctx.stroke();
      if (isMajor) ctx.fillText(String(Math.round(v)), x + dir * 14, yy + 5);
    }
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const bx = side === 'left' ? x - 58 : x - 4;
    ctx.fillRect(bx, y - 12, 62, 24);
    ctx.strokeRect(bx, y - 12, 62, 24);
    ctx.fillStyle = GREEN; ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(value)), bx + 31, y + 5);
    ctx.restore();
  }

  headingTape(cx, y, hdg) {
    const { ctx } = this;
    ctx.save();
    ctx.beginPath(); ctx.rect(cx - 160, y - 24, 320, 40); ctx.clip();
    ctx.textAlign = 'center';
    const pxPerDeg = 4;
    for (let d = Math.floor(hdg - 40); d <= hdg + 40; d++) {
      if (d % 5) continue;
      const x = cx + (d - hdg) * pxPerDeg;
      const dd = ((d % 360) + 360) % 360;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - (dd % 10 ? 5 : 10)); ctx.stroke();
      if (dd % 10 === 0) ctx.fillText(({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' })[dd] || String(dd / 10).padStart(2, '0'), x, y + 14);
    }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(cx, y + 2); ctx.lineTo(cx - 5, y - 16); ctx.lineTo(cx + 5, y - 16); ctx.closePath(); ctx.stroke();
  }

  edgeArrow(t, camera) {
    const { ctx, w, h } = this;
    _v.copy(t.position).applyMatrix4(camera.matrixWorldInverse);
    const a = Math.atan2(-_v.y, _v.x);
    const r = Math.min(w, h) * 0.38;
    const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = t.kind === 'checkpoint' ? '#ffd34d' : '#ff6a5a';
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
