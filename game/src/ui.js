// HUD: minimap, street/place info, prompts, and the in-game phone with the Bolt app.
import { RATE, UNLOCK_FEE } from './scooter.js';

const $ = (id) => document.getElementById(id);
const CAT = { food: 'Ресторан', cafe: 'Кафе', bar: 'Бар', shop: 'Магазин', hotel: 'Отель', bank: 'Банк', pharmacy: 'Аптека', culture: 'Культура', church: 'Храм', gov: 'Учреждение', edu: 'Образование', beauty: 'Салон красоты', health: 'Клиника', fitness: 'Спорт' };
const eur = (v) => v.toFixed(2).replace('.', ',') + ' €';
const mmss = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

export class UI {
  constructor(game) {
    this.g = game; this.phoneOpen = false; this.tab = 'bolt'; this.toastT = 0; this.mapOpen = false;
    this.base = this.drawBase(game.map, 1.5);
    this.mini = $('minimap').getContext('2d'); this.pm = $('pmap').getContext('2d'); this.big = $('bigmap').getContext('2d');
    $('phoneBtn').onclick = () => this.togglePhone();
    document.querySelectorAll('#ptabs button').forEach((b) => (b.onclick = () => this.setTab(b.dataset.tab)));
    $('boltMain').onclick = () => this.boltAction();
    $('timeRange').oninput = (e) => { game.atmo.time = +e.target.value; game.atmo.apply(true); };
    $('timeFlow').onchange = (e) => { game.atmo.speed = e.target.checked ? 1 / 50 : 0; };
    $('quality').onchange = (e) => game.setQuality(e.target.value);
    this.setTab('bolt');
  }
  drawBase(map, S) {
    const B = map.bounds, W = Math.round((B[2] - B[0]) * S), H = Math.round((B[3] - B[1]) * S);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const path = (poly) => { x.beginPath(); for (const r of poly) { for (let i = 0; i < r.length; i += 2) { const px = (r[i] - B[0]) * S, py = (r[i + 1] - B[1]) * S; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); } };
    x.fillStyle = '#24465c'; x.fillRect(0, 0, W, H);
    const layer = (key, col) => { x.fillStyle = col; for (const p of map.surf[key] || []) { path(p); x.fill('evenodd'); } };
    layer('ground', '#3a3d42'); layer('green', '#3f6b3c'); layer('deck', '#6f7378'); layer('sidewalk', '#5a5e64'); layer('paved', '#8b8778'); layer('asphalt', '#b9bcc2');
    x.fillStyle = '#1f2125'; x.strokeStyle = '#101114'; x.lineWidth = 0.6;
    for (const b of map.buildings) { path(b.p); x.fill('evenodd'); x.stroke(); }
    this.S = S; this.B = B; return c;
  }
  toast(msg, t = 3.5) { const el = $('toast'); el.textContent = msg; el.classList.add('on'); this.toastT = t; }
  prompt(msg) { const el = $('prompt'); if (el._m !== msg) { el._m = msg; el.innerHTML = msg || ''; el.style.opacity = msg ? 1 : 0; } }
  togglePhone(force) {
    this.phoneOpen = force ?? !this.phoneOpen; $('phone').classList.toggle('open', this.phoneOpen);
    if (this.phoneOpen) { this.g.input.unlock(); this.refreshPhone(true); } else if (!this.g.input.touch) this.g.input.lock();
  }
  setTab(t) { this.tab = t; document.querySelectorAll('#ptabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t)); for (const n of ['bolt', 'map', 'set']) $('tab-' + n).style.display = n === t ? '' : 'none'; this.refreshPhone(true); }
  boltAction() {
    const g = this.g, sc = g.scooters, p = g.player;
    if (sc.ride) { g.endScooterRide(); this.refreshPhone(true); return; }
    const n = sc.nearest(p.pos.x, p.pos.z);
    if (!n || n.d > 4.5) { this.toast('Подойди к самокату ближе, чтобы отсканировать QR-код'); return; }
    if (p.mode === 'car') { this.toast('Сначала выйди из машины'); return; }
    $('scan').classList.add('on');
    setTimeout(() => { $('scan').classList.remove('on'); const err = sc.unlock(n.s); if (err) this.toast(err); else { this.toast(`Самокат ${n.s.id} разблокирован. Нажми F, чтобы поехать`); } this.refreshPhone(true); }, 1100);
  }
  refreshPhone(force) {
    if (!this.phoneOpen) return; const g = this.g, sc = g.scooters, p = g.player;
    $('pclock').textContent = g.atmo.clock();
    if (this.tab === 'bolt') {
      $('wallet').textContent = eur(sc.wallet);
      const near = sc.sorted(p.pos.x, p.pos.z, 4);
      this.drawMap(this.pm, 280, 190, p.pos.x, p.pos.z, 0.9, 0, true);
      if (sc.ride) {
        const r = sc.ride;
        $('boltInfo').innerHTML = `<div class="ride"><b>Поездка · ${r.s.id}</b><div class="big">${mmss(r.t)}</div><div class="row"><span>${(r.dist / 1000).toFixed(2)} км</span><span>${Math.round(p.mode === 'scooter' ? p.speed * 3.6 : 0)} км/ч</span><span>🔋 ${Math.round(r.s.battery)}%</span></div><div class="cost">${eur(r.cost)}</div></div>`;
        $('boltMain').textContent = 'Завершить поездку'; $('boltMain').className = 'end';
      } else {
        let h = sc.lastReceipt && force ? '' : '';
        if (sc.lastReceipt) { const r = sc.lastReceipt; h += `<div class="receipt">Последняя поездка: ${mmss(r.t)} · ${(r.dist / 1000).toFixed(2)} км · <b>${eur(r.cost)}</b></div>`; }
        h += near.map(({ s, d }) => `<div class="sc"><span class="dot"></span><b>${s.id}</b><span>🔋 ${Math.round(s.battery)}%</span><span>${d < 1000 ? Math.round(d) + ' м' : (d / 1000).toFixed(1) + ' км'}</span></div>`).join('');
        $('boltInfo').innerHTML = h + `<div class="tariff">Разблокировка ${eur(UNLOCK_FEE)} · ${eur(RATE)}/мин</div>`;
        const can = near[0] && near[0].d <= 4.5;
        $('boltMain').textContent = can ? `Сканировать и разблокировать ${near[0].s.id}` : `Ближайший самокат — ${near[0] ? Math.round(near[0].d) : '?'} м`; $('boltMain').className = can ? 'go' : 'far';
      }
    } else if (this.tab === 'map') {
      this.drawMap($('pmap2').getContext('2d'), 280, 380, p.pos.x, p.pos.z, 0.45, 0, true, true);
    } else { $('timeRange').value = g.atmo.time; }
  }
  // draws a map window centred on (cx,cz)
  drawMap(ctx, w, h, cx, cz, zoom, rot, pins, labels) {
    const S = this.S, B = this.B, g = this.g;
    ctx.save(); ctx.fillStyle = '#24465c'; ctx.fillRect(0, 0, w, h); ctx.translate(w / 2, h / 2); ctx.rotate(rot); ctx.scale(zoom / S, zoom / S);
    ctx.drawImage(this.base, -(cx - B[0]) * S, -(cz - B[1]) * S); ctx.restore();
    const P = (x, z) => { const dx = (x - cx) * zoom, dz = (z - cz) * zoom, c = Math.cos(rot), s = Math.sin(rot); return [w / 2 + dx * c - dz * s, h / 2 + dx * s + dz * c]; };
    if (pins) for (const s of g.scooters.list) { const [x, y] = P(s.pos.x, s.pos.z); if (x < -5 || y < -5 || x > w + 5 || y > h + 5) continue; ctx.fillStyle = s.locked ? '#34d186' : '#ffd23a'; ctx.strokeStyle = '#0b3b25'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 4.2, 0, 7); ctx.fill(); ctx.stroke(); }
    if (labels) { ctx.font = '600 10px Arial'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3; for (const [n, x, z] of [['Seimas', -825, -335], ['Lukiškių a.', -340, -150], ['Gedimino pr.', 60, 60], ['V. Kudirkos a.', 380, 120], ['Katedros a.', 800, 350], ['Gedimino pilis', 1036, 200], ['Neris', -100, -520]]) { const [px, py] = P(x, z); ctx.strokeText(n, px, py); ctx.fillText(n, px, py); } }
    const pl = g.player, [px, py] = P(pl.pos.x, pl.pos.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(rot + Math.PI - pl.heading); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  toggleMap() { this.mapOpen = !this.mapOpen; $('bigmap').style.display = this.mapOpen ? 'block' : 'none'; }
  update(dt) {
    const g = this.g, p = g.player; this.acc = (this.acc || 0) + dt;
    // minimap every frame (cheap blit)
    this.drawMap(this.mini, 210, 150, p.pos.x, p.pos.z, 1.15, p.yaw, true);
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('toast').classList.remove('on'); }
    if (this.acc < 0.25) return; this.acc = 0;
    $('clock').textContent = g.atmo.clock();
    $('money').textContent = eur(g.scooters.wallet);
    // street name
    let best = null, bd = 60;
    for (const e of g.traffic.graph.e) { if (!e.n) continue; const d = Math.hypot(e.mx - p.pos.x, e.mz - p.pos.z) - e.L / 2; if (d < bd) { bd = d; best = e.n; } }
    $('street').textContent = best || 'Vilnius';
    const spd = p.mode !== 'foot' ? Math.round(Math.abs(p.speed) * 3.6) + ' км/ч' : ''; $('speed').textContent = spd;
    // nearby place card
    const near = g.world.placesNear(p.pos.x, p.pos.z, 13)[0], card = $('place');
    if (near && p.mode !== 'car') { card.style.opacity = 1; card.innerHTML = `<b>${esc(near.n)}</b><span>${CAT[near.g] || ''}${near.a ? ' · ' + esc(near.a) : ''}</span>`; } else card.style.opacity = 0;
    const r = g.scooters.ride; $('rideHud').style.display = r ? 'flex' : 'none'; if (r) $('rideHud').innerHTML = `<i></i> Bolt ${r.s.id} · ${mmss(r.t)} · ${eur(r.cost)}`;
    this.refreshPhone(false);
    if (this.mapOpen) { const c = $('bigmap'); this.drawMap(this.big, c.width, c.height, 0, 0, c.width / 2250, 0, true, true); }
  }
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
