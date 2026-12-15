// Human characters: loading, animation retargeting from the Mixamo clips, and pedestrian NPCs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { elev } from './world.js';

export function makeLoader() {
  const l = new GLTFLoader();
  const d = new DRACOLoader(); d.setDecoderPath('assets/draco/'); l.setDRACOLoader(d);
  l.setMeshoptDecoder(MeshoptDecoder);
  // Hosts that cannot serve .glb get the same model base64-packed in pack/<name>.json (see tools/pack.py)
  const direct = l.loadAsync.bind(l);
  l.loadAsync = async (url) => {
    try { const r = await fetch(url); if (!r.ok) throw new Error('no glb'); return await l.parseAsync(await r.arrayBuffer(), ''); } catch (e) { /* fall through */ }
    const name = url.split('/').pop().replace(/\.glb$/, ''), j = await (await fetch(`pack/${name}.json`)).json();
    const bin = atob(j.glb), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return l.parseAsync(buf.buffer, '');
  };
  l.direct = direct;
  return l;
}

const CHARS = ['rpm_man_golf', 'rpm_woman_brunette', 'rpm_man_cowboy', 'rpm_woman_dress', 'avatarsdk_man_beard', 'avaturn_woman'];
const NPC_WEIGHTS = ['rpm_woman_brunette', 'rpm_man_cowboy', 'rpm_woman_dress', 'avatarsdk_man_beard', 'avaturn_woman', 'rpm_man_golf', 'rpm_woman_dress', 'rpm_man_cowboy', 'rpm_woman_brunette'];

export class Characters {
  constructor() { this.models = {}; this.clips = {}; }
  async load(progress) {
    const loader = makeLoader();
    const anim = await loader.loadAsync('assets/models/characters/Xbot.glb');
    for (const c of anim.animations) this.clips[c.name] = c;
    this.src = anim.scene;
    let done = 0;
    await Promise.all(CHARS.map(async (n) => {
      try {
        const g = await loader.loadAsync(`assets/models/characters/${n}.glb`);
        const bones = new Set(); g.scene.traverse((o) => { if (o.isBone) bones.add(o.name); });
        g.scene.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true; o.frustumCulled = false;
            if (o.material) { o.material.envMapIntensity = 0.6; if (o.material.transparent && !/lash|hair|brow/i.test(o.material.name || '')) { o.material.transparent = false; } o.material.depthWrite = true; if (/lash|hair|brow/i.test(o.material.name || '')) { o.material.alphaTest = 0.4; o.material.transparent = false; } }
          }
        });
        // normalise height to metres and feet to y=0
        const box = new THREE.Box3().setFromObject(g.scene);
        const h = box.max.y - box.min.y;
        this.models[n] = { scene: g.scene, bones, height: h, minY: box.min.y, clips: this.retarget(g.scene) };
      } catch (e) { console.warn('character failed', n, e); }
      progress?.(++done / CHARS.length);
    }));
  }
  // Bake Mixamo clips onto another rig that shares bone names but not rest orientations:
  // each bone receives the same world-space rotation delta from its T-pose as the source bone.
  retarget(scene) {
    const src = this.src; src.updateMatrixWorld(true); scene.updateMatrixWorld(true);
    const clean = (n) => n.replace(/^mixamorig:?/, '');
    const sBones = []; src.traverse((o) => { if (o.isBone) sBones.push(o); });
    const tBones = []; scene.traverse((o) => { if (o.isBone) tBones.push(o); });
    const sIdx = new Map(sBones.map((b, i) => [clean(b.name), i]));
    const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
    const sRestW = sBones.map(wq), tRestW = tBones.map(wq), tRestL = tBones.map((b) => b.quaternion.clone());
    const sParent = sBones.map((b) => sBones.indexOf(b.parent)), tParent = tBones.map((b) => tBones.indexOf(b.parent));
    const sRootW = sBones.map((b, i) => (sParent[i] < 0 ? wq(b.parent) : null)), tRootW = tBones.map((b, i) => (tParent[i] < 0 ? wq(b.parent) : null));
    const out = {}, q = new THREE.Quaternion(), inv = new THREE.Quaternion();
    for (const name of ['idle', 'walk', 'run']) {
      const clip = this.clips[name]; if (!clip) continue;
      const interp = new Map(); let times = null;
      for (const t of clip.tracks) if (t.name.endsWith('.quaternion')) { const bn = clean(t.name.split('.')[0]); interp.set(bn, new THREE.QuaternionLinearInterpolant(t.times, t.values, 4)); if (!times || /Hips$/.test(bn)) times = t.times; }
      const vals = tBones.map(() => new Float32Array(times.length * 4));
      const sW = sBones.map(() => new THREE.Quaternion()), tW = tBones.map(() => new THREE.Quaternion()), D = sBones.map(() => new THREE.Quaternion());
      for (let k = 0; k < times.length; k++) {
        sBones.forEach((b, i) => {
          const it = interp.get(clean(b.name)); if (it) { const v = it.evaluate(times[k]); q.set(v[0], v[1], v[2], v[3]); } else q.copy(b.quaternion);
          sW[i].copy(sParent[i] < 0 ? sRootW[i] : sW[sParent[i]]).multiply(q);
          D[i].copy(sW[i]).multiply(inv.copy(sRestW[i]).invert());
        });
        tBones.forEach((b, i) => {
          const si = sIdx.get(b.name), pW = tParent[i] < 0 ? tRootW[i] : tW[tParent[i]];
          if (si !== undefined) tW[i].copy(D[si]).multiply(tRestW[i]); else tW[i].copy(pW).multiply(tRestL[i]);
          q.copy(inv.copy(pW).invert()).multiply(tW[i]); q.toArray(vals[i], k * 4);
        });
      }
      const tracks = tBones.map((b, i) => (sIdx.has(b.name) ? new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, vals[i]) : null)).filter(Boolean);
      out[name] = new THREE.AnimationClip(name, clip.duration, tracks);
    }
    return out;
  }
  spawn(name, scale = 1) {
    const m = this.models[name] || Object.values(this.models)[0];
    const inner = SkeletonUtils.clone(m.scene);
    const root = new THREE.Group(); root.add(inner);
    const k = (1.76 / m.height) * scale; inner.scale.setScalar(k); inner.position.y = -m.minY * k;
    const mixer = new THREE.AnimationMixer(inner);
    const actions = {};
    for (const n in m.clips) { actions[n] = mixer.clipAction(m.clips[n]); actions[n].play(); actions[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
    const bones = {}; inner.traverse((o) => { if (o.isBone) bones[o.name] = o; });
    return new Actor(root, mixer, actions, bones);
  }
}

export class Actor {
  constructor(root, mixer, actions, bones) { this.root = root; this.mixer = mixer; this.actions = actions; this.bones = bones; this.w = { idle: 1, walk: 0, run: 0 }; this.target = 'idle'; this.pose = null; }
  setAnim(n) { this.target = n; }
  update(dt, speedScale = 1) {
    for (const n in this.w) {
      const goal = n === this.target ? 1 : 0;
      this.w[n] += (goal - this.w[n]) * Math.min(1, dt * 8);
      this.actions[n]?.setEffectiveWeight(this.w[n]);
    }
    if (this.actions.walk) this.actions.walk.timeScale = speedScale;
    this.mixer.update(dt);
    if (this.pose) this.pose(this.bones, this);
  }
}

// ------------------------------------------------------------------ polyline helpers
export function prepEdges(g) {
  const adj = new Map();
  g.e.forEach((e, i) => {
    e.i = i; e.cum = [0]; let L = 0; const p = e.p;
    for (let k = 0; k + 3 < p.length; k += 2) { L += Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]); e.cum.push(L); }
    e.L = L; e.mx = (p[0] + p[p.length - 2]) / 2; e.mz = (p[1] + p[p.length - 1]) / 2;
    for (const n of [e.a, e.b]) (adj.get(n) || adj.set(n, []).get(n)).push(e);
  });
  g.adj = adj; return g;
}
export function edgeAt(e, s, out) {
  s = Math.max(0, Math.min(e.L, s)); let k = 1; while (k < e.cum.length - 1 && e.cum[k] < s) k++;
  const p = e.p, i = (k - 1) * 2, l = e.cum[k] - e.cum[k - 1] || 1, t = (s - e.cum[k - 1]) / l;
  out.x = p[i] + (p[i + 2] - p[i]) * t; out.z = p[i + 1] + (p[i + 3] - p[i + 1]) * t;
  out.dx = (p[i + 2] - p[i]) / l; out.dz = (p[i + 3] - p[i + 1]) / l; return out;
}

const CAR_ROAD = new Set(['residential', 'secondary', 'tertiary', 'primary', 'living_street']);

export class Pedestrians {
  constructor(game, count = 26) {
    this.g = game; this.count = count; this.list = [];
    this.graph = prepEdges(game.map.walk);
    this.tmp = {};
  }
  init() {
    const names = Object.keys(this.g.chars.models);
    for (let i = 0; i < this.count; i++) {
      let n = NPC_WEIGHTS[i % NPC_WEIGHTS.length]; if (!this.g.chars.models[n]) n = names[i % names.length];
      const actor = this.g.chars.spawn(n, 0.94 + Math.random() * 0.1);
      actor.root.visible = false; this.g.scene.add(actor.root);
      this.list.push({ actor, active: false, pos: new THREE.Vector3(), heading: 0, down: 0, wait: 0 });
    }
  }
  pickEdge(px, pz, minD, maxD) {
    const E = this.graph.e;
    for (let k = 0; k < 40; k++) {
      const e = E[(Math.random() * E.length) | 0], d = Math.hypot(e.mx - px, e.mz - pz);
      if (d > minD && d < maxD && e.L > 6 && e.c !== 'steps') return e;
    }
    return null;
  }
  spawn(n, px, pz, first) {
    const e = this.pickEdge(px, pz, first ? 8 : 45, first ? 90 : 120); if (!e) return;
    n.edge = e; n.dir = Math.random() < 0.5 ? 1 : -1; n.s = Math.random() * e.L;
    n.side = Math.random() < 0.5 ? 1 : -1; n.jitter = (Math.random() - 0.5) * 1.4;
    n.speed = 1.15 + Math.random() * 0.6; n.active = true; n.down = 0; n.wait = 0;
    const o = this.place(n); n.pos.set(o.x, 0, o.z);
    if (this.g.world.insideBuilding(n.pos.x, n.pos.z)) { n.active = false; return; }
    n.actor.root.visible = true; n.heading = Math.atan2(o.dx * n.dir, o.dz * n.dir);
  }
  place(n) {
    const o = edgeAt(n.edge, n.s, this.tmp), e = n.edge;
    const off = CAR_ROAD.has(e.c) ? (e.w / 2 + 1.7 + (e.n === 'Gedimino pr.' ? 2.5 + n.jitter : 0)) * n.side : n.jitter * Math.min(1, e.w / 3);
    o.x += -o.dz * off; o.z += o.dx * off; return o;
  }
  update(dt, player) {
    const px = player.pos.x, pz = player.pos.z, W = this.g.world;
    for (const n of this.list) {
      if (!n.active) { if (Math.random() < dt * 2) this.spawn(n, px, pz, this.g.time < 3); continue; }
      const dp = Math.hypot(n.pos.x - px, n.pos.z - pz);
      if (dp > 150) { n.active = false; n.actor.root.visible = false; continue; }
      const A = n.actor;
      if (n.down > 0) { // knocked over
        n.down -= dt; const k = n.down > 1 ? Math.min(1, (n.downT - n.down) * 4) : Math.max(0, n.down);
        A.root.rotation.x = -Math.PI / 2 * k; A.root.position.y = elev(n.pos.x, n.pos.z) + 0.25 * k; A.update(dt * 0.2);
        if (n.down <= 0) { A.root.rotation.x = 0; }
        continue;
      }
      let moving = true;
      if (n.wait > 0) { n.wait -= dt; moving = false; }
      else if (Math.random() < dt * 0.02) n.wait = 2 + Math.random() * 6;
      // yield to the player and vehicles right in front
      const fx = Math.sin(n.heading), fz = Math.cos(n.heading);
      const ahead = (ox, oz, r) => { const rx = ox - n.pos.x, rz = oz - n.pos.z, f = rx * fx + rz * fz; return f > 0 && f < r && Math.abs(rx * fz - rz * fx) < 0.7; };
      if (ahead(px, pz, 1.3)) moving = false;
      if (moving) {
        n.s += n.dir * n.speed * dt;
        if (n.s < 0 || n.s > n.edge.L) {
          const node = n.s < 0 ? n.edge.a : n.edge.b, opts = this.graph.adj.get(node).filter((e) => e !== n.edge && e.c !== 'steps');
          const e = opts.length ? opts[(Math.random() * opts.length) | 0] : n.edge;
          if (e === n.edge) { n.dir = -n.dir; n.s = Math.max(0, Math.min(n.edge.L, n.s)); }
          else { n.edge = e; n.dir = e.a === node ? 1 : -1; n.s = n.dir > 0 ? 0 : e.L; }
        }
        const o = this.place(n), tx = o.x - n.pos.x, tz = o.z - n.pos.z, d = Math.hypot(tx, tz);
        if (d > 0.01) {
          const st = Math.min(d, n.speed * 1.5 * dt); n.pos.x += (tx / d) * st; n.pos.z += (tz / d) * st;
          let dh = Math.atan2(tx, tz) - n.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); n.heading += dh * Math.min(1, dt * 6);
        }
        W.collide(n.pos, 0.3);
      }
      A.setAnim(moving ? 'walk' : 'idle');
      A.root.position.set(n.pos.x, elev(n.pos.x, n.pos.z) + 0.06, n.pos.z); A.root.rotation.y = n.heading;
      A.root.visible = dp < 120;
      if (dp < 70) A.update(dt, n.speed / 1.45);
    }
  }
  // called by vehicles: knock over anyone within r of (x,z) if speed is high
  hit(x, z, r, speed) {
    let any = false;
    for (const n of this.list) if (n.active && n.down <= 0 && Math.hypot(n.pos.x - x, n.pos.z - z) < r) {
      if (speed > 3) { n.down = 7; n.downT = 7; any = true; } else n.wait = 1.5;
    }
    return any;
  }
  blocking(x, z, fx, fz, range) {
    for (const n of this.list) if (n.active) { const rx = n.pos.x - x, rz = n.pos.z - z, f = rx * fx + rz * fz; if (f > 0 && f < range && Math.abs(rx * fz - rz * fx) < 1.4) return true; }
    return false;
  }
}
