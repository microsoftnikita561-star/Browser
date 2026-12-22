'use strict';
/* Математика, случайность, сохранение. Все файлы — обычные скрипты, чтобы игра открывалась и с диска. */
const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/* Повторяемая случайность для генератора мира */
function seeded(seed) {
  let s = seed >>> 0 || 1;
  const f = (a = 1, b) => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    const r = ((t ^ t >>> 14) >>> 0) / 4294967296;
    return b === undefined ? r * a : a + r * (b - a);
  };
  f.pick = a => a[f(a.length) | 0];
  return f;
}

/* 1 звезда, 2 звезды, 5 звёзд */
function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}
const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

const Store = {
  key: 'dva-neba.v1',
  data: null,
  fresh: () => ({
    best: 0, dust: 0, total: 0, runs: 0, lit: {}, creature: 'manta',
    goals: [], goalsDone: 0, music: 1, sfx: 1, taught: 0, bestSky: null, far: 0, high: 0
  }),
  load() {
    this.data = this.fresh();
    try { Object.assign(this.data, JSON.parse(localStorage.getItem(this.key) || '{}')); } catch (e) { /* хранилище недоступно — играем без него */ }
    return this.data;
  },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* то же */ } }
};
