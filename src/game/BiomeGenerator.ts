import * as THREE from "three";
import { CHUNK_LEN, CORRIDOR, FIELD, PLAYER_RADIUS, TRACK_LENGTH, biomeIndexAt, pathX, pathY, progressAt } from "./constants";
import * as G from "./geometries";
import { glowMaterial } from "./glow";
import { InstancedProp } from "./InstancedProp";
import type { ParticleSystem } from "./ParticleSystem";
import { Rng, clamp, makeCanvasTexture } from "./utils";

const K_SPHERE = 0, K_BOX = 1, K_CYL = 2, K_CAP = 3;

export interface Collider {
  kind: number;
  x: number; y: number; z: number; r: number;
  x2: number; y2: number; z2: number;
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
  zMin: number; zMax: number;
  active: boolean;
}

export interface BiomeEvents {
  onCollectRing: (pos: THREE.Vector3) => void;
  onCollectPotion: (pos: THREE.Vector3) => void;
  onGeyserWarn: () => void;
  onImpact: (pos: THREE.Vector3, size: number) => void;
}

interface HazardDef {
  kind: "rock" | "ball" | "geyser";
  x: number;
  z: number;
  r: number;
  vx: number;
  started: boolean;
}

interface Pickup {
  type: 0 | 1; // 0 = anneau d'ombre, 1 = fiole de potion
  mesh: THREE.Group;
  spinner: THREE.Object3D;
  active: boolean;
  prevRel: number;
  baseY: number;
  phase: number;
}

interface Chunk {
  index: number;
  props: { p: InstancedProp; id: number }[];
  cols: Collider[];
  emitters: { x: number; y: number; z: number }[];
  hazards: HazardDef[];
  pickups: Pickup[];
}

interface FallRock {
  active: boolean;
  mesh: THREE.Group;
  shadow: THREE.Mesh;
  col: Collider;
  vy: number;
  r: number;
  spin: THREE.Vector3;
}

interface Snowball {
  active: boolean;
  mesh: THREE.Mesh;
  shadow: THREE.Mesh;
  col: Collider;
  vx: number;
  vy: number;
  r: number;
  t: number;
}

interface Geyser {
  active: boolean;
  state: 0 | 1 | 2 | 3;
  t: number;
  x: number;
  z: number;
  crack: THREE.Mesh;
  crackMat: THREE.MeshBasicMaterial;
  column: THREE.Group;
  col: Collider;
  h: number;
}

const AHEAD = 470;
const BEHIND = 90;

export class BiomeGenerator {
  readonly root = new THREE.Group();
  healBias = 0;
  private chunks = new Map<number, Chunk>();
  private seed = 1;
  private colPool: Collider[] = [];
  private tint = new THREE.Color();
  private lastBridgeZ = 1e9;

  private pHouse: InstancedProp;
  private pLamp: InstancedProp;
  private pXmas: InstancedProp;
  private pBell: InstancedProp;
  private pChimney: InstancedProp;
  private pPole: InstancedProp;
  private pWire: InstancedProp;
  private pBulb: InstancedProp;
  private pPine: InstancedProp;
  private pTrunk: InstancedProp;
  private pLog: InstancedProp;
  private pCliff: InstancedProp;
  private pBridge: InstancedProp;
  private pIce: InstancedProp;
  private all: InstancedProp[] = [];

  private rocks: FallRock[] = [];
  private balls: Snowball[] = [];
  private geysers: Geyser[] = [];
  private ringPool: Pickup[] = [];
  private potionPool: Pickup[] = [];
  private t = 0;
  private tmp = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    private particles: ParticleSystem,
    private ev: BiomeEvents,
    iceEnv: THREE.Texture,
  ) {
    scene.add(this.root);
    const std = (o: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, ...o });
    const basic = () => new THREE.MeshBasicMaterial({ vertexColors: true });
    const mk = (parts: ConstructorParameters<typeof InstancedProp>[1], cap: number) => {
      const p = new InstancedProp(this.root, parts, cap);
      this.all.push(p);
      return p;
    };

    const house = G.buildHouse();
    this.pHouse = mk([{ geometry: house.body, material: std(), tint: true }, { geometry: house.windows, material: basic() }], 220);
    const lamp = G.buildLamp();
    this.pLamp = mk([{ geometry: lamp.body, material: std() }, { geometry: lamp.glow, material: basic() }, { geometry: lamp.halo, material: glowMaterial(0xffb860, 0.85, 1.7) }], 100);
    const xmas = G.buildXmasTree();
    this.pXmas = mk([{ geometry: xmas.foliage, material: std() }, { geometry: xmas.ornaments, material: basic() }], 30);
    const bell = G.buildBellTower();
    this.pBell = mk([{ geometry: bell.body, material: std() }, { geometry: bell.glow, material: basic() }], 8);
    this.pChimney = mk([{ geometry: G.buildChimney(), material: std() }], 30);
    this.pPole = mk([{ geometry: G.buildPole(), material: std() }], 30);
    const wire = new THREE.CylinderGeometry(0.2, 0.2, 1, 5);
    this.pWire = mk([{ geometry: wire, material: new THREE.MeshStandardMaterial({ color: 0x1a6b3a, emissive: 0x0a3a1a, roughness: 0.7 }) }], 200);
    this.pBulb = mk([{ geometry: new THREE.SphereGeometry(0.5, 8, 6), material: new THREE.MeshBasicMaterial({ color: 0xffffff }), tint: true }], 260);
    this.pPine = mk([{ geometry: G.buildPine(), material: std() }], 760);
    this.pTrunk = mk([{ geometry: G.buildGiantTrunk(), material: std({ roughness: 0.95 }) }], 70);
    this.pLog = mk([{ geometry: G.buildLog(), material: std() }], 14);
    this.pCliff = mk([{ geometry: G.buildCliff(), material: std({ roughness: 0.95 }) }], 140);
    const br = G.buildBridge();
    this.pBridge = mk([{ geometry: br.body, material: std() }, { geometry: br.glow, material: basic() }], 5);
    this.pIce = mk([{ geometry: G.buildIceberg(), material: std({ roughness: 0.18, metalness: 0.1, emissive: 0x0b3550, emissiveIntensity: 0.7, envMap: iceEnv, envMapIntensity: 0.8 }) }], 70);

    this.buildHazardPools();
    this.buildPickupPools();
  }

  // ------------------------------------------------------------------ colliders
  private newCol(kind: number): Collider {
    const c = this.colPool.pop() ?? {
      kind: 0, x: 0, y: 0, z: 0, r: 0, x2: 0, y2: 0, z2: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0, zMin: 0, zMax: 0, active: true,
    };
    c.kind = kind;
    c.active = true;
    return c;
  }

  private near(x: number, ext: number) {
    return Math.abs(x) - ext < FIELD.x + PLAYER_RADIUS + 3;
  }

  private addBox(ch: Chunk, cx: number, y0: number, cz: number, hx: number, h: number, hz: number) {
    if (!this.near(cx, hx)) return;
    const c = this.newCol(K_BOX);
    c.minX = cx - hx; c.maxX = cx + hx; c.minY = y0; c.maxY = y0 + h; c.minZ = cz - hz; c.maxZ = cz + hz;
    c.zMin = c.minZ - 2; c.zMax = c.maxZ + 2;
    ch.cols.push(c);
  }

  private addCyl(ch: Chunk, x: number, z: number, r: number, y0: number, y1: number) {
    if (!this.near(x, r)) return;
    const c = this.newCol(K_CYL);
    c.x = x; c.z = z; c.r = r; c.minY = y0; c.maxY = y1;
    c.zMin = z - r - 2; c.zMax = z + r + 2;
    ch.cols.push(c);
  }

  private addCap(ch: Chunk, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, r: number) {
    const c = this.newCol(K_CAP);
    c.x = x1; c.y = y1; c.z = z1; c.x2 = x2; c.y2 = y2; c.z2 = z2; c.r = r;
    c.zMin = Math.min(z1, z2) - r - 2; c.zMax = Math.max(z1, z2) + r + 2;
    ch.cols.push(c);
  }

  private put(ch: Chunk, p: InstancedProp, x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx, color?: THREE.Color, rx = 0, rz = 0) {
    const id = p.acquire(x, y, z, ry, sx, sy, sz, color, rx, rz);
    if (id >= 0) ch.props.push({ p, id });
    return id;
  }

  /** Teste la sphère du joueur contre tous les obstacles actifs. */
  checkCollision(center: THREE.Vector3, radius: number): Collider | null {
    const px = center.x, py = center.y, pz = center.z;
    const test = (c: Collider): boolean => {
      if (!c.active || pz < c.zMin || pz > c.zMax) return false;
      switch (c.kind) {
        case K_SPHERE: {
          const dx = px - c.x, dy = py - c.y, dz = pz - c.z, rr = c.r + radius;
          return dx * dx + dy * dy + dz * dz < rr * rr;
        }
        case K_BOX: {
          const dx = px - clamp(px, c.minX, c.maxX), dy = py - clamp(py, c.minY, c.maxY), dz = pz - clamp(pz, c.minZ, c.maxZ);
          return dx * dx + dy * dy + dz * dz < radius * radius;
        }
        case K_CYL: {
          const dx = px - c.x, dz = pz - c.z, rr = c.r + radius;
          return dx * dx + dz * dz < rr * rr && py > c.minY - radius && py < c.maxY + radius;
        }
        default: {
          const ex = c.x2 - c.x, ey = c.y2 - c.y, ez = c.z2 - c.z;
          const l2 = ex * ex + ey * ey + ez * ez || 1;
          const t = clamp(((px - c.x) * ex + (py - c.y) * ey + (pz - c.z) * ez) / l2, 0, 1);
          const dx = px - (c.x + ex * t), dy = py - (c.y + ey * t), dz = pz - (c.z + ez * t), rr = c.r + radius;
          return dx * dx + dy * dy + dz * dz < rr * rr;
        }
      }
    };
    for (const ch of this.chunks.values()) {
      for (const c of ch.cols) if (test(c)) return c;
    }
    for (const r of this.rocks) if (r.active && test(r.col)) return r.col;
    for (const b of this.balls) if (b.active && test(b.col)) return b.col;
    for (const g of this.geysers) if (g.active && g.state === 2 && test(g.col)) return g.col;
    return null;
  }

  // ------------------------------------------------------------------ cycle de vie
  reset(seed: number) {
    this.seed = seed;
    for (const idx of [...this.chunks.keys()]) this.releaseChunk(idx);
    this.chunks.clear();
    this.all.forEach((p) => p.releaseAll());
    this.rocks.forEach((r) => this.killRock(r));
    this.balls.forEach((b) => this.killBall(b));
    this.geysers.forEach((g) => this.killGeyser(g));
    this.lastBridgeZ = 1e9;
    this.t = 0;
  }

  update(dt: number, player: THREE.Vector3, speed: number) {
    this.t += dt;
    const iMin = Math.max(-1, Math.floor(-(player.z + BEHIND) / CHUNK_LEN));
    const iMax = Math.floor(-(player.z - AHEAD) / CHUNK_LEN);
    for (const idx of [...this.chunks.keys()]) if (idx < iMin) this.releaseChunk(idx);
    let made = 0;
    for (let i = iMin; i <= iMax; i++) {
      if (!this.chunks.has(i)) {
        this.chunks.set(i, this.generateChunk(i));
        if (++made >= 3) break;
      }
    }
    this.updateHazards(dt, player, speed);
    this.updatePickups(dt, player);
    // fumée des cheminées proches
    for (const ch of this.chunks.values()) {
      for (const e of ch.emitters) {
        if (Math.abs(e.z - player.z) < 170 && Math.random() < dt * 3.5) this.particles.smoke(e.x, e.y, e.z);
      }
    }
  }

  private releaseChunk(idx: number) {
    const ch = this.chunks.get(idx);
    if (!ch) return;
    for (const { p, id } of ch.props) p.release(id);
    for (const c of ch.cols) this.colPool.push(c);
    for (const pk of ch.pickups) {
      pk.active = false;
      pk.mesh.visible = false;
    }
    this.chunks.delete(idx);
  }

  // ------------------------------------------------------------------ génération
  private count(n: number, k: number, rng: Rng) {
    return Math.floor(n * k + rng.next());
  }

  private neighborMix(zc: number): { other: number; f: number } {
    const p = progressAt(zc);
    const bi = biomeIndexAt(zc);
    const frac = p * 4 - bi;
    if (frac < 0.14 && bi > 0) return { other: bi - 1, f: ((0.14 - frac) / 0.14) * 0.5 };
    if (frac > 0.86 && bi < 3) return { other: bi + 1, f: ((frac - 0.86) / 0.14) * 0.5 };
    return { other: -1, f: 0 };
  }

  private generateChunk(index: number): Chunk {
    const ch: Chunk = { index, props: [], cols: [], emitters: [], hazards: [], pickups: [] };
    const z0 = -index * CHUNK_LEN;
    const zc = z0 - CHUNK_LEN / 2;
    const rng = new Rng(this.seed * 7919 + index * 104729 + 13);
    const main = biomeIndexAt(zc);
    const mix = this.neighborMix(zc);
    const safe = index >= 3;
    this.decor(ch, rng, main, z0, 1 - mix.f);
    if (mix.other >= 0) this.decor(ch, rng, mix.other, z0, mix.f);
    if (safe) {
      if (main === 0) this.cityObstacle(ch, rng, z0);
      else if (main === 1) this.forestObstacle(ch, rng, z0, index);
      else if (main === 2) this.mountainObstacle(ch, rng, z0);
      else this.lakeObstacle(ch, rng, z0);
    }
    this.genPickups(ch, rng, z0, index, main);
    return ch;
  }

  private decor(ch: Chunk, rng: Rng, biome: number, z0: number, k: number) {
    if (k <= 0.02) return;
    if (biome === 0) this.decorCity(ch, rng, z0, k);
    else if (biome === 1) this.decorForest(ch, rng, z0, k);
    else if (biome === 2) this.decorMountain(ch, rng, z0, k);
    else this.decorLake(ch, rng, z0, k);
  }

  // ----- Biome 1 : la ville endormie
  private addHouse(ch: Chunk, x: number, z: number, sx: number, sy: number, sz: number, rng: Rng, smoke = true) {
    const b = rng.range(0.78, 1.15);
    this.tint.setRGB(b * rng.range(0.92, 1.08), b, b * rng.range(0.9, 1.1));
    const flip = rng.chance(0.5);
    this.put(ch, this.pHouse, x, 0, z, flip ? Math.PI : 0, sx, sy, sz, this.tint);
    const { W, H, D } = G.HOUSE_DIM;
    this.addBox(ch, x, 0, z, (W / 2 + 0.5) * sx, (H + 2.4) * sy, (D / 2 + 0.5) * sz);
    if (smoke && rng.chance(0.55)) {
      const s = flip ? -1 : 1;
      ch.emitters.push({ x: x + 2.5 * sx * s, y: (H + 4.8) * sy, z: z - 1.8 * sz * s });
    }
  }

  private decorCity(ch: Chunk, rng: Rng, z0: number, k: number) {
    for (const side of [-1, 1]) {
      // rangée proche, le long de la rue
      let zz = z0 - rng.range(0, 8);
      while (zz > z0 - CHUNK_LEN) {
        const sx = rng.range(0.85, 1.3), sy = rng.range(0.8, 1.45), sz = rng.range(0.9, 1.25);
        const zh = zz - 4.5 * sz;
        if (rng.chance(k)) {
          const dx = CORRIDOR.w + PLAYER_RADIUS + 5 * sx + 2.4 + rng.range(0, 9);
          this.addHouse(ch, pathX(zh) + side * dx, zh, sx, sy, sz, rng);
        }
        zz -= 9 * sz + rng.range(2, 9);
      }
      // skyline lointain
      zz = z0 - rng.range(0, 12);
      while (zz > z0 - CHUNK_LEN) {
        const s = rng.range(1.3, 2.1);
        const zh = zz - 4.5 * s;
        if (rng.chance(k)) this.addHouse(ch, pathX(zh) + side * (42 + rng.range(0, 60)), zh, s, s * rng.range(1, 1.6), s, rng, false);
        zz -= 9 * s + rng.range(4, 14);
      }
      // lampadaires (halo lumineux)
      for (let zl = z0 - 7; zl > z0 - CHUNK_LEN; zl -= 20) {
        if (!rng.chance(k)) continue;
        const x = pathX(zl) + side * (11.6 + rng.range(0, 1.6));
        this.put(ch, this.pLamp, x, 0, zl, 0, 1);
        this.addCyl(ch, x, zl, 0.55, 0, 10);
      }
      // sapins de Noël décorés sur les places
      if (rng.chance(0.4 * k)) {
        const zt = z0 - rng.range(6, 54);
        const sc = rng.range(0.9, 1.5);
        const x = pathX(zt) + side * (CORRIDOR.w + PLAYER_RADIUS + 3.6 * sc + 2.2 + rng.range(0, 8));
        this.put(ch, this.pXmas, x, 0, zt, rng.range(0, 6), sc);
        this.addCyl(ch, x, zt, 2.6 * sc, 0, 11 * sc);
      }
      // grand clocher central
      if (rng.chance(0.2 * k)) {
        const zt = z0 - rng.range(8, 52);
        const x = pathX(zt) + side * (CORRIDOR.w + PLAYER_RADIUS + 6 + rng.range(2, 14));
        this.put(ch, this.pBell, x, 0, zt, rng.pick([0, Math.PI / 2]), 1);
        this.addBox(ch, x, 0, zt, 4.1, 46, 4.1);
      }
    }
  }

  private cityObstacle(ch: Chunk, rng: Rng, z0: number) {
    const roll = rng.next();
    if (roll < 0.24) {
      // maisons hautes bordant le couloir, cheminées fumantes
      const sides = rng.chance(0.5) ? [-1, 1] : [rng.sign()];
      for (const side of sides) {
        const z = z0 - rng.range(8, 52);
        const sx = rng.range(1.1, 1.4), sy = rng.range(1.35, 1.75), sz = rng.range(1.0, 1.3);
        const x = pathX(z) + side * (CORRIDOR.w + PLAYER_RADIUS + 5 * sx + 1.2 + rng.range(0, 3));
        this.tint.setRGB(1, 1, 1);
        this.put(ch, this.pHouse, x, 0, z, 0, sx, sy, sz, this.tint);
        const { W, H, D } = G.HOUSE_DIM;
        this.addBox(ch, x, 0, z, (W / 2 + 0.5) * sx, (H + 2.4) * sy, (D / 2 + 0.5) * sz);
        const cy = (H + 3.0) * sy;
        this.put(ch, this.pChimney, x, cy, z, 0, 1);
        this.addCyl(ch, x, z, 1.5, cy, cy + 6.2);
        ch.emitters.push({ x, y: cy + 6.2, z });
      }
    } else if (roll < 0.46) {
      this.addGarland(ch, z0 - rng.range(10, 50), rng);
    } else if (roll < 0.58) {
      // grand sapin décoré en bordure de couloir
      const side = rng.sign();
      const z = z0 - rng.range(8, 52);
      const sc = rng.range(1.5, 2.1);
      const x = pathX(z) + side * (CORRIDOR.w + PLAYER_RADIUS + 3.6 * sc + 1.0);
      this.put(ch, this.pXmas, x, 0, z, rng.range(0, 6), sc);
      this.addCyl(ch, x, z, 2.6 * sc, 0, 11.5 * sc);
    }
  }

  /** Guirlande lumineuse tendue entre deux poteaux, au-dessus ou en dessous du couloir libre. */
  private addGarland(ch: Chunk, z: number, rng: Rng) {
    const px = pathX(z), py = pathY(z);
    const half = 14, sag = 2.4;
    const above = py < 12;
    const yEnd = above ? py + CORRIDOR.h + PLAYER_RADIUS + 0.9 + sag + rng.range(0, 1.5) : py - CORRIDOR.h - PLAYER_RADIUS - 0.7;
    const sy = Math.max(0.3, (yEnd + 1) / 18.4);
    for (const s of [-1, 1]) {
      this.put(ch, this.pPole, px + s * half, 0, z, 0, 1, sy, 1);
      this.addCyl(ch, px + s * half, z, 0.7, 0, yEnd + 1);
    }
    const N = 14;
    const pts: [number, number][] = [];
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1;
      pts.push([px + u * half, yEnd - sag * (1 - u * u)]);
    }
    const cols = [0xff2a2a, 0xffd700, 0x39ff14, 0x3a9bff, 0xff5ad1, 0xffffff];
    for (let i = 0; i < N; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      this.put(ch, this.pWire, (x0 + x1) / 2, (y0 + y1) / 2, z, 0, 1, len + 0.1, 1, undefined, 0, Math.atan2(-(x1 - x0), y1 - y0));
    }
    for (let i = 0; i <= N; i++) {
      this.tint.setHex(cols[i % cols.length]);
      this.put(ch, this.pBulb, pts[i][0], pts[i][1] - 0.5, z, 0, 1, 1, 1, this.tint);
    }
    for (let i = 0; i < N; i += 2) this.addCap(ch, pts[i][0], pts[i][1], z, pts[i + 2][0], pts[i + 2][1], z, 0.9);
  }

  // ----- Biome 2 : la forêt de sapins noirs
  private decorForest(ch: Chunk, rng: Rng, z0: number, k: number) {
    for (const side of [-1, 1]) {
      const near = this.count(9, k, rng);
      for (let i = 0; i < near; i++) {
        const z = z0 - rng.range(0, CHUNK_LEN);
        const sc = rng.range(0.8, 1.7);
        const dx = CORRIDOR.w + PLAYER_RADIUS + 3.2 * sc + 1.2 + Math.pow(rng.next(), 1.5) * 40;
        const x = pathX(z) + side * dx;
        this.tint.setRGB(rng.range(0.7, 1.1), rng.range(0.8, 1.1), rng.range(0.8, 1.2));
        this.put(ch, this.pPine, x, 0, z, rng.range(0, 6), sc * rng.range(0.9, 1.1), sc, sc * rng.range(0.9, 1.1));
        this.addCyl(ch, x, z, 1.7 * sc, 0, 13 * sc);
      }
      const far = this.count(12, k, rng);
      for (let i = 0; i < far; i++) {
        const z = z0 - rng.range(0, CHUNK_LEN);
        const sc = rng.range(1.4, 2.7);
        this.put(ch, this.pPine, pathX(z) + side * (46 + rng.range(0, 70)), 0, z, rng.range(0, 6), sc, sc * rng.range(1, 1.3), sc);
      }
    }
  }

  private forestObstacle(ch: Chunk, rng: Rng, z0: number, index: number) {
    if (rng.chance(0.85)) {
      // slalom serré : paires de troncs géants autour d'une "porte" qui serpente
      for (let k = 0; k < 2; k++) {
        const z = z0 - 8 - k * 26 - rng.range(0, 6);
        const gx = pathX(z) + 5.5 * Math.sin(z * 0.045);
        const gap = 7.6 + rng.range(0, 2.4);
        for (const s of [-1, 1]) {
          const r = rng.range(2.3, 3.1);
          const h = rng.range(48, 78);
          const x = gx + s * (gap + (s < 0 ? rng.range(0, 1.2) : 0));
          this.put(ch, this.pTrunk, x, 0, z, 0, r, h, r);
          this.addCyl(ch, x, z, r * 0.98, 0, h);
          if (rng.chance(0.55)) {
            const r2 = rng.range(1.8, 2.8), x2 = gx + s * (gap + 14 + rng.range(0, 10));
            const z2 = z + rng.range(-6, 6);
            this.put(ch, this.pTrunk, x2, 0, z2, 0, r2, rng.range(40, 70), r2);
            this.addCyl(ch, x2, z2, r2 * 0.98, 0, 60);
          }
        }
      }
    }
    if (index > 6 && rng.chance(0.28)) {
      // arbre couché formant une arche naturelle
      const z = z0 - rng.range(14, 46);
      const px = pathX(z), py = pathY(z);
      const logR = 1.9, len = 29;
      const yLog = py < 11 ? py + CORRIDOR.h + PLAYER_RADIUS + 1 + logR : Math.max(logR + 0.3, py - CORRIDOR.h - PLAYER_RADIUS - 1 - logR);
      this.put(ch, this.pLog, px, yLog, z, 0, len, logR, logR);
      this.addCap(ch, px - len / 2, yLog, z, px + len / 2, yLog, z, logR);
      for (const s of [-1, 1]) {
        const x = px + s * (len / 2 - 1.2);
        this.put(ch, this.pTrunk, x, 0, z, 0, 2.3, yLog + 4, 2.3);
        this.addCyl(ch, x, z, 2.25, 0, yLog + 4);
      }
    }
  }

  // ----- Biome 3 : les pics montagneux
  private decorMountain(ch: Chunk, rng: Rng, z0: number, k: number) {
    for (const side of [-1, 1]) {
      const near = this.count(2.2, k, rng);
      for (let i = 0; i < near; i++) {
        const sx = rng.range(15, 26);
        this.tint.setRGB(1, 1, 1);
        this.put(ch, this.pCliff, side * (56 + rng.range(0, 16)), 0, z0 - rng.range(0, CHUNK_LEN), rng.range(0, 6), sx, rng.range(45, 88), sx * rng.range(0.8, 1.2));
      }
      const far = this.count(1.4, k, rng);
      for (let i = 0; i < far; i++) {
        const sx = rng.range(30, 52);
        this.put(ch, this.pCliff, side * (110 + rng.range(0, 100)), 0, z0 - rng.range(0, CHUNK_LEN), rng.range(0, 6), sx, rng.range(75, 140), sx);
      }
      const pines = this.count(3.5, k, rng);
      for (let i = 0; i < pines; i++) {
        const sc = rng.range(1.2, 2.1);
        this.put(ch, this.pPine, side * (31 + rng.range(0, 20)), 0, z0 - rng.range(0, CHUNK_LEN), rng.range(0, 6), sc);
      }
    }
  }

  private mountainObstacle(ch: Chunk, rng: Rng, z0: number) {
    const roll = rng.next();
    if (roll < 0.17) {
      const z = z0 - rng.range(10, 50);
      if (this.lastBridgeZ - z > 170) {
        this.lastBridgeZ = z;
        const py = pathY(z);
        const deck = py + CORRIDOR.h + PLAYER_RADIUS + 1.6;
        this.put(ch, this.pBridge, 0, deck, z, 0, 1);
        const { half, towerH, cableMin } = G.BRIDGE;
        this.addBox(ch, 0, deck - 0.5, z, half, 1.0, 2.6);
        const cy = (x: number) => deck + cableMin + (towerH - cableMin) * Math.pow(x / half, 2);
        for (let i = 0; i < 10; i++) {
          const xa = -half + (i / 10) * half * 2, xb = -half + ((i + 1) / 10) * half * 2;
          this.addCap(ch, xa, cy(xa), z, xb, cy(xb), z, 1.3);
        }
      }
    } else if (roll < 0.39) {
      const z = z0 - rng.range(26, 54);
      const gx = pathX(z) + rng.range(-6, 6);
      for (const s of [-1, 1]) ch.hazards.push({ kind: "rock", x: gx + s * (9 + rng.range(0, 9)), z: z + rng.range(-4, 4), r: rng.range(2.8, 3.7), vx: 0, started: false });
      if (rng.chance(0.5)) ch.hazards.push({ kind: "rock", x: gx + rng.sign() * (23 + rng.range(0, 4)), z: z + rng.range(-8, 8), r: rng.range(2.6, 3.4), vx: 0, started: false });
    } else if (roll < 0.55) {
      const z = z0 - rng.range(26, 54);
      const side = rng.sign();
      const x0 = side * 46;
      const arrive = rng.range(-9, 9);
      ch.hazards.push({ kind: "ball", x: x0, z, r: rng.range(4, 4.8), vx: (arrive - x0) / 2.4, started: false });
    }
  }

  // ----- Biome 4 : le lac gelé
  private decorLake(ch: Chunk, rng: Rng, z0: number, k: number) {
    for (const side of [-1, 1]) {
      const far = this.count(2.2, k, rng);
      for (let i = 0; i < far; i++) {
        const sx = rng.range(7, 16);
        this.put(ch, this.pIce, side * (42 + rng.range(0, 130)), 0, z0 - rng.range(0, CHUNK_LEN), rng.range(0, 6), sx, sx * rng.range(0.9, 1.7), sx);
      }
    }
  }

  private lakeObstacle(ch: Chunk, rng: Rng, z0: number) {
    const roll = rng.next();
    if (roll < 0.55) {
      const z = z0 - rng.range(14, 50);
      const gx = pathX(z) + rng.range(-5, 5);
      for (const s of [-1, 1]) {
        ch.hazards.push({ kind: "geyser", x: gx + s * (9 + rng.range(0, 4)), z: z + rng.range(-5, 5), r: 3.2, vx: 0, started: false });
        if (rng.chance(0.55)) ch.hazards.push({ kind: "geyser", x: gx + s * (22 + rng.range(0, 6)), z: z + rng.range(-12, 12), r: 3.2, vx: 0, started: false });
      }
    }
    if (roll > 0.45 && roll < 0.75) {
      // icebergs à portée de vol
      const n = rng.int(1, 2);
      for (let i = 0; i < n; i++) {
        const side = rng.sign();
        const z = z0 - rng.range(8, 52);
        const s = rng.range(2.6, 4.4);
        const x = pathX(z) + side * (CORRIDOR.w + PLAYER_RADIUS + 1.2 * s + 1.5 + rng.range(0, 8));
        const h = s * rng.range(1.5, 2.6);
        this.put(ch, this.pIce, x, 0, z, rng.range(0, 6), s, h, s);
        this.addCyl(ch, x, z, s * 0.85, 0, h * 1.7 * 0.9);
      }
    }
  }

  // ------------------------------------------------------------------ objets à collecter
  private genPickups(ch: Chunk, rng: Rng, z0: number, index: number, main: number) {
    const place = (type: 0 | 1, z: number, spread: number) => {
      const pk = (type === 0 ? this.ringPool : this.potionPool).find((p) => !p.active);
      if (!pk) return;
      // dans la forêt, on place les objets dans la "porte" entre les troncs
      const cx = main === 1 ? pathX(z) + 5.5 * Math.sin(z * 0.045) : pathX(z);
      const sp = main === 1 ? Math.min(spread, 2.2) : spread;
      const x = clamp(cx + rng.range(-sp, sp), -22, 22);
      const y = clamp(pathY(z) + rng.range(-spread * 0.6, spread * 0.6), 5, 24);
      pk.active = true;
      pk.mesh.visible = true;
      pk.mesh.position.set(x, y, z);
      pk.baseY = y;
      pk.prevRel = -999;
      ch.pickups.push(pk);
    };
    if (index === 1) place(0, z0 - 30, 1);
    else if (index > 1) {
      if (rng.chance(0.18)) {
        // chaîne de trois anneaux le long du couloir
        for (let i = 0; i < 3; i++) place(0, z0 - 8 - i * 17, 3);
      } else if (rng.chance(0.55)) place(0, z0 - rng.range(6, 54), 5);
    }
    if (index > 3 && rng.chance(0.15 + this.healBias)) place(1, z0 - rng.range(6, 54), 6);
  }

  private buildPickupPools() {
    const torus = new THREE.TorusGeometry(2.8, 0.36, 12, 36);
    const aura = new THREE.TorusGeometry(2.8, 0.95, 8, 36);
    const disc = new THREE.CircleGeometry(2.5, 28);
    const orbGeo = new THREE.SphereGeometry(0.32, 8, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7a1ad0, emissive: 0xb026ff, emissiveIntensity: 1.8, roughness: 0.3, metalness: 0.3 });
    const auraMat = new THREE.MeshBasicMaterial({ color: 0xb026ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
    const discMat = new THREE.MeshBasicMaterial({ color: 0x7a28d0, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const orbMat = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const spinner = new THREE.Group();
      spinner.add(new THREE.Mesh(torus, mat), new THREE.Mesh(aura, auraMat));
      for (let k = 0; k < 3; k++) {
        const o = new THREE.Mesh(orbGeo, orbMat);
        const a = (k / 3) * Math.PI * 2;
        o.position.set(Math.cos(a) * 2.8, Math.sin(a) * 2.8, 0);
        spinner.add(o);
      }
      g.add(spinner, new THREE.Mesh(disc, discMat));
      g.visible = false;
      this.root.add(g);
      this.ringPool.push({ type: 0, mesh: g, spinner, active: false, prevRel: 0, baseY: 0, phase: Math.random() * 6 });
    }
    const flask = new THREE.SphereGeometry(0.8, 14, 12);
    const neck = new THREE.CylinderGeometry(0.26, 0.3, 0.8, 10);
    const cork = new THREE.CylinderGeometry(0.3, 0.26, 0.34, 8);
    const glass = new THREE.MeshStandardMaterial({ color: 0x39ff14, emissive: 0x1fd010, emissiveIntensity: 1.4, roughness: 0.15, transparent: true, opacity: 0.85 });
    const liquid = new THREE.MeshBasicMaterial({ color: 0x9dff7a });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.9 });
    const haloMat = glowMaterial(0x39ff14, 0.7, 1.6);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const spinner = new THREE.Group();
      spinner.add(new THREE.Mesh(flask, glass));
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), liquid);
      const n = new THREE.Mesh(neck, glass);
      n.position.y = 1.0;
      const c = new THREE.Mesh(cork, corkMat);
      c.position.y = 1.55;
      spinner.add(core, n, c);
      spinner.scale.setScalar(1.4);
      g.add(spinner, new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 10), haloMat));
      g.visible = false;
      this.root.add(g);
      this.potionPool.push({ type: 1, mesh: g, spinner, active: false, prevRel: 0, baseY: 0, phase: Math.random() * 6 });
    }
  }

  private updatePickups(dt: number, player: THREE.Vector3) {
    for (const pool of [this.ringPool, this.potionPool]) {
      for (const pk of pool) {
        if (!pk.active) continue;
        const m = pk.mesh;
        pk.phase += dt;
        if (Math.abs(m.position.z - player.z) > 200) continue;
        if (pk.type === 0) {
          pk.spinner.rotation.z += dt * 1.8;
          m.rotation.y = Math.sin(pk.phase * 0.8) * 0.25;
          m.position.y = pk.baseY + Math.sin(pk.phase * 1.6) * 0.35;
          if (Math.random() < dt * 8) {
            const a = Math.random() * Math.PI * 2;
            this.particles.emitAdd(m.position.x + Math.cos(a) * 2.8, m.position.y + Math.sin(a) * 2.8, m.position.z, 0, 1, 0, 0.8, 0.5, 0.05, 0xd070ff, 0x5a10b0, 0, 0.5, 0.8);
          }
          const rel = m.position.z - player.z;
          if (pk.prevRel < 0 && rel >= 0 && pk.prevRel > -60) {
            const d = Math.hypot(player.x - m.position.x, player.y - m.position.y);
            if (d < 2.8 + 1.2) this.collect(pk, player);
          }
          pk.prevRel = rel;
        } else {
          pk.spinner.rotation.y += dt * 2.2;
          m.position.y = pk.baseY + Math.sin(pk.phase * 2.0) * 0.5;
          if (Math.random() < dt * 6) this.particles.emitAdd(m.position.x + (Math.random() - 0.5), m.position.y + 0.5, m.position.z + (Math.random() - 0.5), 0, 2, 0, 0.9, 0.5, 0.05, 0x9dff7a, 0x1fd010, 0, 0.3, 0.8);
          if (m.position.distanceTo(player) < 3.3 + PLAYER_RADIUS) this.collect(pk, player);
        }
      }
    }
  }

  private collect(pk: Pickup, player: THREE.Vector3) {
    pk.active = false;
    pk.mesh.visible = false;
    const p = pk.mesh.position;
    if (pk.type === 0) {
      this.particles.burst(true, p.x, p.y, p.z, 40, { c0: 0xe0a0ff, c1: 0x6a10c0, speed: 16, life: 0.7, size: 1.1, size1: 0.05, drag: 2 });
      this.ev.onCollectRing(this.tmp.copy(p));
    } else {
      this.particles.burst(true, p.x, p.y, p.z, 36, { c0: 0xc8ff9a, c1: 0x1fd010, speed: 12, life: 0.8, size: 1, size1: 0.05, up: 4, drag: 1.5 });
      this.ev.onCollectPotion(this.tmp.copy(p));
    }
    void player;
  }

  // ------------------------------------------------------------------ dangers dynamiques
  private makeCollider(kind: number) {
    const c = this.newCol(kind);
    c.active = false;
    c.zMin = -1e9;
    c.zMax = 1e9;
    return c;
  }

  private buildHazardPools() {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x626c8e, roughness: 0.95, flatShading: true });
    const capGeo = new THREE.SphereGeometry(0.78, 8, 6);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf2f6ff, roughness: 0.9, emissive: 0x223355, emissiveIntensity: 0.4 });
    const shadowGeo = new THREE.CircleGeometry(1, 20);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = () => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(rockGeo, rockMat));
      const cap = new THREE.Mesh(capGeo, snowMat);
      cap.position.y = 0.45;
      cap.scale.y = 0.55;
      g.add(cap);
      g.visible = false;
      const shadow = new THREE.Mesh(shadowGeo, shadowMat());
      shadow.visible = false;
      this.root.add(g, shadow);
      this.rocks.push({ active: false, mesh: g, shadow, col: this.makeCollider(K_SPHERE), vy: 0, r: 3, spin: new THREE.Vector3() });
    }
    const ballGeo = new THREE.IcosahedronGeometry(1, 2);
    const ballMat = new THREE.MeshStandardMaterial({ color: 0xeef4ff, roughness: 0.85, emissive: 0x2a3d66, emissiveIntensity: 0.55 });
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(ballGeo, ballMat);
      m.visible = false;
      const shadow = new THREE.Mesh(shadowGeo, shadowMat());
      shadow.visible = false;
      this.root.add(m, shadow);
      this.balls.push({ active: false, mesh: m, shadow, col: this.makeCollider(K_SPHERE), vx: 0, vy: 0, r: 4, t: 0 });
    }
    // geysers : fissures lumineuses + colonne d'eau glacée
    const crackTex = makeCanvasTexture(256, (ctx, s) => {
      ctx.clearRect(0, 0, s, s);
      ctx.translate(s / 2, s / 2);
      ctx.lineCap = "round";
      for (let pass = 0; pass < 2; pass++) {
        ctx.strokeStyle = pass ? "#ffffff" : "#38d4ff";
        ctx.shadowColor = "#38d4ff";
        ctx.shadowBlur = pass ? 4 : 14;
        ctx.lineWidth = pass ? 2 : 6;
        const rnd = new Rng(5);
        for (let i = 0; i < 9; i++) {
          let a = (i / 9) * Math.PI * 2 + rnd.range(-0.2, 0.2), x = 0, y = 0;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let k = 0; k < 5; k++) {
            a += rnd.range(-0.5, 0.5);
            const l = rnd.range(14, 26);
            x += Math.cos(a) * l;
            y += Math.sin(a) * l;
            ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
    });
    const crackGeo = new THREE.PlaneGeometry(13, 13);
    crackGeo.rotateX(-Math.PI / 2);
    const colGeo = new THREE.CylinderGeometry(2.3, 3.3, 1, 16, 1, true);
    colGeo.translate(0, 0.5, 0);
    const inGeo = new THREE.CylinderGeometry(1.2, 1.8, 1, 12, 1, true);
    inGeo.translate(0, 0.5, 0);
    for (let i = 0; i < 14; i++) {
      const crackMat = new THREE.MeshBasicMaterial({ map: crackTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3 });
      const crack = new THREE.Mesh(crackGeo, crackMat);
      crack.position.y = 0.1;
      crack.visible = false;
      const column = new THREE.Group();
      column.add(
        new THREE.Mesh(colGeo, new THREE.MeshBasicMaterial({ color: 0x7fe4ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
        new THREE.Mesh(inGeo, new THREE.MeshBasicMaterial({ color: 0xe8fcff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })),
      );
      column.visible = false;
      this.root.add(crack, column);
      this.geysers.push({ active: false, state: 0, t: 0, x: 0, z: 0, crack, crackMat, column, col: this.makeCollider(K_CYL), h: 0 });
    }
  }

  private killRock(r: FallRock) {
    r.active = false;
    r.col.active = false;
    r.mesh.visible = false;
    r.shadow.visible = false;
  }
  private killBall(b: Snowball) {
    b.active = false;
    b.col.active = false;
    b.mesh.visible = false;
    b.shadow.visible = false;
  }
  private killGeyser(g: Geyser) {
    g.active = false;
    g.col.active = false;
    g.crack.visible = false;
    g.column.visible = false;
  }

  private updateHazards(dt: number, player: THREE.Vector3, speed: number) {
    const spd = Math.max(20, speed);
    // déclenchement des dangers selon le temps d'arrivée du joueur
    for (const ch of this.chunks.values()) {
      for (const h of ch.hazards) {
        if (h.started) continue;
        const dz = player.z - h.z;
        if (dz < 0) {
          h.started = true;
          continue;
        }
        if (h.kind === "rock" && dz / spd < 1.9) {
          h.started = true;
          const r = this.rocks.find((x) => !x.active);
          if (r) {
            r.active = true;
            r.r = h.r;
            r.vy = 0;
            r.mesh.visible = r.shadow.visible = true;
            r.mesh.position.set(h.x, 62, h.z);
            r.mesh.scale.setScalar(h.r);
            r.spin.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
            r.col.active = true;
            r.col.r = h.r * 0.92;
          }
        } else if (h.kind === "ball" && dz / spd < 2.4) {
          h.started = true;
          const b = this.balls.find((x) => !x.active);
          if (b) {
            b.active = true;
            b.r = h.r;
            b.t = 0;
            b.vx = h.vx;
            b.vy = 0;
            b.mesh.visible = b.shadow.visible = true;
            b.mesh.position.set(h.x, 33, h.z);
            b.mesh.scale.setScalar(h.r);
            b.col.active = true;
            b.col.r = h.r * 0.92;
          }
        } else if (h.kind === "geyser" && dz < 300) {
          h.started = true;
          const g = this.geysers.find((x) => !x.active);
          if (g) {
            g.active = true;
            g.state = 0;
            g.t = 0;
            g.x = h.x;
            g.z = h.z;
            g.h = 0;
            g.crack.position.set(h.x, 0.1, h.z);
            g.crack.visible = true;
            g.column.position.set(h.x, 0, h.z);
            g.column.visible = false;
            g.col.x = h.x;
            g.col.z = h.z;
            g.col.r = 3.0;
            g.col.minY = 0;
            g.col.maxY = 0;
          }
        }
      }
    }

    // roches qui tombent (ombre portée = indice de lisibilité)
    for (const r of this.rocks) {
      if (!r.active) continue;
      const p = r.mesh.position;
      r.vy -= 28 * dt;
      p.y += r.vy * dt;
      r.mesh.rotation.x += r.spin.x * dt;
      r.mesh.rotation.y += r.spin.y * dt;
      r.mesh.rotation.z += r.spin.z * dt;
      r.col.x = p.x; r.col.y = p.y; r.col.z = p.z;
      const k = clamp(1 - p.y / 62, 0, 1);
      r.shadow.position.set(p.x, 0.12, p.z);
      r.shadow.scale.setScalar(r.r * (0.5 + 0.9 * k));
      (r.shadow.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.5 * k;
      this.particles.emitNorm(p.x, p.y, p.z, (Math.random() - 0.5) * 2, 2, 0, 0.7, 0.8, 2.2, 0xdde6ff, 0x8090b8, 0, 0.5, 0.4);
      if (p.y <= r.r * 0.9) {
        this.particles.burst(false, p.x, 1.5, p.z, 18, { c0: 0xf0f4ff, c1: 0x7088b0, speed: 14, life: 1.2, size: 2.5, size1: 6, up: 5, grav: 8, alpha: 0.7 });
        this.particles.burst(true, p.x, 1.5, p.z, 10, { c0: 0xffffff, c1: 0x8aa0ff, speed: 16, life: 0.5, size: 0.8, size1: 0.05, up: 8, grav: 20 });
        this.ev.onImpact(p, r.r);
        this.killRock(r);
      } else if (p.z > player.z + 30) this.killRock(r);
    }

    // boules de neige géantes qui dévalent les flancs
    for (const b of this.balls) {
      if (!b.active) continue;
      b.t += dt;
      const p = b.mesh.position;
      b.vy -= 26 * dt;
      p.y += b.vy * dt;
      p.x += b.vx * dt;
      if (p.y < b.r) {
        p.y = b.r;
        b.vy = Math.abs(b.vy) * 0.5;
        if (b.vy < 6) b.vy = 0;
        else {
          this.particles.burst(false, p.x, 0.8, p.z, 12, { c0: 0xf0f4ff, c1: 0x7088b0, speed: 10, life: 1, size: 2.2, size1: 5, up: 3, alpha: 0.6 });
          this.ev.onImpact(p, b.r * 0.7);
        }
      }
      b.mesh.rotation.z -= (b.vx * dt) / b.r;
      b.mesh.rotation.x += dt * 1.5;
      b.col.x = p.x; b.col.y = p.y; b.col.z = p.z;
      const h = clamp(1 - (p.y - b.r) / 30, 0, 1);
      b.shadow.position.set(p.x, 0.12, p.z);
      b.shadow.scale.setScalar(b.r * (0.6 + 0.5 * h));
      (b.shadow.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.4 * h;
      this.particles.emitNorm(p.x, p.y - b.r * 0.4, p.z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.9, 1.5, 4.5, 0xf0f4ff, 0x8090b8, 0, 0.5, 0.45);
      if (Math.abs(p.x) > 70 || p.z > player.z + 30 || b.t > 10) this.killBall(b);
    }

    // geysers d'eau glacée : fissure -> alerte 1,5 s -> éruption
    for (const g of this.geysers) {
      if (!g.active) continue;
      const dz = player.z - g.z;
      g.t += dt;
      const mat = g.crackMat;
      if (g.state === 0) {
        mat.opacity = 0.28 + Math.sin(g.t * 2) * 0.08;
        if (dz / spd < 2.6) {
          g.state = 1;
          g.t = 0;
          this.ev.onGeyserWarn();
        }
      } else if (g.state === 1) {
        mat.opacity = 0.55 + 0.45 * Math.sin(g.t * (12 + g.t * 14));
        if (Math.random() < dt * 40) this.particles.emitAdd(g.x + (Math.random() - 0.5) * 6, 0.3, g.z + (Math.random() - 0.5) * 6, 0, 3 + Math.random() * 4, 0, 0.6, 0.5, 0.05, 0xdff8ff, 0x38d4ff, 0, 0.5, 0.9);
        if (g.t >= 1.5) {
          g.state = 2;
          g.t = 0;
          g.column.visible = true;
          g.col.active = true;
          this.particles.burst(true, g.x, 0.6, g.z, 40, { c0: 0xffffff, c1: 0x38d4ff, speed: 22, life: 0.6, size: 1.4, size1: 0.1, drag: 2 });
          this.ev.onImpact(this.tmp.set(g.x, 1, g.z), 3);
        }
      } else if (g.state === 2) {
        const e = 1 - Math.pow(1 - Math.min(1, g.t / 0.22), 3);
        g.h = 24 * e;
        g.column.scale.set(1 + Math.sin(g.t * 30) * 0.05, Math.max(0.01, g.h), 1 + Math.cos(g.t * 27) * 0.05);
        g.col.maxY = g.h;
        mat.opacity = 0.9;
        for (let k = 0; k < 5; k++) {
          const y = Math.random() * g.h;
          this.particles.emitAdd(g.x + (Math.random() - 0.5) * 3, y, g.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 6, 8 + Math.random() * 14, (Math.random() - 0.5) * 6, 0.7, 0.9, 0.1, 0xe8fcff, 0x38b4ff, 14, 0.5, 0.9);
        }
        this.particles.emitNorm(g.x, g.h, g.z, (Math.random() - 0.5) * 8, 3, (Math.random() - 0.5) * 8, 1.1, 2, 5, 0xdff0ff, 0x6a90c0, 4, 0.8, 0.5);
        this.particles.emitAdd(g.x, g.h, g.z, (Math.random() - 0.5) * 14, 2 + Math.random() * 5, (Math.random() - 0.5) * 14, 0.8, 1.6, 0.2, 0xffffff, 0x60c8ff, 10, 1.2, 0.8);
        if (g.t >= 1.8) {
          g.state = 3;
          g.t = 0;
          g.col.active = false;
        }
      } else {
        const e = Math.max(0, 1 - g.t / 0.5);
        g.column.scale.set(e, Math.max(0.01, g.h * e), e);
        mat.opacity = 0.5 * e;
        if (g.t >= 0.5) {
          this.killGeyser(g);
          continue;
        }
      }
      if (dz < -40) this.killGeyser(g);
    }
  }

  dispose() {
    this.all.forEach((p) => p.dispose());
  }

  /** Distance parcourue (0..1) : utilitaire pour l'UI. */
  static progress(z: number) {
    return clamp(-z / TRACK_LENGTH, 0, 1);
  }
}
