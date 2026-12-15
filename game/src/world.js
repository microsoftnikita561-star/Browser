// Builds the static city from data/map.json: surfaces, buildings, roofs, signs, trees, props, collision.
import * as THREE from 'three';
import { buildFacadeSets, groundTextures, buildSignAtlas, hashStr, rng, STYLES } from './textures.js';

const FLOOR_H = 3.3, BAY_W = 3.1, GROUND_H = 4.3, CORNICE_H = 0.9;

// Vilnius plaster palette
const PALETTE = ['#e7dcc2', '#dcc07a', '#ead9a4', '#d7a88f', '#c4c2ba', '#bccaa9', '#ecebe5', '#dcc3b3', '#bcc7cf', '#cf9d78', '#e3cfa0', '#d9d3c4', '#c9b79a', '#e8c9a0', '#b9c2b0'];
const ROOF_COL = ['#8a3b2c', '#7a3528', '#6f4a3c', '#5b5d60', '#74787b', '#5d7466', '#93452f', '#4f4a47'];

export const HILL = { x: 1036, z: 200, r: 100, top: 26, h: 38 };
export function elev(x, z) {
  const d = Math.hypot(x - HILL.x, z - HILL.z);
  if (d >= HILL.r) return 0;
  if (d <= HILL.top) return HILL.h;
  const t = 1 - (d - HILL.top) / (HILL.r - HILL.top);
  return HILL.h * t * t * (3 - 2 * t);
}

class Batch {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tri(a, b, c, n, ua, ub, uc, col) {
    // enforce winding to agree with the supplied normal
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[0] + cy * n[1] + cz * n[2] < 0) { const t = b; b = c; c = t; const tu = ub; ub = uc; uc = tu; }
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.n.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
    this.u.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    if (col) this.c.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
  }
  quad(a, b, c, d, n, ua, ub, uc, ud, col) { this.tri(a, b, c, n, ua, ub, uc, col); this.tri(a, c, d, n, ua, uc, ud, col); }
  geometry(computeNormals) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (computeNormals) g.computeVertexNormals();
    return g;
  }
  get empty() { return this.p.length === 0; }
}

function ringPts(r) { const o = []; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2(r[i], r[i + 1])); return o; }
function ringArea(r) { let a = 0; for (let i = 0, n = r.length; i < n; i += 2) { const j = (i + 2) % n; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return a / 2; }
function centroid(r) { let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; } return [x / (r.length / 2), z / (r.length / 2)]; }
export function pointInRing(x, z, r) {
  let inside = false;
  for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// flat polygon (with holes) -> triangles into batch at height y
function fillPoly(batch, poly, y, scale, col, yFn) {
  const contour = ringPts(poly[0]), holes = poly.slice(1).map(ringPts);
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { return; }
  const all = contour.concat(...holes);
  const up = [0, 1, 0];
  for (const t of tris) {
    const v = t.map((i) => all[i]);
    const P = v.map((q) => [q.x, yFn ? yFn(q.x, q.y) + y : y, q.y]);
    const U = v.map((q) => [q.x / scale, q.y / scale]);
    batch.tri(P[0], P[1], P[2], up, U[0], U[1], U[2], col);
  }
}

export class World {
  constructor(map, scene) {
    this.map = map; this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.cell = 20; this.grid = new Map(); this.segs = [];
    this.nightMats = []; // materials whose emissive follows night factor: {m, day, night}
    this.placesGrid = new Map();
    this.T = groundTextures();
    this.facades = buildFacadeSets();
  }

  build() {
    this.gedimino = this.map.drive.e.filter((e) => e.n === 'Gedimino pr.').map((e) => e.p);
    this.buildSurfaces();
    this.buildBuildings();
    this.buildSigns();
    this.buildTrees();
    this.buildProps();
    this.buildHill();
    this.buildCollision();
  }

  std(o) { const m = new THREE.MeshStandardMaterial(o); return m; }

  mesh(batch, mat, { shadow = true, receive = true, normals = false } = {}) {
    if (batch.empty) return null;
    const m = new THREE.Mesh(batch.geometry(normals), mat);
    m.castShadow = shadow; m.receiveShadow = receive; m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }

  // ------------------------------------------------------------ surfaces
  buildSurfaces() {
    const S = this.map.surf, T = this.T;
    const layer = (key, tname, y, opts = {}) => {
      const b = new Batch(), t = T[tname];
      for (const poly of S[key] || []) fillPoly(b, poly, y, t.userData.scale);
      const mat = this.std({ map: t, roughness: opts.rough ?? 0.95, metalness: 0, color: opts.color || 0xffffff });
      if (opts.offset) { mat.polygonOffset = true; mat.polygonOffsetFactor = -opts.offset; mat.polygonOffsetUnits = -opts.offset; }
      this.mesh(b, mat, { shadow: false });
    };
    layer('ground', 'ground', -0.14);
    layer('deck', 'sidewalk', -0.05, { color: 0xb0b0b0 });
    layer('green', 'grass', 0.0, { rough: 1 });
    layer('asphalt', 'asphalt', 0.0, { rough: 0.88 });
    layer('paved', 'paved', 0.03, { rough: 0.8 });
    layer('sidewalk', 'sidewalk', 0.07, { rough: 0.9 });

    // pitches / playgrounds / fountains
    const misc = new Batch();
    for (const p of this.map.areas.pitch || []) fillPoly(misc, p, 0.05, 6, new THREE.Color('#3f7a45'));
    for (const p of this.map.areas.playground || []) fillPoly(misc, p, 0.05, 6, new THREE.Color('#b5895a'));
    for (const p of this.map.areas.fountain || []) fillPoly(misc, p, 0.25, 6, new THREE.Color('#5f8ea0'));
    this.mesh(misc, this.std({ vertexColors: true, roughness: 0.8 }), { shadow: false });

    // water
    const b = this.map.bounds;
    const wg = new THREE.PlaneGeometry(b[2] - b[0] + 600, b[3] - b[1] + 600, 1, 1); wg.rotateX(-Math.PI / 2);
    const uv = wg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 120, uv.getY(i) * 70);
    this.waterMat = this.std({ color: 0x35504a, roughness: 0.12, metalness: 0.55, bumpMap: T.ripple, bumpScale: 0.6 });
    const water = new THREE.Mesh(wg, this.waterMat); water.position.y = -1.7; water.receiveShadow = true; this.group.add(water);

    // river banks: stone walls down to the water
    const bank = new Batch(), bcol = new THREE.Color('#77756f');
    for (const l of this.map.bank) for (let i = 0; i + 3 < l.length; i += 2) {
      const x1 = l[i], z1 = l[i + 1], x2 = l[i + 2], z2 = l[i + 3], len = Math.hypot(x2 - x1, z2 - z1) || 1;
      const n = [(z2 - z1) / len, 0, -(x2 - x1) / len];
      for (const s of [1, -1]) bank.quad([x1, 0.1, z1], [x2, 0.1, z2], [x2, -2.2, z2], [x1, -2.2, z1], [n[0] * s, 0, n[2] * s], [0, 0], [len / 3, 0], [len / 3, 1], [0, 1], bcol);
    }
    this.mesh(bank, this.std({ map: T.paved, vertexColors: true, roughness: 0.95 }));

    // road paint: centre lines + zebra crossings
    const paint = new Batch(), up = [0, 1, 0], z0 = [0, 0];
    for (const e of this.map.drive.e) {
      if (!['primary', 'secondary', 'trunk', 'tertiary'].includes(e.c)) continue;
      const p = e.p; let acc = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const x1 = p[i], z1 = p[i + 1], x2 = p[i + 2], z2 = p[i + 3], len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.01) continue;
        const dx = (x2 - x1) / len, dz = (z2 - z1) / len, nx = -dz * 0.07, nz = dx * 0.07;
        const solid = e.w >= 12;
        for (let s = solid ? 0 : (6 - (acc % 6)) % 6; s < len; s += solid ? len : 6) {
          const a = s, b2 = Math.min(len, s + (solid ? len : 3));
          for (const off of solid ? [-0.12, 0.12] : [0]) {
            const ox = -dz * off, oz = dx * off;
            paint.quad([x1 + dx * a + nx + ox, 0.015, z1 + dz * a + nz + oz], [x1 + dx * b2 + nx + ox, 0.015, z1 + dz * b2 + nz + oz], [x1 + dx * b2 - nx + ox, 0.015, z1 + dz * b2 - nz + oz], [x1 + dx * a - nx + ox, 0.015, z1 + dz * a - nz + oz], up, z0, z0, z0, z0);
          }
        }
        acc += len;
        // edge lines for wide roads
      }
    }
    const cr = this.map.crossings;
    for (let i = 0; i < cr.length; i += 4) {
      const x = cr[i], z = cr[i + 1], a = cr[i + 2], w = cr[i + 3];
      const dx = Math.cos(a), dz = Math.sin(a), nx = -dz, nz = dx; // road dir, across
      const half = w / 2 - 0.3;
      for (let s = -half; s < half - 0.2; s += 1.0) {
        const q = (u, v) => [x + nx * u + dx * v, 0.016, z + nz * u + dz * v];
        paint.quad(q(s, -1.6), q(s + 0.5, -1.6), q(s + 0.5, 1.6), q(s, 1.6), up, z0, z0, z0, z0);
      }
    }
    const pm = this.std({ color: 0xd9d9d4, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.mesh(paint, pm, { shadow: false });
  }

  // ------------------------------------------------------------ buildings
  distToGedimino(x, z) {
    let best = 1e9;
    for (const p of this.gedimino) for (let i = 0; i + 3 < p.length; i += 2) {
      const d = distSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]); if (d < best) best = d;
    }
    return best;
  }

  pickStyle(b, cx, cz, h) {
    const n = (b.n || '').toLowerCase(), c = b.c, hh = b.h, r = h % 100;
    if (n.includes('seimas')) return 'brutal';
    if (['church', 'cathedral', 'chapel', 'synagogue'].includes(c) || n.includes('bažny') || n.includes('cerkv') || n.includes('katedra') || n.includes('varpin')) return 'church';
    if (n.includes('pilis') || n.includes('pilies') || n.includes('arsenal')) return 'brick';
    if (['garages', 'garage', 'shed', 'roof', 'service', 'kiosk', 'industrial', 'guardhouse', 'toilets', 'parking'].includes(c) || (b.a < 40 && hh < 5)) return 'garage';
    if (b.fm === 'glass') return r % 2 ? 'glassA' : 'glassB';
    if (b.fm === 'brick') return 'brick';
    const modern = ['office', 'commercial', 'retail', 'hotel'].includes(c);
    if (modern && (hh > 22 || b.rs === 'flat')) return ['glassA', 'glassB', 'modernA', 'modernB', 'glassA', 'modernB'][r % 6];
    const dg = this.distToGedimino(cx, cz);
    const oldTown = cx > 560 && cz > 300 || cz > 430 && cx > 250;
    if (oldTown) return ['oldA', 'oldB', 'oldA', 'classicB', 'plainA', 'oldB', 'brick'][r % 7];
    if (dg < 75) return ['classicA', 'classicB', 'classicC', 'classicA', 'classicB', 'plainB', 'modernA', 'classicC'][r % 8];
    if (c === 'apartments' && !b.roof && hh > 13) return r % 2 ? 'sovietA' : 'sovietB';
    if (modern) return ['modernA', 'modernB', 'plainB', 'classicB'][r % 4];
    if (['government', 'university', 'school', 'college', 'library', 'civic', 'public', 'education'].includes(c)) return ['classicA', 'classicB', 'modernA', 'plainB'][r % 4];
    if (!b.roof && hh > 16) return ['sovietA', 'sovietB', 'modernA'][r % 3];
    return ['plainA', 'classicB', 'plainB', 'classicA', 'oldA', 'plainA', 'classicC', 'brick', 'oldB', 'plainB'][r % 10];
  }

  buildBuildings() {
    const walls = {}; // key style:band -> Batch
    const W = (style, band) => (walls[style + ':' + band] ||= new Batch());
    const roofFlat = new Batch(), roofMetal = new Batch(), roofTile = new Batch();
    const col = new THREE.Color();
    this.bInfo = [];

    const addWalls = (rings, y0, y1, styleId, color, seed, isPart) => {
      const H = y1 - y0; if (H <= 0.2) return;
      let gh = 0, ch = 0;
      if (y0 < 0.5 && H >= 6.5) gh = Math.min(GROUND_H, H * 0.4);
      else if (y0 < 0.5 && H < 6.5) gh = H; // single storey: only the ground band
      if (H >= 9) ch = CORNICE_H;
      const midH = H - gh - ch, nf = Math.max(1, Math.round(midH / FLOOR_H));
      const R = rng(seed);
      rings.forEach((ring) => {
        const ccw = ringArea(ring) > 0;
        for (let i = 0, n = ring.length; i < n; i += 2) {
          const j = (i + 2) % n;
          const x1 = ring[i], z1 = ring[i + 1], x2 = ring[j], z2 = ring[j + 1];
          const len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.05) continue;
          let nx = (z2 - z1) / len, nz = -(x2 - x1) / len; if (!ccw) { nx = -nx; nz = -nz; }
          const nrm = [nx, 0, nz];
          const nb = len < 2 ? 0 : Math.max(1, Math.round(len / BAY_W));
          const u0 = Math.floor(R() * 4), v0 = Math.floor(R() * 4);
          const ua = nb ? u0 / 4 : 0.002, ub = nb ? (u0 + nb) / 4 : 0.008;
          const band = (b, ya, yb, va, vb, uu0 = ua, uu1 = ub) =>
            b.quad([x1, ya, z1], [x2, ya, z2], [x2, yb, z2], [x1, yb, z1], nrm, [uu0, va], [uu1, va], [uu1, vb], [uu0, vb], color);
          if (gh > 0) band(W(styleId, 'ground'), y0, y0 + gh, gh < 3.2 ? 1 - gh / GROUND_H : 0, 1);
          if (midH > 0.3) band(W(styleId, 'mid'), y0 + gh, y1 - ch, v0 / 4, (v0 + nf) / 4);
          if (ch > 0) band(W(styleId, 'cornice'), y1 - ch, y1 + 0.001, 0, 1, 0, Math.max(1, Math.round(len / 1.2)));
        }
      });
    };

    const addFlatRoof = (poly, y, tint) => fillPoly(roofFlat, poly, y, this.T.roofFlat.userData.scale, tint);

    this.map.buildings.forEach((b, bi) => {
      const ring = b.p[0], [cx, cz] = centroid(ring);
      const h = hashStr((b.n || '') + Math.round(cx * 3) + ':' + Math.round(cz * 3));
      const ground = elev(cx, cz);
      const styleId = this.pickStyle(b, cx, cz, h);
      const style = this.facades[styleId].style;
      // colour: real OSM tag when present, else per-style / Vilnius palette
      if (b.fc && !style.glass) col.set(cssColor(b.fc));
      else { const pal = style.palette || PALETTE; col.set(pal[(h >>> 8) % pal.length]); }
      if (!style.palette && !b.fc) col.offsetHSL(0, 0, (((h >>> 16) % 100) / 100 - 0.5) * 0.08);
      const wallCol = col.clone();
      const y0 = ground + (b.mh || 0), y1 = ground + b.h;
      const rc = new THREE.Color(b.rc ? cssColor(b.rc) : ROOF_COL[(h >>> 4) % ROOF_COL.length]);
      this.bInfo.push({ cx, cz, h: b.h, ground, style: styleId, name: b.n });

      if (b.parts) {
        for (const p of b.parts) {
          const pc = p.fc ? new THREE.Color(cssColor(p.fc)) : wallCol;
          addWalls(p.p, ground + p.mh, ground + p.h, styleId, pc, h + p.h * 10, true);
          const prc = p.rc ? new THREE.Color(cssColor(p.rc)) : rc;
          fillPoly(roofMetal, p.p, ground + p.h, this.T.roofMetal.userData.scale, prc);
          // simple spire for tall thin parts (towers)
          if (p.rs === 'pyramidal' || p.rs === 'dome' || p.rs === 'onion') spire(roofMetal, p.p[0], ground + p.h, prc, p.rs);
        }
        return;
      }
      addWalls(b.p, y0 - (ground > 0 ? 6 : 0), y1, styleId, wallCol, h);
      if (b.roof) {
        const v = b.roof.v, t = b.roof.t, tile = (h >>> 12) % 3 === 0 || (cx > 560 && cz > 300);
        const batch = tile ? roofTile : roofMetal, sc = (tile ? this.T.roofTile : this.T.roofMetal).userData.scale;
        const tint = tile ? new THREE.Color(['#b5553a', '#a84a32', '#c0633f', '#9a4630'][(h >>> 6) % 4]) : rc;
        for (let i = 0; i < t.length; i += 3) {
          const P = [0, 1, 2].map((k) => [v[t[i + k] * 3], y1 + v[t[i + k] * 3 + 2], v[t[i + k] * 3 + 1]]);
          // face normal, forced upward
          const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[2][0] - P[0][0], vy = P[2][1] - P[0][1], vz = P[2][2] - P[0][2];
          let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); if (n[1] < 0) n = n.map((q) => -q);
          // uv runs down the slope so seams/tiles follow the pitch
          const U = P.map((q) => { const s = Math.abs(n[0]) > Math.abs(n[2]) ? q[2] : q[0]; return [s / sc, (q[1] * 1.6 + (Math.abs(n[0]) > Math.abs(n[2]) ? q[0] : q[2]) * 0.5) / sc]; });
          batch.tri(P[0], P[1], P[2], n, U[0], U[1], U[2], tint);
        }
      } else {
        const g = 0.75 + ((h >>> 5) % 30) / 100;
        addFlatRoof(b.p, y1, new THREE.Color(g, g, g * 1.02));
        // parapet
        addWalls(b.p, y1, y1 + 0.5, 'garage', new THREE.Color(0.55, 0.55, 0.55), h + 1, true);
        this.rooftopClutter(b, y1, h);
      }
    });

    // materials
    for (const key in walls) {
      const [sid, band] = key.split(':');
      const set = this.facades[sid][band];
      const glass = this.facades[sid].style.glass;
      const mat = this.std({
        map: set.map, emissiveMap: set.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0,
        roughnessMap: set.roughnessMap, metalnessMap: set.roughnessMap, roughness: 1, metalness: glass ? 1 : 0.6,
        vertexColors: true, envMapIntensity: glass ? 1.3 : 1.0,
      });
      this.nightMats.push({ m: mat, day: 0, night: band === 'ground' ? 1.15 : 0.9 });
      this.mesh(walls[key], mat);
    }
    this.mesh(roofFlat, this.std({ map: this.T.roofFlat, vertexColors: true, roughness: 0.95 }), { shadow: false });
    this.mesh(roofMetal, this.std({ map: this.T.roofMetal, vertexColors: true, roughness: 0.55, metalness: 0.35 }), { shadow: false });
    this.mesh(roofTile, this.std({ map: this.T.roofTile, vertexColors: true, roughness: 0.9 }), { shadow: false });
    if (this.clutter) this.mesh(this.clutter, this.std({ vertexColors: true, roughness: 0.7, metalness: 0.3 }));
  }

  rooftopClutter(b, y, h) {
    if (b.a < 250) return;
    this.clutter ||= new Batch();
    const R = rng(h), ring = b.p[0], [cx, cz] = centroid(ring);
    const n = Math.min(6, 1 + Math.floor(b.a / 500));
    for (let i = 0; i < n; i++) {
      let x = cx, z = cz, ok = false;
      for (let k = 0; k < 8 && !ok; k++) {
        const j = Math.floor(R() * (ring.length / 2)) * 2, t = 0.25 + R() * 0.5;
        x = cx + (ring[j] - cx) * t; z = cz + (ring[j + 1] - cz) * t;
        ok = pointInRing(x, z, ring) && !b.p.slice(1).some((hr) => pointInRing(x, z, hr));
      }
      if (!ok) continue;
      const w = 1.2 + R() * 2.5, d = 1.2 + R() * 2, hh = 0.8 + R() * 1.6;
      const g = 0.5 + R() * 0.3;
      box(this.clutter, x, y + hh / 2, z, w, hh, d, R() * 3, new THREE.Color(g, g, g * 1.03));
    }
  }

  // ------------------------------------------------------------ shop signs
  buildSigns() {
    const places = this.map.places;
    const atlas = buildSignAtlas(places);
    const b = new Batch(), back = new Batch();
    const used = new Map();
    const dark = new THREE.Color('#1b1b1b');
    places.forEach((p, i) => {
      const cellKey = Math.floor(p.x / 40) + ':' + Math.floor(p.z / 40);
      (this.placesGrid.get(cellKey) || this.placesGrid.set(cellKey, []).get(cellKey)).push(p);
      const cell = atlas.cells[i]; if (!cell) return;
      const bd = this.map.buildings[p.b]; if (!bd || bd.h < 3.4) return;
      const ring = bd.p[0];
      // nearest wall edge
      let best = null, bestD = 1e9;
      for (let k = 0, n = ring.length; k < n; k += 2) {
        const j = (k + 2) % n; const d = distSeg(p.x, p.z, ring[k], ring[k + 1], ring[j], ring[j + 1]);
        if (d < bestD) { bestD = d; best = [ring[k], ring[k + 1], ring[j], ring[j + 1]]; }
      }
      const [x1, z1, x2, z2] = best, len = Math.hypot(x2 - x1, z2 - z1); if (len < 2.4) return;
      const dx = (x2 - x1) / len, dz = (z2 - z1) / len;
      let nx = dz, nz = -dx; if (ringArea(ring) < 0) { nx = -nx; nz = -nz; }
      const w = Math.min(len - 0.6, 2.6 + Math.min(p.n.length, 16) * 0.14), hgt = w / 4;
      // slide along the wall so the sign stays within the edge
      let t = ((p.x - x1) * dx + (p.z - z1) * dz); t = Math.max(w / 2 + 0.3, Math.min(len - w / 2 - 0.3, t));
      const list = used.get(p.b) || used.set(p.b, []).get(p.b);
      const sx = x1 + dx * t, sz = z1 + dz * t;
      if (list.some((q) => Math.hypot(q[0] - sx, q[1] - sz) < (q[2] + w) / 2 + 0.4)) return;
      list.push([sx, sz, w]);
      p.sx = sx + nx * 0.5; p.sz = sz + nz * 0.5; p.signed = true;
      const g = elev(sx, sz), y = g + Math.min(3.55, bd.h - 0.6), off = 0.14;
      const A = [sx - dx * w / 2 + nx * off, y - hgt / 2, sz - dz * w / 2 + nz * off], B = [sx + dx * w / 2 + nx * off, y - hgt / 2, sz + dz * w / 2 + nz * off];
      const C = [B[0], y + hgt / 2, B[2]], D = [A[0], y + hgt / 2, A[2]];
      const flip = dx * nz - dz * nx < 0, ua = flip ? cell.u1 : cell.u0, ub = flip ? cell.u0 : cell.u1;
      b.quad(A, B, C, D, [nx, 0, nz], [ua, cell.v0], [ub, cell.v0], [ub, cell.v1], [ua, cell.v1]);
      // backing box edge
      const e = 0.07; const A2 = [A[0] - dx * e, A[1] - e, A[2] - dz * e], B2 = [B[0] + dx * e, B[1] - e, B[2] + dz * e];
      back.quad([A2[0] - nx * 0.03, A2[1], A2[2] - nz * 0.03], [B2[0] - nx * 0.03, B2[1], B2[2] - nz * 0.03], [B2[0] - nx * 0.03, C[1] + e, B2[2] - nz * 0.03], [A2[0] - nx * 0.03, D[1] + e, A2[2] - nz * 0.03], [nx, 0, nz], [0, 0], [0, 0], [0, 0], [0, 0], dark);
    });
    const mat = this.std({ map: atlas.texture, emissiveMap: atlas.texture, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.6 });
    this.nightMats.push({ m: mat, day: 0.12, night: 1.25 });
    this.mesh(b, mat, { shadow: false });
    this.mesh(back, this.std({ vertexColors: true, roughness: 0.6 }), { shadow: false });
  }

  placesNear(x, z, r) {
    const out = [], c = 40;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++) for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
      const l = this.placesGrid.get(i + ':' + j); if (!l) continue;
      for (const p of l) { const d = Math.hypot((p.sx ?? p.x) - x, (p.sz ?? p.z) - z); if (d < r) out.push([d, p]); }
    }
    return out.sort((a, b) => a[0] - b[0]).map((q) => q[1]);
  }

  // ------------------------------------------------------------ trees
  buildTrees() {
    const t = this.map.trees, n = t.length / 2;
    // crown: a few noisy blobs merged
    const crown = new Batch(), R = rng(5);
    const blobs = [[0, 0, 0, 1], [0.55, 0.25, 0.2, 0.7], [-0.5, 0.15, -0.3, 0.72], [0.1, 0.55, -0.4, 0.66], [-0.15, 0.5, 0.45, 0.62]];
    for (const [bx, by, bz, br] of blobs) {
      const g = new THREE.IcosahedronGeometry(br, 1); const p = g.attributes.position, uvs = g.attributes.uv;
      const disp = new Map();
      for (let i = 0; i < p.count; i++) {
        const key = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3);
        if (!disp.has(key)) disp.set(key, 0.82 + R() * 0.36);
        const k = disp.get(key); p.setXYZ(i, p.getX(i) * k + bx, p.getY(i) * k * 0.85 + by, p.getZ(i) * k + bz);
      }
      g.computeVertexNormals(); const nn = g.attributes.normal;
      for (let i = 0; i < p.count; i += 3) {
        const P = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
        const N = [nn.getX(i), nn.getY(i), nn.getZ(i)];
        const shadeV = (y) => { const s = 0.55 + 0.45 * Math.min(1, Math.max(0, (y + 0.8) / 1.8)); return new THREE.Color(s, s, s); };
        crown.p.push(...P[0], ...P[1], ...P[2]);
        for (let k = 0; k < 3; k++) { const l = Math.hypot(P[k][0] - bx, P[k][1] - by, P[k][2] - bz) || 1; crown.n.push((P[k][0] - bx) / l, (P[k][1] - by) / l, (P[k][2] - bz) / l); const c = shadeV(P[k][1]); crown.c.push(c.r, c.g, c.b); crown.u.push(uvs.getX(i + k) * 3, uvs.getY(i + k) * 3); }
      }
    }
    const crownGeo = crown.geometry();
    const trunkGeo = new THREE.CylinderGeometry(0.1, 0.17, 1, 7); trunkGeo.translate(0, 0.5, 0);
    const crownMat = this.std({ map: this.T.leaves, vertexColors: true, roughness: 0.9 });
    const trunkMat = this.std({ map: this.T.bark, roughness: 1 });
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, n), trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), c = new THREE.Color();
    this.treePts = [];
    for (let i = 0; i < n; i++) {
      const x = t[i * 2], z = t[i * 2 + 1], h = hashStr(x + ':' + z), y = elev(x, z);
      const H = 6 + (h % 70) / 10, cr = 2.2 + ((h >>> 8) % 20) / 10, th = H * 0.42;
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (h % 628) / 100);
      m.compose(pos.set(x, y, z), q, s.set(1.6 + cr * 0.25, th + 0.6, 1.6 + cr * 0.25)); trunks.setMatrixAt(i, m);
      m.compose(pos.set(x, y + th + cr * 0.75, z), q, s.set(cr, cr * (0.95 + ((h >>> 4) % 30) / 100), cr)); crowns.setMatrixAt(i, m);
      c.setHSL(0.24 + ((h >>> 12) % 10) / 100, 0.45 + ((h >>> 3) % 20) / 100, 0.42 + ((h >>> 7) % 22) / 100); crowns.setColorAt(i, c);
      this.treePts.push(x, z);
    }
    for (const im of [crowns, trunks]) { im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); }
  }

  // ------------------------------------------------------------ props
  buildProps() {
    const inst = (geo, mat, list, shadow = true) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
      list.forEach((l, i) => { q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, l[2] || 0); m.compose(p.set(l[0], l[3] ?? elev(l[0], l[1]), l[1]), q, s); im.setMatrixAt(i, m); });
      im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); return im;
    };
    const metal = this.std({ color: 0x24272b, roughness: 0.5, metalness: 0.6 });
    // street lamps along the road network
    const lamps = [], heritage = [];
    for (const e of this.map.drive.e) {
      const ged = e.n === 'Gedimino pr.';
      if (!['primary', 'secondary', 'tertiary', 'residential', 'trunk'].includes(e.c)) continue;
      const step = ged ? 22 : 32; let k = 0;
      walkLine(e.p, step, step / 2, (x, z, dx, dz) => {
        const sides = ged ? [1, -1] : [k++ % 2 ? 1 : -1];
        for (const sd of sides) {
          const off = e.w / 2 + (ged ? 3.4 : 1.0), lx = x - dz * off * sd, lz = z + dx * off * sd;
          if (this.insideBuilding(lx, lz)) continue;
          (ged ? heritage : lamps).push([lx, lz, Math.atan2(-dz * sd, dx * sd) + Math.PI / 2]);
        }
      });
    }
    this.lampPts = lamps.concat(heritage);
    // modern lamp: pole + arm + head
    const lb = new Batch(), lc = new THREE.Color('#3a3d42');
    cyl(lb, 0, 0, 0, 0.09, 8.2, lc); box(lb, 0, 8.2, -0.9, 0.08, 0.08, 1.9, 0, lc); box(lb, 0, 8.14, -1.7, 0.32, 0.12, 0.7, 0, lc);
    inst(lb.geometry(), this.std({ vertexColors: true, roughness: 0.5, metalness: 0.6 }), lamps);
    const hb = new Batch(), hc = new THREE.Color('#15171a');
    cyl(hb, 0, 0, 0, 0.11, 4.6, hc); cyl(hb, 0, 0, 0, 0.2, 0.7, hc); box(hb, 0, 4.6, 0, 1.3, 0.06, 0.06, 0, hc);
    inst(hb.geometry(), this.std({ vertexColors: true, roughness: 0.45, metalness: 0.7 }), heritage);
    // bulbs (emissive at night)
    this.bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffc98a, emissiveIntensity: 0 });
    this.nightMats.push({ m: this.bulbMat, day: 0, night: 6 });
    const bulbs = lamps.map(([x, z, a]) => [x + Math.sin(a) * -1.7 * 1, z + Math.cos(a) * -1.7, a, 8.05]);
    inst(new THREE.BoxGeometry(0.26, 0.06, 0.6), this.bulbMat, bulbs, false);
    const hbulbs = []; for (const [x, z, a] of heritage) for (const s of [-0.6, 0.6]) hbulbs.push([x + Math.cos(a) * s, z - Math.sin(a) * s, a, 4.45]);
    inst(new THREE.SphereGeometry(0.2, 10, 8), this.bulbMat, hbulbs, false);
    // light pools on the ground
    const pc = document.createElement('canvas'); pc.width = pc.height = 128; const px = pc.getContext('2d');
    const gr = px.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,200,130,0.9)'); gr.addColorStop(0.4, 'rgba(255,190,120,0.35)'); gr.addColorStop(1, 'rgba(255,180,110,0)');
    px.fillStyle = gr; px.fillRect(0, 0, 128, 128);
    const pg = new THREE.PlaneGeometry(15, 15); pg.rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const pools = bulbs.map((b) => [b[0], b[1], 0, 0.12]).concat(heritage.map((b) => [b[0], b[1], 0, 0.12]));
    const pim = inst(pg, this.poolMat, pools, false); if (pim) { pim.receiveShadow = false; pim.renderOrder = 2; }

    const I = this.map.infra, pairs = (a) => { const o = []; for (let i = 0; a && i < a.length; i += 2) o.push([a[i], a[i + 1], (hashStr(a[i] + ':' + a[i + 1]) % 628) / 100]); return o; };
    // benches
    const bb = new Batch(), wood = new THREE.Color('#7a5a3a'), iron = new THREE.Color('#222');
    box(bb, 0, 0.45, 0, 1.7, 0.06, 0.45, 0, wood); box(bb, 0, 0.78, -0.22, 1.7, 0.4, 0.05, 0, wood);
    box(bb, -0.75, 0.22, 0, 0.06, 0.45, 0.45, 0, iron); box(bb, 0.75, 0.22, 0, 0.06, 0.45, 0.45, 0, iron);
    const benchList = pairs(I.bench).map((l) => { l[2] = this.roadAngleNear(l[0], l[1]) ?? l[2]; return l; });
    inst(bb.geometry(), this.std({ vertexColors: true, roughness: 0.8 }), benchList);
    this.benches = benchList;
    // bins
    const wb = new Batch(); cyl(wb, 0, 0, 0, 0.24, 0.85, new THREE.Color('#2d3a33'));
    inst(wb.geometry(), this.std({ vertexColors: true, roughness: 0.6, metalness: 0.4 }), pairs(I.waste_basket));
    // traffic signals
    const tb = new Batch(), tc = new THREE.Color('#1c1e21');
    cyl(tb, 0, 0, 0, 0.07, 3.4, tc); box(tb, 0, 3.0, 0.16, 0.3, 0.9, 0.26, 0, tc);
    box(tb, 0, 3.3, 0.3, 0.16, 0.16, 0.02, 0, new THREE.Color('#ff3020')); box(tb, 0, 3.0, 0.3, 0.16, 0.16, 0.02, 0, new THREE.Color('#5a4a10')); box(tb, 0, 2.7, 0.3, 0.16, 0.16, 0.02, 0, new THREE.Color('#0c4a1c'));
    const sig = pairs(I.traffic_signals).map((l) => { const a = this.roadAngleNear(l[0], l[1]); if (a != null) { l[2] = a + Math.PI / 2; l[0] += Math.cos(a + Math.PI / 2) * 0; } return l; });
    inst(tb.geometry(), this.std({ vertexColors: true, roughness: 0.5 }), sig);
    // bollards / hydrants / bike racks
    const bo = new Batch(); cyl(bo, 0, 0, 0, 0.09, 0.9, new THREE.Color('#2a2a2a'));
    inst(bo.geometry(), metal, pairs(I.bollard));
    const bk = new Batch(), st = new THREE.Color('#9aa0a6');
    for (let i = -1; i <= 1; i++) { box(bk, i * 0.6, 0.4, 0, 0.04, 0.8, 0.04, 0, st); box(bk, i * 0.6, 0.8, 0.3, 0.04, 0.04, 0.6, 0, st); box(bk, i * 0.6, 0.4, 0.6, 0.04, 0.8, 0.04, 0, st); }
    inst(bk.geometry(), this.std({ vertexColors: true, metalness: 0.8, roughness: 0.3 }), pairs(I.bicycle_parking));
    // bus stop shelters
    const sb = new Batch(), fr = new THREE.Color('#2b2f33'), gl = new THREE.Color('#9fc3cf');
    box(sb, 0, 2.5, 0, 4.2, 0.08, 1.6, 0, fr); box(sb, -2, 1.25, -0.7, 0.08, 2.5, 0.08, 0, fr); box(sb, 2, 1.25, -0.7, 0.08, 2.5, 0.08, 0, fr);
    box(sb, 0, 1.3, -0.75, 4, 2.1, 0.03, 0, gl); box(sb, 0, 0.45, -0.4, 3, 0.06, 0.4, 0, fr);
    const stops = this.map.stops.map((s) => [s.x, s.z, (this.roadAngleNear(s.x, s.z) ?? 0)]);
    inst(sb.geometry(), this.std({ vertexColors: true, roughness: 0.3, metalness: 0.4 }), stops);
    // fences / walls / hedges
    const fw = new Batch();
    for (const w of this.map.walls) {
      const h = w.c === 'hedge' ? 1.2 : w.c === 'fence' ? 1.5 : w.c === 'guard_rail' ? 0.8 : 1.8;
      const c = new THREE.Color(w.c === 'hedge' ? '#3f6a2c' : w.c === 'fence' ? '#3c3f42' : '#a09a8e');
      const th = w.c === 'hedge' ? 0.7 : w.c === 'fence' ? 0.05 : 0.3;
      for (let i = 0; i + 3 < w.p.length; i += 2) {
        const x1 = w.p[i], z1 = w.p[i + 1], x2 = w.p[i + 2], z2 = w.p[i + 3], len = Math.hypot(x2 - x1, z2 - z1); if (len < 0.2) continue;
        box(fw, (x1 + x2) / 2, elev((x1 + x2) / 2, (z1 + z2) / 2) + h / 2, (z1 + z2) / 2, len, h, th, -Math.atan2(z2 - z1, x2 - x1), c);
      }
    }
    this.mesh(fw, this.std({ vertexColors: true, roughness: 0.9 }));
  }

  roadAngleNear(x, z) {
    let best = null, bd = 30;
    for (const e of this.map.drive.e) { const p = e.p; for (let i = 0; i + 3 < p.length; i += 2) { const d = distSeg(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]); if (d < bd) { bd = d; best = -Math.atan2(p[i + 3] - p[i + 1], p[i + 2] - p[i]); } } }
    return best;
  }

  buildHill() {
    const g = new THREE.CircleGeometry(HILL.r, 64, 0, Math.PI * 2);
    // rebuild as rings for a smooth dome
    const rings = 22, seg = 72, pos = [], uv = [], idx = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= seg; j++) {
      const r = (i / rings) * HILL.r, a = (j / seg) * Math.PI * 2, x = HILL.x + Math.cos(a) * r, z = HILL.z + Math.sin(a) * r;
      pos.push(x, elev(x, z) + (i === rings ? -0.3 : 0.02), z); uv.push(x / 7, z / 7);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.std({ map: this.T.grass, roughness: 1 })); m.receiveShadow = true; m.castShadow = true; this.group.add(m);
    g.dispose();
  }

  // ------------------------------------------------------------ collision
  addSeg(x1, z1, x2, z2, h) {
    const s = { x1, z1, x2, z2, h }; this.segs.push(s);
    const c = this.cell, i0 = Math.floor(Math.min(x1, x2) / c), i1 = Math.floor(Math.max(x1, x2) / c), j0 = Math.floor(Math.min(z1, z2) / c), j1 = Math.floor(Math.max(z1, z2) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 4096 + j; (this.grid.get(k) || this.grid.set(k, []).get(k)).push(s); }
  }
  buildCollision() {
    for (const b of this.map.buildings) {
      if (b.mh > 2.5) continue;
      for (const ring of b.p) for (let i = 0, n = ring.length; i < n; i += 2) { const j = (i + 2) % n; this.addSeg(ring[i], ring[i + 1], ring[j], ring[j + 1], b.h); }
    }
    for (const l of this.map.bank) for (let i = 0; i + 3 < l.length; i += 2) this.addSeg(l[i], l[i + 1], l[i + 2], l[i + 3], 1.1);
    for (const w of this.map.walls) if (w.c !== 'guard_rail') for (let i = 0; i + 3 < w.p.length; i += 2) this.addSeg(w.p[i], w.p[i + 1], w.p[i + 2], w.p[i + 3], 1.6);
    const B = this.map.bounds, m = 6;
    this.addSeg(B[0] + m, B[1] + m, B[2] - m, B[1] + m, 99); this.addSeg(B[2] - m, B[1] + m, B[2] - m, B[3] - m, 99);
    this.addSeg(B[2] - m, B[3] - m, B[0] + m, B[3] - m, 99); this.addSeg(B[0] + m, B[3] - m, B[0] + m, B[1] + m, 99);
    // building lookup grid for insideBuilding
  }
  insideBuilding(x, z) {
    if (!this._bgrid) {
      this._bgrid = new Map();
      this.map.buildings.forEach((b) => {
        const r = b.p[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
        for (let i = Math.floor(x0 / 40); i <= Math.floor(x1 / 40); i++) for (let j = Math.floor(z0 / 40); j <= Math.floor(z1 / 40); j++) { const k = i * 4096 + j; (this._bgrid.get(k) || this._bgrid.set(k, []).get(k)).push(b); }
      });
    }
    const l = this._bgrid.get(Math.floor(x / 40) * 4096 + Math.floor(z / 40)); if (!l) return false;
    for (const b of l) if (pointInRing(x, z, b.p[0]) && !b.p.slice(1).some((h) => pointInRing(x, z, h))) return true;
    return false;
  }
  // push a circle out of walls. Returns true if touched.
  collide(pos, radius, height = 0) {
    let hit = false; const c = this.cell;
    for (let pass = 0; pass < 2; pass++) {
      const i0 = Math.floor((pos.x - radius) / c), i1 = Math.floor((pos.x + radius) / c), j0 = Math.floor((pos.z - radius) / c), j1 = Math.floor((pos.z + radius) / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = this.grid.get(i * 4096 + j); if (!l) continue;
        for (const s of l) {
          if (height > s.h) continue;
          const dx = s.x2 - s.x1, dz = s.z2 - s.z1, L2 = dx * dx + dz * dz || 1;
          let t = ((pos.x - s.x1) * dx + (pos.z - s.z1) * dz) / L2; t = Math.max(0, Math.min(1, t));
          const px = s.x1 + dx * t, pz = s.z1 + dz * t, ex = pos.x - px, ez = pos.z - pz, d = Math.hypot(ex, ez);
          if (d < radius && d > 1e-5) { const k = (radius - d) / d; pos.x += ex * k; pos.z += ez * k; hit = true; }
        }
      }
    }
    return hit;
  }
  // 2D ray vs walls: returns smallest t in (0,1] where segment a->b hits a wall taller than y, else 1
  rayHit(ax, az, bx, bz, y = 1.5) {
    let best = 1; const c = this.cell;
    const i0 = Math.floor(Math.min(ax, bx) / c), i1 = Math.floor(Math.max(ax, bx) / c), j0 = Math.floor(Math.min(az, bz) / c), j1 = Math.floor(Math.max(az, bz) / c);
    const rx = bx - ax, rz = bz - az;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.grid.get(i * 4096 + j); if (!l) continue;
      for (const s of l) {
        if (y > s.h) continue;
        const sx = s.x2 - s.x1, sz = s.z2 - s.z1, den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) continue;
        const t = ((s.x1 - ax) * sz - (s.z1 - az) * sx) / den, u = ((s.x1 - ax) * rz - (s.z1 - az) * rx) / den;
        if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
    return best;
  }

  setNight(k) {
    for (const n of this.nightMats) n.m.emissiveIntensity = n.day + (n.night - n.day) * k;
    this.poolMat.opacity = k * 0.9;
  }
  update(dt, t) {
    this.T.ripple.offset.set(t * 0.012, t * 0.02);
  }
}

// ---------------------------------------------------------------- helpers
export function distSeg(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1, L2 = dx * dx + dz * dz || 1;
  let t = ((px - x1) * dx + (pz - z1) * dz) / L2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - x1 - dx * t, pz - z1 - dz * t);
}
export function walkLine(p, step, start, fn) {
  let next = start, acc = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const x1 = p[i], z1 = p[i + 1], x2 = p[i + 2], z2 = p[i + 3], len = Math.hypot(x2 - x1, z2 - z1); if (len < 1e-4) continue;
    const dx = (x2 - x1) / len, dz = (z2 - z1) / len;
    while (next <= acc + len) { const s = next - acc; fn(x1 + dx * s, z1 + dz * s, dx, dz); next += step; }
    acc += len;
  }
}
function cssColor(s) { try { return new THREE.Color(s).getStyle(); } catch (e) { return '#cccccc'; } }

export function box(batch, cx, cy, cz, w, h, d, rot, col) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
  const N = (x, y, z) => [x * c + z * s, y, -x * s + z * c];
  const hx = w / 2, hy = h / 2, hz = d / 2, u = [0, 0];
  const f = (a, b, c2, d2, n) => batch.quad(P(...a), P(...b), P(...c2), P(...d2), N(...n), u, u, u, u, col);
  f([-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [0, 0, 1]);
  f([-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [0, 0, -1]);
  f([hx, -hy, -hz], [hx, -hy, hz], [hx, hy, hz], [hx, hy, -hz], [1, 0, 0]);
  f([-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-1, 0, 0]);
  f([-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz], [0, 1, 0]);
  f([-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], [0, -1, 0]);
}
export function cyl(batch, cx, y0, cz, r, h, col, seg = 8) {
  const u = [0, 0];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2, m = (a + b) / 2;
    const A = [cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r], B = [cx + Math.cos(b) * r, y0, cz + Math.sin(b) * r];
    batch.quad(A, B, [B[0], y0 + h, B[2]], [A[0], y0 + h, A[2]], [Math.cos(m), 0, Math.sin(m)], u, u, u, u, col);
    batch.tri([cx, y0 + h, cz], [A[0], y0 + h, A[2]], [B[0], y0 + h, B[2]], [0, 1, 0], u, u, u, col);
  }
}
function spire(batch, ring, y, col, kind) {
  const [cx, cz] = centroid(ring); let r = 0; for (let i = 0; i < ring.length; i += 2) r = Math.max(r, Math.hypot(ring[i] - cx, ring[i + 1] - cz));
  const H = kind === 'pyramidal' ? r * 1.6 : r * 1.1;
  for (let i = 0, n = ring.length; i < n; i += 2) {
    const j = (i + 2) % n, A = [ring[i], y, ring[i + 1]], B = [ring[j], y, ring[j + 1]], C = [cx, y + H, cz];
    const mx = (A[0] + B[0]) / 2 - cx, mz = (A[2] + B[2]) / 2 - cz, l = Math.hypot(mx, mz) || 1;
    batch.tri(A, B, C, [mx / l * 0.8, 0.6, mz / l * 0.8], [0, 0], [1, 0], [0.5, 1], col);
  }
}
