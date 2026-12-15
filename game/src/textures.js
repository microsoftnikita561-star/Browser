// Procedural PBR-ish textures drawn on canvases: facades (color + emissive + roughness), ground, roofs.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function tex(c, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// speckle noise over a canvas region
function noise(ctx, w, h, r, amount, alpha = 0.08, size = 1) {
  for (let i = 0; i < amount; i++) {
    const v = r() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${r() * alpha})`;
    const s = size * (0.5 + r() * 1.5);
    ctx.fillRect(r() * w, r() * h, s, s);
  }
}

function blotches(ctx, w, h, r, n, alpha, dark = true) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = 20 + r() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const c = dark ? '0,0,0' : '255,255,255';
    g.addColorStop(0, `rgba(${c},${alpha * r()})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

// ---------------------------------------------------------------- facades
// Each style yields {mid, ground, cornice} texture sets. A set = {map, emissiveMap, roughnessMap}.
// mid: 4 bays x 4 floors on 1024x1024. ground: 4 bays x 1 floor on 1024x320. cornice: 256x64 strip.

const GLASS_DAY = ['#2c3a4a', '#34485c', '#263442', '#3b5066', '#2f4152'];
const LIT = ['#ffd9a0', '#ffe7bf', '#ffc980', '#fff1d6', '#e8f0ff'];

class Painter {
  constructor(w, h, seed) {
    this.w = w; this.h = h; this.r = rng(seed);
    this.c = canvas(w, h); this.e = canvas(w >> 1, h >> 1); this.m = canvas(w >> 2, h >> 2);
    this.x = this.c.getContext('2d'); this.ex = this.e.getContext('2d'); this.mx = this.m.getContext('2d');
    this.ex.fillStyle = '#000'; this.ex.fillRect(0, 0, w, h);
    this.ex.scale(0.5, 0.5); this.mx.scale(0.25, 0.25);
    // roughness in G, metalness in B
    this.mx.fillStyle = 'rgb(0,235,0)'; this.mx.fillRect(0, 0, w, h);
  }
  wall(color, x = 0, y = 0, w = this.w, h = this.h) {
    this.x.fillStyle = color; this.x.fillRect(x, y, w, h);
  }
  rough(x, y, w, h, rough, metal = 0) {
    this.mx.fillStyle = `rgb(0,${Math.round(rough * 255)},${Math.round(metal * 255)})`;
    this.mx.fillRect(x, y, w, h);
  }
  // a pane of glass; litChance controls night lighting
  glass(x, y, w, h, litChance = 0.35, opts = {}) {
    const r = this.r, c = this.x;
    const base = opts.color || GLASS_DAY[(r() * GLASS_DAY.length) | 0];
    const g = c.createLinearGradient(x, y, x + w * 0.3, y + h);
    g.addColorStop(0, base); g.addColorStop(0.5, shade(base, 1.25)); g.addColorStop(1, shade(base, 0.8));
    c.fillStyle = g; c.fillRect(x, y, w, h);
    // curtains / blinds
    const k = r();
    if (!opts.noCurtain) {
      if (k < 0.3) {
        c.fillStyle = `rgba(235,230,215,${0.35 + r() * 0.3})`;
        const cw = w * (0.18 + r() * 0.15);
        c.fillRect(x, y, cw, h); c.fillRect(x + w - cw, y, cw, h);
      } else if (k < 0.45) {
        c.fillStyle = `rgba(225,225,225,${0.3 + r() * 0.3})`;
        c.fillRect(x, y, w, h * (0.2 + r() * 0.5));
      } else if (k < 0.52) {
        c.fillStyle = 'rgba(60,110,60,0.55)';
        c.beginPath(); c.ellipse(x + w * (0.3 + r() * 0.4), y + h * 0.93, w * 0.2, h * 0.12, 0, 0, 7); c.fill();
      }
    }
    // sky reflection streak
    c.fillStyle = 'rgba(190,215,240,0.10)';
    c.beginPath(); c.moveTo(x, y + h * 0.55); c.lineTo(x + w, y + h * 0.15); c.lineTo(x + w, y + h * 0.4); c.lineTo(x, y + h * 0.8); c.fill();
    this.rough(x, y, w, h, 0.08, 0.0);
    if (r() < litChance) {
      const col = opts.litColor || LIT[(r() * LIT.length) | 0];
      const eg = this.ex.createLinearGradient(x, y, x, y + h);
      eg.addColorStop(0, col); eg.addColorStop(1, shade(col, 0.6));
      this.ex.fillStyle = eg; this.ex.fillRect(x, y, w, h);
      if (r() < 0.5) { this.ex.fillStyle = 'rgba(0,0,0,0.35)'; this.ex.fillRect(x, y, w * 0.25, h); this.ex.fillRect(x + w * 0.75, y, w * 0.25, h); }
    } else {
      this.ex.fillStyle = 'rgba(40,50,70,0.5)'; this.ex.fillRect(x, y, w, h);
    }
  }
  frame(x, y, w, h, color, t = 3) {
    const c = this.x; c.strokeStyle = color; c.lineWidth = t; c.strokeRect(x + t / 2, y + t / 2, w - t, h - t);
    this.ex.strokeStyle = '#000'; this.ex.lineWidth = t; this.ex.strokeRect(x + t / 2, y + t / 2, w - t, h - t);
  }
  bar(x, y, w, h, color) {
    this.x.fillStyle = color; this.x.fillRect(x, y, w, h);
    this.ex.fillStyle = '#000'; this.ex.fillRect(x, y, w, h);
    this.rough(x, y, w, h, 0.8);
  }
  shadowUnder(x, y, w, d = 8, a = 0.28) {
    const g = this.x.createLinearGradient(0, y, 0, y + d);
    g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    this.x.fillStyle = g; this.x.fillRect(x, y, w, d);
  }
  // window with frame, mullions and sill
  window(x, y, w, h, o = {}) {
    const fc = o.frame || '#f1efe9', t = o.t || 4;
    this.x.fillStyle = 'rgba(0,0,0,0.35)'; this.x.fillRect(x - 2, y - 2, w + 4, h + 4);
    this.glass(x, y, w, h, o.lit ?? 0.35, o);
    this.frame(x, y, w, h, fc, t);
    const cols = o.cols || 2, rows = o.rows || 1;
    for (let i = 1; i < cols; i++) this.bar(x + (w * i) / cols - t / 2, y, t, h, fc);
    if (o.transom) this.bar(x, y + h * o.transom - t / 2, w, t, fc);
    for (let i = 1; i < rows; i++) this.bar(x, y + (h * i) / rows - t / 2, w, t, fc);
    if (o.sill !== false) {
      this.bar(x - 6, y + h, w + 12, 7, o.sillColor || '#d9d6cf');
      this.shadowUnder(x - 6, y + h + 7, w + 12, 10, 0.25);
      // dirt streaks under the sill
      const r = this.r;
      for (let i = 0; i < 3; i++) {
        const sx = x + r() * w, len = 20 + r() * 50;
        const g = this.x.createLinearGradient(0, y + h + 7, 0, y + h + 7 + len);
        g.addColorStop(0, 'rgba(40,35,30,0.13)'); g.addColorStop(1, 'rgba(40,35,30,0)');
        this.x.fillStyle = g; this.x.fillRect(sx, y + h + 7, 3 + r() * 4, len);
      }
    }
  }
  weather(amount = 1) {
    const { x, w, h, r } = this;
    blotches(x, w, h, r, 14 * amount, 0.1, true);
    blotches(x, w, h, r, 8 * amount, 0.08, false);
    noise(x, w, h, r, 5000 * amount, 0.07, 1.2);
  }
  set() {
    return { map: tex(this.c), emissiveMap: tex(this.e), roughnessMap: tex(this.m, { srgb: false }) };
  }
}

function shade(hex, k) {
  const c = new THREE.Color(hex);
  c.r = Math.min(1, c.r * k); c.g = Math.min(1, c.g * k); c.b = Math.min(1, c.b * k);
  return '#' + c.getHexString();
}

const WALL = '#eceae4'; // near-white: tinted per building through vertex colours

function eachCell(p, cols, rows, fn) {
  const cw = p.w / cols, ch = p.h / rows;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) fn(i * cw, j * ch, cw, ch, i, j);
}

// ---- mid-floor painters -------------------------------------------------
const MID = {
  classic(p, v) {
    p.wall(WALL);
    eachCell(p, 4, 4, (x, y, w, h, i, j) => {
      const c = p.x;
      // pilaster between bays
      if (v !== 1) {
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y, 14, h);
        c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x + 14, y, 3, h);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x + w - 14, y, 14, h);
        c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(x + w - 17, y, 3, h);
      }
      // floor belt course
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(x, y + h - 12, w, 8);
      p.shadowUnder(x, y + h - 4, w, 6, 0.2);
      const ww = w * 0.42, wh = h * 0.62, wx = x + (w - ww) / 2, wy = y + h * 0.16;
      // surround
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(wx - 12, wy - 12, ww + 24, wh + 20);
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2; c.strokeRect(wx - 12, wy - 12, ww + 24, wh + 20);
      // pediment: alternate triangular / segmental / flat
      const kind = (i + j + v) % 3;
      c.fillStyle = 'rgba(255,255,255,0.7)';
      if (kind === 0) { c.beginPath(); c.moveTo(wx - 18, wy - 12); c.lineTo(wx + ww / 2, wy - 36); c.lineTo(wx + ww + 18, wy - 12); c.fill(); c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke(); }
      else if (kind === 1) { c.fillRect(wx - 18, wy - 22, ww + 36, 10); p.shadowUnder(wx - 18, wy - 12, ww + 36, 6, 0.3); }
      else { c.beginPath(); c.ellipse(wx + ww / 2, wy - 12, ww / 2 + 16, 20, 0, Math.PI, 0); c.fill(); c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke(); }
      p.window(wx, wy, ww, wh, { cols: 2, transom: 0.28, frame: v === 2 ? '#5a3d2b' : '#f4f2ec' });
      // small balcony on some
      if (v === 0 && j % 2 === 1 && i % 2 === 0) balcony(p, wx - 16, wy + wh - 26, ww + 32, 34);
    });
    p.weather(1);
  },
  plain(p, v) {
    p.wall(WALL);
    eachCell(p, 4, 4, (x, y, w, h, i, j) => {
      const ww = w * (v ? 0.5 : 0.44), wh = h * 0.52, wx = x + (w - ww) / 2, wy = y + h * 0.22;
      p.window(wx, wy, ww, wh, { cols: v ? 3 : 2, frame: '#f2f2f2', transom: v ? 0 : 0.3 });
      if (v === 0) { p.x.fillStyle = 'rgba(0,0,0,0.05)'; p.x.fillRect(x, y + h - 4, w, 3); }
    });
    p.weather(1.3);
  },
  soviet(p, v) {
    p.wall(v ? '#e3e1dc' : '#dedcd6');
    eachCell(p, 4, 4, (x, y, w, h, i, j) => {
      const c = p.x;
      // panel seams
      c.strokeStyle = 'rgba(60,60,60,0.35)'; c.lineWidth = 3; c.strokeRect(x + 1, y + 1, w - 2, h - 2);
      const ww = w * 0.6, wh = h * 0.5, wx = x + (w - ww) / 2, wy = y + h * 0.2;
      if ((i % 2 === 1) && v === 0) {
        // loggia / balcony bay
        p.window(x + w * 0.12, wy - 6, w * 0.76, wh + 10, { cols: 3, frame: '#e8e8e8', sill: false, lit: 0.4 });
        balcony(p, x + w * 0.06, wy + wh * 0.55, w * 0.88, h * 0.36, true);
      } else p.window(wx, wy, ww, wh, { cols: 3, frame: '#eeeeee' });
    });
    p.weather(2);
  },
  brick(p) {
    p.wall('#e6e0da');
    const c = p.x, r = p.r;
    for (let y = 0; y < p.h; y += 10) for (let x = (y / 10) % 2 ? -12 : 0; x < p.w; x += 24) {
      const k = 0.78 + r() * 0.22;
      c.fillStyle = `rgb(${235 * k | 0},${222 * k | 0},${214 * k | 0})`;
      c.fillRect(x + 1, y + 1, 22, 8);
    }
    eachCell(p, 4, 4, (x, y, w, h) => {
      const ww = w * 0.4, wh = h * 0.6, wx = x + (w - ww) / 2, wy = y + h * 0.2;
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.beginPath(); c.ellipse(wx + ww / 2, wy, ww / 2 + 8, 22, 0, Math.PI, 0); c.fill();
      p.window(wx, wy, ww, wh, { cols: 2, transom: 0.3, frame: '#f3f1ea' });
    });
    p.weather(1);
  },
  glass(p, v) {
    p.wall('#2b3b4a');
    const tint = v ? ['#2a5062', '#356a7c', '#27485a', '#3f7285'] : ['#31465c', '#3c5873', '#2a3d52', '#476888'];
    eachCell(p, 8, 4, (x, y, w, h) => {
      p.glass(x + 3, y + 3, w - 6, h * 0.72, 0.5, { color: tint[(p.r() * 4) | 0], noCurtain: p.r() < 0.7, litColor: p.r() < 0.6 ? '#e8f1ff' : '#fff2d8' });
      p.glass(x + 3, y + h * 0.72 + 6, w - 6, h * 0.28 - 9, 0.0, { color: shade(tint[0], 0.7), noCurtain: true });
      p.rough(x, y, w, h, 0.06, 0.3);
    });
    const c = p.x; c.fillStyle = v ? '#aeb6bb' : '#1d232b';
    for (let i = 0; i <= 8; i++) c.fillRect((i * p.w) / 8 - 3, 0, 6, p.h);
    for (let j = 0; j <= 4; j++) c.fillRect(0, (j * p.h) / 4 - 3, p.w, 6);
  },
  modern(p, v) {
    p.wall(v ? '#e9e9e6' : '#dcdad5');
    eachCell(p, 4, 4, (x, y, w, h, i) => {
      if (v) {
        p.window(x + 10, y + h * 0.18, w - 20, h * 0.52, { cols: 2, frame: '#3a3f45', sill: false, noCurtain: p.r() < 0.5, lit: 0.45 });
      } else {
        // ribbon windows
        p.glass(x, y + h * 0.2, w, h * 0.46, 0.45, { noCurtain: p.r() < 0.5 });
        p.bar(x + w / 2 - 2, y + h * 0.2, 4, h * 0.46, '#2f343a'); p.bar(x - 2, y + h * 0.2, 4, h * 0.46, '#2f343a');
        p.bar(x, y + h * 0.2 - 4, w, 4, '#c9c7c0'); p.bar(x, y + h * 0.66, w, 5, '#c9c7c0');
        p.shadowUnder(x, y + h * 0.66 + 5, w, 10, 0.2);
      }
    });
    p.weather(0.6);
  },
  oldtown(p, v) {
    p.wall(WALL);
    blotches(p.x, p.w, p.h, p.r, 30, 0.12, true);
    eachCell(p, 4, 4, (x, y, w, h, i, j) => {
      const c = p.x, r = p.r;
      const ww = w * 0.34, wh = h * 0.5, wx = x + (w - ww) / 2 + (r() - 0.5) * 10, wy = y + h * 0.24;
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(wx - 9, wy - 9, ww + 18, wh + 16);
      p.window(wx, wy, ww, wh, { cols: 2, rows: 3, frame: v ? '#6b4a34' : '#f0eee6', t: 3 });
      if (v && r() < 0.5) { // wooden shutters
        p.bar(wx - ww * 0.5 - 4, wy, ww * 0.5, wh, '#5d7a5c'); p.bar(wx + ww + 4, wy, ww * 0.5, wh, '#5d7a5c');
      }
    });
    // cracks & exposed patches
    const c = p.x, r = p.r;
    for (let k = 0; k < 6; k++) {
      c.strokeStyle = 'rgba(70,60,50,0.25)'; c.lineWidth = 1; c.beginPath();
      let x = r() * p.w, y = r() * p.h; c.moveTo(x, y);
      for (let s = 0; s < 8; s++) { x += (r() - 0.5) * 30; y += r() * 30; c.lineTo(x, y); } c.stroke();
    }
    p.weather(2);
  },
  brutal(p) {
    // Seimas-like: precast concrete frame, bronze glazing set deep
    p.wall('#d8d3c8');
    eachCell(p, 8, 4, (x, y, w, h) => {
      p.x.fillStyle = 'rgba(0,0,0,0.5)'; p.x.fillRect(x + 12, y + 14, w - 24, h - 30);
      p.glass(x + 16, y + 18, w - 32, h - 38, 0.4, { color: ['#4a3a25', '#5a4830', '#3d2f1e'][(p.r() * 3) | 0], noCurtain: true, litColor: '#ffd08a' });
      p.x.fillStyle = 'rgba(255,255,255,0.35)'; p.x.fillRect(x, y, 10, h);
      p.shadowUnder(x, y + h - 14, w, 10, 0.3);
    });
    p.weather(1.2);
  },
  church(p) {
    p.wall('#efede8');
    eachCell(p, 4, 2, (x, y, w, h, i, j) => {
      const c = p.x;
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(x, y, 22, h); c.fillRect(x + w - 22, y, 22, h);
      c.fillStyle = 'rgba(0,0,0,0.1)'; c.fillRect(x + 22, y, 4, h);
      if (j === 1) {
        const ww = w * 0.3, wh = h * 0.6, wx = x + (w - ww) / 2, wy = y + h * 0.25;
        c.fillStyle = '#26313c'; c.beginPath(); c.ellipse(wx + ww / 2, wy, ww / 2, ww / 2, 0, Math.PI, 0); c.fill();
        p.window(wx, wy, ww, wh, { cols: 2, rows: 4, frame: '#e9e6dd', lit: 0.5, litColor: '#ffcf8a', noCurtain: true });
      } else { c.fillStyle = 'rgba(0,0,0,0.06)'; c.beginPath(); c.arc(x + w / 2, y + h * 0.6, w * 0.14, 0, 7); c.fill(); }
    });
    p.weather(0.8);
  },
  garage(p) {
    p.wall('#dddad3');
    const c = p.x;
    for (let y = 0; y < p.h; y += 64) { c.fillStyle = 'rgba(0,0,0,0.06)'; c.fillRect(0, y, p.w, 2); }
    eachCell(p, 4, 4, (x, y, w, h, i, j) => { if ((i + j) % 3 === 0) p.window(x + w * 0.3, y + h * 0.3, w * 0.4, h * 0.3, { cols: 2, frame: '#d0d0d0' }); });
    p.weather(2.4);
  },
};

function balcony(p, x, y, w, h, solid) {
  const c = p.x;
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x, y + h, w, 6);
  if (solid) { p.bar(x, y, w, h, '#cfcac0'); c.strokeStyle = 'rgba(0,0,0,0.2)'; c.strokeRect(x, y, w, h); }
  else {
    p.bar(x, y, w, 4, '#22252a'); p.bar(x, y + h - 5, w, 6, '#bdb9b0');
    for (let k = 0; k <= w; k += 7) p.bar(x + k, y, 2, h - 4, '#22252a');
  }
}

// ---- ground-floor painters ----------------------------------------------
const GROUND = {
  shop(p, v, frameCol = '#24282d') {
    // rusticated base + large shop windows + a door per 4 bays
    p.wall(WALL);
    const c = p.x;
    for (let y = 0; y < p.h; y += 40) { c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(0, y, p.w, 3); }
    eachCell(p, 4, 1, (x, y, w, h, i) => {
      const top = h * 0.2, bot = h * 0.88;
      if (i === (v % 4)) {
        // entrance door
        const dw = w * 0.42, dx = x + (w - dw) / 2;
        c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(dx - 5, top - 5, dw + 10, h - top + 5);
        p.bar(dx, top, dw, h - top, v % 2 ? '#4b3323' : '#2d3238');
        p.glass(dx + 8, top + 8, dw / 2 - 12, (h - top) * 0.55, 0.5, { noCurtain: true });
        p.glass(dx + dw / 2 + 4, top + 8, dw / 2 - 12, (h - top) * 0.55, 0.5, { noCurtain: true });
        p.bar(dx + dw / 2 - 2, top, 4, h - top, '#15181b');
      } else {
        c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(x + 14, top - 4, w - 28, bot - top + 8);
        p.glass(x + 18, top, w - 36, bot - top, 0.85, { noCurtain: true, litColor: ['#fff0cf', '#ffe2b0', '#f1f6ff'][(p.r() * 3) | 0] });
        // display silhouettes
        c.fillStyle = 'rgba(20,20,25,0.35)';
        for (let k = 0; k < 3; k++) { const mx = x + 30 + p.r() * (w - 70); c.fillRect(mx, bot - 60 - p.r() * 40, 14 + p.r() * 18, 100); }
        p.frame(x + 18, top, w - 36, bot - top, frameCol, 5);
        p.bar(x + w / 2 - 2, top, 4, bot - top, frameCol);
        p.bar(x + 14, bot, w - 28, h - bot, '#8e8a84');
      }
    });
    // plinth
    c.fillStyle = 'rgba(60,58,55,0.55)'; c.fillRect(0, p.h - 14, p.w, 14);
    p.weather(1.2);
  },
  resid(p, v) {
    p.wall(WALL);
    const c = p.x;
    for (let y = 0; y < p.h; y += 46) { c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(0, y, p.w, 3); }
    eachCell(p, 4, 1, (x, y, w, h, i) => {
      if (i === 2) {
        const dw = w * 0.36, dx = x + (w - dw) / 2, top = h * 0.25;
        c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(dx - 5, top - 5, dw + 10, h);
        p.bar(dx, top, dw, h - top, v ? '#5b3b26' : '#394b3e');
        c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 2;
        c.strokeRect(dx + 8, top + 10, dw / 2 - 12, h * 0.25); c.strokeRect(dx + dw / 2 + 4, top + 10, dw / 2 - 12, h * 0.25);
        c.strokeRect(dx + 8, top + h * 0.33, dw - 16, h * 0.3);
        p.glass(dx, top - 34, dw, 28, 0.4, { noCurtain: true });
      } else p.window(x + w * 0.3, h * 0.24, w * 0.4, h * 0.46, { cols: 2, transom: 0.3, lit: 0.3 });
    });
    c.fillStyle = 'rgba(70,66,60,0.6)'; c.fillRect(0, p.h - 26, p.w, 26);
    p.weather(1.6);
  },
  glass(p, v) {
    p.wall('#22282f');
    eachCell(p, 8, 1, (x, y, w, h, i) => {
      p.glass(x + 4, 22, w - 8, h - 36, 0.9, { noCurtain: true, color: '#2c4152', litColor: '#f5f8ff' });
      if (i === 3 || i === 4) p.bar(x + (i === 3 ? w - 3 : 0), 22, 3, h - 36, '#c8ccd0');
    });
    p.bar(0, 0, p.w, 20, v ? '#aeb6bb' : '#1d232b'); p.bar(0, p.h - 14, p.w, 14, '#3b3d40');
  },
  blank(p) {
    p.wall('#dbd8d0');
    const c = p.x;
    eachCell(p, 4, 1, (x, y, w, h, i) => {
      if (i % 2 === 0) { // roller door
        const dx = x + w * 0.14, dw = w * 0.72, top = h * 0.22;
        p.bar(dx, top, dw, h - top, '#8d9196');
        for (let yy = top; yy < h; yy += 12) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(dx, yy, dw, 2); }
      }
    });
    c.fillStyle = 'rgba(60,58,55,0.5)'; c.fillRect(0, p.h - 18, p.w, 18);
    p.weather(2.5);
  },
  brutal(p) {
    p.wall('#cfc9bd');
    eachCell(p, 8, 1, (x, y, w, h) => {
      p.x.fillStyle = 'rgba(0,0,0,0.55)'; p.x.fillRect(x + 12, 30, w - 24, h - 30);
      p.glass(x + 16, 36, w - 32, h - 60, 0.7, { color: '#4a3a25', noCurtain: true, litColor: '#ffd08a' });
      p.x.fillStyle = 'rgba(255,255,255,0.3)'; p.x.fillRect(x, 0, 10, h);
    });
    p.weather(1.2);
  },
  church(p) {
    p.wall('#efede8');
    const c = p.x;
    eachCell(p, 4, 1, (x, y, w, h) => {
      c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(x, 0, 22, h); c.fillRect(x + w - 22, 0, 22, h);
      c.fillStyle = 'rgba(0,0,0,0.07)'; c.beginPath(); c.ellipse(x + w / 2, h * 0.55, w * 0.16, h * 0.3, 0, 0, 7); c.fill();
    });
    c.fillStyle = 'rgba(90,86,80,0.5)'; c.fillRect(0, p.h - 30, p.w, 30);
    p.weather(0.8);
  },
};

function cornice(seed, kind) {
  const p = new Painter(256, 64, seed), c = p.x;
  p.wall(kind === 'glass' ? '#20262d' : kind === 'flat' ? '#d5d2cb' : WALL);
  if (kind === 'classic') {
    c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(0, 0, 256, 16);
    p.shadowUnder(0, 16, 256, 10, 0.4);
    for (let x = 6; x < 256; x += 20) { c.fillStyle = 'rgba(255,255,255,0.6)'; c.fillRect(x, 26, 9, 12); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x + 9, 26, 3, 12); }
    c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0, 44, 256, 6); p.shadowUnder(0, 50, 256, 8, 0.25);
  } else if (kind !== 'glass') {
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 0, 256, 7);
    p.shadowUnder(0, 7, 256, 10, 0.3);
  }
  noise(c, 256, 64, p.r, 300, 0.07);
  return p.set();
}

// style table: mid painter, ground painter, cornice, palette override
export const STYLES = [
  { id: 'classicA', mid: ['classic', 0], ground: ['shop', 0], cornice: 'classic' },
  { id: 'classicB', mid: ['classic', 1], ground: ['shop', 1], cornice: 'classic' },
  { id: 'classicC', mid: ['classic', 2], ground: ['shop', 2, '#4b3323'], cornice: 'classic' },
  { id: 'plainA', mid: ['plain', 0], ground: ['resid', 0], cornice: 'plain' },
  { id: 'plainB', mid: ['plain', 1], ground: ['shop', 3], cornice: 'plain' },
  { id: 'sovietA', mid: ['soviet', 0], ground: ['resid', 1], cornice: 'flat', palette: ['#c9c6be', '#d6cfc0', '#bfc2c0', '#cdc3b4'] },
  { id: 'sovietB', mid: ['soviet', 1], ground: ['shop', 1], cornice: 'flat', palette: ['#cfcbc2', '#c2bdb2', '#d8d2c4'] },
  { id: 'brick', mid: ['brick', 0], ground: ['resid', 1], cornice: 'classic', palette: ['#b5654a', '#a9573f', '#c27a55', '#d0c29a'] },
  { id: 'glassA', mid: ['glass', 0], ground: ['glass', 0], cornice: 'glass', palette: ['#ffffff'], glass: true },
  { id: 'glassB', mid: ['glass', 1], ground: ['glass', 1], cornice: 'glass', palette: ['#ffffff'], glass: true },
  { id: 'modernA', mid: ['modern', 0], ground: ['shop', 0], cornice: 'flat', palette: ['#e4e2dc', '#cfcbc3', '#d9d2c2', '#bcbab4'] },
  { id: 'modernB', mid: ['modern', 1], ground: ['glass', 0], cornice: 'flat', palette: ['#f0efea', '#d8d6d0', '#c8b89c', '#8b8f94'] },
  { id: 'oldA', mid: ['oldtown', 0], ground: ['resid', 0], cornice: 'classic' },
  { id: 'oldB', mid: ['oldtown', 1], ground: ['shop', 2, '#4b3323'], cornice: 'plain' },
  { id: 'brutal', mid: ['brutal', 0], ground: ['brutal', 0], cornice: 'flat', palette: ['#ffffff'] },
  { id: 'church', mid: ['church', 0], ground: ['church', 0], cornice: 'classic', palette: ['#ffffff', '#f6f1e6'] },
  { id: 'garage', mid: ['garage', 0], ground: ['blank', 0], cornice: 'flat', palette: ['#b9b6ae', '#a8a59c', '#c4bba9', '#9a9c9d'] },
];

export function buildFacadeSets() {
  const out = {};
  STYLES.forEach((s, i) => {
    const pm = new Painter(1024, 1024, 100 + i * 7);
    MID[s.mid[0]](pm, s.mid[1]);
    const pg = new Painter(1024, 320, 500 + i * 13);
    GROUND[s.ground[0]](pg, s.ground[1], s.ground[2]);
    out[s.id] = { mid: pm.set(), ground: pg.set(), cornice: cornice(900 + i, s.cornice), style: s };
  });
  return out;
}

// ---------------------------------------------------------------- ground
export function groundTextures() {
  const T = {};
  // asphalt
  {
    const c = canvas(512, 512), x = c.getContext('2d'), r = rng(11);
    x.fillStyle = '#3d3e41'; x.fillRect(0, 0, 512, 512);
    noise(x, 512, 512, r, 60000, 0.14, 1.3);
    blotches(x, 512, 512, r, 16, 0.18, true); blotches(x, 512, 512, r, 8, 0.06, false);
    for (let k = 0; k < 5; k++) { // cracks / repairs
      x.strokeStyle = 'rgba(15,15,15,0.5)'; x.lineWidth = 1.2; x.beginPath();
      let px = r() * 512, py = r() * 512; x.moveTo(px, py);
      for (let s = 0; s < 14; s++) { px += (r() - 0.5) * 50; py += (r() - 0.5) * 50; x.lineTo(px, py); } x.stroke();
    }
    x.fillStyle = 'rgba(25,25,27,0.5)'; x.fillRect(300, 120, 120, 70);
    T.asphalt = tex(c, { aniso: 16 }); T.asphalt.userData = { scale: 9 };
  }
  // sidewalk: small concrete paving blocks
  {
    const c = canvas(512, 512), x = c.getContext('2d'), r = rng(12);
    x.fillStyle = '#8f8c86'; x.fillRect(0, 0, 512, 512);
    const bw = 64, bh = 32;
    for (let j = 0; j < 16; j++) for (let i = -1; i < 9; i++) {
      const k = 0.86 + r() * 0.2, ox = (j % 2) * 32;
      x.fillStyle = `rgb(${168 * k | 0},${164 * k | 0},${156 * k | 0})`;
      x.fillRect(i * bw + ox + 1.5, j * bh + 1.5, bw - 3, bh - 3);
    }
    noise(x, 512, 512, r, 30000, 0.1, 1.2); blotches(x, 512, 512, r, 10, 0.12, true);
    T.sidewalk = tex(c, { aniso: 16 }); T.sidewalk.userData = { scale: 3.2 };
  }
  // Gedimino-style granite slabs for pedestrian areas / plazas
  {
    const c = canvas(512, 512), x = c.getContext('2d'), r = rng(13);
    x.fillStyle = '#77736c'; x.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) {
      const k = 0.85 + r() * 0.22, ox = (j % 2) * 64, warm = r() < 0.25;
      x.fillStyle = warm ? `rgb(${190 * k | 0},${168 * k | 0},${150 * k | 0})` : `rgb(${182 * k | 0},${178 * k | 0},${170 * k | 0})`;
      x.fillRect(i * 128 + ox + 1.5, j * 64 + 1.5, 125, 61);
    }
    noise(x, 512, 512, r, 40000, 0.1, 1.1); blotches(x, 512, 512, r, 8, 0.1, true);
    T.paved = tex(c, { aniso: 16 }); T.paved.userData = { scale: 4.8 };
  }
  // grass
  {
    const c = canvas(512, 512), x = c.getContext('2d'), r = rng(14);
    x.fillStyle = '#4d6b2f'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) {
      const g = 80 + r() * 80;
      x.strokeStyle = `rgba(${g * 0.55 | 0},${g | 0},${g * 0.3 | 0},0.55)`;
      const px = r() * 512, py = r() * 512; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 5, py - 3 - r() * 5); x.stroke();
    }
    blotches(x, 512, 512, r, 14, 0.16, true); blotches(x, 512, 512, r, 10, 0.1, false);
    T.grass = tex(c, { aniso: 8 }); T.grass.userData = { scale: 7 };
  }
  // courtyard base: worn dirt/gravel-asphalt mix
  {
    const c = canvas(512, 512), x = c.getContext('2d'), r = rng(15);
    x.fillStyle = '#6a675f'; x.fillRect(0, 0, 512, 512);
    noise(x, 512, 512, r, 70000, 0.13, 1.6);
    blotches(x, 512, 512, r, 24, 0.2, true); blotches(x, 512, 512, r, 16, 0.12, false);
    for (let i = 0; i < 12; i++) { const px = r() * 512, py = r() * 512, rad = 20 + r() * 50; const g = x.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(70,95,45,0.5)'); g.addColorStop(1, 'rgba(70,95,45,0)'); x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
    T.ground = tex(c, { aniso: 8 }); T.ground.userData = { scale: 11 };
  }
  // roof metal (standing seam) & tiles, tinted via vertex colour
  {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(16);
    x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 32) { x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(i, 0, 3, 256); x.fillStyle = 'rgba(255,255,255,0.3)'; x.fillRect(i + 3, 0, 2, 256); }
    noise(x, 256, 256, r, 6000, 0.1, 1.5); blotches(x, 256, 256, r, 12, 0.14, true);
    T.roofMetal = tex(c); T.roofMetal.userData = { scale: 3 };
  }
  {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(17);
    x.fillStyle = '#b9b9b9'; x.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 9; i++) {
      const k = 0.75 + r() * 0.3; x.fillStyle = `rgb(${225 * k | 0},${225 * k | 0},${225 * k | 0})`;
      x.beginPath(); x.ellipse(i * 32 + (j % 2) * 16 + 16, j * 32 + 8, 15, 22, 0, 0, Math.PI); x.fill();
      x.strokeStyle = 'rgba(0,0,0,0.3)'; x.stroke();
    }
    T.roofTile = tex(c); T.roofTile.userData = { scale: 2.4 };
  }
  {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(18);
    x.fillStyle = '#55555a'; x.fillRect(0, 0, 256, 256);
    noise(x, 256, 256, r, 14000, 0.15, 1.6); blotches(x, 256, 256, r, 10, 0.2, true); blotches(x, 256, 256, r, 6, 0.1, false);
    x.strokeStyle = 'rgba(20,20,20,0.3)'; x.lineWidth = 2; x.strokeRect(0, 0, 256, 256);
    T.roofFlat = tex(c); T.roofFlat.userData = { scale: 9 };
  }
  // water normal-ish ripple map (used as bump)
  {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(19);
    x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { const v = r() < 0.5 ? 255 : 0; x.strokeStyle = `rgba(${v},${v},${v},0.12)`; x.lineWidth = 1 + r() * 2; const px = r() * 256, py = r() * 256, l = 8 + r() * 26; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + l / 2, py + (r() - 0.5) * 6, px + l, py); x.stroke(); }
    T.ripple = tex(c, { srgb: false }); T.ripple.userData = { scale: 14 };
  }
  // leaves
  {
    const c = canvas(256, 256), x = c.getContext('2d'), r = rng(20);
    x.fillStyle = '#44682a'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const g = 70 + r() * 110; x.fillStyle = `rgba(${g * 0.5 | 0},${g | 0},${g * 0.25 | 0},0.8)`;
      x.beginPath(); x.ellipse(r() * 256, r() * 256, 3 + r() * 5, 2 + r() * 3, r() * 3, 0, 7); x.fill();
    }
    for (let i = 0; i < 160; i++) { x.fillStyle = 'rgba(10,25,5,0.28)'; x.beginPath(); x.ellipse(r() * 256, r() * 256, 3 + r() * 5, 2 + r() * 4, r() * 3, 0, 7); x.fill(); }
    T.leaves = tex(c);
  }
  {
    const c = canvas(64, 256), x = c.getContext('2d'), r = rng(21);
    x.fillStyle = '#4a4036'; x.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 300; i++) { x.strokeStyle = `rgba(${r() < 0.5 ? '20,15,10' : '120,105,90'},0.4)`; const px = r() * 64, py = r() * 256; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 4, py + 10 + r() * 30); x.stroke(); }
    T.bark = tex(c);
  }
  return T;
}

// ---------------------------------------------------------------- signs
const SIGN_STYLE = {
  food: ['#7a1f1a', '#fff3dc'], cafe: ['#3b2a20', '#f6e7cf'], bar: ['#16181d', '#ffcf5a'], shop: ['#f4f2ee', '#1c1c1c'],
  hotel: ['#1d2d44', '#e8d39a'], bank: ['#0f5132', '#ffffff'], pharmacy: ['#ffffff', '#0a8a3a'], culture: ['#3a3a3a', '#ffffff'],
  church: ['#efe9dc', '#4a3b25'], gov: ['#5c1f24', '#f3e6c4'], edu: ['#243a5e', '#ffffff'], beauty: ['#f6dfe6', '#5a2340'],
  health: ['#e9f3fb', '#14507a'], fitness: ['#111111', '#d8ff3a'],
};
const SHOP_VARIANTS = [['#f4f2ee', '#1c1c1c'], ['#1c1c1c', '#f4f2ee'], ['#22344a', '#ffffff'], ['#6b1d2a', '#ffe9c9'], ['#e7dccb', '#3a2a1a'], ['#0e3b3b', '#f0f0e0']];

// Draws every place name into one atlas. Returns {texture, emissive, cells:[{u0,v0,u1,v1,aspect}]}
export function buildSignAtlas(places) {
  const CW = 256, CH = 64, COLS = 16, ROWS = Math.ceil(places.length / COLS);
  const W = COLS * CW, H = Math.min(4096, THREE.MathUtils.ceilPowerOfTwo(ROWS * CH));
  const c = canvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const cells = [];
  places.forEach((p, i) => {
    const cx = (i % COLS) * CW, cy = Math.floor(i / COLS) * CH;
    if (cy + CH > H) { cells.push(null); return; }
    let [bg, fg] = SIGN_STYLE[p.g] || SIGN_STYLE.shop;
    if (p.g === 'shop' || p.g === 'food' || p.g === 'beauty') { const h = hashStr(p.n); if (h % 3) [bg, fg] = SHOP_VARIANTS[h % SHOP_VARIANTS.length]; }
    x.fillStyle = bg; x.fillRect(cx, cy, CW, CH);
    x.strokeStyle = fg; x.globalAlpha = 0.35; x.lineWidth = 2; x.strokeRect(cx + 3, cy + 3, CW - 6, CH - 6); x.globalAlpha = 1;
    const fonts = ['600 30px Georgia, serif', '700 30px "Helvetica Neue", Arial, sans-serif', '500 30px "Trebuchet MS", sans-serif', 'italic 600 30px Georgia, serif', '800 28px Arial, sans-serif'];
    x.font = fonts[hashStr(p.n) % fonts.length];
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fg;
    let name = p.n;
    if (p.g === 'bar' || p.g === 'shop' && hashStr(p.n) % 2) name = name.toUpperCase();
    const tw = x.measureText(name).width;
    x.save(); x.translate(cx + CW / 2, cy + CH / 2 + 1);
    const s = Math.min(1, (CW - 22) / tw); x.scale(s, Math.max(s, 0.62));
    x.fillText(name, 0, 0); x.restore();
    cells.push({ u0: cx / W, v0: 1 - (cy + CH) / H, u1: (cx + CW) / W, v1: 1 - cy / H });
  });
  const t = tex(c, { repeat: false, aniso: 8 });
  return { texture: t, cells };
}

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function textSprite(text, { size = 48, color = '#fff', bg = 'rgba(0,0,0,0.55)' } = {}) {
  const c = canvas(512, 96), x = c.getContext('2d');
  x.font = `600 ${size}px Arial, sans-serif`;
  const w = Math.min(500, x.measureText(text).width + 30);
  x.fillStyle = bg; x.beginPath(); x.roundRect(256 - w / 2, 12, w, 72, 14); x.fill();
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 50, 480);
  const t = tex(c, { repeat: false });
  return t;
}
