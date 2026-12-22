'use strict';
/* ───────── Ход игры ───────── */
const BASE = 590, FLOOR = -1010, GOLD = [1, .84, .48], WHITE = [1, 1, 1], RED = [1, .36, .4];
const Game = {
  mode: 'menu', t: 0, slow: 1, hold: false, ents: [], pools: [], figs: [], calm: false, bot: false,
  cam: { x: 0, y: 160, z: 1, vw: 1800, vh: 1080, shake: 0 }, fade: 0, flash: 0, wetK: 0, lowK: 0, goldK: 0, fastK: 0,

  lineFor: z => 300 + Math.min(z, 9) * 42,
  zoneAt: x => Math.max(0, Math.floor(x / ZONE_LEN)),
  hasPerk: id => Game.mode !== 'menu' && isFull(id),

  /* ── новый заплыв ── */
  reset(menu) {
    const D = Store.data, creature = D.creature;
    this.tutor = !menu && !D.taught; this.bot = !!menu; this.id = creature; this.rgb = CREATURES.find(c => c.id === creature).rgb;
    this.h = { x: 0, y: -60, vx: 520, vy: 560, ang: .9, om: 0, s: 900, wet: true, deep: 200, flap: 0, fph: 0, bend: 0, inv: 0, apex: 0, jumpPop: 0, shield: 0, air: 0, since: 0 };
    this.path = []; this.tail = []; this.ents.length = this.pools.length = this.figs.length = Fx.list.length = 0;
    this.max = 100 + lit('lamp') * 7; if (creature === 'whale') this.max *= 1.34;
    this.light = this.max; this.mult = 1; this.combo = 0; this.score = 0; this.dust = 0; this.zone = 0; this.fever = 0; this.feverT = 0; this.over = 0; this.revived = false; this.time = 0; this.starN = 0; this.starT = 0; this.sparkN = 0; this.dieT = 0; this.beatT = 0;
    this.stat = { bank: 0, group: 0, row: 0, perfect: 0, high: 0, deep: 0, pop: 0, popJump: 0, zone: 1, boat: 0, whale: 0, fever: 0, score: 0 };
    this.sky = null; this.recSaid = false; this.goldShield = this.hasPerk('shell') ? 1 : 0; if (menu) this.zone = 2; this.palZ = this.zone; this.pal = this.mixPal(this.zone);
    this.vmax = 1500 * (1 + lit('wing') * .03); this.slow = 1; this.hintK = this.tutor ? 0 : -1; this.hintT = 0;
    Water.reset(); Gen.start(menu ? 4 : (Math.random() * 1e9) | 0, this.zoneAt);
    this.cam.x = this.h.x + this.cam.vw * .2; this.snap = true; this.view(0);
    if (!menu) { Fx.splash(this.h.x, 0, .7, 500, this.rgb); Water.push(this.h.x, 60, 260); }
  },
  play() { this.mode = 'play'; this.fade = 1; this.reset(false); Store.data.runs++; UI.hud(true); Snd.play('out', .8); this.hold = false; },

  mixPal(z) {
    const f = z % ZONES.length, i = Math.floor(f), a = ZONES[i], b = ZONES[(i + 1) % ZONES.length], t = smooth(0, 1, f - i), o = {};
    for (const k of COLS) o[k] = a[k].map((v, j) => lerp(v, b[k][j], t)); for (const k of NUMS) o[k] = lerp(a[k], b[k], t); return o;
  },

  /* ── камера ── */
  view(dt) {
    const c = this.cam, h = this.h, asp = Gfx.cw / Gfx.ch, base = asp > 1 ? 1080 : clamp(920 / asp, 1080, 1950), sp = h.wet ? h.s : Math.hypot(h.vx, h.vy);
    const z = 1 + .2 * smooth(300, 1500, Math.abs(h.y)) + .1 * smooth(800, 1700, sp) + (this.mode === 'atlas' ? .15 : 0); c.z = this.snap ? z : damp(c.z, z, 1.6, dt);
    c.vh = base * c.z; c.vw = c.vh * asp;
    let ty, tx = h.x + c.vw * (asp > 1 ? .2 : .2);
    const lim = c.vh * .2, k = asp > 1 ? .2 : .42; ty = h.y - lim * Math.tanh(h.y * k / lim) + 24; ty = Math.max(ty, -1128 + c.vh / 2);
    if (this.mode === 'menu') { ty = Math.max(h.y * .72 + c.vh * .015, -1128 + c.vh / 2); tx = h.x + c.vw * .04; }
    if (this.mode === 'atlas') ty = 2900;
    if (this.snap) { c.y = ty; c.x = tx; c.ox = tx - h.x; this.snap = false; }
    c.ox = damp(c.ox, tx - h.x, 3, dt); c.x = h.x + c.ox; c.y = damp(c.y, ty, this.mode === 'atlas' || this.back > 0 ? 2.2 : 5.5, dt); if (this.back > 0) this.back -= dt;
    c.shake = Math.max(0, c.shake - dt * 2.4);
  },
  kick(v) { if (!this.calm) this.cam.shake = Math.min(1, Math.max(this.cam.shake, v)); },
  scr(x, y) { const c = this.cam; return [((x - c.x) / c.vw + .5) * Gfx.cw, (.5 - (y - c.y) / c.vh) * Gfx.ch]; },

  /* ── шаг ── */
  update(real) {
    this.slow = damp(this.slow, 1, 3.2, real);
    let dt = Math.min(real, 1 / 24) * (this.calm ? 1 : this.slow);
    this.t += dt; const n = dt > 1 / 70 ? 2 : 1; for (let i = 0; i < n; i++) this.step(dt / n);
    this.view(Math.min(real, 1 / 24));
    const h = this.h, c = this.cam;
    Water.amp = 16 + this.pal.storm * 15; Water.window(c.x - c.vw * .75, c.x + c.vw * .85); Water.step(dt); Fx.step(dt);
    Gen.run(this, c.x + c.vw * .5 + 1500);
    const L = c.x - c.vw * .5 - 900; this.ents = this.ents.filter(e => e.x > L && !e.dead); this.pools = this.pools.filter(p => p.x > L);
    for (const f of this.figs) f.t += dt; this.figs = this.figs.filter(f => f.t < f.life);
    this.fade = Math.max(0, this.fade - real * 2.6); this.flash = Math.max(0, this.flash - dt * 2.8);
    this.wetK = damp(this.wetK, h.wet && this.mode !== 'atlas' ? 1 : 0, 8, real); this.goldK = damp(this.goldK, this.feverT > 0 ? 1 : 0, 4, real);
    this.lowK = damp(this.lowK, this.mode === 'play' && !this.tutor ? smooth(.34, 0, this.light / this.max) * .92 : this.mode === 'dying' || this.mode === 'over' ? .82 : 0, 3, real);
    this.fastK = damp(this.fastK, this.calm ? 0 : smooth(1150, 2000, h.wet ? h.s : Math.hypot(h.vx, h.vy)) * .006, 5, real);
    const pz = this.mode === 'atlas' ? 1 : this.zone; this.palZ = Math.abs(pz - this.palZ) > 1.5 ? pz : this.palZ + clamp(pz - this.palZ, -dt * .28, dt * .28); this.pal = this.mixPal(this.palZ);
    if (this.pal.storm > .5 && Math.random() < dt * .16) { this.flash = 1; if (this.mode === 'play') Snd.play('thunder'); }
    Snd.mood(this.mode === 'play' ? clamp(.12 + this.mult * .085 + (this.feverT > 0 ? .3 : 0)) : .1, this.mode === 'atlas' ? 0 : this.wetK, this.feverT > 0);
  },

  step(dt) {
    if (this.mode === 'menu' && this.h.x > ZONE_LEN * 4) { this.reset(true); this.fade = 1; }
    const h = this.h, playing = this.mode === 'play'; h.since += dt;
    if (this.bot) this.hold = Bot.think(this); const hold = this.hold && this.mode !== 'dying' && this.mode !== 'over';
    if (playing) { this.time += dt; }
    h.inv = Math.max(0, h.inv - dt);
    const px = h.x;

    if (h.wet) {
      const tgt = this.mode === 'dying' || this.mode === 'over' ? -.35 : hold ? -1.02 : .98, turn = 4.1;
      let want = clamp((tgt - h.ang) * 7, -turn, turn); const near = h.y - FLOOR; if (near < 190 && h.ang < 0) want = Math.max(want, (-h.ang) * (190 - near) / 24);
      h.om = damp(h.om, want, 13, dt); h.ang += h.om * dt;
      if (this.mode === 'dying' || this.mode === 'over') h.s = damp(h.s, 110, 1.3, dt);
      else {
        const room = 1 - h.s / this.vmax; if (hold && h.ang < 0) h.s += 520 * room * dt; if (!hold && h.ang > 0) h.s += (60 + 3400 * Math.pow(clamp(h.deep / 900), 1.6)) * room * dt;
        h.s += (BASE - h.s) * .5 * dt; h.s = Math.max(h.s, 330);
      }
      h.vx = Math.cos(h.ang) * h.s; h.vy = Math.sin(h.ang) * h.s; h.x += h.vx * dt; h.y = Math.max(FLOOR, h.y + h.vy * dt);
      h.deep = Math.max(h.deep, -h.y); this.stat.deep = Math.max(this.stat.deep, -h.y / 10);
      h.fph += dt * (hold ? 11 : 8.5 + h.s * .003); h.flap = damp(h.flap, Math.sin(h.fph) * .95, 20, dt);
      if (Math.random() < dt * (4 + h.s * .012)) Fx.bubbles(h.x - 40, h.y, 1, 0, 0, 16);
      if (h.vy > 0 && h.y > Water.at(h.x)) this.leave();
    } else {
      const glide = this.id === 'flyfish' ? 175 : 285; let g = 830;
      if (hold) { h.vy -= (g + 1950) * dt; h.vx = damp(h.vx, 560, .5, dt); }
      else if (h.vy > 0) { h.vy -= g * dt; h.vx = damp(h.vx, 640, .25, dt); }
      else { h.vy -= g * .8 * dt; if (h.vy < -glide) h.vy = damp(h.vy, -glide, 5, dt); h.vx = damp(h.vx, 780, .9, dt); }
      h.vy = Math.max(h.vy, -2300); h.x += h.vx * dt; h.y += h.vy * dt; h.air += dt; h.apex = Math.max(h.apex, h.y);
      const a = Math.atan2(h.vy, h.vx), d = angDiff(a, h.ang); h.om = damp(h.om, d * 8, 12, dt); h.ang += d * (1 - Math.exp(-11 * dt));
      h.flap = damp(h.flap, hold ? .92 : h.vy > 0 ? .1 + Math.sin(this.t * 6) * .25 : .3 + Math.sin(this.t * 3.4) * .14, 7, dt);
      if (playing) this.stat.high = Math.max(this.stat.high, h.y / 10);
      if (h.y > this.line() && this.tail.length) this.bank();
      if (h.vy < 0 && h.y < Water.at(h.x)) this.enter();
    }
    h.bend = damp(h.bend, clamp(-h.om * .24, -1, 1), 9, dt);

    /* след */
    const P = this.path; if (!P.length || Math.hypot(P[0][0] - h.x, P[0][1] - h.y) > 9) { P.unshift([h.x, h.y]); if (P.length > 230) P.pop(); }
    this.tail.forEach((s, i) => { const gap = Math.min(38, 900 / this.tail.length), k = Math.min(P.length - 1, Math.round((74 + i * gap) / 9)), q = P[k] || [h.x, h.y]; s.x = damp(s.x, q[0], 16, dt); s.y = damp(s.y, q[1] + Math.sin(this.t * 4 + i * .9) * 5, 16, dt); });

    if (this.feverT > 0) { this.feverT -= dt; if (Math.random() < dt * 46) Fx.add({ n: 'spark', x: h.x + rnd(-60, 30), y: h.y + rnd(-34, 34), vx: h.vx * .3, vy: rnd(-40, 40), k: 1, l: rnd(.4, 1), s: rnd(14, 34), s1: 2, rot: rnd(TAU), vr: 2, c: GOLD }); if (this.feverT <= 0) this.fever = 0; }
    else this.fever = Math.max(0, this.fever - dt * .012);
    this.starT -= dt; if (this.starT < 0) this.starN = 0;
    this.touch(dt);
    if (playing) this.living(dt, px); if (this.mode === 'dying') { this.dieT += dt; if (this.dieT > 1.9) { this.mode = 'over'; UI.over(); } }
    if (this.mode === 'menu') { this.light = this.max; this.zone = [2, 1, 6, 5][this.zoneAt(h.x) % 4]; }
  },
  line() { return this.lineFor(this.zone); },

  /* свет, зоны, спасение в последний миг */
  living(dt) {
    const h = this.h, z = this.zoneAt(h.x); this.score += Math.max(0, h.vx) * dt * .02 * this.bonus();
    if (z > this.zone) {
      this.zone = z; this.stat.zone = z + 1; this.light = Math.min(this.max, this.light + this.max * .32); this.goldShield = this.hasPerk('shell') ? 1 : 0;
      Snd.root = ZONES[z % ZONES.length].root; Snd.play('zone'); UI.zone(ZONES[z % ZONES.length].name, z + 1); this.score += 250 * z;
    }
    if (this.tutor) this.light = Math.max(this.light, this.max * .75);
    const drain = Math.min(9.2, 3.3 + this.zone * .62 + this.time * .009) * (this.feverT > 0 ? .4 : 1);
    this.light -= drain * dt; const low = this.light / this.max;
    if (low < .26 && !this.tutor) { this.beatT -= dt; if (this.beatT < 0) { this.beatT = lerp(.5, .95, clamp(low / .26)); Snd.play('beat'); } }
    if (this.light <= 0) {
      this.light = 0; this.over += dt;
      const flying = !h.wet || h.vy > 0 && this.tail.length;                    // последний прыжок ещё может спасти
      if (!(flying && this.over < 2.6)) {
        if (this.hasPerk('lamp') && !this.revived) { this.revived = true; this.light = this.max * .45; this.over = 0; Snd.play('save'); Fx.ring(h.x, h.y, 700, GOLD, .8); Fx.burst(h.x, h.y, 40, GOLD, 520, 40); UI.pop('Фонарь вспыхнул снова', 'gold', h.x, h.y + 90); this.kick(.5); }
        else this.die();
      }
    }
    this.stat.score = this.score; this.goals();
    if (!this.recSaid && Store.data.best > 500 && this.score > Store.data.best) { this.recSaid = true; UI.pop('Новый рекорд!', 'huge', null, null, 'и он ещё растёт'); Snd.play('whole'); Fx.ring(h.x, h.y, 800, GOLD, .9); }
    this.teach(dt);
  },
  bonus() { return 1 + lit('crown') * .06; },
  give(p) { p *= this.mult * (this.feverT > 0 ? 2 : 1) * this.bonus(); this.score += p; return p; },
  glow(v) { if (this.over > 0 && v > 1.5) { UI.pop('Спасение!', 'gold', this.h.x, this.h.y + 120); Snd.play('save'); this.slow = .3; this.over = 0; } this.light = Math.min(this.max, this.light + v); },

  leave() {
    const h = this.h, p = clamp((h.s - 500) / 1100); h.wet = false; h.air = 0; h.apex = h.y; h.jumpPop = 0; h.boatN = 0; h.deep = 0; h.since = 0;
    if (h.s > 1200) h.vy *= 1.04;
    Water.push(h.x, 46, 220 + p * 460); Fx.splash(h.x, h.y, .25 + p * .6, h.vx, this.rgb); if (this.mode !== 'menu') Snd.play('out', p); this.kick(.12 + p * .2);
  },
  enter() {
    const h = this.h, v = Math.hypot(h.vx, h.vy), a = Math.atan2(-h.vy, h.vx) * 180 / Math.PI, p = clamp((v - 400) / 1500), y = Water.at(h.x), quiet = this.mode !== 'play';
    const pool = this.pools.find(q => !q.hit && Math.abs(q.x - h.x) < q.w + 14);
    h.wet = true; h.ang = Math.atan2(h.vy, h.vx); h.om = 0; h.deep = 0; h.since = 0; let s = v;
    Water.push(h.x, 58, -(260 + p * 620)); Fx.bubbles(h.x, h.y - 40, 12 + p * 22 | 0, h.vx, h.vy, 46);
    if (pool && a > 31) {                                                       // точно в столб света
      pool.hit = 1; s = v * 1.02 + 130; this.combo++; this.mult = Math.min(25, this.mult + 1); this.kick(.42);
      Fx.splash(h.x, y, .7 + p * .5, h.vx, this.pal.pool); Fx.ring(h.x, y, 620, this.pal.pool, .7); Fx.ring(h.x, y, 380, WHITE, .5); Fx.burst(h.x, y + 20, 26, this.pal.pool, 560, 34);
      if (!quiet) {
        this.stat.perfect++; this.stat.row = Math.max(this.stat.row, this.combo); this.slow = Math.min(this.slow, .55); this.glow(3.5); const q = this.give(40);
        Snd.play('perfect', this.combo); UI.pop(this.combo > 1 ? `Идеально ×${this.combo}` : 'Идеально!', 'big', h.x, y + 130, '+' + fmt(q)); UI.beat();
        if (this.feverT <= 0) { this.fever += this.id === 'koi' ? .5 : .26; if (this.fever >= 1) this.ignite(); }
      }
    } else if (a < 29) {                                                        // плашмя
      s = v * .56; this.kick(.3); Fx.splash(h.x, y, .85, h.vx, WHITE);
      if (!quiet) { Snd.play('flop'); if (this.feverT <= 0) { const was = this.mult; this.mult = Math.max(1, Math.ceil(this.mult / 2)); this.combo = 0; UI.pop('Плюх!', 'bad', h.x, y + 110, was > 1 ? 'множитель пополам' : 'входи в воду круче'); UI.beat(); } }
    } else { s = v * .97 + 20; this.kick(.12 + p * .18); Fx.splash(h.x, y, .35 + p * .5, h.vx, this.rgb); if (!quiet) { Snd.play('clean', p); this.combo = 0; } }
    h.s = clamp(s, 330, this.vmax * (pool && a > 31 ? .92 : .72));
  },

  /* вынести звёзды на небо */
  bank() {
    const h = this.h, T = this.tail, n = T.length, c = this.cam; if (this.mode === 'menu') { T.forEach(s => Fx.burst(s.x, s.y, 6, GOLD, 260, 30)); Fx.ring(h.x, h.y, 420, GOLD, .7); this.tail = []; return; }
    let worth = 0; T.forEach(s => worth += s.big ? 3 : 1);
    const pts = this.give(10 * worth * (1 + n * .07)); this.stat.bank += n; this.stat.group = Math.max(this.stat.group, n); this.dust += worth * (this.id === 'dawn' ? 2 : 1);
    this.glow(Math.min(this.max * .62, 2.6 * n + (worth - n) * 1.2)); Snd.play('bank', n);
    const f = this.figure(T, n); if (n >= 5) { UI.pop('Созвездие ' + f.name, 'sky', null, null, `${n} ${plural(n, 'звезда', 'звезды', 'звёзд')}  +${fmt(pts)}`); if (!this.sky || n > this.sky.n) this.sky = { n, name: f.name, pts: f.pts.map(p => [+p[0].toFixed(3), +p[1].toFixed(3), p[2]]), lines: f.lines }; }
    else UI.pop('+' + fmt(pts), 'gold', h.x, h.y + 90, n > 2 ? `${n} ${plural(n, 'звезда', 'звезды', 'звёзд')} на небе` : '');
    if (n > 3) { this.slow = Math.min(this.slow, n > 9 ? .22 : .38); this.kick(.15); } Fx.ring(h.x, h.y, 300 + n * 26, GOLD, .7);
    this.tail = []; if (this.tutor && this.hintK >= 3) this.hintK = Math.max(this.hintK, 4);
  },
  figure(T, n) {
    const c = this.cam, fig = makeFigure(T.length), asp = Gfx.cw / Gfx.ch, R = Math.min(asp > 1 ? .26 : .21, .13 + T.length * .008);
    const f = { t: 0, y0: c.y, life: 3.4 + T.length * .05, name: skyName(), lines: fig.lines, R, asp, u: asp > 1 ? .16 : .1, v: asp > 1 ? .235 : .27, pts: fig.pts.map((p, i) => [p[0], p[1], T[i].big ? 1 : 0]), from: T.map(s => [(s.x - c.x) / c.vw, (s.y - c.y) / c.vh]) };
    this.figs.push(f); return f;
  },
  ignite() {
    this.fever = 1; this.feverT = 8 + lit('dragon') * .6; this.stat.fever++; Snd.play('fever'); UI.pop('Сияние!', 'huge', null, null, 'очки вдвое, тени не страшны'); this.slow = .3; this.kick(.6);
    Fx.ring(this.h.x, this.h.y, 1100, GOLD, 1); Fx.burst(this.h.x, this.h.y, 60, GOLD, 760, 46);
  },
  hurt(e) {
    const h = this.h; if (h.inv > 0) return;
    if (this.feverT > 0) { e.dead = 1; Snd.play('pop', 6); Fx.burst(e.x, e.y, 26, GOLD, 420, 34); Fx.ring(e.x, e.y, 320, GOLD); UI.pop('+' + fmt(this.give(30)), 'gold', e.x, e.y + 60); return; }
    if (this.mode === 'menu') return;
    h.inv = 1.5; e.dead = 1; Fx.burst(e.x, e.y, 18, RED, 380, 30);
    if (this.goldShield) { this.goldShield = 0; Snd.play('save'); Fx.ring(h.x, h.y, 420, GOLD); UI.pop('Панцирь уберёг', 'gold', h.x, h.y + 90); return; }
    Snd.play('hit'); this.kick(.85); this.slow = .25; this.light = Math.max(this.light - 9, Math.min(this.light, 2)); this.combo = 0; this.mult = Math.max(1, Math.ceil(this.mult / 2)); UI.beat(); UI.hurt(); Fx.ring(h.x, h.y, 420, RED, .5);
    if (h.wet) h.s *= .62; else { h.vy = Math.min(h.vy, 0) - 120; h.vx *= .75; }
    const lose = Math.ceil(this.tail.length * Math.max(.12, .55 - lit('shell') * .08)); for (let i = 0; i < lose; i++) { const s = this.tail.pop(); Fx.add({ n: 'star', x: s.x, y: s.y, vx: rnd(-240, 240), vy: rnd(40, 380), g: 420, l: rnd(.8, 1.5), s: 56, s1: 20, rot: 0, vr: rnd(-6, 6), c: WHITE, add: 0 }); }
    UI.pop(lose ? `−${lose} ${plural(lose, 'звезда', 'звезды', 'звёзд')}` : 'Ай!', 'bad', h.x, h.y + 90);
  },
  die() {
    this.mode = 'dying'; this.dieT = 0; this.hold = false; Snd.play('dim'); this.tail.forEach(s => Fx.add({ n: 'star', x: s.x, y: s.y, vx: rnd(-50, 50), vy: rnd(-30, 60), g: 60, k: .6, l: rnd(1.2, 2.4), s: 54, s1: 14, vr: rnd(-1, 1), c: WHITE, add: 0 })); this.tail = []; UI.hint('');
    const h = this.h; if (!h.wet) { h.wet = h.y < Water.at(h.x); if (!h.wet) h.vy = Math.min(h.vy, 60); }
  },

  /* ── столкновения ── */
  touch(dt) {
    const h = this.h, live = this.mode === 'play' || this.mode === 'menu', fv = this.feverT > 0, mag = (fv ? 430 : 158) * (1 + lit('net') * .15), t = this.t;
    for (const e of this.ents) {
      const k = e.k;
      if (e.vx) e.x += e.vx * dt;
      if (k === 'jelly') e.y = e.y0 + Math.sin(t * .8 + e.ph) * e.dr; else if (k === 'boat') { e.y = Water.at(e.x); if (live && !e.done && !h.wet && h.x > e.x) { e.done = 1; const d = h.y - e.y; if (d > 20 && this.mode === 'play') { this.stat.boat++; h.boatN = (h.boatN || 0) + 1; const close = d < 330; e.jump = 1; Snd.play('meow'); UI.pop(close ? 'Кот в восторге!' : 'Привет, кот!', close ? 'gold' : '', e.x, e.y + 230, '+' + fmt(this.give(close ? 60 : 25))); } } }
      else if (k === 'whale') this.whale(e, dt); else if (k === 'fish') { const d = Math.hypot(e.x - h.x, e.y - h.y); e.sc = damp(e.sc, d < 260 ? 1 : 0, 4, dt); }
      if (!live || !e.r) continue;
      const dx = h.x - e.x, dy = h.y - e.y; if (Math.abs(dx) > mag + 60) continue; const d = Math.hypot(dx, dy);
      if (k === 'star' || k === 'big' || k === 'spark') {
        if (d < mag) { const f = (1 - d / mag) * (fv ? 26 : 13) + 2; e.x += dx * Math.min(1, f * dt); e.y += dy * Math.min(1, f * dt); }
        if (d < e.r + 40) this.take(e);
      } else if (d < e.r + 40) {
        if (k === 'jelly' || k === 'storm') this.hurt(e);
        else if (k === 'bubble' && !h.wet) this.pop(e);
        else if (k === 'cur' && h.wet && !e.used) { e.used = 1; h.s = Math.min(this.vmax * 1.2, h.s + 420); if (this.mode === 'play') { Snd.play('rush'); UI.pop('+' + fmt(this.give(15)), '', h.x, h.y + 80); } this.kick(.25); Fx.ring(e.x, e.y, 360, [.75, 1, .95]); Fx.bubbles(e.x, e.y, 18, h.vx, h.vy, 60); }
      }
    }
  },
  take(e) {
    e.dead = 1; const h = this.h;
    if (e.k === 'spark') { if (this.mode === 'play') { this.give(6); this.glow(.75); Snd.play('spark', this.sparkN++); } Fx.burst(e.x, e.y, 5, [.8, .95, 1], 160, 20); return; }
    const big = e.k === 'big'; this.tail.push({ x: e.x, y: e.y, big }); this.starN++; this.starT = 1.6;
    if (this.mode === 'play') { this.give(big ? 6 : 2); this.light = Math.min(this.max, this.light + (big ? .9 : .3)); Snd.play('star', this.starN - 1, big); if (this.over > 0 && this.light > 0) this.light = 0; }
    Fx.burst(e.x, e.y, big ? 16 : 7, GOLD, big ? 340 : 200, big ? 32 : 22); Fx.ring(e.x, e.y, big ? 240 : 130, GOLD, .4, .7); UI.tail(this.tail.length);
  },
  pop(e) {
    e.dead = 1; const h = this.h; h.jumpPop++; const k = this.id === 'dolphin' ? 1.26 : 1; h.vy = Math.max(690 + h.jumpPop * 55, h.vy * .4 + 620) * k; h.vx = Math.max(h.vx, 560);
    Fx.ring(e.x, e.y, 300, [.8, 1, 1], .45); Fx.burst(e.x, e.y, 14, [.85, 1, 1], 380, 26); for (let i = 0; i < 10; i++) Fx.add({ n: 'drop', x: e.x, y: e.y, vx: rnd(-300, 300), vy: rnd(-100, 340), g: 900, l: 1, s: rnd(8, 18), s1: 4, c: WHITE, wet: -1 }); this.kick(.16);
    if (this.mode === 'play') { this.stat.pop++; this.stat.popJump = Math.max(this.stat.popJump, h.jumpPop); this.glow(1); Snd.play('pop', h.jumpPop - 1); UI.pop('+' + fmt(this.give(12 * h.jumpPop)), h.jumpPop > 1 ? 'gold' : '', e.x, e.y + 60, h.jumpPop > 1 ? `пузыри подряд: ${h.jumpPop}` : ''); }
  },
  whale(e, dt) {
    const h = this.h, vis = Math.abs(e.x - this.cam.x) < this.cam.vw * .8; e.y = -290 + Math.sin(this.t * .7 + e.ph) * 30; if (vis && !e.said) { e.said = 1; if (this.mode === 'play') { Snd.play('whale'); UI.toast('Впереди кит. Лети в фонтан!'); } }
    const gx = e.x + 210; e.gx = gx;
    if (vis && Math.random() < dt * 60) Fx.add({ n: Math.random() < .4 ? 'foam' : 'drop', x: gx + rnd(-46, 46), y: Water.at(gx) + 6, vx: rnd(-60, 60), vy: rnd(500, 1050), g: 760, l: rnd(.8, 1.7), s: rnd(12, 40), s1: 30, c: [.92, 1, 1], a: .7, add: .3, wet: -1 });
    if (!e.used && Math.abs(h.x - gx) < 128 && h.y > -330 && h.y < 330 && (this.mode === 'play' || this.mode === 'menu')) {
      e.used = 1; const was = h.wet; h.wet = false; h.air = 0; if (was) h.jumpPop = 0; h.y = Math.max(h.y, Water.at(h.x) + 6); h.vy = 2080; h.vx = 690; h.ang = 1.2; h.deep = 0; Water.push(gx, 100, 900); Fx.splash(gx, 0, 1.4, 200, this.rgb); this.kick(.9);
      if (this.mode === 'play') { this.stat.whale++; Snd.play('geyser'); UI.pop('Китовый фонтан!', 'huge', null, null, '+' + fmt(this.give(100))); this.glow(12); this.slow = .4; }
      for (let i = 0; i < 34; i++) { const T = .32 + i * .125, x = h.x + 690 * T, y = 2080 * T - 415 * T * T; if (y > 420) this.ents.push({ k: i % 9 === 4 ? 'big' : 'spark', x: x + 40, y: y + Math.sin(i * .8) * 46, r: i % 9 === 4 ? 46 : 32, ph: i * .4 }); }
    }
  },

  /* ── задания и подсказки ── */
  goals() {
    const D = Store.data; for (const g of D.goals) if (!g.done && this.stat[g.k] >= GOALS[g.k].v[g.t]) { g.done = 1; const p = goalPay(g); D.goalsDone++; this.dust += p; Snd.play('goal'); UI.toast(GOALS[g.k].text(GOALS[g.k].v[g.t]), p); }
  },
  teach(dt) {
    if (this.hintK < 0) return; const h = this.h; this.hintT += dt;
    const S = [
      [UI.touch ? 'Держи палец на экране, чтобы нырять' : 'Держи пробел или кнопку мыши, чтобы нырять', () => h.wet && this.hold && h.y < -170],
      ['Отпусти, и течение вытолкнет тебя наверх', () => !h.wet && h.y > 60],
      ['На глубине спят упавшие звёзды. Собери их', () => this.tail.length > 3],
      ['Вынеси звёзды выше мерцающей черты в небе', () => this.stat.bank > 0],
      ['В воздухе держи, чтобы падать круто. Целься в столб света', () => this.stat.perfect > 0 || this.hintT > 26],
      ['Свет тает. Возвращай звёзды на небо, чтобы он не погас', () => this.hintT > 6]
    ];
    const s = S[this.hintK]; if (!s) { this.hintK = -1; this.tutor = false; Store.data.taught = 1; Store.save(); UI.hint(''); return; }
    UI.hint(s[0]); if (this.hintT > .5 && s[1]()) { this.hintK++; this.hintT = 0; if (this.hintK === 5) this.tutor = false; }
  },

  /* где окажемся, если ничего не менять */
  land(hold) {
    const h = this.h; let { x, y, vx, vy } = h; const d = 1 / 45, gl = this.id === 'flyfish' ? 175 : 285;
    for (let i = 0; i < 400; i++) {
      if (hold) { vy -= 2780 * d; vx = damp(vx, 560, .5, d); } else if (vy > 0) { vy -= 830 * d; vx = damp(vx, 640, .25, d); } else { vy -= 664 * d; if (vy < -gl) vy = damp(vy, -gl, 5, d); vx = damp(vx, 780, .9, d); }
      x += vx * d; y += vy * d; if (vy < 0 && y < 0) break;
    }
    return { x, a: Math.atan2(-vy, vx) * 180 / Math.PI };
  },

  /* ───────── кадр ───────── */
  surf: new Float32Array(512), poolU: new Float32Array(20), geyU: new Float32Array(3), rib: new Float32Array(320),
  draw() {
    const c = this.cam, h = this.h, t = this.t, P = this.pal, S = Gfx; let cx = c.x, cy = c.y; if (c.shake > 0) { const k = c.shake * c.shake * 26; cx += Math.sin(t * 71) * k; cy += Math.cos(t * 83) * k; }
    const w = c.vw * 1.1, x0 = cx - w / 2; for (let i = 0; i < 512; i++) this.surf[i] = Water.at(x0 + (i + .5) / 512 * w);
    this.poolU.fill(0); this.pools.filter(p => Math.abs(p.x - cx) < c.vw * .5 + 260).slice(0, 5).forEach((p, i) => { p.on = damp(p.on, p.hit ? 0 : 1, 5, 1 / 60); this.poolU.set([p.x, p.w, p.on * (.8 + .2 * Math.sin(t * 2.4 + p.x)) * (this.mode === 'atlas' ? 0 : 1), p.hit], i * 4); });
    const wh = this.ents.find(e => e.k === 'whale'); this.geyU.set(wh && wh.gx ? [wh.gx, 70, 1] : [0, 1, 0]);
    const dying = this.mode === 'dying' || this.mode === 'over', gl = dying ? Math.max(.12, 1 - this.dieT * .5) : .55 + .45 * clamp(this.light / this.max * 1.6), fv = this.goldK, hc = this.rgb.map((v, i) => lerp(v, GOLD[i], fv));
    S.world({ cx, cy, vw: c.vw, vh: c.vh, t, surf: this.surf, surfX: x0, surfW: w, hy: 14 + Math.max(cy, 0) * .34, line: this.lineY = damp(this.lineY || 300, this.line(), 1.5, 1 / 60), lineK: this.mode === 'atlas' ? -.4 : clamp(this.tail.length / 5), fever: fv, flash: this.flash * (this.calm ? .3 : 1), pal: P, hx: h.x, hy2: h.y, hg: gl * (1 + fv * .8), hc, pools: this.poolU, gey: this.geyU });
    const L = cx - c.vw * .5, Rr = cx + c.vw * .5, vis = (e, m) => e.x > L - m && e.x < Rr + m;
    /* задний план */
    for (const e of this.ents) {
      if (e.k === 'kelp' && vis(e, 200)) { const n = 26, H = 420 * e.s, W = 92 * e.s; let ox = 0; for (let i = 0; i < n; i++) { const u = i / n; ox = Math.sin(t * .9 + e.ph + u * 2.6) * 44 * u * e.s; S.spr('kelp', e.x + ox, e.y + (u + .5 / n) * H, W, H / n + 1.5, -Math.cos(t * .9 + e.ph + u * 2.6) * .12 * u, .8, 1, .95, 1, 0, .7); const q = S.rects.kelp, k = (S.n - 1) * 16 + 9; S.data[k] = lerp(q[3], q[1], u + 1 / n); S.data[k + 2] = lerp(q[3], q[1], u); } }
      else if (e.k === 'coral' && vis(e, 260)) S.spr('coral' + e.i, e.x, e.y + 112 * e.s, 300 * e.s, 300 * e.s * (1 + Math.sin(t * .8 + e.ph) * .015), Math.sin(t * .6 + e.ph) * .025, 1.05, 1.05, 1.05, 1, 0, .55);
      else if (e.k === 'birds' && vis(e, 400)) for (const m of e.m) { const f = (((t * 5.5 + m[2]) % TAU) / TAU * 6 | 0) % 6; S.spr('bird' + f, e.x + m[0] * e.s, e.y + m[1] * e.s + Math.sin(t * 2 + m[2]) * 7, 120 * e.s, 92 * e.s, .04, lerp(P.hor[0], 1, .6), lerp(P.hor[1], 1, .6), lerp(P.hor[2], 1, .6), .95); }
      else if (e.k === 'whale' && vis(e, 900)) { const n = 40, W = 1130, H = 490; for (let i = 0; i < n; i++) { const u = (i + .5) / n, q = t * 1.5 + u * 3, b = 74 * (1 - u) * (1 - u) * Math.sin(q), db = 74 * (1 - u) * (3 * (1 - u) * Math.cos(q) - 2 * Math.sin(q)) / W; S.slice('whale', i / n, (i + 1) / n, e.x + (u - .5) * W, e.y + b, W / n + 1, H, db, 1.05, 1.05, 1.08, 1, 0, .34); } }
      else if (e.k === 'fish' && vis(e, 400)) { const s = Math.sign(e.vx); for (const m of e.m) { const f = (t * 9 + m[2] * 3 | 0) % 4, k = 1 + e.sc * 1.3; S.spr('fish' + f, e.x + m[0] * k + Math.sin(t * 1.3 + m[2]) * 16, e.y + m[1] * k + Math.cos(t * 1.7 + m[2]) * 12, 46 * m[3] * s, 25 * m[3], Math.sin(t * 1.7 + m[2]) * .14, e.c[0], e.c[1], e.c[2], .92, 0, .65); } }
      else if (e.k === 'cloud' && e.f <= 0 && vis(e, 600)) S.spr('cloud', e.x, e.y, 560 * e.s, 300 * e.s, 0, lerp(P.hor[0], 1, .35), lerp(P.hor[1], 1, .35), lerp(P.hor[2], 1, .35), .5 * clamp(P.clouds + .2));
    }
    /* предметы */
    for (const e of this.ents) {
      if (!vis(e, 260)) continue; const k = e.k;
      if (k === 'star' || k === 'big') { const q = 1 + Math.sin(t * 2.6 + e.ph) * .06, y = e.y + Math.sin(t * 1.4 + e.ph) * 6, z = (k === 'big' ? 142 : 92) * q; S.spr(k, e.x, y, z, z, Math.sin(t * 1.1 + e.ph) * .18, 1.12, 1.1, 1.05, 1); }
      else if (k === 'spark') { const q = 40 + Math.sin(t * 5 + e.ph) * 9; S.spr('spark', e.x, e.y, q, q, t * .7 + e.ph, P.pool[0] * 1.3, P.pool[1] * 1.3, P.pool[2] * 1.3, 1, .8); S.spr('glow', e.x, e.y, 80, 80, 0, P.aur1[0], P.aur1[1], P.aur1[2], .4, 1); }
      else if (k === 'jelly') { const f = (((t * 2.6 + e.ph) % TAU) / TAU * 8 | 0) % 8; S.spr('jelly' + f, e.x, e.y - 40 * e.s, 184 * e.s, 263 * e.s, Math.sin(t * .7 + e.ph) * .1, 1.12, 1.05, 1.05, 1); }
      else if (k === 'storm') { const q = 1 + Math.sin(t * 2 + e.ph) * .03, fl = Math.sin(t * 9 + e.ph) > .9 ? 1.6 : 1; S.spr('storm', e.x, e.y + Math.sin(t * 1.3 + e.ph) * 9, 262 * q, 200 / q, 0, fl, fl, fl, 1); }
      else if (k === 'bubble') { const a = Math.sin(t * 2.3 + e.ph) * .04; S.spr('bubble', e.x, e.y + Math.sin(t * 1.5 + e.ph) * 10, 152 * (1 + a), 152 * (1 - a), 0, 1.1, 1.1, 1.1, 1, .25); }
      else if (k === 'cur') { const f = e.used ? .25 : 1; for (let i = 0; i < 3; i++) { const u = (t * .9 + i / 3) % 1; S.spr('cur', e.x + Math.cos(e.a) * (u - .5) * 130, e.y + Math.sin(e.a) * (u - .5) * 130, 116 * (.8 + u * .3), 178 * (.8 + u * .3), e.a, .9, 1.1, 1.05, f * Math.sin(u * Math.PI) * .85, .5); } }
      else if (k === 'boat') { const s = Math.atan2(Water.at(e.x + 60) - Water.at(e.x - 60), 120); e.hop = damp(e.hop || 0, 0, 4, 1 / 60); if (e.jump) { e.hop = 1; e.jump = 0; } S.spr('boat', e.x, e.y + 62 + e.hop * 24, 236, 236, s * .8 + Math.sin(t * 1.2 + e.ph) * .04 + e.hop * .1, 1.04, 1.04, 1.04, 1); }
    }
    if (this.mode === 'play' && !h.wet && this.hasPerk('compass')) { const q = this.land(this.hold), hit = q.a > 31 && this.pools.some(p => !p.hit && Math.abs(p.x - q.x) < p.w), y = Water.at(q.x) + 46 + Math.sin(t * 8) * 6, k = hit ? GOLD : q.a < 29 ? RED : WHITE; S.spr('mark', q.x, y, 54, 54, 0, k[0], k[1], k[2], .95, .3); }
    /* лента и пловец */
    const N = Math.min(this.path.length, 92); if (N > 12) { const r = this.rib; for (let i = 0; i < N; i++) { const p = this.path[i], q = this.path[Math.min(i + 1, N - 1)], u = i / N, a = Math.sin(t * 5 - i * .22) * 9 * u; r[i * 2] = p[0]; r[i * 2 + 1] = p[1] + a; } let k = 0; for (let i = 4; i < N; i++, k += 2) { r[k] = r[i * 2]; r[k + 1] = r[i * 2 + 1]; } const c2 = fv > .3 ? [1, .5, .25] : P.aur2; S.ribbon(r, N - 4, 22 + fv * 22, 3, hc, c2, (.26 + fv * .3) * gl); S.ribbon(r, Math.min(N, 54), 6 + fv * 5, 1, WHITE, hc, .32 * gl); }
    for (let i = this.tail.length - 1; i >= 0; i--) { const s = this.tail[i], z = s.big ? 118 : 74; S.spr(s.big ? 'big' : 'star', s.x, s.y, z, z, Math.sin(t * 3 + i) * .3, 1.14, 1.12, 1.05, 1); }
    if (this.mode !== 'atlas' || c.y < 1500) {
      const sz = this.id === 'whale' ? 330 : 312, bl = h.inv > 0 && Math.sin(t * 34) > 0 ? .35 : 1; S.spr('glow', h.x, h.y, 460 + fv * 240, 460 + fv * 240, 0, hc[0], hc[1], hc[2], (.2 + fv * .35) * gl, 1);
      Art.drawHero(this.id, { t, flap: h.flap, bend: h.bend, fever: fv }); S.flush(); S.setHero(Art.hero); const b = (dying ? Math.max(.42, 1 - this.dieT * .3) : 1.03) + fv * .12; S.hero(h.x, h.y, sz, h.ang, b, bl);
      if (this.goldShield) S.spr('ring', h.x, h.y, 205, 205, 0, GOLD[0], GOLD[1], GOLD[2], .5 + .2 * Math.sin(t * 4), 1);
    }
    this.drawFigs(c, cx, cy); Fx.draw();
    for (const e of this.ents) if (e.k === 'cloud' && e.f > 0 && vis(e, 700)) S.spr('cloud', e.x - (cx - e.x) * .25, e.y, 700 * e.s, 330 * e.s, 0, lerp(P.hor[0], 1, .5), lerp(P.hor[1], 1, .5), lerp(P.hor[2], 1, .5), .34 * clamp(P.clouds + .1));
    S.finish({ wet: this.wetK, fast: this.fastK, low: this.lowK, gold: fv * (.7 + .3 * Math.sin(t * 6)), fade: this.fade * this.fade, tint: P.pool });
  },
  drawFigs(c, cx, cy) {
    const S = Gfx, m = Math.min(c.vw, c.vh);
    for (const f of this.figs) {
      const n = f.pts.length, t = f.t, up = Math.max(0, (f.y0 = Math.max(f.y0, c.y)) - c.y) * .72, ss = lerp(1, .56, clamp(n / 26)), end = smooth(f.life, f.life - .9, t), X = i => cx + (f.u - t * .012) * c.vw + f.pts[i][0] * f.R * m * 1.5, Y = i => cy + up + (f.v + t * .006 + (1 - end) * .05) * c.vh + f.pts[i][1] * f.R * m * 1.15, gap = Math.min(.05, .6 / n), T0 = .1 + n * gap + .45, D = this.pal.top, dk = smooth(.1, .8, t) * end * .5, q = f.R * m * 4.6;
      S.spr('night', cx + (f.u - t * .012) * c.vw, cy + up + f.v * c.vh, q * 1.12, q * .86, 0, D[0] * .22, D[1] * .26 + .015, D[2] * .34 + .05, dk);
      for (const [a, b] of f.lines) { const k = smooth(T0 * .55, T0 + .35, t) * end; if (k <= 0) continue; const ax = X(a), ay = Y(a), bx = lerp(ax, X(b), smooth(0, .8, k)), by = lerp(ay, Y(b), smooth(0, .8, k)); S.spr('line', (ax + bx) / 2, (ay + by) / 2, Math.hypot(bx - ax, by - ay), 13, Math.atan2(by - ay, bx - ax), .8, .95, 1, k * .8, 1); }
      for (let i = 0; i < n; i++) { const u = clamp((t - i * gap) / .55), e = 1 - Math.pow(1 - u, 3), fx = cx + f.from[i][0] * c.vw, fy = cy + f.from[i][1] * c.vh, x = lerp(fx, X(i), e), y = lerp(fy, Y(i), e) + Math.sin(e * Math.PI) * 90, z = (f.pts[i][2] ? 130 : 84) * lerp(1, ss, u) * (1 + Math.exp(-Math.pow((u - 1) * 9, 2)) * .5) * (.6 + .4 * end); S.spr(u < 1 ? (f.pts[i][2] ? 'big' : 'star') : 'spark', x, y, u < 1 ? z : z * .9, u < 1 ? z : z * .9, u < 1 ? t * 6 : Math.sin(t * 1.5 + i * 2) * .2, 1.15, 1.05, .82, end, u < 1 ? 0 : .7); if (u >= 1) S.spr('glow', x, y, z * 1.5, z * 1.5, 0, 1, .78, .42, end * .45, 1); }
    }
  }
};

/* ───────── Самостоятельный пловец: живёт на заставке и помогает настраивать баланс ───────── */
const Bot = {
  skill: 1, aim: -260, lag: 0,
  think(G) {
    const h = G.h;
    if (h.wet) {
      let tgt = null, bd = 1e9; for (const e of G.ents) if ((e.k === 'star' || e.k === 'big') && e.x > h.x + 60 && e.x < h.x + 620) { const d = e.x - h.x + Math.abs(e.y - h.y) * .6; if (d < bd) { bd = d; tgt = e; } }
      let y = tgt && h.since < 2.4 ? tgt.y : h.since < .35 ? -260 : 200; for (const e of G.ents) if (e.k === 'jelly' && e.x > h.x - 20 && e.x < h.x + 430 && Math.abs(e.y - h.y) < 190) y = e.y > h.y ? h.y - 300 : h.y + 300;
      return h.y + h.vy * .16 > y;
    }
    if (h.vy > 260) return false; const q = G.land(true), p = G.pools.find(p => !p.hit && p.x > h.x);
    if (p && p.x - q.x < 700 && p.x > q.x - p.w * .8) return q.x > p.x - p.w * .35 * this.skill && q.a > 32 || h.y < 90; return h.y < 330 && h.vy < 0;
  }
};
