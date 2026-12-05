import * as THREE from 'three';

// One pooled point-sprite system for smoke, fire and explosions: 1 draw call.
export class Particles {
  constructor(scene, max = 3000) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.fade = new Float32Array(max * 3); // end colour
    this.startCol = new Float32Array(max * 4);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('color', this.aCol); g.setAttribute('size', this.aSize);
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute float size; attribute vec4 color; uniform float uScale; varying vec4 vC;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = min(512.0, size * uScale / max(0.1, -mv.z)); }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d,d)*4.0; if (r > 1.0) discard;
        gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - r));
        #include <colorspace_fragment>
      }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 40;
    scene.add(this.points);
  }

  setViewport(height, fovDeg) { this.mat.uniforms.uScale.value = height / (2 * Math.tan((fovDeg * Math.PI) / 360)); }

  emit(p, v, size, life, c0, c1, grow = 1) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.size[i] = size; this.grow[i] = grow;
    this.life[i] = this.maxLife[i] = life;
    this.startCol.set(c0, i * 4);
    this.fade.set(c1, i * 3);
  }

  explosion(p, scale = 1) {
    const v = new THREE.Vector3();
    for (let i = 0; i < 26 * scale; i++) {
      v.randomDirection().multiplyScalar((10 + Math.random() * 30) * scale);
      this.emit(p, v, (6 + Math.random() * 8) * scale, 0.6 + Math.random() * 0.8, [1, 0.75, 0.3, 1], [0.25, 0.22, 0.2], 3);
    }
    for (let i = 0; i < 14 * scale; i++) {
      v.randomDirection().multiplyScalar(6 * scale); v.y += 4;
      this.emit(p, v, (10 + Math.random() * 10) * scale, 2.5 + Math.random() * 2, [0.3, 0.28, 0.26, 0.7], [0.5, 0.5, 0.5], 2.5);
    }
  }

  update(dt) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.kill(i); continue; }
      const t = 1 - this.life[i] / this.maxLife[i];
      const i3 = i * 3, i4 = i * 4;
      this.vel[i3] *= 1 - dt * 1.2; this.vel[i3 + 1] *= 1 - dt * 1.2; this.vel[i3 + 2] *= 1 - dt * 1.2;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] += this.size[i] * this.grow[i] * dt * (1 - t);
      const s = this.startCol, f = this.fade;
      this.col[i4] = s[i4] + (f[i3] - s[i4]) * t;
      this.col[i4 + 1] = s[i4 + 1] + (f[i3 + 1] - s[i4 + 1]) * t;
      this.col[i4 + 2] = s[i4 + 2] + (f[i3 + 2] - s[i4 + 2]) * t;
      this.col[i4 + 3] = s[i4 + 3] * (1 - t);
      i++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, this.count);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true;
    this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, this.count * 3);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.count * 4);
    this.aSize.clearUpdateRanges(); this.aSize.addUpdateRange(0, this.count);
  }

  kill(i) {
    const j = --this.count;
    if (i === j) return;
    const c3 = (a) => { a[i * 3] = a[j * 3]; a[i * 3 + 1] = a[j * 3 + 1]; a[i * 3 + 2] = a[j * 3 + 2]; };
    const c4 = (a) => { for (let k = 0; k < 4; k++) a[i * 4 + k] = a[j * 4 + k]; };
    c3(this.pos); c3(this.vel); c3(this.fade); c4(this.col); c4(this.startCol);
    this.size[i] = this.size[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.grow[i] = this.grow[j];
  }
}
