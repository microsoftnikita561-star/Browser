// Bolt-style rental e-scooters: procedural model, placement, unlock/ride/billing logic.
import * as THREE from 'three';
import { elev, walkLine } from './world.js';
import { hashStr } from './textures.js';

const GREEN = 0x34d186;
export const RATE = 0.22; // EUR per minute
export const UNLOCK_FEE = 0.5;

function buildModel() {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5, metalness: 0.6 });
  const green = new THREE.MeshStandardMaterial({ color: GREEN, roughness: 0.4, metalness: 0.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.9 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 1 });
  const add = (geo, mat, x, y, z, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); return m; };
  // deck
  add(new THREE.BoxGeometry(0.17, 0.05, 0.62), green, 0, 0.13, -0.05);
  add(new THREE.BoxGeometry(0.15, 0.012, 0.5), grip, 0, 0.16, -0.05);
  // wheels
  const wg = new THREE.CylinderGeometry(0.11, 0.11, 0.045, 18); wg.rotateZ(Math.PI / 2);
  const fw = add(wg, rubber, 0, 0.11, 0.47), rw = add(wg, rubber, 0, 0.11, -0.45);
  const hub = new THREE.CylinderGeometry(0.05, 0.05, 0.05, 12); hub.rotateZ(Math.PI / 2);
  add(hub, green, 0, 0.11, 0.47); add(hub, dark, 0, 0.11, -0.45);
  // rear fender
  add(new THREE.BoxGeometry(0.07, 0.02, 0.26), dark, 0, 0.245, -0.44, 0.15);
  // fork + stem (slightly raked)
  add(new THREE.BoxGeometry(0.06, 0.2, 0.05), dark, 0, 0.2, 0.42, -0.25);
  const stem = add(new THREE.CylinderGeometry(0.024, 0.028, 0.95, 10), green, 0, 0.73, 0.345, -0.12);
  add(new THREE.CylinderGeometry(0.034, 0.034, 0.12, 10), dark, 0, 0.35, 0.39, -0.12);
  // handlebar + grips + display
  const hb = new THREE.CylinderGeometry(0.016, 0.016, 0.5, 8); hb.rotateZ(Math.PI / 2);
  add(hb, dark, 0, 1.2, 0.29);
  const gr = new THREE.CylinderGeometry(0.021, 0.021, 0.11, 8); gr.rotateZ(Math.PI / 2);
  add(gr, grip, 0.22, 1.2, 0.29); add(gr, grip, -0.22, 1.2, 0.29);
  add(new THREE.BoxGeometry(0.08, 0.02, 0.06), dark, 0, 1.215, 0.29);
  // logo plate on the stem
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#34d186'; x.fillRect(0, 0, 64, 256); x.save(); x.translate(32, 128); x.rotate(-Math.PI / 2);
  x.fillStyle = '#fff'; x.font = '800 44px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Bolt', 0, 2); x.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.34), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
  for (const s of [1, -1]) { const p = plate.clone(); p.position.set(0.03 * s, 0.72, 0.345); p.rotation.set(-0.12, (Math.PI / 2) * s, 0); g.add(p); }
  // headlight + status LED
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff3030, emissive: 0xff2020, emissiveIntensity: 2 }));
  led.position.set(0, 1.235, 0.29); g.add(led);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffee, emissiveIntensity: 0 }));
  lamp.position.set(0, 1.12, 0.34); g.add(lamp);
  g.userData = { fw, rw, led, lamp };
  return g;
}

export class Scooters {
  constructor(game) { this.g = game; this.list = []; this.ride = null; this.wallet = 20; this.lastReceipt = null; }
  init() {
    const proto = buildModel(), W = this.g.world, map = this.g.map, spots = [];
    // along Gedimino pr. sidewalks
    for (const e of map.drive.e) if (e.n === 'Gedimino pr.') {
      let k = 0;
      walkLine(e.p, 55, 20, (x, z, dx, dz) => { const s = k++ % 2 ? 1 : -1, off = (e.w / 2 + 5.2) * s; spots.push([x - dz * off, z + dx * off, Math.atan2(dx, dz) + (s > 0 ? 0.5 : -0.5) * Math.PI]); });
    }
    // real bicycle parking spots elsewhere
    const bp = map.infra.bicycle_parking || [];
    for (let i = 0; i < bp.length; i += 2) if (hashStr(bp[i] + ':' + bp[i + 1]) % 3 === 0) spots.push([bp[i] + 1.2, bp[i + 1] + 0.6, (hashStr('a' + bp[i]) % 628) / 100]);
    let id = 100;
    for (const [x, z, a] of spots) {
      if (W.insideBuilding(x, z) || elev(x, z) > 0.5) continue;
      if (this.list.some((s) => Math.hypot(s.pos.x - x, s.pos.z - z) < 3)) continue;
      const mesh = proto.clone(true);
      // each clone gets its own LED material so status colours are independent
      const ud = { fw: mesh.children[2], rw: mesh.children[3] };
      mesh.traverse((o) => { if (o.isMesh && o.material.emissive && o.geometry.type === 'SphereGeometry') { o.material = o.material.clone(); ud.led = o; } if (o.isMesh && o.geometry.type === 'BoxGeometry' && o.material.emissive?.getHex() === 0xffffee) { o.material = o.material.clone(); ud.lamp = o; } });
      mesh.userData = ud;
      const s = { id: 'B' + (id += 7 + (hashStr('' + x) % 23)), mesh, pos: new THREE.Vector3(x, 0, z), heading: a, speed: 0, steer: 0, lean: 0, battery: 35 + (hashStr(x + 'b' + z) % 64), locked: true, alarm: 0 };
      this.park(s); this.g.scene.add(mesh); this.list.push(s);
    }
  }
  park(s) { s.mesh.position.set(s.pos.x, elev(s.pos.x, s.pos.z) + 0.05, s.pos.z); s.mesh.rotation.set(0, s.heading, s.locked ? -0.16 : 0); }
  nearest(x, z, r = 1e9) {
    let best = null, bd = r;
    for (const s of this.list) { const d = Math.hypot(s.pos.x - x, s.pos.z - z); if (d < bd) { bd = d; best = s; } }
    return best ? { s: best, d: bd } : null;
  }
  sorted(x, z, n = 5) { return this.list.map((s) => ({ s, d: Math.hypot(s.pos.x - x, s.pos.z - z) })).sort((a, b) => a.d - b.d).slice(0, n); }
  unlock(s) {
    if (this.ride) return 'Сначала заверши текущую поездку';
    if (this.wallet < UNLOCK_FEE + RATE) return 'Недостаточно средств на балансе';
    if (s.battery < 5) return 'Самокат разряжен';
    s.locked = false; this.wallet -= UNLOCK_FEE; this.ride = { s, t: 0, dist: 0, cost: UNLOCK_FEE };
    s.mesh.userData.led.material.color.set(0x30ff70); s.mesh.userData.led.material.emissive.set(0x20ff60);
    s.mesh.rotation.z = 0; this.g.audio?.beep(880, 0.12); setTimeout(() => this.g.audio?.beep(1320, 0.16), 140);
    return null;
  }
  finish() {
    const r = this.ride; if (!r) return null;
    r.s.locked = true; r.s.speed = 0; this.ride = null;
    r.s.mesh.userData.led.material.color.set(0xff3030); r.s.mesh.userData.led.material.emissive.set(0xff2020);
    this.park(r.s); this.g.audio?.beep(660, 0.12); setTimeout(() => this.g.audio?.beep(440, 0.2), 140);
    this.lastReceipt = { id: r.s.id, t: r.t, dist: r.dist, cost: r.cost };
    return this.lastReceipt;
  }
  // player is riding scooter s
  rideUpdate(s, dt, input) {
    const W = this.g.world, top = s.battery > 3 ? 6.95 : 1.2; // 25 km/h limit
    const acc = input.fwd > 0 ? 3.2 : input.fwd < 0 ? -7 : 0;
    s.speed += acc * dt; s.speed -= s.speed * (input.brake ? 3 : 0.25) * dt; s.speed = Math.max(0, Math.min(top, s.speed));
    s.steer += (input.turn * 0.9 / (1 + s.speed * 0.25) - s.steer) * Math.min(1, dt * 8);
    s.heading += s.steer * (0.5 + s.speed * 0.42) * dt;
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    s.pos.x += fx * s.speed * dt; s.pos.z += fz * s.speed * dt;
    if (W.collide(s.pos, 0.38)) s.speed *= 0.6;
    for (const c of this.g.traffic.cars) if (c.active) { const dx = s.pos.x - c.pos.x, dz = s.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d < 1.7 && d > 0.01) { s.pos.x += (dx / d) * (1.7 - d); s.pos.z += (dz / d) * (1.7 - d); s.speed *= 0.5; } }
    if (s.speed > 2.5) this.g.peds.hit(s.pos.x + fx * 0.6, s.pos.z + fz * 0.6, 0.7, 1); // people step aside
    s.lean += (-s.steer * Math.min(1, s.speed / 4) * 0.45 - s.lean) * Math.min(1, dt * 6);
    const y = elev(s.pos.x, s.pos.z) + 0.05;
    s.mesh.position.set(s.pos.x, y, s.pos.z); s.mesh.rotation.set(0, s.heading, s.lean, 'YXZ');
    const ud = s.mesh.userData; ud.fw.rotation.x += s.speed * dt / 0.11; ud.rw.rotation.x += s.speed * dt / 0.11;
    if (ud.lamp) ud.lamp.material.emissiveIntensity = this.g.atmo.night > 0.3 ? 5 : 0.5;
    const r = this.ride; if (r) { r.dist += s.speed * dt; s.battery = Math.max(0, s.battery - s.speed * dt * 0.004); }
  }
  update(dt) {
    const r = this.ride;
    if (r) {
      r.t += dt; const c = UNLOCK_FEE + (r.t / 60) * RATE; this.wallet -= c - r.cost; r.cost = c;
      if (this.wallet <= 0) { this.wallet = 0; this.g.endScooterRide('Баланс исчерпан — поездка завершена'); }
    }
    for (const s of this.list) if (s.alarm > 0) { s.alarm -= dt; s.mesh.userData.led.material.emissiveIntensity = Math.sin(s.alarm * 30) > 0 ? 6 : 0.5; if (s.alarm <= 0) s.mesh.userData.led.material.emissiveIntensity = 2; }
  }
  alarm(s) { s.alarm = 1.6; for (let i = 0; i < 4; i++) setTimeout(() => this.g.audio?.beep(1900, 0.08), i * 180); }
}
