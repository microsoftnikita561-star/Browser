// Player: input, third-person camera, on-foot movement and switching between foot / scooter / car.
import * as THREE from 'three';
import { elev } from './world.js';

export class Input {
  constructor(dom) {
    this.keys = new Set(); this.dx = 0; this.dy = 0; this.pressed = new Set(); this.locked = false; this.dom = dom;
    this.joy = { x: 0, y: 0 }; this.touch = false; this.wheel = 0;
    addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; if (!this.keys.has(e.code)) this.pressed.add(e.code); this.keys.add(e.code); if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === dom; });
    let drag = false;
    dom.addEventListener('mousedown', () => { drag = true; });
    addEventListener('mouseup', () => { drag = false; });
    addEventListener('mousemove', (e) => { if (this.locked || drag) { this.dx += e.movementX; this.dy += e.movementY; } });
    dom.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    this.setupTouch();
  }
  lock() { try { const p = this.dom.requestPointerLock?.(); p?.catch?.(() => {}); } catch (e) { /* frame may refuse */ } }
  unlock() { try { document.exitPointerLock?.(); } catch (e) { /* ignore */ } }
  setupTouch() {
    const pad = document.getElementById('joy'), knob = document.getElementById('knob'); if (!pad) return;
    let jid = null, lid = null, lx = 0, ly = 0, cx = 0, cy = 0;
    const show = () => { if (!this.touch) { this.touch = true; document.body.classList.add('touch'); } };
    addEventListener('touchstart', (e) => {
      show();
      for (const t of e.changedTouches) {
        if (t.target.closest('.tbtn, #phone, #start, #bigmap')) continue;
        if (t.clientX < innerWidth * 0.4 && jid === null) { jid = t.identifier; cx = t.clientX; cy = t.clientY; pad.style.left = cx - 60 + 'px'; pad.style.top = cy - 60 + 'px'; pad.style.opacity = 1; }
        else if (lid === null) { lid = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: true });
    addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === jid) { let x = (t.clientX - cx) / 50, y = (t.clientY - cy) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.joy.x = x; this.joy.y = y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; }
        if (t.identifier === lid) { this.dx += (t.clientX - lx) * 2.2; this.dy += (t.clientY - ly) * 2.2; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: true });
    const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === jid) { jid = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; pad.style.opacity = 0; } if (t.identifier === lid) lid = null; } };
    addEventListener('touchend', end); addEventListener('touchcancel', end);
    document.querySelectorAll('.tbtn').forEach((b) => {
      const code = b.dataset.key;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); this.pressed.add(code); this.keys.add(code); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); this.keys.delete(code); }, { passive: false });
    });
  }
  axis() {
    const k = this.keys;
    let fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let turn = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (this.joy.x || this.joy.y) { fwd = -this.joy.y; turn = this.joy.x; }
    return { fwd, turn, run: k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(this.joy.x, this.joy.y) > 0.92, brake: k.has('Space') };
  }
  take(code) { const h = this.pressed.has(code); this.pressed.delete(code); return h; }
  endFrame() { this.dx = 0; this.dy = 0; this.pressed.clear(); this.wheel = 0; }
}

export class Player {
  constructor(game, actor) {
    this.g = game; this.actor = actor; this.pos = new THREE.Vector3(-760, 0, -155.5); this.heading = 1.3;
    this.mode = 'foot'; this.car = null; this.scooter = null; this.vy = 0; this.jump = 0;
    this.yaw = -1.85; this.pitch = 0.16; this.dist = 4.2; this.camPos = new THREE.Vector3(); this.speed = 0;
    game.scene.add(actor.root);
  }
  enterCar(c) {
    this.mode = 'car'; this.car = c; if (c.ai) c.ai = null; c.parked = false; this.actor.root.visible = false; this.g.audio?.door();
  }
  exitVehicle() {
    if (this.mode === 'car') {
      const c = this.car, rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
      // step out on the driver's side if free, otherwise the other
      for (const s of [-1, 1]) { this.pos.set(c.pos.x + rx * 1.7 * s, 0, c.pos.z + rz * 1.7 * s); if (!this.g.world.insideBuilding(this.pos.x, this.pos.z)) break; }
      c.speed = 0; c.ai = 'abandoned'; this.car = null; this.heading = c.heading; this.g.audio?.door();
    } else if (this.mode === 'scooter') { this.pos.copy(this.scooter.pos); this.pos.x += Math.cos(this.heading) * 0.6; this.pos.z -= Math.sin(this.heading) * 0.6; this.scooter = null; this.actor.pose = null; }
    this.mode = 'foot'; this.actor.root.visible = true;
  }
  mountScooter(s) { this.mode = 'scooter'; this.scooter = s; this.actor.pose = scooterPose; this.heading = s.heading; }

  update(dt, input, free) {
    const g = this.g, ax = free ? input.axis() : { fwd: 0, turn: 0, run: false, brake: false };
    if (free) { this.yaw -= input.dx * 0.0026; this.pitch = Math.max(-0.25, Math.min(1.25, this.pitch + input.dy * 0.0022)); }
    if (this.mode === 'foot') {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      let mx = fx * ax.fwd + -fz * ax.turn, mz = fz * ax.fwd + fx * ax.turn; const l = Math.hypot(mx, mz);
      const sp = l > 0.05 ? (ax.run ? 5.4 : 2.0) * Math.min(1, l) : 0;
      this.speed += (sp - this.speed) * Math.min(1, dt * 9);
      if (l > 0.05) {
        mx /= l; mz /= l; this.pos.x += mx * this.speed * dt; this.pos.z += mz * this.speed * dt;
        let dh = Math.atan2(mx, mz) - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading += dh * Math.min(1, dt * 11);
      }
      if (this.jump <= 0.001 && free && input.take('Space')) this.vy = 4.6;
      this.vy -= 12.5 * dt; this.jump = Math.max(0, this.jump + this.vy * dt); if (this.jump === 0) this.vy = 0;
      g.world.collide(this.pos, 0.34, this.jump);
      for (const c of g.traffic.cars) if (c.active) { const dx = this.pos.x - c.pos.x, dz = this.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d < 1.5 && d > 0.01) { this.pos.x += (dx / d) * (1.5 - d); this.pos.z += (dz / d) * (1.5 - d); } }
      const A = this.actor; A.setAnim(this.speed > 3.4 ? 'run' : this.speed > 0.25 ? 'walk' : 'idle');
      A.root.position.set(this.pos.x, elev(this.pos.x, this.pos.z) + 0.06 + this.jump, this.pos.z); A.root.rotation.set(0, this.heading, 0);
      A.update(dt, Math.max(0.6, this.speed / 1.75));
    } else if (this.mode === 'car') {
      const c = this.car; g.traffic.drive(c, dt, ax); this.pos.copy(c.pos); this.heading = c.heading; this.speed = Math.abs(c.speed);
    } else if (this.mode === 'scooter') {
      const s = this.scooter; g.scooters.rideUpdate(s, dt, ax); this.pos.copy(s.pos); this.heading = s.heading; this.speed = s.speed;
      const A = this.actor; A.setAnim('idle');
      A.root.position.set(s.pos.x - Math.sin(s.heading) * 0.1, elev(s.pos.x, s.pos.z) + 0.2, s.pos.z - Math.cos(s.heading) * 0.1);
      A.root.rotation.set(0, s.heading, s.lean, 'YXZ'); A.update(dt);
    }
    this.camera(dt, input);
  }
  camera(dt, input) {
    const cam = this.g.camera, veh = this.mode === 'car';
    if (veh && Math.abs(this.speed) > 2 && !input.dx) { // camera drifts behind the car
      let d = this.heading + Math.PI - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 1.6);
    }
    if (this.mode === 'scooter' && this.speed > 2 && !input.dx) { let d = this.heading + Math.PI - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 1.2); }
    this.dist = Math.max(2.2, Math.min(14, this.dist + input.wheel * 0.5));
    const want = this.dist + (veh ? 3.6 + this.speed * 0.08 : 0);
    const ty = elev(this.pos.x, this.pos.z) + (veh ? 1.5 : 1.55) + this.jump;
    const cp = Math.cos(this.pitch), ox = Math.sin(this.yaw) * cp, oy = Math.sin(this.pitch), oz = Math.cos(this.yaw) * cp;
    // keep the camera out of buildings
    let d = want; const camY = ty + oy * want;
    const t = this.g.world.rayHit(this.pos.x, this.pos.z, this.pos.x + ox * (want + 0.4), this.pos.z + oz * (want + 0.4), Math.min(camY, 30));
    if (t < 1) d = Math.max(0.7, (want + 0.4) * t - 0.4);
    this._d = this._d === undefined ? d : d < this._d ? d : this._d + (d - this._d) * Math.min(1, dt * 4);
    const D = this._d;
    this.camPos.set(this.pos.x + ox * D, Math.max(elev(this.pos.x + ox * D, this.pos.z + oz * D) + 0.3, ty + oy * D), this.pos.z + oz * D);
    cam.position.copy(this.camPos); cam.lookAt(this.pos.x, ty + 0.1, this.pos.z);
    const fov = 62 + Math.min(14, this.speed * 0.45); if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
  }
}

// arms reach forward to the handlebar: rotate each upper arm in world space about the rider's side axis
const _q = new THREE.Quaternion(), _w = new THREE.Quaternion(), _pw = new THREE.Quaternion(), _ax = new THREE.Vector3();
function scooterPose(b, actor) {
  actor.root.updateMatrixWorld(true);
  const h = actor.root.rotation.y; _ax.set(-Math.cos(h), 0, Math.sin(h));
  for (const [n, ang] of [['LeftArm', 1.0], ['RightArm', 1.0], ['LeftForeArm', 0.25], ['RightForeArm', 0.25]]) {
    const o = b[n]; if (!o) continue;
    o.parent.updateWorldMatrix(true, false); o.parent.getWorldQuaternion(_pw); _w.copy(_pw).multiply(o.quaternion);
    _q.setFromAxisAngle(_ax, ang); _w.premultiply(_q); o.quaternion.copy(_pw.invert()).multiply(_w);
  }
}
