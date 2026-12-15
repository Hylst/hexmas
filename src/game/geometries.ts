// Catalogue de modèles 100 % procéduraux : primitives Three.js fusionnées avec couleurs par sommet.
import * as THREE from "three";
import { mergeParts, hash3, Rng, type PartSpec } from "./utils";

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r: number, h: number, seg = 8, hs = 1) => new THREE.ConeGeometry(r, h, seg, hs);
const sph = (r: number, ws = 10, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
const plane = (w: number, h: number) => new THREE.PlaneGeometry(w, h);

/** Prisme triangulaire (toit à deux pans) : base à y=0, faîtage le long de Z. */
function prism(w: number, h: number, d: number) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  g.rotateX(-Math.PI / 2);
  g.scale(w / 1.7320508, h / 1.5, d);
  g.translate(0, h / 3, 0);
  return g;
}

const SNOW = 0xeef3ff;

export const HOUSE_DIM = { W: 10, H: 6, D: 9, ROOF: 4.4 };

export function buildHouse() {
  const { W, H, D, ROOF } = HOUSE_DIM;
  const body = mergeParts([
    { geo: box(W, H, D), color: 0xc9b8a6, pos: [0, H / 2, 0] },
    { geo: box(W + 0.9, 0.55, D + 0.9), color: SNOW, pos: [0, 0.22, 0] },
    { geo: prism(W + 1.4, ROOF, D + 1.2), color: 0x6b2431, pos: [0, H, 0] },
    { geo: prism((W + 1.4) * 0.84, ROOF * 0.84, D + 1.5), color: SNOW, pos: [0, H + 1.0, 0] },
    { geo: box(1.3, 3.4, 1.3), color: 0x6e3a30, pos: [2.5, H + 2.6, -1.8] },
    { geo: box(1.7, 0.4, 1.7), color: SNOW, pos: [2.5, H + 4.45, -1.8] },
    { geo: box(1.7, 2.7, 0.14), color: 0x4a2e1c, pos: [0, 1.35, D / 2 + 0.03] },
    { geo: box(1.7, 2.7, 0.14), color: 0x4a2e1c, pos: [0, 1.35, -D / 2 - 0.03] },
  ]);
  const wins: PartSpec[] = [];
  const wy = 3.7;
  for (const x of [-3.2, 3.2]) {
    wins.push({ geo: plane(1.5, 1.8), color: 0xffd27a, pos: [x, wy, D / 2 + 0.05] });
    wins.push({ geo: plane(1.5, 1.8), color: 0xffd27a, pos: [x, wy, -D / 2 - 0.05], rot: [0, Math.PI, 0] });
  }
  for (const z of [-2.6, 2.6]) {
    wins.push({ geo: plane(1.5, 1.8), color: 0xffc860, pos: [W / 2 + 0.05, wy, z], rot: [0, Math.PI / 2, 0] });
    wins.push({ geo: plane(1.5, 1.8), color: 0xffc860, pos: [-W / 2 - 0.05, wy, z], rot: [0, -Math.PI / 2, 0] });
  }
  wins.push({ geo: plane(1.2, 1.2), color: 0xffe3a0, pos: [0, H + 1.1, D / 2 + 0.7] });
  return { body, windows: mergeParts(wins) };
}

export function buildLamp() {
  const body = mergeParts([
    { geo: cyl(0.16, 0.28, 9, 6), color: 0x1c212c, pos: [0, 4.5, 0] },
    { geo: box(0.9, 0.18, 0.9), color: 0x1c212c, pos: [0, 9.05, 0] },
    { geo: cone(0.7, 0.55, 4), color: 0x1c212c, pos: [0, 9.95, 0], rot: [0, Math.PI / 4, 0] },
  ]);
  const glow = mergeParts([{ geo: sph(0.42), color: 0xffe2a0, pos: [0, 9.5, 0] }]);
  const halo = mergeParts([{ geo: sph(3.4, 12, 8), color: 0xffb860, pos: [0, 9.5, 0] }]);
  return { body, glow, halo };
}

export function buildXmasTree() {
  const rng = new Rng(77);
  const tiers = [
    { r: 3.6, h: 3.4, y: 1.9 },
    { r: 2.9, h: 3.2, y: 4.1 },
    { r: 2.2, h: 3.0, y: 6.1 },
    { r: 1.5, h: 2.8, y: 8.0 },
  ];
  const foliage: PartSpec[] = [{ geo: cyl(0.45, 0.6, 2.4, 6), color: 0x4a2f1c, pos: [0, 1.2, 0] }];
  const orn: PartSpec[] = [{ geo: new THREE.OctahedronGeometry(0.6), color: 0xffd700, pos: [0, 10.9, 0] }];
  const cols = [0xff2a2a, 0xffd700, 0x3a7bff, 0xff5ad1, 0xffffff, 0x39ff14];
  tiers.forEach((t, i) => {
    foliage.push({ geo: cone(t.r, t.h, 9), color: i % 2 ? 0x0e4a2c : 0x11603a, pos: [0, t.y + t.h / 2, 0] });
    foliage.push({ geo: cone(t.r * 0.55, t.h * 0.5, 9), color: SNOW, pos: [0, t.y + t.h * 0.76, 0] });
    for (let k = 0; k < 7; k++) {
      const f = rng.range(0.12, 0.55);
      const a = rng.range(0, Math.PI * 2);
      const rr = t.r * (1 - f) + 0.08;
      orn.push({ geo: sph(0.26, 6, 5), color: rng.pick(cols), pos: [Math.cos(a) * rr, t.y + f * t.h, Math.sin(a) * rr] });
    }
  });
  return { foliage: mergeParts(foliage), ornaments: mergeParts(orn) };
}

export function buildBellTower() {
  const body = mergeParts([
    { geo: box(7, 26, 7), color: 0x5d637c, pos: [0, 13, 0] },
    { geo: box(7.8, 0.9, 7.8), color: 0x7b829c, pos: [0, 17.5, 0] },
    { geo: box(7.8, 0.9, 7.8), color: 0x7b829c, pos: [0, 26.2, 0] },
    { geo: box(6.2, 6.4, 6.2), color: 0x4c5269, pos: [0, 29.6, 0] },
    { geo: box(7.4, 0.8, 7.4), color: 0x7b829c, pos: [0, 33.2, 0] },
    { geo: cone(5.6, 9.5, 4), color: 0x7a2230, pos: [0, 38.2, 0], rot: [0, Math.PI / 4, 0] },
    { geo: cone(3.4, 5.5, 4), color: SNOW, pos: [0, 40.0, 0], rot: [0, Math.PI / 4, 0] },
    { geo: cyl(0.12, 0.12, 3, 5), color: 0xffd700, pos: [0, 44.5, 0] },
    { geo: box(1.6, 0.14, 0.14), color: 0xffd700, pos: [0, 45.2, 0] },
    { geo: box(9, 0.6, 9), color: SNOW, pos: [0, 0.2, 0] },
  ]);
  const glow: PartSpec[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const px = Math.sin(a), pz = Math.cos(a);
    glow.push({ geo: cyl(2.3, 2.3, 0.25, 24), color: 0xffe9a8, pos: [px * 3.55, 22, pz * 3.55], rot: [Math.PI / 2, 0, -a] });
    glow.push({ geo: box(2.2, 3.6, 0.2), color: 0xffbf5a, pos: [px * 3.15, 29.6, pz * 3.15], rot: [0, a, 0] });
  }
  return { body, glow: mergeParts(glow) };
}

export function buildChimney() {
  return mergeParts([
    { geo: box(1.9, 5, 1.9), color: 0x7b3a2e, pos: [0, 2.5, 0] },
    { geo: box(2.5, 0.5, 2.5), color: 0x4d2a24, pos: [0, 5.15, 0] },
    { geo: box(2.2, 0.3, 2.2), color: SNOW, pos: [0, 5.55, 0] },
  ]);
}

export function buildPole() {
  return mergeParts([
    { geo: cyl(0.22, 0.34, 18, 6), color: 0x3a2a20, pos: [0, 9, 0] },
    { geo: box(2.2, 0.35, 0.35), color: 0x3a2a20, pos: [0, 17.6, 0] },
    { geo: sph(0.5, 8, 6), color: 0xffd700, pos: [0, 18.4, 0] },
  ]);
}

export function buildPine() {
  const foliage: PartSpec[] = [{ geo: cyl(0.4, 0.55, 3, 6), color: 0x3b2a1e, pos: [0, 1.5, 0] }];
  for (let i = 0; i < 4; i++) {
    const r = 3.1 * (1 - i * 0.2);
    const y0 = 1.8 + i * 2.6;
    const h = 4.3;
    foliage.push({ geo: cone(r, h, 8), color: i % 2 ? 0x0c3326 : 0x0f3f2e, pos: [0, y0 + h / 2, 0] });
    foliage.push({ geo: cone(r * 0.82, h * 0.72, 8), color: SNOW, pos: [0, y0 + h * 0.4 + h * 0.36, 0] });
  }
  foliage.push({ geo: cone(0.6, 1.8, 6), color: 0x0f3f2e, pos: [0, 12.6, 0] });
  return mergeParts(foliage);
}

/** Tronc géant : hauteur et rayon via l'échelle d'instance (sx = sz = rayon, sy = hauteur). */
export function buildGiantTrunk() {
  const parts: PartSpec[] = [
    { geo: cyl(0.88, 1.0, 1, 10), color: 0x3a281e, pos: [0, 0.5, 0] },
    { geo: cyl(0.82, 1.45, 0.07, 10), color: 0x3a281e, pos: [0, 0.035, 0] },
  ];
  [0.1, 0.22, 0.38, 0.6].forEach((y, i) => {
    parts.push({ geo: cyl(1.0 + 0.05 - i * 0.02, 1.0 + 0.12 - i * 0.03, 0.0045, 10), color: SNOW, pos: [0, y, 0] });
  });
  return mergeParts(parts);
}

/** Tronc couché le long de X : longueur = sx, rayon = sy = sz. */
export function buildLog() {
  const g1 = cyl(1, 1, 1, 9);
  g1.rotateZ(Math.PI / 2);
  const g2 = cyl(0.9, 0.9, 1.01, 9);
  g2.rotateZ(Math.PI / 2);
  return mergeParts([
    { geo: g1, color: 0x45301f },
    { geo: box(1.0, 0.28, 1.15), color: SNOW, pos: [0, 0.88, 0] },
    { geo: box(1.0, 0.1, 0.5), color: 0x5b4029, pos: [0, -0.5, 0.7] },
  ]);
}

export function buildCliff() {
  const a = cone(1, 1, 7, 6);
  a.translate(0, 0.5, 0);
  const b = cone(0.6, 0.62, 6, 4);
  b.translate(0.62, 0.31, 0.2);
  const c = cone(0.45, 0.5, 6, 3);
  c.translate(-0.6, 0.25, -0.3);
  const merged = mergeParts([
    { geo: a, color: 0xffffff },
    { geo: b, color: 0xffffff },
    { geo: c, color: 0xffffff },
  ]);
  const pos = merged.attributes.position;
  const col = merged.attributes.color as THREE.BufferAttribute;
  const rock0 = new THREE.Color(0x2a3150), rock1 = new THREE.Color(0x505b82), snow = new THREE.Color(SNOW), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const h1 = hash3(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50));
    const h2 = hash3(Math.round(z * 50), Math.round(x * 50), Math.round(y * 50) + 3);
    const amp = 0.2 * (1 - y * 0.55);
    if (y > 0.01 && y < 0.98) {
      pos.setX(i, x + (h1 - 0.5) * amp);
      pos.setZ(i, z + (h2 - 0.5) * amp);
      pos.setY(i, y + (h1 - 0.5) * 0.06);
    }
    const snowLine = 0.52 + (h2 - 0.5) * 0.14;
    if (y > snowLine) tmp.copy(snow).multiplyScalar(0.92 + h1 * 0.1);
    else tmp.copy(rock0).lerp(rock1, h1 * 0.8 + y * 0.3);
    col.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  merged.computeVertexNormals();
  return merged;
}

export const BRIDGE = { half: 41, deckT: 0.5, depth: 5, cableZ: 2.3, towerH: 17, cableMin: 1.8 };

export function buildBridge() {
  const { half, cableZ, towerH, cableMin } = BRIDGE;
  const parts: PartSpec[] = [];
  const n = 68;
  const step = (half * 2) / n;
  for (let i = 0; i < n; i++) {
    parts.push({ geo: box(step * 0.9, 0.34, 4.6), color: i % 3 === 0 ? 0x6d4a2c : i % 3 === 1 ? 0x5a3c24 : 0x7a5632, pos: [-half + step * (i + 0.5), 0, 0] });
  }
  for (const s of [-1, 1]) {
    parts.push({ geo: box(half * 2, 0.22, 0.22), color: 0x3a2a1c, pos: [0, -0.1, s * 2.25] });
    const cable = (x: number) => cableMin + (towerH - cableMin) * Math.pow(x / half, 2);
    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const x0 = -half + (i / segs) * half * 2, x1 = -half + ((i + 1) / segs) * half * 2;
      const y0 = cable(x0), y1 = cable(x1);
      const len = Math.hypot(x1 - x0, y1 - y0);
      parts.push({ geo: box(len + 0.05, 0.2, 0.2), color: 0x8a7a66, pos: [(x0 + x1) / 2, (y0 + y1) / 2, s * cableZ], rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] });
    }
    for (let x = -half + 3; x < half - 1; x += 3.4) {
      const h = cable(x);
      parts.push({ geo: box(0.07, h, 0.07), color: 0x8a7a66, pos: [x, h / 2, s * cableZ] });
    }
    parts.push({ geo: box(1.3, towerH + 1, 1.3), color: 0x3a2a1c, pos: [-half, towerH / 2, s * cableZ] });
    parts.push({ geo: box(1.3, towerH + 1, 1.3), color: 0x3a2a1c, pos: [half, towerH / 2, s * cableZ] });
    // guirlandes lumineuses (lisibilité de nuit)
  }
  const glow: PartSpec[] = [];
  for (let x = -half + 2; x < half; x += 5) {
    glow.push({ geo: sph(0.26, 6, 5), color: (x / 5) % 2 ? 0xffd27a : 0xff6a4a, pos: [x, 0.5, 2.3] });
    glow.push({ geo: sph(0.26, 6, 5), color: (x / 5) % 2 ? 0xff6a4a : 0xffd27a, pos: [x, 0.5, -2.3] });
  }
  return { body: mergeParts(parts), glow: mergeParts(glow) };
}

export function buildIceberg() {
  return mergeParts([
    { geo: cone(1, 1.7, 5, 1), color: 0xcfeefc, pos: [0, 0.85, 0] },
    { geo: cone(0.72, 1.15, 5, 1), color: 0xa9e0f5, pos: [0.85, 0.57, 0.3], rot: [0, 0.5, 0.08] },
    { geo: cone(0.55, 0.85, 5, 1), color: 0xe6f8ff, pos: [-0.75, 0.42, -0.4], rot: [0, 1.1, -0.1] },
    { geo: cone(0.4, 0.6, 5, 1), color: 0xbfe9f8, pos: [0.1, 0.3, -0.9] },
    { geo: cyl(1.35, 1.5, 0.25, 7), color: 0x8fd2ec, pos: [0, 0.1, 0] },
  ]);
}
