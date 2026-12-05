// Synthesised audio (no sound files to download): engine roar, gun, explosions, lock tone.
export class Audio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(ctx.destination);
    // shared noise buffer
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // engine: filtered noise + low hum
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 300;
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    src.connect(this.engFilter).connect(this.engGain).connect(this.master); src.start();
    this.hum = ctx.createOscillator(); this.hum.type = 'sawtooth'; this.hum.frequency.value = 60;
    const humF = ctx.createBiquadFilter(); humF.type = 'lowpass'; humF.frequency.value = 400;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0;
    this.hum.connect(humF).connect(this.humGain).connect(this.master); this.hum.start();
    // gun: looping buzz gated on/off
    const gsrc = ctx.createBufferSource(); gsrc.buffer = buf; gsrc.loop = true;
    const gf = ctx.createBiquadFilter(); gf.type = 'bandpass'; gf.frequency.value = 900; gf.Q.value = 0.8;
    this.gunGain = ctx.createGain(); this.gunGain.gain.value = 0;
    this.gunLfo = ctx.createOscillator(); this.gunLfo.frequency.value = 50;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.5;
    const gunAmp = ctx.createGain(); gunAmp.gain.value = 0.5;
    this.gunLfo.connect(lfoGain).connect(gunAmp.gain);
    gsrc.connect(gf).connect(gunAmp).connect(this.gunGain).connect(this.master); gsrc.start(); this.gunLfo.start();
    // lock tone
    this.tone = ctx.createOscillator(); this.tone.type = 'square'; this.tone.frequency.value = 900;
    this.toneGain = ctx.createGain(); this.toneGain.gain.value = 0;
    this.tone.connect(this.toneGain).connect(this.master); this.tone.start();
  }

  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.value = on ? 0.5 : 0; }

  engine(throttle, speed, inside) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const ab = Math.max(0, (throttle - 0.9) / 0.1);
    this.engGain.gain.setTargetAtTime(0.12 + throttle * 0.35 + ab * 0.35, t, 0.1);
    this.engFilter.frequency.setTargetAtTime((inside ? 250 : 400) + throttle * 900 + ab * 1200 + speed, t, 0.1);
    this.hum.frequency.setTargetAtTime(45 + throttle * 70, t, 0.2);
    this.humGain.gain.setTargetAtTime(0.03 + throttle * 0.05, t, 0.2);
  }

  mute() { if (this.ctx) { this.engGain.gain.value = 0; this.humGain.gain.value = 0; this.gunGain.gain.value = 0; this.toneGain.gain.value = 0; } }

  gun(on) { if (this.ctx) this.gunGain.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.01); }

  lockTone(state) { // 0 none, 1 seeking, 2 locked
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone.frequency.setTargetAtTime(state === 2 ? 1400 : 800, t, 0.01);
    const on = state === 2 || (state === 1 && Math.floor(t * 6) % 2 === 0);
    this.toneGain.gain.setTargetAtTime(on ? 0.04 : 0, t, 0.005);
  }

  burst(dur, freq, gain) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(60, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + dur);
  }

  boom() { this.burst(1.6, 1200, 0.9); }
  whoosh() { this.burst(1.2, 3000, 0.35); }
}
