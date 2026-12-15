import * as THREE from 'three';
import { World } from './world.js';
import { Atmosphere } from './sky.js';
import { Characters, Pedestrians } from './characters.js';
import { Traffic } from './traffic.js';
import { Scooters } from './scooter.js';
import { Player, Input } from './player.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const hashOpts = Object.fromEntries(location.hash.slice(1).split('-').map((s) => s.split('_')));
const setLoad = (t, k) => { $('loadText').textContent = t; $('bar').style.width = Math.round(k * 100) + '%'; };
const tick = () => new Promise((r) => setTimeout(r, 30));

async function boot() {
  const g = { time: 0, paused: true };
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setSize(innerWidth, innerHeight); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  document.body.prepend(renderer.domElement);
  g.renderer = renderer; g.scene = new THREE.Scene(); g.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.25, 6000);
  setLoad('Загружаю карту Вильнюса…', 0.05);
  g.map = await (await fetch('data/map.json')).json();
  setLoad('Строю здания и улицы…', 0.2); await tick();
  g.world = new World(g.map, g.scene); g.world.build();
  g.atmo = new Atmosphere(renderer, g.scene, g.camera);
  setLoad('Загружаю людей…', 0.5); await tick();
  g.chars = new Characters(); await g.chars.load((k) => setLoad('Загружаю людей…', 0.5 + k * 0.25));
  g.traffic = new Traffic(g, +(q.get('cars') ?? 20)); await g.traffic.load((k) => setLoad('Загружаю транспорт…', 0.75 + k * 0.2));
  g.input = new Input(renderer.domElement); g.audio = new Audio();
  g.player = new Player(g, g.chars.spawn('rpm_man_golf'));
  g.peds = new Pedestrians(g, +(q.get('peds') ?? 26)); g.peds.init();
  g.traffic.init();
  g.scooters = new Scooters(g); g.scooters.init();
  g.endScooterRide = (msg) => {
    const r = g.scooters.ride; if (!r) return; const s = r.s;
    if (g.player.mode === 'scooter') g.player.exitVehicle();
    const rc = g.scooters.finish(); g.ui.toast(msg || `Поездка завершена: ${Math.floor(rc.t / 60)} мин ${Math.floor(rc.t % 60)} с · ${rc.cost.toFixed(2)} €`, 5);
    s.speed = 0;
  };
  g.setQuality = (v) => {
    g.quality = v; const low = v === 'low', high = v === 'high';
    renderer.setPixelRatio(low ? 0.75 : Math.min(devicePixelRatio, high ? 2 : 1.25));
    g.atmo.sun.castShadow = !low; g.atmo.sun.shadow.mapSize.setScalar(high ? 4096 : 2048); g.atmo.sun.shadow.map?.dispose(); g.atmo.sun.shadow.map = null;
    g.usePost = !low; resize();
  };
  const resize = () => { renderer.setSize(innerWidth, innerHeight); g.atmo.resize(innerWidth, innerHeight); g.camera.aspect = innerWidth / innerHeight; g.camera.updateProjectionMatrix(); };
  addEventListener('resize', resize);
  g.ui = new UI(g);
  const mobile = matchMedia('(pointer:coarse)').matches;
  $('quality').value = q.get('q') || (mobile ? 'low' : 'med'); g.setQuality($('quality').value);
  if (q.get('t')) { g.atmo.time = +q.get('t'); g.atmo.speed = 0; }
  if (q.get('pos')) { const p = q.get('pos').split(',').map(Number); g.player.pos.set(p[0], 0, p[1]); if (p[2] !== undefined) g.player.yaw = p[2]; if (p[3] !== undefined) g.player.pitch = p[3]; }
  window.G = g;

  setLoad('Готово', 1); $('start').classList.add('ready');
  const begin = () => { $('start').style.display = 'none'; g.paused = false; g.audio.start(); if (!g.input.touch) g.input.lock(); };
  $('playBtn').onclick = begin;
  renderer.domElement.addEventListener('click', () => { if (!g.paused && !g.ui.phoneOpen && !g.input.touch) g.input.lock(); });
  if (q.get('auto')) begin();

  let last = performance.now(), frames = 0, slow = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; if (g.paused) { g.atmo.update(0, g.player.pos); render(); return; }
    frame(dt); render();
    // auto-drop quality if the device struggles
    frames++; if (dt > 0.045) slow++; if (frames === 240) { if (slow > 160 && g.quality !== 'low') { $('quality').value = 'low'; g.setQuality('low'); g.ui.toast('Графика понижена для плавности (можно вернуть в телефоне → Настройки)', 5); } frames = slow = 0; }
  };
  const frame = (dt) => {
    g.time += dt; const inp = g.input, p = g.player, free = !g.ui.phoneOpen;
    // global keys
    if (inp.take('KeyT') || inp.take('Tab')) g.ui.togglePhone();
    if (inp.take('KeyM')) g.ui.toggleMap();
    if (inp.take('Escape') && g.ui.phoneOpen) g.ui.togglePhone(false);
    if (inp.take('KeyF') || inp.take('KeyE')) interact();
    p.update(dt, inp, free);
    g.peds.update(dt, p); g.traffic.update(dt, p); g.scooters.update(dt);
    g.atmo.update(dt, p.pos); g.world.setNight(g.atmo.night); g.world.update(dt, g.time);
    g.audio.engine(p.mode, p.speed);
    hints(); g.ui.update(dt); inp.endFrame();
  };
  const render = () => { if (g.usePost) g.atmo.render(); else renderer.render(g.scene, g.camera); };
  const interact = () => {
    const p = g.player, sc = g.scooters;
    if (p.mode === 'car') { if (Math.abs(p.car.speed) < 3) p.exitVehicle(); else g.ui.toast('Сначала остановись'); return; }
    if (p.mode === 'scooter') { p.exitVehicle(); g.ui.toast('Самокат на паузе — поездка всё ещё тарифицируется. Заверши её в телефоне (T)'); return; }
    const ns = sc.nearest(p.pos.x, p.pos.z, 2.2), nc = g.traffic.nearest(p.pos.x, p.pos.z, 3.4);
    if (ns && (!nc || ns.d < 2)) {
      if (ns.s.locked) { sc.alarm(ns.s); g.ui.toast('Самокат заблокирован. Открой телефон (T) → Bolt и отсканируй его'); }
      else p.mountScooter(ns.s);
      return;
    }
    if (nc) p.enterCar(nc);
  };
  const hints = () => {
    const p = g.player, sc = g.scooters; let m = '';
    if (p.mode === 'foot') {
      const ns = sc.nearest(p.pos.x, p.pos.z, 2.2), nc = g.traffic.nearest(p.pos.x, p.pos.z, 3.4);
      if (ns) m = ns.s.locked ? '<kbd>T</kbd> открыть телефон и разблокировать Bolt' : '<kbd>F</kbd> встать на самокат';
      else if (nc) m = '<kbd>F</kbd> сесть в машину';
    } else if (p.mode === 'car' && Math.abs(p.speed) < 1) m = '<kbd>F</kbd> выйти';
    g.ui.prompt(m);
  };
  g.step = (n, dt = 0.05) => { for (let i = 0; i < n; i++) frame(dt); render(); };
  requestAnimationFrame(loop);
  window.__ready = true;
}
boot().catch((e) => { console.error(e); window.__err = String(e.stack || e); $('loadText').textContent = 'Ошибка: ' + e.message; });
