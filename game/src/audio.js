// Tiny WebAudio layer: engine hum, beeps, door and impact sounds. Starts on first user click.
export class Audio {
  constructor() { this.ctx = null; }
  start() {
    if (this.ctx) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C();
      const o = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 500; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(this.ctx.destination); o.start(); o2.start();
      this.eng = { o, o2, g, f };
      // city ambience: filtered noise
      const len = this.ctx.sampleRate * 2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
      let v = 0; for (let i = 0; i < len; i++) { v = v * 0.985 + (Math.random() * 2 - 1) * 0.015; d[i] = v * 6; }
      const n = this.ctx.createBufferSource(); n.buffer = buf; n.loop = true; const ng = this.ctx.createGain(); ng.gain.value = 0.05; n.connect(ng); ng.connect(this.ctx.destination); n.start();
    } catch (e) { this.ctx = null; }
  }
  engine(mode, speed) {
    if (!this.eng) return; const t = this.ctx.currentTime;
    if (mode === 'car') { const f = 48 + Math.abs(speed) * 5.5; this.eng.o.frequency.setTargetAtTime(f, t, 0.08); this.eng.o2.frequency.setTargetAtTime(f * 0.5, t, 0.08); this.eng.f.frequency.setTargetAtTime(380 + Math.abs(speed) * 40, t, 0.1); this.eng.g.gain.setTargetAtTime(0.045, t, 0.1); }
    else if (mode === 'scooter') { const f = 180 + speed * 70; this.eng.o.frequency.setTargetAtTime(f, t, 0.05); this.eng.o2.frequency.setTargetAtTime(f * 1.5, t, 0.05); this.eng.f.frequency.setTargetAtTime(1400, t, 0.1); this.eng.g.gain.setTargetAtTime(speed > 0.3 ? 0.012 : 0, t, 0.1); }
    else this.eng.g.gain.setTargetAtTime(0, t, 0.1);
  }
  tone(freq, dur, type = 'sine', vol = 0.08) {
    if (!this.ctx) return; const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime;
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.ctx.destination); o.start(); o.stop(t + dur);
  }
  beep(f, d) { this.tone(f, d, 'sine', 0.09); }
  door() { this.tone(90, 0.16, 'square', 0.1); }
  thud(v) { this.tone(60, 0.25, 'triangle', 0.25 * v); this.tone(140, 0.1, 'square', 0.08 * v); }
}
