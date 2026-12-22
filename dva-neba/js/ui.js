'use strict';
const $ = id => document.getElementById(id);
const ICON = n => `<svg><use href="#i-${n}"/></svg>`;

const UI = {
  touch: matchMedia('(pointer:coarse)').matches, last: {},

  show(name) { for (const s of ['menu', 'over', 'pause', 'atlas']) $(s).hidden = s !== name; },
  hud(on) { $('hud').hidden = !on; this.last = {}; if (on) { this.show(null); this.tail(0); $('lightBox').classList.remove('low'); } },

  /* обновляем только то, что изменилось */
  set(id, v, f) { if (this.last[id] !== v) { this.last[id] = v; f(v); } },
  frame() {
    const G = Game; if (G.mode !== 'play' && G.mode !== 'dying') return;
    this.set('score', Math.floor(G.score), v => $('score').textContent = fmt(v));
    this.set('dist', Math.floor(G.h.x / 10), v => $('dist').textContent = fmt(v) + ' м');
    const l = clamp(G.light / G.max); this.set('light', Math.round(l * 250), v => { $('light').style.transform = `scaleX(${v / 250})`; $('lightBox').setAttribute('aria-valuenow', Math.round(l * 100)); });
    this.set('low', l < .26 && !G.tutor, v => $('lightBox').classList.toggle('low', v));
    this.set('mult', G.mult * (G.feverT > 0 ? 2 : 1), v => $('multN').textContent = '×' + v);
    this.set('ring', Math.round((G.feverT > 0 ? G.feverT / (8 + lit('dragon') * .6) : G.fever) * 100), v => $('ring').style.strokeDasharray = `${v} 100`);
    this.set('fire', G.feverT > 0, v => $('mult').classList.toggle('fire', v)); this.set('tn', G.tail.length, v => this.tail(v));
  },
  again(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); },
  beat() { this.again($('mult'), 'pop'); }, hurt() { if (!Game.calm) this.again($('hurt'), 'on'); },
  tail(n) { const t = $('tail'); if (n > (+$('tailN').textContent || 0)) this.again(t, 'pop'); if (n) $('tailN').textContent = n; t.classList.toggle('on', n > 0); if (!n) setTimeout(() => { if (!Game.tail || !Game.tail.length) $('tailN').textContent = 0; }, 300); },

  pop(text, cls, wx, wy, sub) {
    const box = $('pops'), e = document.createElement('div'); e.className = 'p ' + cls; e.textContent = text; if (sub) { const s = document.createElement('small'); s.textContent = sub; e.append(s); }
    let x = Gfx.cw / 2, y = Gfx.ch * .3;
    if (cls === 'sky') { const f = Game.figs[Game.figs.length - 1]; x = Gfx.cw * (.5 + f.u); y = Math.min(Gfx.ch * .7, Gfx.ch * (.5 - f.v) + f.R * Math.min(Gfx.cw, Gfx.ch) * 1.15 + 16); const m = Math.min(Gfx.cw * .44, 260); x = clamp(x, m, Gfx.cw - m); }
    else if (wx != null) { [x, y] = Game.scr(wx, wy); const m = cls === 'big' ? 130 : 90; x = clamp(x, m, Gfx.cw - m); y = clamp(y, 170, Gfx.ch - 60); }
    /* не накладываем свежие надписи друг на друга */
    const now = performance.now(); this.recent = (this.recent || []).filter(r => now - r.t < 800); for (let k = 0; k < 6 && this.recent.some(r => Math.abs(r.y - y) < 46 && Math.abs(r.x - x) < 170); k++) y += 48; this.recent.push({ x, y, t: now });
    e.style.left = x + 'px'; e.style.top = y + 'px'; if (box.children.length > 9) box.firstChild.remove(); box.append(e); e.addEventListener('animationend', () => e.remove());
  },
  toast(text, dust) { const t = $('toast'); t.textContent = text; if (dust) { const s = document.createElement('span'); s.textContent = `Задание выполнено, +${dust} ${plural(dust, 'искра', 'искры', 'искр')}`; t.append(s); } t.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => t.classList.remove('on'), 2600); },
  zone(name, n) { const z = $('zone'); z.textContent = name; const s = document.createElement('small'); s.textContent = `Зона ${n}`; z.prepend(s); this.again(z, 'on'); },
  hint(t) { if (this.hintS === t) return; this.hintS = t; const h = $('hint'); if (t) h.textContent = t; h.classList.toggle('on', !!t); },

  /* ── задания ── */
  fillGoals() {
    const D = Store.data; D.tiers = D.tiers || {};
    D.goals = D.goals.filter(g => GOALS[g.k] && !g.paid);
    const first = ['group', 'perfect', 'boat', 'bank', 'pop'];
    while (D.goals.length < 3) { const free = Object.keys(GOALS).filter(k => !D.goals.some(g => g.k === k) && (D.tiers[k] || 0) < GOALS[k].v.length); if (!free.length) break; const k = first.find(q => free.includes(q) && !D.tiers[q]) || pick(free); D.goals.push({ k, t: D.tiers[k] || 0 }); }
  },
  goalList(el, stat) {
    el.innerHTML = Store.data.goals.map(g => { const G = GOALS[g.k], n = G.v[g.t], v = stat ? stat[g.k] : 0; return `<li class="${g.done ? 'done' : ''}">${ICON(g.done ? 'check' : 'star')}<span>${G.text(n)}</span><em>+${goalPay(g)}</em>${stat ? `<u><i style="width:${clamp(v / n) * 100}%"></i></u>` : ''}</li>`; }).join('');
  },
  settle() { const D = Store.data; for (const g of D.goals) if (g.done) { D.tiers[g.k] = g.t + 1; g.paid = 1; } this.fillGoals(); },

  /* ── заставка ── */
  menu() {
    Game.mode = 'menu'; Game.reset(true); Game.fade = .9; this.show('menu'); $('hud').hidden = true; this.hint(''); this.creature(); this.dust(); Snd.root = 0;
    const D = Store.data; $('bestM').textContent = D.best ? `Рекорд ${fmt(D.best)}, на небе ${fmt(D.total)} ${plural(D.total, 'звезда', 'звезды', 'звёзд')}` : '';
  },
  creature(d = 0) {
    const D = Store.data; if (this.ci === undefined || !d) this.ci = CREATURES.findIndex(c => c.id === D.creature);
    this.ci = (this.ci + d + CREATURES.length) % CREATURES.length; const c = CREATURES[this.ci], ok = owns(c);
    $('cName').textContent = c.name; $('cNote').textContent = ok ? c.note : `Зажги созвездие «${SKY.find(s => s.id === c.from).name}» в атласе`;
    document.querySelector('.who').classList.toggle('locked', !ok); $('playB').disabled = !ok; Game.id = c.id; Game.rgb = c.rgb; if (ok) { D.creature = c.id; Store.save(); }
    if (d) { Fx.ring(Game.h.x, Game.h.y, 420, c.rgb, .6); Fx.burst(Game.h.x, Game.h.y, 20, c.rgb, 380, 30); }
  },
  canLight() { return SKY.filter(c => lit(c.id) < c.pts.length && starCost(c, lit(c.id)) <= Store.data.dust).length; },
  dust() { const D = Store.data, n = this.canLight(), a = $('atlasB'); $('dustM').textContent = D.dust ? fmt(D.dust) : ''; a.classList.toggle('hot', n > 0); $('dustA').textContent = fmt(D.dust); },

  /* ── конец заплыва ── */
  over() {
    const G = Game, D = Store.data, S = G.stat, rec = Math.floor(G.score) > D.best && D.best > 0; const score = Math.floor(G.score);
    D.best = Math.max(D.best, score); D.dust += G.dust; D.total += S.bank; D.far = Math.max(D.far, Math.floor(G.h.x / 10)); D.high = Math.max(D.high, Math.floor(S.high));
    if (G.sky && (!D.bestSky || G.sky.n > D.bestSky.n)) D.bestSky = { n: G.sky.n, name: G.sky.name };
    $('hud').hidden = true; $('oTitle').textContent = 'Свет погас'; $('oBest').textContent = rec ? 'Новый рекорд!' : D.runs < 2 ? 'Первый рекорд' : `Рекорд ${fmt(D.best)}`; $('oBest').className = rec ? 'rec' : '';
    $('oSky').innerHTML = G.sky ? this.figure(G.sky) : '';
    $('oStats').innerHTML = [[fmt(S.bank), plural(S.bank, 'звезда', 'звезды', 'звёзд')], [fmt(G.h.x / 10), 'метров'], [fmt(S.high), 'высота, м'], ['+' + fmt(G.dust), plural(G.dust, 'искра', 'искры', 'искр'), 'gain']].map(r => `<div class="${r[2] || ''}"><dt>${r[1]}</dt><dd>${r[0]}</dd></div>`).join('');
    this.goalList($('oGoals'), S); this.settle(); Store.save();
    const n = this.canLight(), a = $('oAtlasB'); a.classList.toggle('hot', n > 0);
    if (n) a.innerHTML = `Зажечь звезду<em>${fmt(D.dust)}</em>`; else { const c = SKY.filter(c => lit(c.id) < c.pts.length).map(c => [starCost(c, lit(c.id)) - D.dust, c]).sort((p, q) => p[0] - q[0])[0]; a.innerHTML = c ? `Атлас: ещё ${c[0]} ${plural(c[0], 'искра', 'искры', 'искр')}` : 'Атлас'; }
    this.show('over'); $('over').scrollTop = 0; this.count($('oScore'), score); if (rec) setTimeout(() => Snd.play('whole'), 500); this.ready = performance.now() + 450;
  },
  count(el, to) { const t0 = performance.now(), f = now => { const u = clamp((now - t0) / 900); el.textContent = fmt(to * (1 - Math.pow(1 - u, 3))); if (u < 1 && Game.mode === 'over') requestAnimationFrame(f); else el.textContent = fmt(to); }; f(t0); },
  figure(s) {
    const P = s.pts.map(p => [50 + p[0] * 46, 36 - p[1] * 42]);
    return `<svg viewBox="0 0 100 72" aria-hidden="true">${s.lines.map(l => `<path d="M${P[l[0]].map(v => v.toFixed(1))}L${P[l[1]].map(v => v.toFixed(1))}" stroke="#bfe9ff" stroke-width=".8" opacity=".7"/>`).join('')}${P.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${s.pts[i][2] ? 5 : 3.6}" fill="#ffd98a" opacity=".22"/><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${s.pts[i][2] ? 2.3 : 1.5}" fill="#fff6da"/>`).join('')}</svg><figcaption>Созвездие ${s.name}<small>${s.n} ${plural(s.n, 'звезда', 'звезды', 'звёзд')}. ${Store.data.bestSky && Store.data.bestSky.n > s.n ? `Самое большое у тебя из ${Store.data.bestSky.n}` : 'Самое большое из твоих'}</small></figcaption>`;
  },

  /* ── атлас ── */
  atlas(from) {
    this.from = from; Game.mode = 'atlas'; Game.bot = true; this.show('atlas'); $('hud').hidden = true; this.hint(''); this.dust();
    $('track').innerHTML = SKY.map(c => `<article id="c-${c.id}"></article>`).join(''); SKY.forEach(c => this.panel(c));
    const i = Math.max(0, SKY.findIndex(c => lit(c.id) < c.pts.length && starCost(c, lit(c.id)) <= Store.data.dust)), k = this.canLight() ? i : Math.max(0, SKY.findIndex(c => lit(c.id) < c.pts.length)); requestAnimationFrame(() => { const e = $('track').children[k]; $('track').scrollLeft = e.offsetLeft - ($('track').clientWidth - e.clientWidth) / 2; });
  },
  panel(c, fresh) {
    const n = lit(c.id), N = c.pts.length, full = n >= N, cost = full ? 0 : starCost(c, n), D = Store.data, can = cost <= D.dust;
    const L = c.lines.map(([a, b]) => `<line class="ln ${a < n && b < n ? 'on' : ''}" x1="${c.pts[a][0]}" y1="${c.pts[a][1]}" x2="${c.pts[b][0]}" y2="${c.pts[b][1]}"/>`).join('');
    const S = c.pts.map(([x, y], i) => { const on = i < n, nw = fresh && i === n - 1 ? ' new' : ''; return `<circle class="halo ${on ? 'on' : ''}" cx="${x}" cy="${y}" r="9"/>${i === n && can ? `<circle class="nx" cx="${x}" cy="${y}" r="4"/>` : ''}<path class="st ${on ? 'on' : ''}${nw}" d="M${x} ${y - (on ? 5 : 2.6)}q.5 ${on ? 4.5 : 2.2} ${on ? 5 : 2.6} ${on ? 5 : 2.6}q-${on ? 4.5 : 2.2} .5-${on ? 5 : 2.6} ${on ? 5 : 2.6}q-.5-${on ? 4.5 : 2.2}-${on ? 5 : 2.6}-${on ? 5 : 2.6}q${on ? 4.5 : 2.2}-.5 ${on ? 5 : 2.6}-${on ? 5 : 2.6}z"/>${i === n ? `<circle class="hit" cx="${x}" cy="${y}" r="10" data-light="${c.id}"/>` : ''}`; }).join('');
    const el = $('c-' + c.id); el.className = full ? 'full' : '';
    el.innerHTML = `<svg class="map" viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="halo"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".75"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></radialGradient></defs><path class="art" d="${c.art}"/>${L}${S}</svg><h3>${c.name}</h3><p class="now">${c.each}. Зажжено ${n} из ${N}</p><p class="end">${full ? c.full : 'Когда засияет: ' + c.full[0].toLowerCase() + c.full.slice(1)}</p><button class="main" id="light-${c.id}" data-light="${c.id}" ${full || !can ? 'disabled' : ''}>${full ? 'Созвездие сияет' : can ? `Зажечь за ${cost}` : `Не хватает ${cost - D.dust} ${plural(cost - D.dust, 'искры', 'искр', 'искр')}`}</button>`;
  },
  lightUp(id) {
    const c = SKY.find(s => s.id === id), D = Store.data, n = lit(id); if (!c || n >= c.pts.length) return; const cost = starCost(c, n); if (cost > D.dust) { Snd.play('no'); return; }
    D.dust -= cost; D.lit[id] = n + 1; Store.save(); this.dust(); SKY.forEach(s => this.panel(s, s === c)); const full = n + 1 >= c.pts.length;
    Snd.play(full ? 'whole' : 'ignite', n); const b = $('light-' + id); if (!b.disabled) b.focus({ preventScroll: true });
    if (full) { const cr = CREATURES.find(k => k.from === id); if (cr) { D.creature = cr.id; Store.save(); Game.id = cr.id; Game.rgb = cr.rgb; this.toast(`${cr.name} теперь плывёт с тобой`); } else this.toast(c.full); }
  },
  slide(d) { const t = $('track'), w = t.children[0].getBoundingClientRect().width; t.scrollBy({ left: d * w, behavior: Game.calm ? 'auto' : 'smooth' }); },
  leaveAtlas() { Game.back = 1.6; UI.menu(); },

  /* ── пауза ── */
  pause(settings) {
    if (settings !== true && Game.mode !== 'play') return; this.paused = true; this.setOnly = settings === true; Game.hold = false;
    $('pTitle').textContent = this.setOnly ? (settings === true && this.goalsOnly ? 'Задания' : 'Звук и движение') : 'Пауза'; $('pMenuB').hidden = this.setOnly; $('resumeB').textContent = this.setOnly ? 'Готово' : 'Плыть дальше';
    $('sets').hidden = this.setOnly && this.goalsOnly; if (this.setOnly && !this.goalsOnly) $('pGoals').innerHTML = ''; else this.goalList($('pGoals'), this.setOnly ? null : Game.stat);
    $('setMusic').checked = !!Store.data.music; $('setSfx').checked = !!Store.data.sfx; $('setShake').checked = !Game.calm; $('pause').hidden = false; if (this.setOnly) $('menu').hidden = true; else Snd.pause(true);
  },
  resume() { this.paused = false; $('pause').hidden = true; if (this.setOnly) $('menu').hidden = false; Snd.pause(false); this.goalsOnly = false; },

  bind() {
    const D = Store.data, G = Game, on = (id, f) => $(id).addEventListener('click', e => { Snd.start(); f(e); });
    const play = () => { if ($('playB').disabled) return; Snd.start(); G.play(); };
    on('playB', play); on('againB', play); on('oMenuB', () => { Snd.play('tap'); this.menu(); }); on('oAtlasB', () => { Snd.play('tap'); this.atlas(); }); on('atlasB', () => { Snd.play('tap'); this.atlas(); }); on('atlasX', () => { Snd.play('tap'); this.leaveAtlas(); });
    on('prevC', () => { this.creature(-1); Snd.play('tap'); }); on('nextC', () => { this.creature(1); Snd.play('tap'); }); on('aPrev', () => this.slide(-1)); on('aNext', () => this.slide(1));
    on('goalsB', () => { this.goalsOnly = true; this.pause(true); }); on('setB', () => { this.goalsOnly = false; this.pause(true); }); on('pauseB', () => this.pause()); on('resumeB', () => this.resume());
    on('pMenuB', () => { this.resume(); G.mode = 'dying'; G.dieT = 1.5; });
    $('track').addEventListener('click', e => { const b = e.target.closest('[data-light]'); if (b) { Snd.start(); this.lightUp(b.dataset.light); } });
    $('setMusic').addEventListener('change', e => { D.music = +e.target.checked; Snd.volumes(); Store.save(); }); $('setSfx').addEventListener('change', e => { D.sfx = +e.target.checked; Snd.volumes(); Store.save(); });
    $('setShake').addEventListener('change', e => { D.calm = +!e.target.checked; G.calm = !!D.calm; Store.save(); });

    const cv = $('gl'); let id = null;
    addEventListener('pointerdown', e => { if (e.target.closest('button,input,label')) return; if (this.paused) return; if (e.target === cv && G.mode === 'menu') { play(); return; } if (G.mode === 'play' && (e.target === cv || !e.target.closest('section'))) { id = e.pointerId; G.hold = true; Snd.start(); e.preventDefault(); } });
    const up = e => { if (e.pointerId === id || id === null) { G.hold = false; id = null; } }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    cv.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('keydown', e => {
      const k = e.code, dive = k === 'Space' || k === 'ArrowDown' || k === 'KeyS' || k === 'Enter'; if (e.repeat && dive) { e.preventDefault(); return; }
      if (this.paused) { if (k === 'Escape' || k === 'KeyP') this.resume(); return; }
      if (G.mode === 'play') { if (dive) { G.hold = true; Snd.start(); e.preventDefault(); } else if (k === 'Escape' || k === 'KeyP') this.pause(); }
      else if (G.mode === 'over') { if ((k === 'Space' || k === 'Enter') && (document.activeElement === document.body || document.activeElement.hidden || !document.activeElement.closest('#over')) && performance.now() > this.ready) { e.preventDefault(); play(); } }
      else if (G.mode === 'menu') { if ((k === 'Space' || k === 'Enter') && !document.activeElement.closest('#menu')) { e.preventDefault(); play(); } else if (k === 'ArrowLeft') this.creature(-1); else if (k === 'ArrowRight') this.creature(1); }
      else if (G.mode === 'atlas') { if (k === 'Escape') this.leaveAtlas(); else if (k === 'ArrowLeft') { e.preventDefault(); this.slide(-1); } else if (k === 'ArrowRight') { e.preventDefault(); this.slide(1); } }
      if (k === 'KeyM') { D.music = +!D.music; Snd.volumes(); Store.save(); }
    });
    addEventListener('keyup', e => { if (['Space', 'ArrowDown', 'KeyS', 'Enter'].includes(e.code)) G.hold = false; });
    addEventListener('blur', () => { G.hold = false; }); addEventListener('resize', () => Gfx.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G.mode === 'play' && !this.paused) this.pause(); Snd.pause(true); } else if (!this.paused || this.setOnly) Snd.pause(false); });
  }
};

/* ───────── запуск ───────── */
const App = {
  prev: 0,
  boot() {
    Store.load(); const D = Store.data; Game.calm = D.calm === undefined ? matchMedia('(prefers-reduced-motion:reduce)').matches : !!D.calm; UI.fillGoals();
    const cv = $('gl'); let ok = false; try { ok = Gfx.init(cv); } catch (e) { console.error(e); }
    if (!ok) { $('load').textContent = 'Нужен браузер с WebGL 2'; return; }
    const a = Art.atlas(); Gfx.setAtlas(a.cv, a.rects); Art.initHero(); Gfx.resize();
    if (!this.on) { this.on = true; UI.bind(); cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.dead = true; }); cv.addEventListener('webglcontextrestored', () => { Gfx.scene = null; this.boot(); }); requestAnimationFrame(t => this.loop(t)); }
    this.dead = false; UI.menu(); document.body.classList.remove('boot');
  },
  loop(t) {
    requestAnimationFrame(q => this.loop(q)); if (this.dead) return; const ms = Math.min(250, t - this.prev || 16); this.prev = t;
    if (UI.paused && !UI.setOnly) return; Gfx.tune(ms);
    Game.update(ms / 1000); Game.draw(); UI.frame();
  }
};
requestAnimationFrame(() => setTimeout(() => App.boot(), 30));
