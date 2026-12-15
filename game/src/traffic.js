// Cars: model loading, AI traffic on the real road graph, parked cars and the player-driven car.
import * as THREE from 'three';
import { makeLoader, prepEdges, edgeAt } from './characters.js';

const MODELS = [
  { f: 'sketchbook_car', len: 4.35, paint: 'Car', w: 7 },
  { f: 'kenney31_sedan', len: 4.4, w: 3 },
  { f: 'kenney31_suv', len: 4.6, w: 2 },
  { f: 'kenney31_hatchback-sports', len: 4.1, w: 2 },
  { f: 'kenney31_van', len: 5.0, w: 1 },
  { f: 'kenney1_taxi', len: 4.4, w: 1, fixed: true },
  { f: 'kenney1_police-car', len: 4.5, w: 0.4, fixed: true },
  { f: 'kenney1_delivery-truck', len: 6.0, w: 0.6, fixed: true },
];
const PAINTS = [0xffffff, 0xd9d9d9, 0x8c8f93, 0x2a2c30, 0x1b1d22, 0x7a1a1a, 0x1f3a63, 0x355e3b, 0xb9b2a0, 0x9c2f2f, 0x3d5a80, 0xe6e1d3];
const SPEED = { trunk: 13, primary: 12, secondary: 9.5, tertiary: 8.5, residential: 7, unclassified: 7, living_street: 4 };

export class Traffic {
  constructor(game, count = 20) {
    this.g = game; this.count = count; this.cars = []; this.protos = [];
    this.graph = prepEdges(game.map.drive); this.tmp = {};
  }
  async load(progress) {
    const loader = makeLoader(); let done = 0;
    await Promise.all(MODELS.map(async (m) => {
      try {
        const g = await loader.loadAsync(`assets/models/vehicles/${m.f}.glb`);
        const s = g.scene; s.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(s), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        const k = m.len / size.z; const wrap = new THREE.Group(); wrap.add(s);
        s.scale.multiplyScalar(k); s.position.set(-c.x * k, -box.min.y * k, -c.z * k);
        const wheels = [];
        s.traverse((o) => {
          if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material) o.material.envMapIntensity = 1; }
          if (/wheel/i.test(o.name) && !/steer/i.test(o.name)) wheels.push(o.name);
        });
        this.protos.push({ ...m, wrap, width: size.x * k, height: size.y * k, wheels });
      } catch (e) { console.warn('car failed', m.f, e); }
      progress?.(++done / MODELS.length);
    }));
  }
  make() {
    const tot = this.protos.reduce((a, p) => a + p.w, 0); let r = Math.random() * tot, P = this.protos[0];
    for (const p of this.protos) { r -= p.w; if (r <= 0) { P = p; break; } }
    const mesh = P.wrap.clone(true); const paint = PAINTS[(Math.random() * PAINTS.length) | 0];
    if (P.paint) mesh.traverse((o) => {
      if (o.isMesh && o.material && (!P.paint || o.material.name === P.paint)) { o.material = o.material.clone(); o.material.color.set(paint); if (P.paint) { o.material.metalness = 0.55; o.material.roughness = 0.32; } }
    });
    const wheels = []; mesh.traverse((o) => { if (P.wheels.includes(o.name)) wheels.push(o); });
    // head / tail lights
    const hl = new THREE.Mesh(new THREE.BoxGeometry(P.width * 0.8, 0.12, 0.05), this.headMat ||= new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cc, emissiveIntensity: 0 }));
    hl.position.set(0, P.height * 0.45, P.len / 2 + 0.01); mesh.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(P.width * 0.8, 0.1, 0.05), this.tailMat ||= new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a10, emissiveIntensity: 0.3 }));
    tl.position.set(0, P.height * 0.5, -P.len / 2 - 0.01); mesh.add(tl);
    this.g.scene.add(mesh);
    return { mesh, wheels, len: P.len, width: P.width, pos: new THREE.Vector3(), heading: 0, speed: 0, ai: null, parked: false, active: false, stuck: 0, ghost: 0, steer: 0 };
  }
  init() {
    if (!this.protos.length) return;
    for (let i = 0; i < this.count; i++) { const c = this.make(); c.mesh.visible = false; this.cars.push(c); }
    // parked cars in real parking areas
    const lots = this.g.map.areas.parking || []; let n = 0;
    for (const lot of lots) {
      const r = lot[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
      // longest edge gives the row direction
      let best = 0, ang = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); if (l > best) { best = l; ang = Math.atan2(r[j] - r[i], r[j + 1] - r[i + 1]); } }
      const want = Math.min(5, Math.max(1, Math.floor(((x1 - x0) * (z1 - z0)) / 160)));
      for (let k = 0, tries = 0; k < want && tries < 30 && n < 70; tries++) {
        const x = x0 + Math.random() * (x1 - x0), z = z0 + Math.random() * (z1 - z0);
        if (!inRing(x, z, r) || this.g.world.insideBuilding(x, z)) continue;
        if (this.cars.some((c) => c.parked && Math.hypot(c.pos.x - x, c.pos.z - z) < 5)) continue;
        const c = this.make(); c.parked = true; c.active = true; c.pos.set(x, 0, z); c.heading = ang + Math.PI / 2 + (Math.random() < 0.5 ? Math.PI : 0);
        this.sync(c); this.cars.push(c); k++; n++;
      }
    }
  }
  sync(c) { c.mesh.position.set(c.pos.x, 0.02, c.pos.z); c.mesh.rotation.y = c.heading; }
  lane(e, s, dir, out) {
    const o = edgeAt(e, s, out), off = Math.max(1.35, Math.min(e.w / 4, 2.6)) * dir;
    o.x += -o.dz * off; o.z += o.dx * off; return o;
  }
  canEnter(e, node) { // respects one-way restrictions
    const dir = e.a === node ? 1 : -1;
    if (e.ow === 'backward' && dir < 0) return false; if (e.ow === 'forward' && dir > 0) return false; return true;
  }
  spawn(c, px, pz, first) {
    const E = this.graph.e;
    for (let k = 0; k < 30; k++) {
      const e = E[(Math.random() * E.length) | 0], d = Math.hypot(e.mx - px, e.mz - pz);
      if (d < (first ? 30 : 90) || d > 260 || e.L < 12) continue;
      let dir = Math.random() < 0.5 ? 1 : -1; if (e.ow === 'backward') dir = 1; if (e.ow === 'forward') dir = -1;
      const s = Math.random() * e.L, o = this.lane(e, s, dir, this.tmp);
      if (this.cars.some((q) => q.active && Math.hypot(q.pos.x - o.x, q.pos.z - o.z) < 12)) continue;
      c.ai = { e, dir, s, vmax: (SPEED[e.c] || 7) * (0.85 + Math.random() * 0.25) }; c.pos.set(o.x, 0, o.z); c.heading = Math.atan2(o.dx * dir, o.dz * dir); c.speed = 4; c.active = true; c.mesh.visible = true; c.stuck = 0;
      return;
    }
  }
  update(dt, player) {
    const px = player.pos.x, pz = player.pos.z, night = this.g.atmo.night;
    if (this.headMat) this.headMat.emissiveIntensity = night > 0.4 ? 4 : 0.15;
    if (this.tailMat) this.tailMat.emissiveIntensity = night > 0.4 ? 2 : 0.3;
    for (const c of this.cars) {
      if (c.parked || c === player.car) continue;
      if (!c.active) { if (c.ai !== 'abandoned' && Math.random() < dt * 1.5) this.spawn(c, px, pz, this.g.time < 3); continue; }
      if (!c.ai || c.ai === 'abandoned') continue;
      const dp = Math.hypot(c.pos.x - px, c.pos.z - pz);
      if (dp > 330) { c.active = false; c.mesh.visible = false; continue; }
      const a = c.ai, fx = Math.sin(c.heading), fz = Math.cos(c.heading);
      // obstacle ahead?
      let block = false; const range = 5 + c.speed * 1.1;
      if (c.ghost > 0) c.ghost -= dt;
      else {
        const test = (ox, oz, half) => { const rx = ox - c.pos.x, rz = oz - c.pos.z, f = rx * fx + rz * fz; return f > 1 && f < range + half && Math.abs(rx * fz - rz * fx) < 1.5 + half * 0.3; };
        for (const o of this.cars) if (o !== c && o.active && test(o.pos.x, o.pos.z, 2)) { block = true; break; }
        if (!block && test(px, pz, player.car ? 2 : 0.4)) block = true;
        if (!block && dp < 80 && this.g.peds.blocking(c.pos.x, c.pos.z, fx, fz, range)) block = true;
      }
      const target = block ? 0 : a.vmax;
      c.speed += Math.max(-9 * dt, Math.min(2.2 * dt, target - c.speed)); if (c.speed < 0.05 && block) c.speed = 0;
      c.stuck = c.speed < 0.2 ? c.stuck + dt : 0; if (c.stuck > 9) { c.ghost = 4; c.stuck = 0; }
      a.s += a.dir * c.speed * dt;
      if (a.s < 0 || a.s > a.e.L) {
        const node = a.s < 0 ? a.e.a : a.e.b; let opts = this.graph.adj.get(node).filter((e) => e !== a.e && this.canEnter(e, node));
        if (!opts.length) { c.active = false; c.mesh.visible = false; continue; }
        // prefer bigger roads slightly
        const e = opts[(Math.random() * opts.length) | 0];
        a.e = e; a.dir = e.a === node ? 1 : -1; a.s = a.dir > 0 ? 0 : e.L; a.vmax = (SPEED[e.c] || 7) * (0.85 + Math.random() * 0.25);
      }
      const o = this.lane(a.e, a.s + a.dir * 3.5, a.dir, this.tmp), tx = o.x - c.pos.x, tz = o.z - c.pos.z, d = Math.hypot(tx, tz);
      if (d > 0.05) {
        let dh = Math.atan2(tx, tz) - c.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        c.heading += dh * Math.min(1, dt * (1.5 + c.speed * 0.5));
        const st = c.speed * dt; c.pos.x += Math.sin(c.heading) * st; c.pos.z += Math.cos(c.heading) * st;
        // keep glued to the lane if drifting
        if (d > 9) { c.pos.x += tx * dt; c.pos.z += tz * dt; }
      }
      for (const w of c.wheels) w.rotation.x += c.speed * dt / 0.33;
      this.sync(c);
    }
  }
  nearest(x, z, r) {
    let best = null, bd = r;
    for (const c of this.cars) if (c.active) { const d = Math.hypot(c.pos.x - x, c.pos.z - z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  // player driving
  drive(c, dt, input) {
    const W = this.g.world;
    const acc = input.fwd > 0 ? (c.speed < 0 ? 16 : 7.5) : input.fwd < 0 ? (c.speed > 0.5 ? -16 : -4) : 0;
    c.speed += acc * dt; c.speed -= c.speed * (input.brake ? 3.2 : 0.35) * dt; c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), 0.6 * dt);
    c.speed = Math.max(-7, Math.min(34, c.speed));
    const maxSteer = 0.62 / (1 + Math.abs(c.speed) * 0.09);
    c.steer += (input.turn * maxSteer - c.steer) * Math.min(1, dt * 7);
    c.heading += (c.speed / 2.7) * Math.tan(c.steer) * dt;
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
    c.pos.x += fx * c.speed * dt; c.pos.z += fz * c.speed * dt;
    // two-circle body vs walls
    let hit = false;
    for (const off of [1.35, -1.35]) {
      const p = this._p ||= new THREE.Vector3(); p.set(c.pos.x + fx * off, 0, c.pos.z + fz * off); const bx = p.x, bz = p.z;
      if (W.collide(p, 1.0)) { hit = true; const ex = p.x - bx, ez = p.z - bz; c.pos.x += ex; c.pos.z += ez; c.heading += (ex * fz - ez * fx) * Math.sign(off) * 0.12; }
    }
    if (hit) { if (Math.abs(c.speed) > 6) this.g.audio?.thud(Math.min(1, Math.abs(c.speed) / 20)); c.speed *= Math.abs(c.speed) > 8 ? -0.15 : 0.6; }
    for (const o of this.cars) if (o !== c && o.active) {
      const dx = c.pos.x - o.pos.x, dz = c.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d < 2.6 && d > 0.01) { const k = (2.6 - d) / d; c.pos.x += dx * k * 0.7; c.pos.z += dz * k * 0.7; if (!o.parked) { o.pos.x -= dx * k * 0.3; o.pos.z -= dz * k * 0.3; o.speed *= 0.5; } else { o.pos.x -= dx * k * 0.3; o.pos.z -= dz * k * 0.3; this.sync(o); } if (Math.abs(c.speed) > 5) this.g.audio?.thud(0.8); c.speed *= 0.55; }
    }
    if (Math.abs(c.speed) > 1) this.g.peds.hit(c.pos.x + fx * 1.6, c.pos.z + fz * 1.6, 1.5, Math.abs(c.speed));
    for (const w of c.wheels) w.rotation.x += c.speed * dt / 0.33;
    this.sync(c); c.mesh.rotation.z = -c.steer * Math.min(1, Math.abs(c.speed) / 14) * 0.12;
  }
}
function inRing(x, z, r) {
  let inside = false;
  for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) { if ((r[i + 1] > z) !== (r[j + 1] > z) && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside; }
  return inside;
}
