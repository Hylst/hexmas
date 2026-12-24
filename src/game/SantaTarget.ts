import * as THREE from "three";
import {
  BASE_SPEED,
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  FIELD,
  SPELL_DAMAGE,
  giftIntervalFor,
  hpFloor as computeHpFloor,
  jukeChanceFor,
  jukeCooldownFor,
  pathX,
  pathY,
  ringPatternFor,
  type DifficultyDef,
} from "./constants";
import type { ParticleSystem } from "./ParticleSystem";
import { glowMaterial } from "./glow";
import { Rng, clamp, damp, makeLimb } from "./utils";

export interface SantaContext {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerSpeed: number;
  boosting: boolean;
  /** décalage (x,y) d'un sort qui approche, relatif à Noël, ou null */
  threat: { x: number; y: number } | null;
  /** le Père Noël n'attaque qu'en jeu (pas dans le menu) */
  combat: boolean;
}

export interface SantaEvents {
  onThrowGift: (pos: THREE.Vector3) => void;
  onIceRing: (pos: THREE.Vector3, index: number, total: number) => void;
  onHit: (pos: THREE.Vector3) => void;
  onBlocked: (pos: THREE.Vector3) => void;
  onDefeated: (pos: THREE.Vector3) => void;
  onQuartier: (quartier: number) => void;
}

interface Deer {
  g: THREE.Group;
  legs: THREE.Group[];
  phase: number;
  baseY: number;
}

/** Le traîneau du Père Noël, ses 3 rennes (Rudolphe en tête) et son intelligence d'évasion. */
export class SantaTarget {
  readonly group = new THREE.Group();
  readonly position = this.group.position;
  private model = new THREE.Group();
  readonly hitCenter = new THREE.Vector3();
  readonly hitRadius = 7;
  difficulty: DifficultyDef = DIFFICULTIES[DEFAULT_DIFFICULTY];
  maxHp = this.difficulty.maxHp;
  hp = this.maxHp;
  quartier = 0;
  hpFloor = computeHpFloor(this.maxHp, 0);
  dist = 62;
  dying = false;
  dead = false;
  /** vitesse latérale (pour l'inclinaison) */
  vx = 0;
  vy = 0;

  private t = 0;
  private ph = 0;
  private deer: Deer[] = [];
  private mats: THREE.MeshStandardMaterial[] = [];
  private base: { e: THREE.Color; i: number }[] = [];
  private flash = 0;
  private slowTimer = 0;
  private jx = 0;
  private jy = 0;
  private jvx = 0;
  private jvy = 0;
  private jukeCd = 2;
  private nextGift = 7;
  private nextRing = 5;
  private ringQueue = 0;
  private ringTimer = 0;
  private ringTotal = 1;
  private deathT = 0;
  private rng = new Rng(1234);
  private sack!: THREE.Mesh;
  private nose!: THREE.Mesh;
  private noseHalo!: THREE.Mesh;
  private noseLight: THREE.PointLight;
  private warn = 0;
  private pompom!: THREE.Mesh;
  private first = true;
  private prevX = 0;
  private prevY = 0;
  private sparkleT = 0;
  private tmp = new THREE.Vector3();
  private ph1 = Math.random() * 6;
  private ph2 = Math.random() * 6;
  private ph3 = Math.random() * 6;

  constructor(
    scene: THREE.Scene,
    private particles: ParticleSystem,
    private ev: SantaEvents,
  ) {
    this.group.add(this.model);
    this.group.scale.setScalar(1.4);
    this.model.position.z = 5;
    this.buildSleigh();
    this.buildTeam();
    this.noseLight = new THREE.PointLight(0xff2a2a, 170, 48, 2);
    this.noseLight.position.copy(this.nose.position).add(new THREE.Vector3(0, 0.1, -0.4));
    this.nose.parent?.add(this.noseLight);
    scene.add(this.group);
  }

  private mat(color: number, emissive = 0x000000, rough = 0.6, metal = 0.1, ei = 1) {
    const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: rough, metalness: metal });
    this.mats.push(m);
    this.base.push({ e: m.emissive.clone(), i: ei });
    return m;
  }

  private buildSleigh() {
    const sl = new THREE.Group();
    this.model.add(sl);
    const red = this.mat(0xc41d1d, 0x330404, 0.45, 0.15);
    const darkRed = this.mat(0x7a1010, 0x200404, 0.5);
    const gold = this.mat(0xffd700, 0x6b4a00, 0.25, 0.8, 1.2);
    const fur = this.mat(0xf6f6f6, 0x303030, 0.9);
    const skin = this.mat(0xf0b8a0, 0x2a1008, 0.7);
    const burlap = this.mat(0xa9782c, 0x2a1800, 0.95);
    const black = this.mat(0x15110f, 0x000000, 0.5);

    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.rotation.set(rx, ry, rz);
      sl.add(o);
      return o;
    };
    // coque
    add(new THREE.BoxGeometry(2.3, 0.35, 4.6), darkRed, 0, 0.2, 0);
    add(new THREE.BoxGeometry(0.32, 1.25, 4.6), red, -1.1, 0.85, 0);
    add(new THREE.BoxGeometry(0.32, 1.25, 4.6), red, 1.1, 0.85, 0);
    add(new THREE.BoxGeometry(2.5, 1.6, 0.34), red, 0, 0.95, 2.35);
    add(new THREE.BoxGeometry(2.3, 1.0, 0.3), red, 0, 0.7, -2.25);
    // liserés dorés
    add(new THREE.BoxGeometry(0.16, 0.16, 4.8), gold, -1.1, 1.52, 0);
    add(new THREE.BoxGeometry(0.16, 0.16, 4.8), gold, 1.1, 1.52, 0);
    add(new THREE.BoxGeometry(2.6, 0.16, 0.16), gold, 0, 1.78, 2.35);
    add(new THREE.BoxGeometry(2.4, 0.16, 0.16), gold, 0, 1.22, -2.25);
    // patins en or + volutes
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.16, 0.16, 5.4), gold, s * 1.0, -0.38, -0.1);
      add(new THREE.BoxGeometry(0.1, 0.45, 0.1), gold, s * 1.0, -0.15, -1.6);
      add(new THREE.BoxGeometry(0.1, 0.45, 0.1), gold, s * 1.0, -0.15, 1.5);
      const curl = new THREE.TorusGeometry(0.9, 0.085, 6, 14, Math.PI / 2);
      curl.rotateZ(-Math.PI / 2);
      curl.rotateY(Math.PI / 2);
      add(curl, gold, s * 1.0, 0.52, -2.8);
      const back = new THREE.TorusGeometry(0.5, 0.075, 6, 12, Math.PI / 2);
      back.rotateZ(Math.PI);
      back.rotateY(Math.PI / 2);
      add(back, gold, s * 1.0, -0.38 + 0.0, 2.6);
    }
    // Père Noël
    const body = add(new THREE.SphereGeometry(0.75, 14, 12), red, 0, 1.55, -0.2);
    body.scale.set(1, 1.15, 1);
    add(new THREE.TorusGeometry(0.72, 0.09, 6, 16), black, 0, 1.45, -0.2, Math.PI / 2);
    add(new THREE.SphereGeometry(0.42, 12, 10), skin, 0, 2.5, -0.35);
    add(new THREE.SphereGeometry(0.44, 12, 10), fur, 0, 2.28, -0.58).scale.set(1, 0.9, 0.8);
    const hat = add(new THREE.ConeGeometry(0.46, 1.0, 12), red, 0, 3.15, -0.3, -0.35);
    hat.name = "hat";
    add(new THREE.TorusGeometry(0.42, 0.13, 6, 16), fur, 0, 2.78, -0.36, Math.PI / 2 - 0.12);
    this.pompom = add(new THREE.SphereGeometry(0.17, 8, 6), fur, 0, 3.58, 0.04);
    for (const s of [-1, 1]) {
      sl.add(makeLimb(new THREE.Vector3(s * 0.65, 1.9, -0.2), new THREE.Vector3(s * 0.55, 1.45, -1.35), 0.2, 0.16, red, 6));
      add(new THREE.SphereGeometry(0.18, 8, 6), black, s * 0.55, 1.45, -1.4);
    }
    // hotte débordante de cadeaux
    this.sack = add(new THREE.SphereGeometry(1.45, 14, 12), burlap, 0, 1.75, 1.2);
    this.sack.scale.set(1.0, 0.9, 1.05);
    add(new THREE.TorusGeometry(0.95, 0.12, 6, 16), this.mat(0x6b4a1a, 0, 0.9), 0, 2.55, 1.2, Math.PI / 2);
    const rng = new Rng(9);
    const cols = [0x1fa85a, 0x2f6bff, 0xffd700, 0xff4a8a, 0xb026ff, 0xff7a1a, 0x39ff14];
    for (let i = 0; i < 12; i++) {
      const s = rng.range(0.55, 1.05);
      const c = rng.pick(cols);
      const m = this.mat(c, c, 0.4, 0.1, 0.25);
      const a = rng.range(0, Math.PI * 2);
      const rr = rng.range(0, 0.9);
      const gx = Math.cos(a) * rr, gz = 1.2 + Math.sin(a) * rr * 0.9;
      const gy = 2.4 + rng.range(0, 0.7) - rr * 0.35;
      const g = add(new THREE.BoxGeometry(s, s, s), m, gx, gy, gz, rng.range(0, 1), rng.range(0, 3), rng.range(0, 1));
      const rib = i % 2 ? gold : fur;
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.04, s * 0.16, s * 1.04), rib);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.16, s * 1.04, s * 1.04), rib);
      g.add(r1, r2);
    }
    // quelques cadeaux dans le traîneau
    add(new THREE.BoxGeometry(0.8, 0.7, 0.8), this.mat(0x2f6bff, 0x0a1a55, 0.4), -0.6, 0.7, 1.7);
    add(new THREE.BoxGeometry(0.7, 0.9, 0.7), this.mat(0x1fa85a, 0x053a1a, 0.4), 0.6, 0.8, 1.7);
  }

  private makeDeer(rudolph: boolean): Deer {
    const g = new THREE.Group();
    const brown = this.mat(0x8a5530, 0x1a0c04, 0.8);
    const tan = this.mat(0xc9a878, 0x201408, 0.8);
    const dark = this.mat(0x2a1a10, 0x000000, 0.6);
    const white = this.mat(0xf2f2f2, 0x303030, 0.9);
    const harness = this.mat(0xc41d1d, 0x330404, 0.5);
    const gold = this.mat(0xffd700, 0x6b4a00, 0.25, 0.8);
    const body = new THREE.CapsuleGeometry(0.5, 1.25, 4, 10);
    body.rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(body, brown));
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.0, 8), brown);
    neck.position.set(0, 0.65, -1.15);
    neck.rotation.x = -0.75;
    g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), brown);
    head.scale.set(0.85, 0.85, 1.3);
    head.position.set(0, 1.15, -1.6);
    g.add(head);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), tan);
    snout.position.set(0, 1.03, -1.95);
    g.add(snout);
    const noseM = rudolph
      ? new THREE.MeshStandardMaterial({ color: 0xff1a1a, emissive: 0xff2a2a, emissiveIntensity: 3 })
      : dark;
    const nose = new THREE.Mesh(new THREE.SphereGeometry(rudolph ? 0.17 : 0.09, 10, 8), noseM);
    nose.position.set(0, 1.04, -2.1);
    g.add(nose);
    if (rudolph) {
      this.nose = nose;
      this.noseHalo = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 10), glowMaterial(0xff2a2a, 1.0, 1.5));
      this.noseHalo.position.copy(nose.position);
      g.add(this.noseHalo);
    }
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 5), brown);
      ear.position.set(s * 0.26, 1.42, -1.5);
      ear.rotation.z = -s * 1.1;
      g.add(ear);
      // bois : perche principale + 2 andouillers
      const beam = makeLimb(new THREE.Vector3(s * 0.15, 1.4, -1.55), new THREE.Vector3(s * 0.7, 2.35, -1.3), 0.06, 0.035, tan, 5);
      g.add(beam);
      g.add(makeLimb(new THREE.Vector3(s * 0.4, 1.9, -1.45), new THREE.Vector3(s * 0.9, 2.1, -1.8), 0.04, 0.025, tan, 4));
      g.add(makeLimb(new THREE.Vector3(s * 0.55, 2.15, -1.38), new THREE.Vector3(s * 0.4, 2.7, -1.2), 0.04, 0.025, tan, 4));
    }
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 6, 12), harness);
    collar.position.set(0, 0.5, -1.0);
    collar.rotation.x = Math.PI / 2 - 0.5;
    g.add(collar);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), gold);
    bell.position.set(0, 0.2, -1.2);
    g.add(bell);
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), white);
    tail.position.set(0, 0.3, 1.1);
    g.add(tail);
    const legs: THREE.Group[] = [];
    for (const [lx, lz] of [[-0.28, -0.7], [0.28, -0.7], [-0.28, 0.7], [0.28, 0.7]]) {
      const leg = new THREE.Group();
      leg.position.set(lx, -0.3, lz);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 1.15, 5), brown);
      l.position.y = -0.55;
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 5), dark);
      hoof.position.y = -1.15;
      leg.add(l, hoof);
      g.add(leg);
      legs.push(leg);
    }
    this.model.add(g);
    return { g, legs, phase: Math.random() * 6, baseY: 1.0 };
  }

  private buildTeam() {
    const lead = this.makeDeer(true);
    lead.g.position.set(0, 1.0, -13.5);
    const l = this.makeDeer(false);
    l.g.position.set(-3.4, 1.0, -9.4);
    const r = this.makeDeer(false);
    r.g.position.set(3.4, 1.0, -9.4);
    this.deer.push(lead, l, r);
    const reinMat = this.mat(0xb08a3a, 0x201400, 0.7);
    // harnais : sleigh -> rennes
    const front = (s: number) => new THREE.Vector3(s * 0.7, 0.9, -3.0);
    this.model.add(makeLimb(front(-1), new THREE.Vector3(-3.4, 1.6, -10.4), 0.05, 0.05, reinMat, 4));
    this.model.add(makeLimb(front(1), new THREE.Vector3(3.4, 1.6, -10.4), 0.05, 0.05, reinMat, 4));
    this.model.add(makeLimb(new THREE.Vector3(-3.4, 1.6, -10.4), new THREE.Vector3(-0.4, 1.6, -14.4), 0.04, 0.04, reinMat, 4));
    this.model.add(makeLimb(new THREE.Vector3(3.4, 1.6, -10.4), new THREE.Vector3(0.4, 1.6, -14.4), 0.04, 0.04, reinMat, 4));
  }

  configure(difficulty: DifficultyDef) {
    this.difficulty = difficulty;
    this.maxHp = difficulty.maxHp;
    this.hp = Math.min(this.hp, this.maxHp);
    this.hpFloor = computeHpFloor(this.maxHp, this.quartier);
  }

  setQuartier(quartier: number) {
    const q = Math.min(3, Math.max(0, Math.floor(quartier)));
    if (q === this.quartier) return;
    this.quartier = q;
    this.hpFloor = computeHpFloor(this.maxHp, q);
    if (!this.first && !this.dying) {
      this.ev.onQuartier(q);
      if (q >= 2) {
        this.nextRing = Math.min(this.nextRing, 2.2);
        this.ringQueue = 0;
      }
    }
  }

  reset() {
    this.hp = this.maxHp;
    this.quartier = 0;
    this.hpFloor = computeHpFloor(this.maxHp, 0);
    this.dist = 62;
    this.dying = false;
    this.dead = false;
    this.t = 0;
    this.deathT = 0;
    this.jx = this.jy = this.jvx = this.jvy = 0;
    this.nextGift = 7;
    this.nextRing = 5;
    this.ringQueue = 0;
    this.first = true;
    this.slowTimer = 0;
    this.warn = 0;
    this.flash = 0;
    this.group.visible = true;
    this.model.rotation.set(0, 0, 0);
    this.model.position.set(0, 0, 5);
  }

  get hpFrac() {
    return this.hp / this.maxHp;
  }

  /** Touché par un sort : -5 PV, flash lumineux, fuite ralentie. Un tir au plancher est absorbe. */
  hit(): boolean {
    if (this.dying) return false;
    const next = Math.max(this.hp - SPELL_DAMAGE, this.hpFloor);
    if (next >= this.hp) {
      this.ev.onBlocked(this.hitCenter);
      return false;
    }
    this.hp = next;
    this.flash = 1;
    this.slowTimer = 1.3;
    this.ev.onHit(this.hitCenter);
    if (this.hp <= 0) {
      this.dying = true;
      this.deathT = 0;
    }
    return true;
  }

  update(dt: number, c: SantaContext) {
    this.t += dt;
    const hpf = this.hpFrac;
    // --- distance relative au joueur (30 -> 80) : fuite, accélération quand on s'approche ---
    const boostDelta = Math.max(0, c.playerSpeed - BASE_SPEED);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    let dDes = 51 + 18 * Math.sin(this.t * 0.27 + 1);
    const panic = this.dist < 41 && !this.dying;
    if (panic) dDes += 17;
    if (this.slowTimer > 0) dDes -= 15;
    let dd = (dDes - this.dist) * 1.15 - boostDelta * 0.8;
    if (this.dying) dd = (34 - this.dist) * 0.8;
    this.dist = clamp(this.dist + dd * dt, 28, 84);

    // --- manœuvres d'esquive sinusoïdales (X et Y) ---
    const tempo = 1 + (panic ? 0.55 : 0) + (1 - hpf) * 0.35;
    this.ph += dt * tempo;
    const amp = 1 + (1 - hpf) * 0.45;
    const z = c.playerZ - this.dist;
    const cx = pathX(z) * 0.9;
    const cy = pathY(z);
    const p = this.ph;
    let x = cx + (6.8 * Math.sin(p * 0.95 + this.ph1) + 2.6 * Math.sin(p * 2.1 + this.ph2)) * amp;
    let y = cy + (4.2 * Math.sin(p * 1.15 + this.ph3) + 1.6 * Math.sin(p * 2.4 + this.ph1)) * amp;

    // esquive réactive face aux sorts qui arrivent
    this.jukeCd -= dt;
    if (c.threat && this.jukeCd <= 0 && !this.dying && c.combat && this.rng.chance(jukeChanceFor(this.quartier, this.difficulty))) {
      const sx = c.threat.x === 0 ? this.rng.sign() : -Math.sign(c.threat.x);
      const sy = c.threat.y === 0 ? this.rng.sign() : -Math.sign(c.threat.y);
      this.jvx += sx * this.rng.range(16, 24);
      this.jvy += sy * this.rng.range(7, 12);
      this.jukeCd = jukeCooldownFor(this.quartier, this.difficulty);
    }
    this.jvx += (-this.jx * 8 - this.jvx * 3.4) * dt;
    this.jvy += (-this.jy * 8 - this.jvy * 3.4) * dt;
    this.jx += this.jvx * dt;
    this.jy += this.jvy * dt;
    x += this.jx;
    y += this.jy;
    x = clamp(x, -FIELD.x - 2, FIELD.x + 2);
    y = clamp(y, 4.5, 25);

    if (this.dying) {
      this.deathT += dt;
      const dtt = this.deathT;
      y = Math.max(2.5, this.prevY - (2 + dtt * 9) * dt);
      x = this.prevX + Math.sin(dtt * 5) * 0.05;
    }
    if (this.first) {
      this.prevX = x;
      this.prevY = y;
      this.first = false;
    }
    this.vx = (x - this.prevX) / Math.max(dt, 1e-4);
    this.vy = (y - this.prevY) / Math.max(dt, 1e-4);
    this.prevX = x;
    this.prevY = y;
    this.position.set(x, y, z);
    this.hitCenter.set(x, y + 1.1, z + 2.8);

    // --- inclinaison, galop, flash ---
    if (!this.dying) {
      this.model.rotation.z = damp(this.model.rotation.z, clamp(-this.vx * 0.035, -0.5, 0.5), 7, dt);
      this.model.rotation.x = damp(this.model.rotation.x, clamp(this.vy * 0.012, -0.25, 0.25), 6, dt);
    } else {
      this.model.rotation.z += dt * (4 + this.deathT * 5);
      this.model.rotation.x += dt * 1.6;
      this.model.rotation.y += dt * 0.9;
      this.particles.burst(true, this.position.x, this.position.y + 1, this.position.z + 3, 2, { c0: 0x39ff14, c1: 0x0b5a1a, speed: 5, life: 1.2, size: 2.6, size1: 6, drag: 1 });
      this.particles.burst(false, this.position.x, this.position.y + 1, this.position.z + 3, 2, { c0: 0x35d03a, c1: 0x0a2a14, speed: 4, life: 1.8, size: 3, size1: 9, drag: 1.2, alpha: 0.6 });
      if (this.deathT > 3 && !this.dead) {
        this.dead = true;
        this.group.visible = false;
        this.ev.onDefeated(this.position);
      }
    }
    for (const d of this.deer) {
      d.phase += dt * (11 + (panic ? 4 : 0));
      d.legs.forEach((l, i) => (l.rotation.x = Math.sin(d.phase + (i < 2 ? 0 : Math.PI * 0.8) + (i % 2) * 0.6) * 0.75));
      d.g.position.y = d.baseY + Math.sin(d.phase * 0.5) * 0.18;
      d.g.rotation.x = Math.sin(d.phase * 0.5 + 1) * 0.05;
    }
    this.pompom.position.x = Math.sin(this.t * 6) * 0.08;
    this.noseHalo.scale.setScalar(1 + Math.sin(this.t * 8) * 0.2);
    this.noseLight.intensity = 150 + Math.sin(this.t * 7) * 30;

    this.flash = Math.max(0, this.flash - dt * 5);
    this.warn = Math.max(0, this.warn - dt);
    const f = this.flash;
    const w = this.warn > 0 ? 0.5 + 0.5 * Math.sin(this.t * 30) : 0;
    for (let i = 0; i < this.mats.length; i++) {
      const m = this.mats[i];
      const b = this.base[i];
      if (f > 0.01 || w > 0) {
        m.emissive.setRGB(f * 1 + w * 0.8 + b.e.r, f * 0.95 + w * 0.15 + b.e.g, f * 0.8 + b.e.b);
        m.emissiveIntensity = 1.4;
      } else {
        m.emissive.copy(b.e);
        m.emissiveIntensity = b.i;
      }
    }

    // --- traînée de poussière d'étoiles dorée ---
    const rear = this.tmp.set(x, y + 0.7, z + 11);
    for (let k = 0; k < 3; k++) {
      this.particles.emitAdd(
        rear.x + (Math.random() - 0.5) * 1.8, rear.y + (Math.random() - 0.5) * 0.8, rear.z + Math.random() * 1.5,
        (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 4 + Math.random() * 4,
        1.0 + Math.random() * 0.6, 0.55 + Math.random() * 0.5, 0.05, k === 0 ? 0xffffff : 0xffd700, 0xff8a1a, 0, 0.5, 0.9,
      );
    }
    this.sparkleT -= dt;
    if (this.sparkleT <= 0) {
      this.sparkleT = 0.07;
      this.particles.emitAdd(rear.x + (Math.random() - 0.5) * 3, rear.y + Math.random() * 1.5, rear.z + 1, 0, -1, 6, 1.6, 1.6, 0.1, 0xfff3b0, 0xffd700, 0, 0.3, 1);
    }

    // --- contre-attaques ---
    if (c.combat && !this.dying) {
      this.nextGift -= dt;
      if (this.nextGift < 0.5) this.warn = Math.max(this.warn, 0.12);
      if (this.nextGift <= 0) {
        this.ev.onThrowGift(this.tmp.set(x, y + 2, z + 9));
        this.nextGift = giftIntervalFor(this.quartier, this.difficulty) + Math.random() * 1.1;
      }
      const ring = ringPatternFor(this.quartier, this.difficulty);
      if (ring) {
        this.nextRing -= dt;
        if (this.nextRing <= 0 && this.ringQueue === 0) {
          this.ringTotal = ring.count;
          this.ringQueue = this.ringTotal;
          this.ringTimer = 0;
          this.nextRing = ring.period;
        }
      }
      if (this.ringQueue > 0) {
        this.ringTimer -= dt;
        if (this.ringTimer <= 0) {
          this.ev.onIceRing(this.tmp.set(x, y, z + 9), this.ringTotal - this.ringQueue, this.ringTotal);
          this.ringQueue--;
          this.ringTimer = 0.75;
        }
      }
    }
  }

  /** Point visé pour l'assistance de visée. */
  getAimPoint(out: THREE.Vector3) {
    return out.copy(this.hitCenter);
  }
}
