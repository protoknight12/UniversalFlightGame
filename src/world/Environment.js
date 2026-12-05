import * as THREE from 'three';

// Sky dome, sun, fog, sea and clouds. All of it follows the camera.
export class Environment {
  constructor(scene) {
    this.scene = scene;
    const sunDir = new THREE.Vector3(0.45, 0.62, -0.35).normalize();
    const fogColor = new THREE.Color(0xa9c4dd);
    this.uniforms = {
      uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(1.0, 0.95, 0.85).multiplyScalar(1.05) },
      uSkyColor: { value: new THREE.Color(0.45, 0.55, 0.7) },
      uGroundColor: { value: new THREE.Color(0.22, 0.2, 0.17) },
      uFogColor: { value: fogColor },
      uFogDensity: { value: 0.000032 },
    };
    scene.fog = new THREE.FogExp2(fogColor, this.uniforms.uFogDensity.value);
    scene.background = fogColor.clone();

    const hemi = new THREE.HemisphereLight(0xb8d0ea, 0x4a4436, 1.1);
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
    sun.position.copy(sunDir).multiplyScalar(100);
    scene.add(hemi, sun);

    this.sky = this.makeSky(sunDir, fogColor);
    this.water = this.makeWater();
    this.clouds = this.makeClouds();
    scene.add(this.sky, this.water, this.clouds);
  }

  makeSky(sunDir, fogColor) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uSunDir: { value: sunDir }, uHorizon: { value: fogColor }, uZenith: { value: new THREE.Color(0.18, 0.36, 0.66) } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform vec3 uSunDir, uHorizon, uZenith; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir); float t = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(uHorizon, uZenith, pow(t, 0.55));
          float s = max(dot(d, uSunDir), 0.0);
          c += vec3(1.0, 0.9, 0.7) * (pow(s, 900.0) * 6.0 + pow(s, 12.0) * 0.18);
          if (d.y < 0.0) c = uHorizon;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 12), mat);
    m.frustumCulled = false; m.renderOrder = -10;
    return m;
  }

  makeWater() {
    const u = this.uniforms;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...u, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uCam, uSunDir, uFogColor, uSkyColor; uniform float uFogDensity, uTime; varying vec3 vW;
        void main(){
          vec3 v = normalize(uCam - vW);
          vec2 q = vW.xz * 0.02;
          float dist = length(vW - uCam);
          float amp = 1.0 - smoothstep(300.0, 3000.0, dist);
          vec3 n = normalize(vec3((sin(q.x + uTime*0.7)*0.04 + sin(q.y*1.7 - uTime)*0.03) * amp, 1.0, (cos(q.y + uTime*0.6)*0.04 + cos(q.x*1.3+uTime*0.8)*0.03) * amp));
          float fres = pow(1.0 - max(dot(v, n), 0.0), 4.0);
          vec3 deep = vec3(0.04, 0.16, 0.26);
          vec3 c = mix(deep, uFogColor * 0.95, fres * 0.8 + 0.1);
          vec3 r = reflect(-v, n);
          c += vec3(1.0, 0.95, 0.8) * pow(max(dot(r, uSunDir), 0.0), 220.0) * 2.0;
          float fog = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
          gl_FragColor = vec4(mix(c, uFogColor, fog), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const g = new THREE.PlaneGeometry(200000, 200000, 1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = 20;
    return m;
  }

  makeClouds() {
    // Soft blob texture drawn once on a canvas; ~300 camera-facing quads, 1 draw call.
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const ctx = cv.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const x = 30 + Math.random() * 68, y = 40 + Math.random() * 48, r = 20 + Math.random() * 26;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const COUNT = 300, AREA = 60000;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const off = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
      off[i * 4] = Math.random() * AREA; off[i * 4 + 1] = 1800 + Math.random() * 900;
      off[i * 4 + 2] = Math.random() * AREA; off[i * 4 + 3] = 350 + Math.random() * 650;
    }
    geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
    geo.instanceCount = COUNT;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTex: { value: tex }, uCam: { value: new THREE.Vector3() }, uArea: { value: AREA }, uFogColor: this.uniforms.uFogColor, uFogDensity: this.uniforms.uFogDensity },
      vertexShader: `attribute vec4 aOff; uniform vec3 uCam; uniform float uArea; varying vec2 vUv; varying float vFog;
        void main(){ vUv = uv;
          vec3 c = vec3(mod(aOff.x - uCam.x + uArea*0.5, uArea) - uArea*0.5 + uCam.x, aOff.y, mod(aOff.z - uCam.z + uArea*0.5, uArea) - uArea*0.5 + uCam.z);
          vec4 mv = viewMatrix * vec4(c, 1.0);
          mv.xy += position.xy * vec2(aOff.w, aOff.w * 0.45);
          gl_Position = projectionMatrix * mv;
          float d = length(mv.xyz); vFog = d; }`,
      fragmentShader: `uniform sampler2D uTex; uniform vec3 uFogColor; uniform float uFogDensity; varying vec2 vUv; varying float vFog;
        void main(){ vec4 t = texture2D(uTex, vUv); float f = 1.0 - exp(-pow(uFogDensity * 0.6 * vFog, 2.0));
          float edge = 1.0 - smoothstep(25000.0, 30000.0, vFog);
          gl_FragColor = vec4(mix(t.rgb, uFogColor, f), t.a * edge); if (gl_FragColor.a < 0.01) discard;
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false; m.renderOrder = 30;
    return m;
  }

  update(dt, camPos) {
    this.sky.position.copy(camPos);
    this.water.position.set(camPos.x, 0, camPos.z);
    this.water.material.uniforms.uCam.value.copy(camPos);
    this.water.material.uniforms.uTime.value += dt;
    this.clouds.material.uniforms.uCam.value.copy(camPos);
  }

  setQuality(q) {
    this.clouds.visible = q !== 'low';
  }
}
