'use strict';
/* Весь рисунок игры: спрайты собираются в атлас при запуске, пловец рисуется заново каждый кадр. */
const Art = {
  hero: null, hctx: null, S: 448,

  /* ───────── помощники ───────── */
  grad(c, x0, y0, x1, y1, ...st) { const g = c.createLinearGradient(x0, y0, x1, y1); st.forEach((s, i) => g.addColorStop(Array.isArray(s) ? s[0] : i / (st.length - 1), Array.isArray(s) ? s[1] : s)); return g; },
  rad(c, x, y, r, ...st) { const g = c.createRadialGradient(x, y, 0, x, y, r); st.forEach((s, i) => g.addColorStop(Array.isArray(s) ? s[0] : i / (st.length - 1), Array.isArray(s) ? s[1] : s)); return g; },
  dot(c, x, y, r, f) { c.fillStyle = f; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); },
  curve(c, p, move = true) {
    if (move) c.moveTo(p[0][0], p[0][1]); else c.lineTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
    c.lineTo(p[p.length - 1][0], p[p.length - 1][1]);
  },
  mix(a, b, t, al = 1) { const A = hex(a), B = hex(b); return `rgba(${A.map((v, i) => Math.round(lerp(v, B[i], t) * 255)).join()},${al})`; },
  star5(c, r, k = .52) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * k : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.closePath(); },

  /* ───────── атлас ───────── */
  atlas() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 2048;
    const c = cv.getContext('2d'), rects = {}; let x = 0, y = 0, row = 0;
    const add = (n, w, h, f) => {
      if (x + w > 2048) { x = 0; y += row + 2; row = 0; }
      rects[n] = [x, y, w, h]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x + w / 2, y + h / 2); f(c, w, h); c.restore();
      x += w + 2; row = Math.max(row, h);
    };
    const A = this;
    add('whale', 1200, 520, c => A.whaleBig(c));
    add('boat', 330, 330, c => A.boat(c));
    add('storm', 380, 290, c => A.storm(c));
    for (let i = 0; i < 8; i++) add('jelly' + i, 224, 320, c => A.jelly(c, i / 8 * TAU));
    for (let i = 0; i < 3; i++) add('coral' + i, 300, 300, c => A.coral(c, i));
    add('cloud', 420, 260, c => { const R = seeded(5); for (let i = 0; i < 46; i++) { const a = R(TAU), q = Math.sqrt(R()), px = Math.cos(a) * q * 120, py = Math.sin(a) * q * 46 + 14, r = 34 + R(44); A.dot(c, px, py, r, A.rad(c, px, py, r, 'rgba(255,255,255,.17)', 'rgba(255,255,255,.07)', 'rgba(255,255,255,0)')); } });
    add('kelp', 90, 420, c => A.kelp(c));
    add('cur', 170, 260, c => A.current(c));
    add('glow', 256, 256, c => A.dot(c, 0, 0, 128, A.rad(c, 0, 0, 127, [0, 'rgba(255,255,255,1)'], [.12, 'rgba(255,255,255,.62)'], [.3, 'rgba(255,255,255,.24)'], [.6, 'rgba(255,255,255,.06)'], [1, 'rgba(255,255,255,0)'])));
    add('night', 256, 256, c => A.dot(c, 0, 0, 128, A.rad(c, 0, 0, 127, [0, 'rgba(255,255,255,1)'], [.35, 'rgba(255,255,255,.92)'], [.6, 'rgba(255,255,255,.55)'], [.82, 'rgba(255,255,255,.14)'], [1, 'rgba(255,255,255,0)'])));
    add('star', 192, 192, c => A.star(c, false));
    add('big', 256, 256, c => A.star(c, true));
    add('ring', 256, 256, c => { for (const [w, a] of [[22, .08], [12, .16], [6, .4], [2.5, 1]]) { c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = w; c.beginPath(); c.arc(0, 0, 108, 0, TAU); c.stroke(); } });
    add('bubble', 224, 224, c => A.bubble(c));
    for (let i = 0; i < 6; i++) add('bird' + i, 170, 130, c => A.bird(c, i / 6 * TAU));
    for (let i = 0; i < 4; i++) add('fish' + i, 110, 60, c => A.smallFish(c, i / 4 * TAU));
    add('spark', 128, 128, c => {
      c.globalCompositeOperation = 'lighter'; A.dot(c, 0, 0, 40, A.rad(c, 0, 0, 40, 'rgba(255,255,255,.5)', 'rgba(255,255,255,.1)', 'rgba(255,255,255,0)'));
      c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -60);
      for (const [cx, cy, x1, y1] of [[2, -2, 60, 0], [2, 2, 0, 60], [-2, 2, -60, 0], [-2, -2, 0, -60]]) c.quadraticCurveTo(cx, cy, x1, y1);
      c.fill();
    });
    add('foam', 128, 128, c => { const R = seeded(8); for (let i = 0; i < 26; i++) { const a = R(TAU), q = R(34), r = 9 + R(18); A.dot(c, Math.cos(a) * q, Math.sin(a) * q, r, A.rad(c, Math.cos(a) * q, Math.sin(a) * q, r, 'rgba(255,255,255,.34)', 'rgba(255,255,255,.2)', 'rgba(255,255,255,0)')); } });
    add('drop', 40, 72, c => { c.fillStyle = A.grad(c, 0, -30, 0, 30, 'rgba(255,255,255,0)', 'rgba(255,255,255,.75)', '#fff'); c.beginPath(); c.moveTo(0, -32); c.bezierCurveTo(4, -8, 13, 4, 13, 16); c.arc(0, 16, 13, 0, Math.PI); c.bezierCurveTo(-13, 4, -4, -8, 0, -32); c.fill(); });
    add('dot', 48, 48, c => A.dot(c, 0, 0, 22, A.rad(c, 0, 0, 22, [0, '#fff'], [.72, '#fff'], [1, 'rgba(255,255,255,0)'])));
    add('bub', 64, 64, c => { c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 25, 0, TAU); c.stroke(); A.dot(c, 0, 0, 25, 'rgba(255,255,255,.12)'); A.dot(c, -9, -10, 6, 'rgba(255,255,255,.95)'); });
    add('line', 64, 24, c => { c.fillStyle = A.grad(c, 0, -10, 0, 10, 'rgba(255,255,255,0)', 'rgba(255,255,255,.25)', '#fff', 'rgba(255,255,255,.25)', 'rgba(255,255,255,0)'); c.fillRect(-32, -10, 64, 20); });
    add('mark', 96, 96, c => { c.strokeStyle = '#fff'; c.lineWidth = 7; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(-24, -14); c.lineTo(0, 12); c.lineTo(24, -14); c.stroke(); });
    this.used = y + row;
    return { cv, rects };
  },

  star(c, big) {
    const r = big ? 52 : 40;
    this.dot(c, 0, 0, big ? 126 : 94, this.rad(c, 0, 0, big ? 126 : 94, [0, 'rgba(255,226,150,.85)'], [.3, 'rgba(255,206,110,.34)'], [.62, 'rgba(255,190,90,.09)'], [1, 'rgba(255,180,80,0)']));
    if (big) {
      c.strokeStyle = 'rgba(255,240,200,.75)'; c.lineWidth = 3; c.save(); c.rotate(-.42); c.scale(1, .34); c.beginPath(); c.arc(0, 0, 92, 0, TAU); c.stroke(); c.restore();
      this.dot(c, 80, -46, 7, '#fff8e0');
    }
    c.lineJoin = 'round'; c.lineWidth = r * .46;
    const g = this.grad(c, -r * .5, -r, r * .5, r, '#fffdf2', '#ffe9a6', '#ffbf55'); c.strokeStyle = c.fillStyle = g;
    this.star5(c, r * .8); c.stroke(); c.fill();
    c.lineWidth = r * .16; c.strokeStyle = 'rgba(255,255,255,.95)'; c.save(); c.translate(-r * .08, -r * .1); c.lineCap = 'round'; c.beginPath(); c.moveTo(-r * .55, -r * .16); c.lineTo(-r * .16, -r * .22); c.lineTo(0, -r * .58); c.stroke(); c.restore();
    /* сонная мордочка: звёзды в море дремлют */
    c.strokeStyle = '#a85f24'; c.lineWidth = r * .085; c.lineCap = 'round';
    for (const s of [-1, 1]) { c.beginPath(); c.arc(s * r * .24, r * .02, r * .12, .15 * Math.PI, .85 * Math.PI); c.stroke(); }
    c.beginPath(); c.arc(0, r * .2, r * .09, .1 * Math.PI, .9 * Math.PI); c.stroke();
    for (const s of [-1, 1]) this.dot(c, s * r * .42, r * .2, r * .1, 'rgba(255,130,90,.5)');
  },

  bubble(c) {
    this.dot(c, 0, 0, 108, this.rad(c, 0, 0, 108, [0, 'rgba(255,255,255,.02)'], [.7, 'rgba(200,245,255,.1)'], [.84, 'rgba(255,214,240,.34)'], [.9, 'rgba(190,255,240,.62)'], [.94, 'rgba(255,255,255,.28)'], [1, 'rgba(255,255,255,0)']));
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 9; c.beginPath(); c.arc(0, 0, 76, -2.75, -1.95); c.stroke();
    this.dot(c, -4, -78, 5, 'rgba(255,255,255,.95)');
    c.strokeStyle = 'rgba(255,190,225,.7)'; c.lineWidth = 6; c.beginPath(); c.arc(0, 0, 80, .35, 1.35); c.stroke();
    c.strokeStyle = 'rgba(150,240,255,.6)'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, 70, .6, 1.7); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 8; c.lineJoin = 'round'; for (const y of [-14, 12]) { c.beginPath(); c.moveTo(-22, y + 12); c.lineTo(0, y - 8); c.lineTo(22, y + 12); c.stroke(); }
  },

  jelly(c, ph) {
    const p = Math.sin(ph), w = 70 - p * 9, h = 74 + p * 9;
    this.dot(c, 0, -60, 110, this.rad(c, 0, 0, 110, [0, 'rgba(255,70,80,.42)'], [.5, 'rgba(255,50,80,.14)'], [1, 'rgba(255,40,80,0)']));
    c.translate(0, -52); c.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * w * .27, len = 118 + (i % 3) * 34;
      const pts = []; for (let k = 0; k <= 9; k++) { const s = k / 9; pts.push([x * (1 - s * .25) + Math.sin(ph - s * 4.2 + i * .9) * 15 * s, 16 + s * len]); }
      c.lineWidth = i % 2 ? 7 : 4; c.strokeStyle = this.grad(c, 0, 16, 0, 16 + len, 'rgba(40,8,30,.95)', 'rgba(120,20,50,.7)', 'rgba(255,80,90,.15)'); c.beginPath(); this.curve(c, pts); c.stroke();
    }
    c.fillStyle = this.grad(c, 0, -h * .7, 0, 30, '#46102e', '#260820', '#14040f');
    c.beginPath(); c.moveTo(-w, 14); c.bezierCurveTo(-w * 1.06, -h * .82, w * 1.06, -h * .82, w, 14);
    for (let i = 0; i < 5; i++) { const x0 = w - i * w * .4, x1 = x0 - w * .4; c.quadraticCurveTo((x0 + x1) / 2, 34 + p * 5, x1, 14); }
    c.closePath(); c.fill();
    c.lineWidth = 5; c.strokeStyle = '#ff5c66'; c.stroke();
    c.lineWidth = 3; c.strokeStyle = 'rgba(255,140,130,.7)'; for (const s of [-.5, 0, .5]) { c.beginPath(); c.moveTo(s * w * 1.1, 8); c.quadraticCurveTo(s * w * .9, -h * .34, s * w * .35, -h * .48); c.stroke(); }
    /* сердитые глаза */
    for (const s of [-1, 1]) {
      c.save(); c.translate(s * 21, -10); c.rotate(s * .32); c.fillStyle = '#fff2e4'; c.beginPath(); c.ellipse(0, 0, 12, 9, 0, 0, TAU); c.fill(); c.fillStyle = '#2a0612'; c.beginPath(); c.rect(-15, -12, 30, 8); c.fill(); this.dot(c, -s * 3, 1.5, 4.6, '#ff2f45'); c.restore();
    }
  },

  storm(c) {
    this.dot(c, 0, 0, 180, this.rad(c, 0, 0, 142, 'rgba(255,80,90,.36)', 'rgba(255,60,90,.1)', 'rgba(255,60,90,0)'));
    const B = [[-86, 14, 48], [-46, -26, 58], [12, -46, 66], [68, -14, 56], [100, 20, 40], [0, 22, 62], [-40, 26, 48], [50, 28, 48]];
    for (const [x, y, r] of B) this.dot(c, x, y, r + 6, '#ff5c66');
    for (const [x, y, r] of B) this.dot(c, x, y, r, '#2a1830');
    c.save(); c.globalCompositeOperation = 'source-atop';
    for (const [x, y, r] of B) this.dot(c, x - 8, y - 14, r * .8, this.rad(c, x - 8, y - 18, r * .8, 'rgba(120,86,140,.75)', 'rgba(70,44,92,.35)', 'rgba(40,20,60,0)'));
    c.restore();
    c.fillStyle = '#ffd9a0'; c.strokeStyle = '#ff7a5c'; c.lineWidth = 3; c.lineJoin = 'round';
    for (const [x, y, s] of [[-34, 66, 1], [36, 70, .8]]) { c.save(); c.translate(x, y); c.scale(s, s); c.beginPath(); c.moveTo(6, -14); c.lineTo(-14, 26); c.lineTo(0, 24); c.lineTo(-10, 62); c.lineTo(20, 14); c.lineTo(6, 16); c.lineTo(20, -14); c.closePath(); c.fill(); c.stroke(); c.restore(); }
    for (const s of [-1, 1]) { c.save(); c.translate(6 + s * 26, 0); c.rotate(s * .3); c.fillStyle = '#fff2e4'; c.beginPath(); c.ellipse(0, 0, 13, 10, 0, 0, TAU); c.fill(); c.fillStyle = '#2a1830'; c.fillRect(-16, -13, 32, 8); this.dot(c, -s * 3, 1.5, 5, '#ff2f45'); c.restore(); }
    c.strokeStyle = '#fff2e4'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.arc(6, 34, 13, 1.2 * Math.PI, 1.8 * Math.PI); c.stroke();
  },

  boat(c) {
    /* лодка с котом и фонарём */
    this.dot(c, 88, -34, 86, this.rad(c, 88, -34, 86, 'rgba(255,214,130,.75)', 'rgba(255,190,100,.2)', 'rgba(255,180,90,0)'));
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = '#5b3524'; c.lineWidth = 7; c.beginPath(); c.moveTo(-14, 60); c.lineTo(-14, -134); c.stroke();
    c.fillStyle = this.grad(c, -20, -130, -110, 30, '#fff6e4', '#f6c9a2', '#d98a72'); c.beginPath(); c.moveTo(-22, -128); c.quadraticCurveTo(-118, -40, -120, 26); c.quadraticCurveTo(-70, 40, -22, 28); c.closePath(); c.fill();
    c.fillStyle = 'rgba(190,96,84,.55)'; c.beginPath(); c.moveTo(-60, -78); c.quadraticCurveTo(-104, -20, -112, 4); c.quadraticCurveTo(-66, 14, -22, 4); c.lineTo(-22, -20); c.quadraticCurveTo(-60, -14, -84, -26); c.quadraticCurveTo(-60, -46, -46, -74); c.closePath(); c.fill();
    c.fillStyle = '#e2604f'; c.beginPath(); c.moveTo(-14, -138); c.quadraticCurveTo(4, -140, 18, -128); c.quadraticCurveTo(2, -124, -14, -116); c.fill();
    c.strokeStyle = '#5b3524'; c.lineWidth = 5; c.beginPath(); c.moveTo(88, 44); c.lineTo(88, -52); c.quadraticCurveTo(88, -62, 78, -60); c.stroke();
    c.fillStyle = '#fff0b8'; c.strokeStyle = '#6b3d22'; c.lineWidth = 4; c.beginPath(); c.roundRect(66, -56, 24, 32, 7); c.fill(); c.stroke();
    /* кот */
    c.fillStyle = '#2b2230';
    c.beginPath(); c.moveTo(20, 60); c.bezierCurveTo(14, 24, 24, 4, 42, 4); c.bezierCurveTo(62, 6, 68, 30, 64, 60); c.closePath(); c.fill();
    this.dot(c, 46, -12, 22, '#2b2230');
    c.beginPath(); c.moveTo(28, -20); c.lineTo(28, -44); c.lineTo(44, -30); c.moveTo(48, -32); c.lineTo(64, -44); c.lineTo(65, -20); c.fill();
    c.strokeStyle = '#2b2230'; c.lineWidth = 9; c.beginPath(); c.moveTo(24, 54); c.bezierCurveTo(-4, 50, -2, 20, 10, 14); c.stroke();
    this.dot(c, 41, -13, 4.6, '#ffe28a'); this.dot(c, 57, -13, 4.6, '#ffe28a'); this.dot(c, 42, -13, 2, '#2b2230'); this.dot(c, 58, -13, 2, '#2b2230');
    c.strokeStyle = '#ffd9b0'; c.lineWidth = 2; c.beginPath(); c.moveTo(49, -5); c.lineTo(51, -3); c.lineTo(53, -5); c.stroke();
    /* корпус */
    c.fillStyle = this.grad(c, 0, 40, 0, 106, '#d9584a', '#9c3340', '#5c1f36'); c.beginPath(); c.moveTo(-128, 40); c.quadraticCurveTo(0, 62, 132, 34); c.quadraticCurveTo(112, 104, 60, 106); c.lineTo(-66, 106); c.quadraticCurveTo(-112, 100, -128, 40); c.fill();
    c.strokeStyle = '#ffe3b8'; c.lineWidth = 6; c.beginPath(); c.moveTo(-127, 42); c.quadraticCurveTo(0, 64, 131, 36); c.stroke();
    c.strokeStyle = 'rgba(255,200,170,.35)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-116, 66); c.quadraticCurveTo(0, 84, 120, 60); c.stroke();
  },

  bird(c, ph) {
    const f = Math.sin(ph), k = Math.cos(ph) * .3; c.lineJoin = 'round';
    c.fillStyle = 'rgba(214,226,236,.95)'; c.beginPath(); c.moveTo(16, 0); c.quadraticCurveTo(4, -26 * f - 6, -14, -52 * f - 4); c.quadraticCurveTo(-18, -20 * f, -20, 4); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(66, -10); c.quadraticCurveTo(40, -16, 22, -8); c.quadraticCurveTo(0, -10, -30, 0); c.lineTo(-62, 4); c.quadraticCurveTo(-30, 14, 4, 12); c.quadraticCurveTo(26, 8, 40, -4); c.closePath(); c.fill();
    c.fillStyle = '#26323e'; c.beginPath(); c.moveTo(-34, 0); c.lineTo(-64, 2); c.lineTo(-34, 9); c.fill();
    this.dot(c, 58, -12, 5, '#e2574a'); c.strokeStyle = '#d99a4a'; c.lineWidth = 3; c.beginPath(); c.moveTo(64, -10); c.lineTo(78, -7); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(20, 2); c.quadraticCurveTo(8 + k * 20, -30 * f + 8, -26, -56 * f + 8); c.quadraticCurveTo(-26, -22 * f + 8, -22, 8); c.closePath(); c.fill();
    c.fillStyle = '#26323e'; c.beginPath(); c.moveTo(-10, -42 * f + 8); c.lineTo(-27, -57 * f + 8); c.lineTo(-25, -32 * f + 8); c.fill();
  },

  smallFish(c, ph) {
    const f = Math.sin(ph) * 7; c.fillStyle = this.grad(c, 0, -14, 0, 14, '#dff', '#fff', '#bfe');
    c.beginPath(); c.moveTo(42, 0); c.bezierCurveTo(24, -20, -8, -15, -28, f * .4); c.lineTo(-48, -14 + f); c.quadraticCurveTo(-40, f, -48, 14 + f); c.lineTo(-28, f * .4); c.bezierCurveTo(-8, 15, 24, 18, 42, 0); c.fill();
    this.dot(c, 27, -3, 3.2, '#123');
  },

  coral(c, k) {
    const R = seeded(31 + k * 7), pal = [['#ff8f7a', '#ffd9a8'], ['#58d6c4', '#d8fff0'], ['#b98cff', '#ffc4ec']][k]; c.lineCap = 'round'; c.translate(0, 150); c.scale(.86, .86); c.translate(0, -150);
    this.dot(c, 0, 70, 140, this.rad(c, 0, 70, 140, this.mix(pal[0], pal[0], 0, .3), this.mix(pal[0], pal[0], 0, 0)));
    if (k === 1) {                                  // трубчатые губки
      for (let i = 0; i < 7; i++) { const x = -78 + i * 26 + R(-6, 6), h = 80 + R(120), w = 15 + R(8); c.fillStyle = this.grad(c, x - w, 0, x + w, 0, '#1d6f74', '#46c0b0', '#1a5c66'); c.beginPath(); c.moveTo(x - w * .7, 150); c.quadraticCurveTo(x - w * 1.2, 150 - h * .5, x - w, 150 - h); c.lineTo(x + w, 150 - h); c.quadraticCurveTo(x + w * 1.1, 150 - h * .5, x + w * .7, 150); c.fill(); c.fillStyle = pal[1]; c.beginPath(); c.ellipse(x, 150 - h, w, 6, 0, 0, TAU); c.fill(); c.fillStyle = '#0c3a44'; c.beginPath(); c.ellipse(x, 150 - h, w * .6, 3.4, 0, 0, TAU); c.fill(); }
      return;
    }
    const br = (x, y, a, l, w) => {
      const x1 = x + Math.cos(a) * l, y1 = y + Math.sin(a) * l; c.lineWidth = w; c.strokeStyle = this.mix(pal[0], pal[1], clamp(1 - w / 20), .96); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a + .3) * l * .5, y + Math.sin(a + .3) * l * .5, x1, y1); c.stroke();
      if (w < 6) { this.dot(c, x1, y1, w * .95, '#fffbe8'); return; }
      const n = 2 + (R() > .55); for (let i = 0; i < n; i++) br(x1, y1, a + (i - (n - 1) / 2) * R(.5, .85) + R(-.15, .15), l * R(.66, .84), w * .7);
    };
    if (k === 0) for (const [x, a] of [[-34, -1.85], [4, -1.5], [40, -1.2]]) br(x, 150, a, 42, 17);
    else for (const [x, a] of [[-30, -1.85], [30, -1.3]]) br(x, 150, a, 56, 18);
  },
  kelp(c) {
    const p = []; for (let i = 0; i <= 10; i++) p.push([Math.sin(i * 1.1) * 6, 205 - i * 40]);
    for (let i = 0; i < 12; i++) { const y = 180 - i * 32, s = i % 2 ? 1 : -1, l = 36 - i * .9; c.fillStyle = this.grad(c, 0, 0, s * l, 0, '#1a6b62', '#6ad6a4'); c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(s * l * .5, y - 32, s * l, y - 34); c.quadraticCurveTo(s * l * .8, y - 4, 0, y); c.fill(); }
    c.strokeStyle = '#1f7f70'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); this.curve(c, p); c.stroke();
  },
  current(c) {
    c.lineCap = 'round';
    for (const [w, a] of [[26, .1], [14, .22], [6, .95]]) { c.strokeStyle = `rgba(190,255,240,${a})`; c.lineWidth = w; c.beginPath(); c.ellipse(0, 0, 44, 104, 0, 0, TAU); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 9; c.lineJoin = 'round'; for (const x of [-22, 6]) { c.beginPath(); c.moveTo(x - 6, -30); c.lineTo(x + 18, 0); c.lineTo(x - 6, 30); c.stroke(); }
  },

  whaleBig(c) {
    c.lineCap = c.lineJoin = 'round';
    const top = '#16406a', midc = '#2d79a4';
    /* хвост */
    c.fillStyle = this.grad(c, -580, -120, -380, 60, '#2d79a4', '#123556'); c.beginPath(); c.moveTo(-370, 4); c.bezierCurveTo(-450, -16, -500, -60, -588, -150); c.bezierCurveTo(-570, -60, -540, -20, -506, 14); c.bezierCurveTo(-540, 34, -566, 70, -578, 130); c.bezierCurveTo(-510, 90, -440, 60, -370, 44); c.fill();
    const body = () => { c.beginPath(); c.moveTo(562, 40); c.bezierCurveTo(566, -90, 410, -178, 190, -182); c.bezierCurveTo(-60, -186, -230, -92, -420, -14); c.lineTo(-420, 42); c.bezierCurveTo(-250, 84, -90, 186, 160, 206); c.bezierCurveTo(380, 218, 556, 176, 562, 40); c.closePath(); };
    c.fillStyle = this.grad(c, 0, -190, 0, 210, midc, top, '#0e2c4c'); body(); c.fill();
    c.save(); body(); c.clip();
    /* брюхо с бороздами */
    c.fillStyle = this.grad(c, 0, 40, 0, 220, '#d6f2ee', '#8cc3cf'); c.beginPath(); c.moveTo(570, 44); c.bezierCurveTo(420, 92, 260, 66, 120, 90); c.bezierCurveTo(0, 112, -150, 92, -420, 24); c.lineTo(-420, 260); c.lineTo(600, 260); c.fill();
    c.strokeStyle = 'rgba(30,86,120,.5)'; c.lineWidth = 5; for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(540 - i * 12, 74 + i * 20); c.bezierCurveTo(380, 104 + i * 19, 220, 92 + i * 20, 60 - i * 20, 118 + i * 17); c.stroke(); }
    c.fillStyle = this.grad(c, 0, -190, 0, -60, 'rgba(180,240,255,.5)', 'rgba(180,240,255,0)'); c.fillRect(-460, -200, 1060, 160);
    /* звёздная карта на спине */
    const R = seeded(77); for (let i = 0; i < 90; i++) { const x = R(-330, 470), y = R(-165, 40), r = R(1.5, 6.5); this.dot(c, x, y, r * 2.6, `rgba(150,235,255,${.14})`); this.dot(c, x, y, r, 'rgba(226,252,255,.95)'); }
    c.strokeStyle = 'rgba(200,246,255,.4)'; c.lineWidth = 2.5; c.beginPath(); [[-200, -40], [-120, -90], [-10, -80], [70, -130], [170, -100], [260, -140], [350, -90]].forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(12,38,64,.75)'; c.lineWidth = 6; c.beginPath(); c.moveTo(556, 42); c.bezierCurveTo(470, 84, 400, 64, 352, 46); c.stroke();
    this.dot(c, 330, 14, 17, '#071a2c'); this.dot(c, 335, 9, 6, '#fff'); c.strokeStyle = 'rgba(200,240,250,.5)'; c.lineWidth = 4; c.beginPath(); c.arc(330, 14, 26, -2.6, -.7); c.stroke();
    /* плавник */
    c.fillStyle = this.grad(c, 160, 90, 60, 250, '#1c5580', '#4aa6c4'); c.beginPath(); c.moveTo(220, 84); c.bezierCurveTo(230, 160, 120, 240, 20, 252); c.bezierCurveTo(50, 200, 70, 140, 120, 88); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(190,240,255,.45)'; c.lineWidth = 4; c.stroke();
  },

  /* ───────── Пловец ───────── */
  initHero() { this.hero = document.createElement('canvas'); this.hero.width = this.hero.height = this.S; this.hctx = this.hero.getContext('2d'); },
  /* s: t — время, flap −1…1 — взмах, bend — изгиб, fever 0…1, dim 0…1 */
  drawHero(id, s, ctx = this.hctx, S = this.S) {
    const c = ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, S, S); c.translate(S / 2, S / 2); c.scale(S / 512, S / 512);
    c.lineCap = c.lineJoin = 'round';
    this[id === 'dawn' ? 'manta' : id](c, s, id === 'dawn');
  },
  spine(n, x0, x1, amp, ph, k, bend) { const p = []; for (let i = 0; i <= n; i++) { const s = i / n; p.push([lerp(x0, x1, s), Math.sin(ph - s * k) * amp * Math.pow(s, 1.4) + bend * s * s * 90]); } return p; },
  outline(sp, up, dn) {
    const a = [], b = [], n = sp.length - 1;
    for (let i = 0; i <= n; i++) {
      const p = sp[Math.max(0, i - 1)], q = sp[Math.min(n, i + 1)]; let dx = q[0] - p[0], dy = q[1] - p[1]; const l = Math.hypot(dx, dy); dx /= l; dy /= l; const s = i / n;
      a.push([sp[i][0] - dy * -up(s), sp[i][1] + dx * up(s)]); b.push([sp[i][0] - dy * dn(s), sp[i][1] + dx * -dn(s)]);
    }
    return { a, b };
  },
  eye(c, x, y, r, iris = '#0a1c2c') { this.dot(c, x, y, r * 1.28, 'rgba(255,255,255,.9)'); this.dot(c, x + r * .1, y, r, iris); this.dot(c, x + r * .42, y - r * .42, r * .4, '#fff'); this.dot(c, x - r * .25, y + r * .42, r * .18, 'rgba(255,255,255,.85)'); },
  glowDot(c, x, y, r, col, a = 1) { c.globalAlpha = a * .4; this.dot(c, x, y, r * 2.7, this.rad(c, x, y, r * 2.7, col, 'rgba(255,255,255,0)')); c.globalAlpha = a; this.dot(c, x, y, r, '#fff'); c.globalAlpha = 1; },

  manta(c, s, dawn) {
    const P = dawn ? { a: '#7c2f63', b: '#ff8f8a', c: '#ffd39a', belly: '#fff3e2', far: '#5a2450', g: '#ffd9a0', rim: '#ffe9c4' }
                   : { a: '#123a63', b: '#2a86a8', c: '#7fe0dc', belly: '#f2fbf6', far: '#0e2c50', g: '#9ff4ff', rim: '#c9fbff' };
    const f = s.flap, b = s.bend;
    const wing = (tx, ty, near) => {
      const lead = near ? 8 : -10, w = { p() { c.beginPath(); c.moveTo(92, lead); c.bezierCurveTo(78, lead + ty * .42, tx + 84, ty * 1.02, tx, ty); c.bezierCurveTo(tx + 26, ty * .62, -34, ty * .2 + lead, -98, 6); c.quadraticCurveTo(0, near ? 22 : -16, 92, lead); c.closePath(); } };
      return w;
    };
    const ny = 46 - 120 * f + 40 * (1 - Math.abs(f)), fy = -44 - 78 * f, ntx = -52 - Math.abs(f) * 14, ftx = -30 - Math.abs(f) * 12;
    /* дальнее крыло */
    let w = wing(ftx, fy, false); w.p(); c.fillStyle = this.grad(c, 0, -10, ftx, fy, P.a, P.far, P.b); c.fill();
    c.strokeStyle = this.mix(P.rim, P.rim, 0, .45); c.lineWidth = 3; c.beginPath(); c.moveTo(92, -10); c.bezierCurveTo(78, -10 + fy * .42, ftx + 84, fy * 1.02, ftx, fy); c.stroke();
    /* хвост */
    const tail = []; for (let i = 0; i <= 12; i++) { const q = i / 12; tail.push([-88 - q * 150, 4 + Math.sin(s.t * 5 - q * 3.6) * 13 * q + b * q * q * 60]); }
    for (const [lw, col] of [[9, P.a], [4, P.b], [1.6, P.rim]]) { c.lineWidth = lw; c.strokeStyle = this.grad(c, -88, 0, -240, 0, col, this.mix(P.g, P.g, 0, .25)); c.beginPath(); this.curve(c, tail); c.stroke(); }
    this.glowDot(c, tail[12][0], tail[12][1], 5, P.g);
    /* тело */
    c.fillStyle = this.grad(c, 0, -42, 0, 40, P.b, P.a, [.62, P.a], [.64, P.belly], [1, P.belly]);
    c.beginPath(); c.moveTo(128, 2); c.bezierCurveTo(116, -26, 66, -42, 10, -38); c.bezierCurveTo(-40, -34, -78, -12, -108, 4); c.bezierCurveTo(-70, 26, -20, 38, 40, 34); c.bezierCurveTo(90, 32, 122, 22, 128, 2); c.fill();
    c.fillStyle = this.grad(c, 0, -40, 0, 0, this.mix(P.c, P.c, 0, .7), this.mix(P.c, P.c, 0, 0)); c.beginPath(); c.moveTo(118, -10); c.bezierCurveTo(92, -34, 40, -40, 0, -36); c.bezierCurveTo(-40, -30, -70, -14, -92, 0); c.bezierCurveTo(-40, -18, 50, -22, 118, -10); c.fill();
    /* головные плавники */
    for (const [y, sgn, col] of [[-8, -1, P.a], [12, 1, P.b]]) { c.fillStyle = col; c.beginPath(); c.moveTo(108, y - 9); c.bezierCurveTo(136, y - 12 + sgn * 2, 158, y - 4 + sgn * 6 + f * 4, 164, y + sgn * 9 + f * 5); c.bezierCurveTo(148, y + 9 + sgn * 3, 128, y + 12, 104, y + 9); c.closePath(); c.fill(); }
    this.eye(c, 98, -3, 9.5);
    c.strokeStyle = this.mix(P.a, P.a, 0, .55); c.lineWidth = 3; c.beginPath(); c.moveTo(116, 14); c.quadraticCurveTo(104, 23, 88, 19); c.stroke();
    this.dot(c, 86, 9, 6, 'rgba(255,140,140,.45)');
    /* ближнее крыло: снизу светлое, сверху тёмное */
    const up = smooth(.1, .75, f); w = wing(ntx, ny, true); w.p();
    c.fillStyle = this.grad(c, 20, 10, ntx, ny, this.mix(P.a, P.belly, up), this.mix(P.b, P.belly, up), this.mix(P.c, P.b, up)); c.fill();
    c.save(); c.clip(); c.strokeStyle = this.mix(P.a, P.b, up, .28); c.lineWidth = 5;
    for (let i = 0; i < 6; i++) { const x = 62 - i * 26; c.beginPath(); c.moveTo(x, 14); c.quadraticCurveTo(lerp(x, ntx, .5) + 14, lerp(12, ny, .5), lerp(x, ntx, .93), lerp(12, ny, .93)); c.stroke(); }
    c.restore();
    c.strokeStyle = P.rim; c.lineWidth = 4; c.beginPath(); c.moveTo(92, 8); c.bezierCurveTo(78, 8 + ny * .42, ntx + 84, ny * 1.02, ntx, ny); c.stroke();
    /* созвездие на крыле */
    const wp = (u, v) => [lerp(lerp(64, -66, u), ntx + 4, v), lerp(12, ny, v) + 3];
    const D = [[.12, .22, 5], [.4, .16, 4], [.7, .2, 5], [.2, .5, 4.4], [.55, .46, 5.6], [.34, .74, 4], [.86, .1, 3.4]];
    c.strokeStyle = this.mix(P.g, P.g, 0, .55); c.lineWidth = 1.8; c.beginPath(); [0, 1, 4, 5, 3, 0].forEach((k, i) => { const q = wp(D[k][0], D[k][1]); i ? c.lineTo(...q) : c.moveTo(...q); }); c.stroke();
    for (const d of D) { const q = wp(d[0], d[1]); this.glowDot(c, q[0], q[1], d[2] * (1 + s.fever * .3), P.g); }
    for (let i = 0; i < 5; i++) this.glowDot(c, 40 - i * 28, -26 + Math.pow(i - 1, 2) * 1.7, 3.2 - i * .3, P.g, .9);
  },

  dolphin(c, s) {
    const f = s.flap, sp = this.spine(22, 150, -142, 30, s.t * 7, 2.7, s.bend * .7);
    const prof = (u, k) => k * Math.pow(Math.sin(Math.PI * Math.pow(u * .975, .56)), .74);
    const o = this.outline(sp, u => -prof(u, 40), u => -prof(u, 34) - 3 * smooth(0, .1, u) * (1 - u));
    const tl = sp[22], tp = sp[20], ta = Math.atan2(tl[1] - tp[1], tl[0] - tp[0]);
    c.save(); c.translate(tl[0] + 6, tl[1]); c.rotate(ta); c.fillStyle = this.grad(c, 0, -40, 40, 40, '#a8c6e4', '#4a6e96'); const q = .55 + .45 * Math.abs(f); c.beginPath(); c.moveTo(-14, 0); c.bezierCurveTo(16, -10 * q, 30, -44 * q, 62, -58 * q); c.bezierCurveTo(56, -26 * q, 50, -8, 42, 0); c.bezierCurveTo(50, 8, 56, 22 * q, 58, 44 * q); c.bezierCurveTo(28, 34 * q, 14, 10 * q, -14, 0); c.fill(); c.restore();
    const dm = sp[10]; c.fillStyle = this.grad(c, 0, -90, 0, -30, '#bcd6ee', '#54789f'); c.beginPath(); c.moveTo(dm[0] + 34, dm[1] - 33); c.bezierCurveTo(dm[0] + 14, dm[1] - 58, dm[0] - 14, dm[1] - 82, dm[0] - 44, dm[1] - 86); c.bezierCurveTo(dm[0] - 30, dm[1] - 60, dm[0] - 32, dm[1] - 40, dm[0] - 30, dm[1] - 28); c.fill();
    const body = () => { c.beginPath(); this.curve(c, o.a); this.curve(c, o.b.slice().reverse(), false); c.closePath(); };
    /* клюв */
    c.fillStyle = '#86a8cc'; c.beginPath(); c.moveTo(132, -12); c.bezierCurveTo(160, -10, 188, -2, 192, 5); c.bezierCurveTo(186, 14, 160, 17, 130, 18); c.fill();
    c.fillStyle = this.grad(c, 0, -44, 0, 40, '#cfe4f8', '#7ea2c8', '#4c719a', [.62, '#5d84ac'], [.66, '#f6fbff'], [1, '#dfeefa']); body(); c.fill();
    c.save(); body(); c.clip(); c.fillStyle = 'rgba(248,252,255,.95)'; c.beginPath(); c.moveTo(160, 8); c.bezierCurveTo(90, 12, 40, 6, -20, 16); c.bezierCurveTo(-70, 24, -100, 20, -150, 30); c.lineTo(-150, 90); c.lineTo(170, 90); c.fill();
    c.fillStyle = 'rgba(60,92,132,.55)'; c.beginPath(); c.moveTo(96, 6); c.bezierCurveTo(60, 14, 30, 16, 6, 30); c.bezierCurveTo(20, 6, 60, -4, 96, 2); c.fill(); c.restore();
    c.strokeStyle = '#3f5f86'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(188, 6); c.quadraticCurveTo(150, 12, 124, 4); c.stroke();
    this.eye(c, 112, -6, 7.5);
    c.fillStyle = this.grad(c, 60, 20, 20, 90, '#54789f', '#a8c6e4'); c.save(); c.translate(58, 20); c.rotate(.25 + f * .5); c.beginPath(); c.moveTo(18, 0); c.bezierCurveTo(12, 30, -20, 62, -48, 68); c.bezierCurveTo(-40, 40, -30, 14, -20, 2); c.fill(); c.restore();
    /* луна на боку */
    const m = sp[8]; c.save(); c.translate(m[0], m[1] - 14); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 11, .6, 5.4); c.quadraticCurveTo(-3, 0, 9, 6); c.fill(); c.restore();
    for (let i = 0; i < 6; i++) { const p = sp[11 + i]; this.glowDot(c, p[0], p[1] - 16 + i * 1.6, 3.4 - i * .3, '#d9ecff'); }
  },

  flyfish(c, s) {
    const f = s.flap, sp = this.spine(20, 140, -120, 20, s.t * 9, 3, s.bend * .8);
    const prof = (u, k) => k * Math.pow(Math.sin(Math.PI * Math.pow(u * .97, .6)), .7), o = this.outline(sp, u => -prof(u, 34), u => -prof(u, 32));
    const fin = (x, y, ang, L, n, a) => {
      c.save(); c.translate(x, y); c.rotate(ang); c.globalAlpha = a;
      c.beginPath(); c.moveTo(0, 0); for (let i = 0; i <= n; i++) { const q = -.72 + i / n * 1.05, l = L * (1 - .42 * i / n); c.lineTo(-Math.cos(q) * l, Math.sin(q) * l); if (i < n) { const q2 = -.72 + (i + .5) / n * 1.05; c.quadraticCurveTo(-Math.cos(q2) * l * .9, Math.sin(q2) * l * .9, -Math.cos(-.72 + (i + 1) / n * 1.05) * l * .97, Math.sin(-.72 + (i + 1) / n * 1.05) * l * .97); } } c.closePath();
      c.fillStyle = this.rad(c, 0, 0, L, '#ff7a4c', 'rgba(255,150,80,.9)', 'rgba(255,214,130,.82)', 'rgba(255,240,190,.75)'); c.fill();
      c.strokeStyle = 'rgba(255,250,226,.85)'; c.lineWidth = 2.4; for (let i = 0; i <= n; i++) { const q = -.72 + i / n * 1.05, l = L * (1 - .42 * i / n); c.beginPath(); c.moveTo(0, 0); c.lineTo(-Math.cos(q) * l, Math.sin(q) * l); c.stroke(); }
      for (let i = 0; i < n; i++) { const q = -.66 + i / n * 1.0; this.dot(c, -Math.cos(q) * L * .62, Math.sin(q) * L * .62 * (1 - .2 * i / n), 5, 'rgba(190,50,40,.75)'); }
      c.restore();
    };
    fin(58, -14, .72 + f * .5, 150, 7, .7);
    const t = sp[20], ta = Math.atan2(t[1] - sp[18][1], t[0] - sp[18][0]);
    c.save(); c.translate(t[0] + 4, t[1]); c.rotate(ta); c.fillStyle = this.grad(c, 0, 0, 80, 0, '#f0693f', '#ffd98c'); c.beginPath(); c.moveTo(-10, 0); c.bezierCurveTo(20, -14, 40, -40, 78, -56); c.bezierCurveTo(60, -20, 52, 0, 60, 14); c.bezierCurveTo(74, 40, 82, 60, 92, 74); c.bezierCurveTo(50, 56, 20, 18, -10, 0); c.fill(); c.restore();
    const body = () => { c.beginPath(); this.curve(c, o.a); this.curve(c, o.b.slice().reverse(), false); c.closePath(); };
    c.fillStyle = this.grad(c, 0, -36, 0, 36, '#8c2434', '#e0523c', '#ff9a58', '#ffe9c0', '#fffaf0'); body(); c.fill();
    c.save(); body(); c.clip(); c.strokeStyle = 'rgba(255,236,190,.4)'; c.lineWidth = 2.5; for (let i = 0; i < 11; i++) for (let j = -2; j < 2; j++) { c.beginPath(); c.arc(70 - i * 17 + (j & 1) * 8, j * 12 + 4, 10, -1.2, 1.2); c.stroke(); } c.restore();
    c.fillStyle = '#e0523c'; c.beginPath(); c.moveTo(20, -30); c.bezierCurveTo(-10, -66, -50, -62, -74, -46); c.quadraticCurveTo(-54, -30, -60, -18); c.fill();
    c.strokeStyle = 'rgba(120,28,40,.6)'; c.lineWidth = 3; c.beginPath(); c.arc(74, 0, 27, -1, 1.1); c.stroke();
    this.eye(c, 106, -6, 11); c.strokeStyle = '#a33a34'; c.lineWidth = 3; c.beginPath(); c.moveTo(136, 7); c.quadraticCurveTo(126, 13, 116, 10); c.stroke();
    fin(52, 6, -.05 - f * .75, 168, 8, .93);
    for (let i = 0; i < 6; i++) { const p = sp[6 + i * 2]; this.glowDot(c, p[0], p[1] - 4, 3.4, '#ffe2a6'); }
  },

  whale(c, s) {
    const f = s.flap, sp = this.spine(20, 132, -140, 22, s.t * 4.4, 2.3, s.bend * .7);
    const o = this.outline(sp, u => -(u < .5 ? 62 * Math.pow(Math.sin(Math.PI * u), .5) : 62 * Math.pow(clamp(1 - (u - .5) * 1.86), .8)), u => -(u < .42 ? 58 * Math.pow(Math.sin(Math.PI * u * 1.18), .5) : 58 * Math.pow(clamp(1 - (u - .42) * 1.6), .9)));
    const t = sp[20], ta = Math.atan2(t[1] - sp[17][1], t[0] - sp[17][0]), q = .6 + .4 * f;
    c.save(); c.translate(t[0] + 8, t[1]); c.rotate(ta); c.fillStyle = this.grad(c, 0, -40, 60, 40, '#7f92f0', '#39429a'); c.beginPath(); c.moveTo(-22, -7); c.bezierCurveTo(10, -14, 34, -40 * q, 66, -66 * q); c.bezierCurveTo(68, -34 * q, 56, -10, 44, 0); c.bezierCurveTo(56, 10, 62, 28 * q, 58, 52 * q); c.bezierCurveTo(34, 40 * q, 8, 16, -22, 7); c.fill(); c.restore();
    const body = () => { c.beginPath(); this.curve(c, o.a); this.curve(c, o.b.slice().reverse(), false); c.closePath(); };
    c.fillStyle = this.grad(c, 0, -64, 0, 60, '#8ea0ff', '#4d5cc4', '#2c3488', '#232a72'); body(); c.fill();
    c.save(); body(); c.clip(); c.fillStyle = this.grad(c, 0, 10, 0, 62, '#fff6ec', '#e2d8ff'); c.beginPath(); c.moveTo(150, 14); c.bezierCurveTo(100, 34, 50, 14, 10, 26); c.bezierCurveTo(-30, 36, -70, 30, -128, 8 + sp[17][1]); c.lineTo(-128, 90); c.lineTo(160, 90); c.fill();
    c.strokeStyle = 'rgba(80,80,170,.4)'; c.lineWidth = 3; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(132 - i * 8, 28 + i * 9); c.bezierCurveTo(90, 42 + i * 8, 50, 30 + i * 9, 14 - i * 8, 40 + i * 6); c.stroke(); }
    c.fillStyle = 'rgba(220,228,255,.35)'; c.beginPath(); c.ellipse(40, -52, 90, 14, -.06, 0, TAU); c.fill(); c.restore();
    this.eye(c, 92, 2, 11); this.dot(c, 80, 20, 9, 'rgba(255,130,160,.5)');
    c.strokeStyle = '#2a2f78'; c.lineWidth = 3.4; c.beginPath(); c.moveTo(130, 16); c.quadraticCurveTo(112, 28, 96, 22); c.stroke();
    c.save(); c.translate(36, 34); c.rotate(.2 + f * .55); c.fillStyle = this.grad(c, 0, 0, -40, 60, '#3a449e', '#8ea0ff'); c.beginPath(); c.moveTo(20, -4); c.bezierCurveTo(18, 30, -16, 62, -52, 66); c.bezierCurveTo(-48, 34, -34, 10, -16, -4); c.fill(); c.restore();
    const D = [[62, -36, 5], [30, -26, 4], [8, -44, 5.5], [-22, -28, 4.5], [-48, -34, 3.6], [-66, -12, 4], [40, -50, 3]];
    c.strokeStyle = 'rgba(214,224,255,.55)'; c.lineWidth = 2; c.beginPath(); D.slice(0, 6).forEach((d, i) => i ? c.lineTo(d[0], d[1]) : c.moveTo(d[0], d[1])); c.stroke();
    for (const d of D) this.glowDot(c, d[0], d[1], d[2], '#dfe6ff');
  },

  koi(c, s) {
    const f = s.flap, sp = this.spine(34, 112, -200, 34, s.t * 6, 5.4, s.bend * 1.1);
    const w = u => 27 * Math.pow(clamp(1 - u * .94), .62) * (u < .08 ? .74 + u * 3.2 : 1), o = this.outline(sp, u => -w(u), u => -w(u));
    /* гребень */
    c.fillStyle = this.grad(c, 100, 0, -200, 0, '#ffcf6a', '#ff8a4c', '#ffe0a0'); c.beginPath(); c.moveTo(...o.a[3]); for (let i = 3; i < 33; i++) { const p = o.a[i], h = (15 + 7 * Math.sin(i * 1.7 + s.t * 6)) * (1 - i / 46); c.lineTo(p[0] - 9, p[1] - h); c.lineTo(o.a[i + 1][0], o.a[i + 1][1]); } c.fill();
    /* хвост-вуаль */
    const t = sp[34], ta = Math.atan2(t[1] - sp[31][1], t[0] - sp[31][0]);
    for (const [r, L, a] of [[-.5, 56, .85], [.1, 66, .95], [.62, 54, .8]]) { c.save(); c.translate(t[0] + 6, t[1]); c.rotate(ta + r * (.8 + .3 * f)); c.globalAlpha = a; c.fillStyle = this.grad(c, 0, 0, L, 0, '#ff7a4c', '#ffe6a8'); c.beginPath(); c.moveTo(-8, 0); c.bezierCurveTo(16, -18, L * .7, -14, L, Math.sin(s.t * 6) * 8); c.bezierCurveTo(L * .6, 12, 18, 16, -8, 0); c.fill(); c.restore(); }
    const body = () => { c.beginPath(); this.curve(c, o.a); this.curve(c, o.b.slice().reverse(), false); c.closePath(); };
    const g = c.createLinearGradient(120, 0, -200, 0); [[0, '#fff8ec'], [.12, '#fff8ec'], [.17, '#f2543c'], [.33, '#f2543c'], [.38, '#fff8ec'], [.52, '#fff8ec'], [.57, '#ff7a3c'], [.7, '#ff7a3c'], [.76, '#fff8ec'], [1, '#ffe6b8']].forEach(q => g.addColorStop(q[0], q[1]));
    c.fillStyle = g; body(); c.fill();
    c.save(); body(); c.clip();
    c.strokeStyle = 'rgba(190,60,40,.28)'; c.lineWidth = 2.4; for (let i = 3; i < 32; i++) for (let j = -1; j <= 1; j++) { const p = sp[i]; c.beginPath(); c.arc(p[0], p[1] + j * 15 + (i & 1) * 7, 9, -1.3, 1.3); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 7; c.beginPath(); this.curve(c, o.a.map(p => [p[0], p[1] + 8])); c.stroke();
    c.strokeStyle = 'rgba(150,50,50,.2)'; c.lineWidth = 12; c.beginPath(); this.curve(c, o.b); c.stroke(); c.restore();
    /* голова */
    c.fillStyle = this.grad(c, 0, -34, 0, 34, '#fffdf6', '#ffe9cc'); c.beginPath(); c.moveTo(70, -28); c.bezierCurveTo(104, -40, 134, -26, 150, -8); c.bezierCurveTo(164, 0, 164, 12, 152, 16); c.bezierCurveTo(126, 28, 100, 32, 70, 26); c.bezierCurveTo(60, 10, 60, -12, 70, -28); c.fill();
    c.fillStyle = '#f2543c'; c.beginPath(); c.ellipse(100, -24, 22, 9, .12, 0, TAU); c.fill();
    c.strokeStyle = '#e0a03c'; for (const [x, y, k] of [[96, -30, 1], [84, -28, .84]]) { c.lineWidth = 6; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - 14, y - 22 * k, x - 34, y - 30 * k, x - 52, y - 32 * k); c.stroke(); c.lineWidth = 4; c.beginPath(); c.moveTo(x - 22, y - 23 * k); c.lineTo(x - 26, y - 42 * k); c.stroke(); }
    c.fillStyle = '#ffb858'; for (const [y, r] of [[-12, -.3], [2, .1], [16, .5]]) { c.save(); c.translate(72, y); c.rotate(r + f * .1); c.beginPath(); c.moveTo(6, -8); c.quadraticCurveTo(-24, -10, -42, 0); c.quadraticCurveTo(-22, 8, 6, 8); c.fill(); c.restore(); }
    this.eye(c, 118, -6, 9.5, '#5a1a10');
    c.strokeStyle = '#c24a34'; c.lineWidth = 3; c.beginPath(); c.moveTo(156, 11); c.quadraticCurveTo(140, 18, 124, 14); c.stroke(); this.dot(c, 153, -1, 2.4, '#c24a34');
    c.strokeStyle = '#ffcf6a'; c.lineWidth = 3.6; for (const k of [-1, 1]) { const p = [[150, 6 + k * 3]]; for (let i = 1; i < 8; i++) p.push([150 + 24 * Math.sin(i * .5) - i * 14, 10 + k * (8 + i * 6) + Math.sin(s.t * 5 - i * .7) * i * 1.8]); c.beginPath(); this.curve(c, p); c.stroke(); }
    for (let i = 0; i < 7; i++) { const p = sp[8 + i * 3]; this.glowDot(c, p[0], p[1], 3.4, '#ffe2a0'); }
  }
};
