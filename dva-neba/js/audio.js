'use strict';
/* Музыка сочиняется на ходу: пад, бас, арпеджио и мягкий ритм. Чем лучше игра — тем плотнее звук.
   Под водой фильтр прикрывается, в полёте — распахивается. Все эффекты звучат в тональности зоны. */
const Snd = {
  ctx: null, step: 0, next: 0, root: 0, level: 0, wet: 0, on: false, fever: false, calm: false,
  PENT: [0, 2, 4, 7, 9],
  CH: [[0, 7, 11, 14, 16], [-3, 4, 7, 12, 16], [5, 9, 12, 16, 19], [-5, 2, 7, 9, 14], [0, 7, 11, 14, 19], [4, 7, 11, 14, 16], [5, 9, 12, 14, 19], [7, 12, 14, 17, 21]],
  BASS: [0, -3, -7, -5, 0, -8, -7, -5],

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && this.on) this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
    const c = this.ctx, g = v => { const n = c.createGain(); n.gain.value = v; return n; };
    this.on = true;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .22;
    this.master = g(.9); comp.connect(this.master).connect(c.destination);
    this.mus = g(Store.data.music ? .62 : 0); this.sfx = g(Store.data.sfx ? .8 : 0);
    this.filt = c.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.frequency.value = 14000; this.filt.Q.value = .6;
    this.filt.connect(this.mus).connect(comp); this.sfx.connect(comp);
    /* зал: импульс из затухающего шума */
    const len = c.sampleRate * 3 | 0, ir = c.createBuffer(2, len, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += ((Math.random() * 2 - 1) - lp) * (1 - t * .8); d[i] = lp * Math.pow(1 - t, 2.8); } }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = g(.42); this.rev.connect(rg); rg.connect(this.filt);
    this.rev2 = g(1); const rc = c.createConvolver(); rc.buffer = ir; const r2 = g(.34); this.rev2.connect(rc).connect(r2).connect(this.sfx);
    /* эхо для арпеджио */
    this.echo = c.createDelay(1); this.echo.delayTime.value = .511; const fb = g(.38), eg = g(.4); this.echo.connect(fb).connect(this.echo); this.echo.connect(eg).connect(this.filt); eg.connect(this.rev);
    const nb = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.next = c.currentTime + .08;
    this.timer = setInterval(() => this.tick(), 50);
  },
  pause(p) { this.on = !p; if (!this.ctx) return; (p ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); if (!p) this.next = Math.max(this.next, this.ctx.currentTime + .05); },
  volumes() { if (!this.ctx) return; const t = this.ctx.currentTime; this.mus.gain.setTargetAtTime(Store.data.music ? .62 : 0, t, .08); this.sfx.gain.setTargetAtTime(Store.data.sfx ? .8 : 0, t, .05); },
  hz(semi) { return 146.83 * Math.pow(2, (semi + this.root) / 12); },
  /* вызывается каждый кадр */
  mood(level, wet, fever) {
    this.level = level; this.fever = fever; if (!this.ctx) return;
    if (Math.abs(wet - this.wet) > .04) { this.wet = wet; this.filt.frequency.setTargetAtTime(lerp(15000, 620, Math.pow(wet, .6)), this.ctx.currentTime, .09); }
  },

  /* ── голоса ── */
  tone(type, f, t, a, d, v, out, f2) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); o.connect(g);
    for (const x of Array.isArray(out) ? out : [out]) g.connect(x);
    o.start(t); o.stop(t + a + d + .05); return o;
  },
  hiss(t, d, v, type, f0, f1, q, out, a = .004) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(f).connect(g);
    for (const x of Array.isArray(out) ? out : [out]) g.connect(x);
    s.start(t, Math.random()); s.stop(t + d + .05);
  },
  bell(semi, t, v, d = 1.1, out) {
    out = out || [this.sfx, this.rev2]; const f = this.hz(semi);
    this.tone('sine', f, t, .003, d, v, out); this.tone('sine', f * 2.004, t, .002, d * .55, v * .38, out); this.tone('sine', f * 3.76, t, .001, d * .16, v * .2, out);
  },
  pad(ch, t, dur) {
    const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = .4;
    f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(800 + this.level * 900, t + dur * .55); f.frequency.linearRampToValueAtTime(420, t + dur + 1.4);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.055, t + 1.3); g.gain.setValueAtTime(.055, t + dur - .3); g.gain.linearRampToValueAtTime(0, t + dur + 1.6);
    f.connect(g); g.connect(this.filt); g.connect(this.rev);
    ch.slice(0, 4).forEach((n, i) => { for (const d of [-5, 6]) { const o = c.createOscillator(); o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = this.hz(n); o.detune.value = d + rnd(-2, 2); o.connect(f); o.start(t); o.stop(t + dur + 1.7); } });
  },

  tick() {
    const c = this.ctx; if (!this.on || c.state !== 'running') return;
    if (this.next < c.currentTime - .4) this.next = c.currentTime + .05;
    const S = 60 / 88 / 4;
    while (this.next < c.currentTime + .22) {
      const st = this.step % 32, bar = (this.step / 32 | 0) % 8, ch = this.CH[bar], t = this.next + (this.step & 1 ? S * .1 : 0), L = this.calm ? .16 : this.level;
      if (st === 0) this.pad(ch, t, S * 32);
      if (st === 0 || st === 14 || st === 20 && L > .3) { const f = this.hz(this.BASS[bar] - 12); this.tone('sine', f, t, .02, st ? .7 : 1.6, .2, this.filt); this.tone('triangle', f * 2, t, .01, .4, .035, this.filt); }
      const PAT = [0, 2, 4, 1, 3, 2, 4, 3], dens = .3 + L * .62;
      if ((st % 2 === 0 || this.fever) && (st % 8 === 0 || Math.random() < dens)) {
        const n = ch[PAT[(this.step + (bar & 1) * 3) % 8]] + 12 + (Math.random() < .22 + L * .2 ? 12 : 0), v = (st % 8 ? .034 : .05) * (.75 + L * .5);
        this.tone('triangle', this.hz(n), t, .004, .42, v, [this.filt, this.echo]); this.tone('sine', this.hz(n + 12), t, .002, .2, v * .4, [this.filt, this.echo]);
      }
      if (L > .34) {
        if (st % 8 === 0) this.tone('sine', 122, t, .002, .2, .24, this.filt, 44);
        if (st % 8 === 4) this.hiss(t, .13, .035, 'bandpass', 1900, 1300, .8, [this.filt, this.rev]);
      }
      if (L > .55 && st % 4 === 2) this.hiss(t, .045, .022, 'highpass', 8200, 9000, .5, this.filt);
      if (L > .7 && st % 2 === 1) this.hiss(t, .025, .01, 'highpass', 9500, 9900, .5, this.filt);
      if (this.fever && st % 4 === 0) this.bell(ch[(this.step / 4 | 0) % 5] + 24, t, .035, .5, [this.filt, this.echo]);
      this.step++; this.next += S;
    }
  },

  /* ── эффекты ── */
  play(n, a = 0, b = 0) { if (!this.ctx || !this.on || !Store.data.sfx || this.ctx.state !== 'running') return; this.fx[n].call(this, this.ctx.currentTime + .001, a, b); },
  fx: {
    star(t, i, big) { const k = Math.min(i, 17), s = this.PENT[k % 5] + 12 * (k / 5 | 0) + 12; this.bell(s, t, .13, .8); if (big) { this.bell(s + 7, t + .05, .1, 1); this.bell(s + 12, t + .1, .09, 1.2); } },
    spark(t, i) { const k = i % 15; this.bell(this.PENT[k % 5] + 12 * (k / 5 | 0) + 24, t, .055, .4); },
    out(t, p) { this.hiss(t, .5, .1 + p * .16, 'bandpass', 700, 3600, .7, [this.sfx, this.rev2], .03); this.hiss(t, .22, .12 * p, 'lowpass', 900, 200, .5, this.sfx); },
    clean(t, p) { this.hiss(t, .55, .16 + p * .2, 'bandpass', 2400, 320, .6, [this.sfx, this.rev2]); this.tone('sine', 150, t, .004, .28, .28, this.sfx, 46); },
    perfect(t, m) {
      this.hiss(t, .8, .3, 'bandpass', 3400, 260, .55, [this.sfx, this.rev2]); this.tone('sine', 190, t, .003, .5, .42, this.sfx, 38);
      [0, 7, 12, 16, 19].forEach((n, i) => this.bell(n + 12 + this.PENT[Math.min(m, 9) % 5], t + i * .045, .1, 1.5));
    },
    flop(t) { this.hiss(t, .3, .42, 'lowpass', 1500, 180, .4, this.sfx); this.tone('triangle', 240, t, .004, .3, .16, this.sfx, 90); },
    bank(t, n) { const k = Math.min(n, 20); for (let i = 0; i < k; i++) this.bell(this.PENT[i % 5] + 12 * (i / 5 | 0) + 12, t + i * .052, .1, 1); const e = t + k * .052; [0, 4, 7, 11, 14].forEach(s => this.bell(s + 24, e, .05 + k * .002, 2)); this.hiss(t, .9, .05, 'highpass', 3000, 9000, .4, [this.sfx, this.rev2], .4); },
    hit(t) { this.tone('sawtooth', 210, t, .004, .4, .2, this.sfx, 52); this.tone('square', 97, t, .004, .3, .1, this.sfx, 40); this.hiss(t, .3, .25, 'bandpass', 900, 200, 1, [this.sfx, this.rev2]); },
    pop(t, i) { const f = 380 * Math.pow(1.19, Math.min(i, 9)); this.tone('sine', f, t, .004, .12, .32, [this.sfx, this.rev2], f * 2.5); this.hiss(t, .06, .16, 'highpass', 2600, 5200, .7, this.sfx); this.bell(this.PENT[i % 5] + 24, t + .05, .07, .7); },
    rush(t) { this.hiss(t, .7, .24, 'bandpass', 420, 2900, 1.4, [this.sfx, this.rev2], .16); this.tone('sine', 180, t, .1, .5, .12, this.sfx, 520); },
    whale(t) { const c = this.ctx; for (const [d, f0, f1, f2] of [[0, 130, 205, 150], [1.15, 170, 96, 118]]) { const o = c.createOscillator(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(), s = t + d; o.type = 'triangle'; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(f1, s + .6); o.frequency.exponentialRampToValueAtTime(f2, s + 1.5); l.frequency.value = 5; lg.gain.value = 3.5; l.connect(lg).connect(o.frequency); g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.17, s + .35); g.gain.linearRampToValueAtTime(0, s + 1.6); o.connect(g); g.connect(this.sfx); g.connect(this.rev2); o.start(s); l.start(s); o.stop(s + 1.7); l.stop(s + 1.7); } },
    geyser(t) { this.hiss(t, 1.8, .4, 'bandpass', 300, 4200, .6, [this.sfx, this.rev2], .12); this.tone('sine', 70, t, .05, 1.1, .4, this.sfx, 260); [0, 7, 12, 19, 24, 31].forEach((n, i) => this.bell(n + 12, t + .1 + i * .08, .08, 1.6)); },
    fever(t) { [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => this.bell(n + 12, t + i * .06, .12, 1.8)); this.hiss(t, 1.1, .16, 'bandpass', 500, 7000, 1, [this.sfx, this.rev2], .5); this.tone('sine', 65, t, .02, 1, .35, this.sfx, 130); },
    beat(t) { this.tone('sine', 78, t, .005, .15, .5, this.sfx, 42); this.tone('sine', 66, t + .2, .005, .2, .38, this.sfx, 38); },
    dim(t) { [12, 9, 7, 4, 0].forEach((n, i) => this.bell(n, t + i * .22, .13, 2)); this.hiss(t, 2.2, .1, 'lowpass', 1400, 120, .5, [this.sfx, this.rev2], .2); },
    save(t) { [0, 7, 12, 19].forEach((n, i) => this.bell(n + 12, t + i * .05, .14, 1.4)); this.hiss(t, .5, .1, 'highpass', 2000, 8000, .5, [this.sfx, this.rev2], .2); },
    zone(t) { [0, 7, 14, 16, 23].forEach((n, i) => this.bell(n + 12, t + i * .11, .085, 2.4)); },
    goal(t) { [7, 12, 16, 24].forEach((n, i) => this.bell(n + 12, t + i * .08, .12, 1)); },
    ignite(t, i) { this.bell(this.PENT[i % 5] + 12 + 12 * (i / 5 | 0), t, .2, 2); this.bell(this.PENT[i % 5] + 24 + 12 * (i / 5 | 0), t + .09, .09, 1.6); this.hiss(t, .5, .05, 'highpass', 3000, 8000, .4, [this.sfx, this.rev2], .1); },
    whole(t) { [0, 4, 7, 11, 14, 16, 19, 24, 28].forEach((n, i) => this.bell(n + 12, t + i * .09, .12, 2.4)); },
    meow(t) { const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), p = rnd(.92, 1.12); o.type = 'sawtooth'; o.frequency.setValueAtTime(430 * p, t); o.frequency.linearRampToValueAtTime(690 * p, t + .12); o.frequency.linearRampToValueAtTime(400 * p, t + .42); f.type = 'bandpass'; f.Q.value = 3.2; f.frequency.setValueAtTime(800, t); f.frequency.linearRampToValueAtTime(2100, t + .16); f.frequency.linearRampToValueAtTime(760, t + .42); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + .06); g.gain.linearRampToValueAtTime(.0001, t + .44); o.connect(f).connect(g); g.connect(this.sfx); g.connect(this.rev2); o.start(t); o.stop(t + .5); },
    thunder(t) { this.hiss(t, 2, .3, 'lowpass', 420, 60, .6, [this.sfx, this.rev2], .03); },
    tap(t) { this.bell(24, t, .06, .25); },
    no(t) { this.tone('triangle', 200, t, .004, .16, .12, this.sfx, 150); }
  }
};
