'use strict';
/* ───────── Вода: столбики на пружинах поверх длинной зыби ───────── */
const Water = {
  N: 640, DX: 14, h: new Float32Array(640), v: new Float32Array(640), a: 0, b: 0, t: 0, amp: 17,
  reset() { this.h.fill(0); this.v.fill(0); this.a = this.b = 0; },
  swell(x) { const t = this.t; return this.amp * (Math.sin(x * .0058 - t * 1.05) * .55 + Math.sin(x * .0117 + t * .85) * .3 + Math.sin(x * .0243 - t * 1.7) * .16); },
  at(x) { const c = x / this.DX, i = Math.floor(c), f = c - i, N = this.N, m = ((i % N) + N) % N; return this.swell(x) + lerp(this.h[m], this.h[(m + 1) % N], f); },
  /* держим живыми только столбики вокруг экрана */
  window(x0, x1) {
    const N = this.N, a = Math.floor(x0 / this.DX), b = Math.min(a + N - 4, Math.ceil(x1 / this.DX));
    if (a > this.b || b < this.a) { this.h.fill(0); this.v.fill(0); } else for (let i = this.b + 1; i <= b; i++) { const m = ((i % N) + N) % N; this.h[m] = this.v[m] = 0; }
    this.a = a; this.b = b;
  },
  push(x, r, p) { const c = Math.round(x / this.DX), k = Math.ceil(r / this.DX), N = this.N; for (let i = -k * 2; i <= k * 2; i++) { const m = (((c + i) % N) + N) % N, q = i / k; this.v[m] += p * (1 - q * q * .9) * Math.exp(-q * q); } },
  step(dt) {
    this.t += dt; const N = this.N, h = this.h, v = this.v; let n = Math.max(1, Math.ceil(dt / .009)); const d = dt / n;
    while (n--) {
      for (let i = this.a + 1; i < this.b; i++) { const m = ((i % N) + N) % N, l = m ? m - 1 : N - 1, r = m + 1 === N ? 0 : m + 1; v[m] += ((h[l] + h[r] - 2 * h[m]) * 1500 - h[m] * 26 - v[m] * 1.5) * d; }
      for (let i = this.a + 1; i < this.b; i++) { const m = ((i % N) + N) % N; h[m] = clamp(h[m] + v[m] * d, -110, 130); }
    }
  }
};

/* ───────── Частицы ───────── */
const Fx = {
  list: [],
  add(o) { if (this.list.length < 760) { o.m = o.l; o.rot = o.rot || 0; o.vr = o.vr || 0; o.s1 = o.s1 === undefined ? o.s : o.s1; o.a = o.a === undefined ? 1 : o.a; this.list.push(o); } },
  step(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.l -= dt; if (p.l <= 0) { L[i] = L[L.length - 1]; L.pop(); continue; }
      if (p.wait > 0) { p.wait -= dt; p.l += dt; continue; }
      p.vy -= (p.g || 0) * dt; if (p.k) { const e = Math.exp(-p.k * dt); p.vx *= e; p.vy *= e; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.wet === 1 && p.y > Water.at(p.x) - 4) p.l = 0;                         // пузырёк всплыл
      if (p.wet === -1 && p.vy < 0 && p.y < Water.at(p.x)) { if (Math.random() < .5) Water.push(p.x, 12, -14); p.l = 0; }  // капля упала
    }
  },
  draw() {
    for (const p of this.list) {
      if (p.wait > 0) continue; const t = p.l / p.m, s = lerp(p.s1, p.s, t), a = p.a * Math.min(1, t * (p.fade || 2.2));
      if (p.n === 'drop') { const v = Math.hypot(p.vx, p.vy); Gfx.spr('drop', p.x, p.y, s * .55, s * (1 + v * .0016), Math.atan2(p.vy, p.vx) + Math.PI / 2, p.c[0], p.c[1], p.c[2], a, p.add || .35); }
      else Gfx.spr(p.n, p.x, p.y, s, s, p.rot, p.c[0], p.c[1], p.c[2], a, p.add === undefined ? 1 : p.add);
    }
  },
  splash(x, y, p, vx, col) {
    const n = 12 + p * 34 | 0;
    for (let i = 0; i < n; i++) { const a = Math.PI / 2 + rnd(-.85, .85) * (1.1 - p * .3), v = rnd(140, 420 + p * 620); this.add({ n: 'drop', x: x + rnd(-34, 34), y: y + 4, vx: Math.cos(a) * v + vx * .22, vy: Math.sin(a) * v, g: 1050, l: rnd(.7, 1.5), s: rnd(9, 24), s1: 4, c: Math.random() < .3 ? col : [1, 1, 1], a: .9, wet: -1 }); }
    for (let i = 0; i < 7 + p * 9; i++) this.add({ n: 'foam', x: x + rnd(-50, 50), y: y + rnd(0, 20), vx: rnd(-130, 130) + vx * .15, vy: rnd(40, 200) * (.5 + p), g: 220, k: 1.4, l: rnd(.5, 1), s: rnd(30, 60), s1: rnd(80, 150), rot: rnd(TAU), vr: rnd(-1, 1), c: [1, 1, 1], a: .45, add: .2 });
  },
  bubbles(x, y, n, vx, vy, sp = 40) { for (let i = 0; i < n; i++) this.add({ n: 'bub', x: x + rnd(-sp, sp), y: y + rnd(-sp, sp), vx: vx * rnd(.1, .4) + rnd(-40, 40), vy: vy * rnd(.05, .4) + rnd(40, 160), g: -140, k: 1.3, l: rnd(.7, 2), s: rnd(5, 19), c: [.86, 1, 1], a: .8, add: .4, wet: 1 }); },
  burst(x, y, n, col, v = 260, s = 26) { for (let i = 0; i < n; i++) { const a = rnd(TAU), q = v * rnd(.25, 1); this.add({ n: 'spark', x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, k: 2.6, l: rnd(.35, .95), s: s * rnd(.5, 1.3), s1: 2, rot: rnd(TAU), vr: rnd(-4, 4), c: col }); } },
  ring(x, y, s, col, l = .55, a = .9) { this.add({ n: 'ring', x, y, vx: 0, vy: 0, l, s: s * .16, s1: s, c: col, a, fade: 1.6 }); }
};

/* ───────── Мир впереди: собирается кусками ───────── */
const Gen = {
  start(seed, zoneAt) { this.R = seeded(seed); this.x = 700; this.k = 0; this.zoneAt = zoneAt; this.whaleIn = 13; this.lastPat = ''; },
  run(G, upTo) { while (this.x < upTo) this.chunk(G); },
  star(G, x, y, big) { G.ents.push({ k: big ? 'big' : 'star', x, y, r: big ? 46 : 34, ph: this.R(TAU) }); },
  pattern(G, x, z) {
    const R = this.R; let kind; do kind = R.pick(['bowl', 'bowl', 'line', 'wave', 'ring', 'steps', 'deep']); while (kind === this.lastPat); this.lastPat = kind;
    const pts = [], P = (px, py, b) => pts.push([x + px, Math.max(py, -960), b]);
    if (kind === 'bowl') { const n = 7 + (R(3) | 0), w = 620 + R(200), d = 210 + R(230); for (let i = 0; i < n; i++) { const u = i / (n - 1); P(u * w, -110 - Math.sin(u * Math.PI) * d, 0); } }
    if (kind === 'deep') { const w = 820, d = 560 + R(260), n = 9; for (let i = 0; i < n; i++) { const u = i / (n - 1), mid = i === 4; P(u * w, -120 - Math.sin(u * Math.PI) * d, mid); } }
    if (kind === 'line') { const y = -190 - R(320), n = 6; for (let i = 0; i < n; i++) P(i * 88, y - i * R(14), 0); }
    if (kind === 'wave') { const y = -300 - R(180), n = 9; for (let i = 0; i < n; i++) P(i * 84, y + Math.sin(i * .95) * 110, 0); }
    if (kind === 'ring') { const y = -360 - R(280); for (let i = 0; i < 8; i++) P(300 + Math.cos(i / 8 * TAU) * 118, y + Math.sin(i / 8 * TAU) * 118, 0); P(300, y, 1); }
    if (kind === 'steps') { for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) P(i * 170 + j * 62, -170 - i * 105, i === 3 && j); }
    for (const p of pts) this.star(G, p[0], p[1], p[2]);
    return pts;
  },
  chunk(G) {
    const R = this.R, x = this.x, z = this.zoneAt(x), k = this.k++, L = 1180 + R(260) + Math.min(z, 6) * 20, tut = G.tutor && k < 5;
    /* мишень */
    const hw = Math.max(74, 128 - z * 9) * (1 + .07 * lit('compass')), px = x + L * (tut ? .62 : R(.25, .85));
    G.pools.push({ x: px, w: hw, hit: 0, on: 1 });
    /* звёзды под водой */
    let pts = [];
    if (tut) { for (let i = 0; i < 7; i++) { const u = i / 6, p = [x + 60 + u * 560, -120 - Math.sin(u * Math.PI) * 190]; pts.push(p); this.star(G, p[0], p[1], 0); } }
    else { pts = this.pattern(G, x + R(80, 300), z); if (R() < .17) pts = pts.concat(this.pattern(G, x + L * .6 + R(120), z)); }
    /* тени */
    const nj = tut || k < 4 ? 0 : z === 0 ? +(R() < .55) : 1 + (R() < .25 + z * .13) + (R() < z * .09 - .1);
    for (let i = 0, tr = 0; i < nj && tr < 24; tr++) {
      const jx = x + R(100, L), jy = -R(170, 840);
      if (pts.every(p => Math.hypot(p[0] - jx, p[1] - jy) > 128) && Math.abs(jx - px) > 210) { G.ents.push({ k: 'jelly', x: jx, y: jy, y0: jy, r: 50, ph: R(TAU), dr: z > 1 ? R(30, 60 + z * 14) : R(12, 30), s: R(.85, 1.12) }); i++; }
    }
    if (z >= 1 && !tut && R() < .16 + z * .07) G.ents.push({ k: 'storm', x: x + R(200, L), y: R(330, 720), r: 74, ph: R(TAU), vx: -R(20, 60) });
    /* пузыри-трамплины */
    if (k > 2 && R() < .5) { const n = 1 + (R(3) | 0), bx = x + R(150, L - 200), by = R(170, 420); for (let i = 0; i < n; i++) G.ents.push({ k: 'bubble', x: bx + i * R(190, 250), y: by + i * R(90, 190), r: 58, ph: R(TAU) }); }
    /* течение */
    if (k > 3 && R() < .32) { const cy = -R(180, 620); G.ents.push({ k: 'cur', x: x + R(100, L), y: cy, r: 84, a: R(-.45, .6), ph: R(TAU) }); }
    /* искры над чертой */
    if (k > 1 && R() < .62) { const n = 7 + (R(5) | 0), sx = x + R(100, 500), sy = G.lineFor(z) + R(70, 330), h = R(40, 190); for (let i = 0; i < n; i++) { const u = i / (n - 1); G.ents.push({ k: 'spark', x: sx + i * 74, y: sy + Math.sin(u * Math.PI) * h, r: 30, ph: i * .5 }); } }
    if (k > 2 && R() < .3) { const bx = x + R(L); if (Math.abs(bx - px) > 330) G.ents.push({ k: 'boat', x: bx, y: 0, r: 0, ph: R(TAU), vx: R(8, 26) }); }
    /* кит */
    if (--this.whaleIn <= 0 && !tut) { this.whaleIn = 24 - lit('whale') * 1.4; this.whale(G, x + L * .5); }
    this.decor(G, x, L, z);
    this.x += L;
  },
  whale(G, x) {
    const R = this.R; G.ents.push({ k: 'whale', x, y: -300, r: 0, ph: R(TAU), vx: 150, used: 0 });
  },
  decor(G, x, L, z) {
    const R = this.R;
    if (R() < .6) { const n = 6 + (R(9) | 0), y = -R(130, 700), v = R(60, 150) * (R() < .5 ? -1 : 1), c = R.pick([[1, .82, .5], [.65, .95, 1], [1, .62, .55], [.8, 1, .75]]), m = []; for (let i = 0; i < n; i++) m.push([R(-130, 130), R(-62, 62), R(TAU), R(.7, 1.2)]); G.ents.push({ k: 'fish', x: x + R(L), y, r: 0, vx: v, m, c, sc: 0 }); }
    if (R() < .4) { const n = 3 + (R(4) | 0) * 2, y = R(260, 900), m = []; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, q = (i + 1) >> 1; m.push([-q * 74, s * q * 34, R(TAU)]); } G.ents.push({ k: 'birds', x: x + R(L), y, r: 0, vx: R(40, 110), m, s: R(.5, .95) }); }
    for (let i = 0, n = 5 + R(4); i < n; i++) G.ents.push({ k: R() < .42 ? 'kelp' : 'coral', x: x + R(L), y: -1040, r: 0, i: R(3) | 0, s: R(.65, 1.5), ph: R(TAU) });
    if (R() < .5) G.ents.push({ k: 'cloud', x: x + R(L), y: R(640, 1000), r: 0, s: R(1.1, 2.1), f: R(-1, 1) });
  }
};

/* ───────── Созвездие, которое складывается из вынесенных звёзд ───────── */
function makeFigure(n) {
  const pts = []; let min = 1.25 / Math.sqrt(n), tries = 0;
  while (pts.length < n) { const a = rnd(TAU), r = Math.sqrt(Math.random()), p = [Math.cos(a) * r, Math.sin(a) * r * .72]; if (pts.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > min)) pts.push(p); if (++tries > 60) { min *= .93; tries = 0; } }
  /* соединяем ближайшие — выходит похоже на настоящие звёздные карты */
  const lines = [], used = [0], left = pts.map((_, i) => i).slice(1), D = (a, b) => Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
  while (left.length) { let best = [9, 0, 0]; for (const a of used) for (const b of left) { const d = D(a, b) + (lines.filter(l => l[0] === a || l[1] === a).length > 1 ? .22 : 0); if (d < best[0]) best = [d, a, b]; } lines.push([best[1], best[2]]); used.push(best[2]); left.splice(left.indexOf(best[2]), 1); }
  if (n > 4) { const deg = pts.map((_, i) => lines.filter(l => l.includes(i)).length), ends = deg.map((d, i) => d === 1 ? i : -1).filter(i => i >= 0); let b = [9]; for (const p of ends) for (const q of ends) if (p < q && D(p, q) < b[0]) b = [D(p, q), p, q]; if (b[0] < .9) lines.push([b[1], b[2]]); }
  return { pts, lines };
}
