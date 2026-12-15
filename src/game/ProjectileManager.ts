import * as THREE from "three";
import { PALETTE, PLAYER_RADIUS } from "./constants";
import { glowMaterial, setGlow } from "./glow";
import type { ParticleSystem } from "./ParticleSystem";
import type { SantaTarget } from "./SantaTarget";
import { clamp } from "./utils";

export interface ProjectileEvents {
  onSpellHitSanta: (pos: THREE.Vector3) => void;
  onGiftShot: (pos: THREE.Vector3) => void;
  onGiftBlast: (pos: THREE.Vector3, damaged: boolean) => void;
  onIceRingHit: (pos: THREE.Vector3) => void;
  onGiftThrown: () => void;
  onIceRingSpawn: () => void;
}

export interface ProjectileContext {
  player: THREE.Vector3;
  playerSpeed: number;
  invuln: boolean;
  santa: SantaTarget;
  /** désactive les dégâts (menu / animation de victoire) */
  harmless: boolean;
}

const SPELL_SPEED = 150;
const SPELL_LIFE = 1.05;
const LOCK_ANGLE = 0.19;
const SOFT_ANGLE = 0.32;
const GIFT_BLAST_RADIUS = 8;
const GIFT_ARM_DIST = 17;
const RING_R = 9;
const RING_TUBE = 1.3;

interface Spell {
  active: boolean;
  mesh: THREE.Group;
  vel: THREE.Vector3;
  life: number;
  homing: number;
  pulse: number;
}

interface Gift {
  active: boolean;
  mesh: THREE.Group;
  vel: THREE.Vector3;
  mat: THREE.MeshStandardMaterial;
  halo: THREE.ShaderMaterial;
  ribbon: THREE.MeshStandardMaterial;
  armed: boolean;
  fuse: number;
  age: number;
  spin: THREE.Vector3;
}

interface IceRing {
  active: boolean;
  mesh: THREE.Group;
  bells: THREE.Group;
  age: number;
  prevRel: number;
  crossed: boolean;
  radius: number;
}

/** Sorts de la sorcière + cadeaux piégés + anneaux de glace de Noël. Tout est recyclé (pools). */
export class ProjectileManager {
  private spells: Spell[] = [];
  private gifts: Gift[] = [];
  private rings: IceRing[] = [];
  private root = new THREE.Group();
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  private time = 0;
  private giftColors = [0xc41d1d, 0x1fa85a, 0x2f6bff, 0xb026ff];

  constructor(
    scene: THREE.Scene,
    private particles: ParticleSystem,
    private ev: ProjectileEvents,
  ) {
    scene.add(this.root);
    const coreGeo = new THREE.SphereGeometry(0.5, 12, 10);
    const haloGeo = new THREE.SphereGeometry(1.25, 12, 10);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xb8ffa8 });
    const haloMat = glowMaterial(PALETTE.violet, 1.0, 1.4);
    const haloMat2 = glowMaterial(PALETTE.toxic, 0.8, 1.4);
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(coreGeo, coreMat));
      const h = new THREE.Mesh(haloGeo, haloMat);
      const h2 = new THREE.Mesh(haloGeo, haloMat2);
      h2.scale.set(0.7, 0.7, 2.2);
      g.add(h, h2);
      g.visible = false;
      this.root.add(g);
      this.spells.push({ active: false, mesh: g, vel: new THREE.Vector3(), life: 0, homing: 0, pulse: Math.random() * 6 });
    }

    const boxGeo = new THREE.BoxGeometry(2, 2, 2);
    const ribGeo1 = new THREE.BoxGeometry(2.1, 0.36, 2.1);
    const ribGeo2 = new THREE.BoxGeometry(0.36, 2.1, 2.1);
    const bowGeo = new THREE.TorusKnotGeometry(0.34, 0.1, 24, 6);
    const haloGeoG = new THREE.SphereGeometry(3.4, 14, 12);
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: this.giftColors[i % 4], emissive: this.giftColors[i % 4], emissiveIntensity: 0.6, roughness: 0.35, metalness: 0.2 });
      const ribbon = new THREE.MeshStandardMaterial({ color: PALETTE.gold, emissive: 0xffa800, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.8 });
      const halo = glowMaterial(0xff5030, 0.6, 1.5);
      g.add(new THREE.Mesh(boxGeo, mat), new THREE.Mesh(ribGeo1, ribbon), new THREE.Mesh(ribGeo2, ribbon));
      const bow = new THREE.Mesh(bowGeo, ribbon);
      bow.position.y = 1.15;
      g.add(bow, new THREE.Mesh(haloGeoG, halo));
      g.visible = false;
      this.root.add(g);
      this.gifts.push({ active: false, mesh: g, vel: new THREE.Vector3(), mat, halo, ribbon, armed: false, fuse: 0, age: 0, spin: new THREE.Vector3() });
    }

    const torusGeo = new THREE.TorusGeometry(RING_R, RING_TUBE, 14, 56);
    const glowGeo = new THREE.TorusGeometry(RING_R, RING_TUBE * 0.45, 8, 56);
    const iceMat = new THREE.MeshStandardMaterial({ color: 0x9ceaff, emissive: 0x2ab4f0, emissiveIntensity: 1.3, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.88 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xdcfbff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
    const auraGeo = new THREE.TorusGeometry(RING_R, RING_TUBE * 2.2, 8, 56);
    const auraMat = new THREE.MeshBasicMaterial({ color: 0x40c8ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const bellMat = new THREE.MeshStandardMaterial({ color: PALETTE.gold, emissive: 0xaa7a00, emissiveIntensity: 1, metalness: 0.9, roughness: 0.25 });
    const bellGeo = new THREE.ConeGeometry(0.75, 1.1, 10);
    const clapGeo = new THREE.SphereGeometry(0.22, 6, 5);
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(torusGeo, iceMat), new THREE.Mesh(glowGeo, glowMat), new THREE.Mesh(auraGeo, auraMat));
      const bells = new THREE.Group();
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const b = new THREE.Group();
        b.position.set(Math.cos(a) * RING_R, Math.sin(a) * RING_R, 0);
        b.rotation.z = a - Math.PI / 2;
        const cone = new THREE.Mesh(bellGeo, bellMat);
        cone.position.y = -1.9;
        cone.rotation.x = Math.PI;
        const clap = new THREE.Mesh(clapGeo, bellMat);
        clap.position.y = -2.65;
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.2, 4), bellMat);
        stem.position.y = -1.0;
        b.add(cone, clap, stem);
        bells.add(b);
      }
      g.add(bells);
      g.visible = false;
      this.root.add(g);
      this.rings.push({ active: false, mesh: g, bells, age: 0, prevRel: -100, crossed: false, radius: RING_R });
    }
  }

  reset() {
    this.spells.forEach((s) => {
      s.active = false;
      s.mesh.visible = false;
    });
    this.gifts.forEach((g) => {
      g.active = false;
      g.mesh.visible = false;
    });
    this.rings.forEach((r) => {
      r.active = false;
      r.mesh.visible = false;
    });
  }

  /** Angle entre l'axe de tir (-Z) et la direction du Père Noël. */
  lockAngle(muzzle: THREE.Vector3, santa: SantaTarget): number {
    const to = this.tmpA.copy(santa.hitCenter).sub(muzzle);
    const len = to.length();
    if (len < 1 || to.z > 0) return Math.PI;
    return Math.acos(clamp(-to.z / len, -1, 1));
  }

  isLocked(muzzle: THREE.Vector3, santa: SantaTarget) {
    return !santa.dying && !santa.dead && this.lockAngle(muzzle, santa) < LOCK_ANGLE;
  }

  /** Tire un orbe de magie. Aim-assist : la trajectoire courbe vers le traîneau si la visée est proche. */
  fire(muzzle: THREE.Vector3, playerSpeed: number, santa: SantaTarget): boolean {
    const s = this.spells.find((x) => !x.active);
    if (!s) return false;
    s.active = true;
    s.life = SPELL_LIFE;
    s.mesh.visible = true;
    s.mesh.position.copy(muzzle);
    s.vel.set(0, 0, -(SPELL_SPEED + playerSpeed));
    const ang = santa.dying || santa.dead ? Math.PI : this.lockAngle(muzzle, santa);
    s.homing = ang < LOCK_ANGLE ? 9 : ang < SOFT_ANGLE ? 3.2 : 0;
    this.particles.burst(true, muzzle.x, muzzle.y, muzzle.z, 8, { c0: 0xb8ffa8, c1: PALETTE.violet, speed: 6, life: 0.3, size: 0.6, size1: 0.05, drag: 3 });
    return true;
  }

  /** Santa largue un cadeau piégé visant la position actuelle du joueur. */
  spawnGift(pos: THREE.Vector3, player: THREE.Vector3, playerSpeed: number) {
    const g = this.gifts.find((x) => !x.active);
    if (!g) return;
    g.active = true;
    g.armed = false;
    g.fuse = 0;
    g.age = 0;
    g.mesh.visible = true;
    g.mesh.position.copy(pos);
    g.mesh.scale.setScalar(1);
    const dz = player.z - pos.z;
    const T = Math.max(0.5, dz / Math.max(20, playerSpeed - 10));
    g.vel.set(((player.x - pos.x) / T) * 0.82 + (Math.random() - 0.5) * 6, ((player.y - pos.y) / T) * 0.82, -10);
    g.spin.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
    this.ev.onGiftThrown();
    this.particles.burst(true, pos.x, pos.y, pos.z, 12, { c0: 0xffd700, c1: 0xff2a2a, speed: 8, life: 0.5, size: 0.8, size1: 0.1 });
  }

  /** Onde de choc de glace : anneau centré près du joueur (passer au centre ou sur les côtés). */
  spawnIceRing(pos: THREE.Vector3, player: THREE.Vector3, index: number, total: number) {
    const r = this.rings.find((x) => !x.active);
    if (!r) return;
    r.active = true;
    r.age = 0;
    r.crossed = false;
    r.prevRel = -100;
    r.mesh.visible = true;
    const ang = Math.random() * Math.PI * 2 + (index * Math.PI * 2) / Math.max(1, total);
    const off = RING_R * (0.88 + Math.random() * 0.2);
    r.mesh.position.set(clamp(player.x + Math.cos(ang) * off, -34, 34), clamp(player.y + Math.sin(ang) * off, -2, 34), pos.z);
    r.mesh.scale.setScalar(0.2);
    this.ev.onIceRingSpawn();
    this.particles.burst(true, r.mesh.position.x, r.mesh.position.y, r.mesh.position.z, 30, { c0: 0xdcfbff, c1: 0x40c8ff, speed: 14, life: 0.7, size: 1, size1: 0.1, drag: 2 });
  }

  /** Renvoie le décalage (x,y) du sort le plus menaçant (pour l'esquive de Noël). */
  findThreat(santa: SantaTarget): { x: number; y: number } | null {
    const sp = santa.position;
    let best: { x: number; y: number } | null = null;
    let bd = 1e9;
    for (const s of this.spells) {
      if (!s.active) continue;
      const dz = s.mesh.position.z - sp.z;
      if (dz < 3 || dz > 34) continue;
      const dx = s.mesh.position.x - sp.x;
      const dy = s.mesh.position.y - sp.y;
      const d = Math.hypot(dx, dy);
      if (d < 8 && d < bd) {
        bd = d;
        best = { x: dx, y: dy };
      }
    }
    return best;
  }

  update(dt: number, c: ProjectileContext) {
    this.time += dt;
    const p = c.player;

    // --- sorts ---
    for (const s of this.spells) {
      if (!s.active) continue;
      s.life -= dt;
      const pos = s.mesh.position;
      if (s.homing > 0 && !c.santa.dying && !c.santa.dead) {
        const target = this.tmpA.copy(c.santa.hitCenter);
        const rel = Math.max(1, pos.z - target.z);
        const tt = rel / SPELL_SPEED;
        target.x += c.santa.vx * tt * 0.7;
        target.y += c.santa.vy * tt * 0.7;
        const speed = s.vel.length();
        const desired = target.sub(pos).normalize();
        const dir = this.tmpB.copy(s.vel).normalize();
        dir.lerp(desired, Math.min(1, s.homing * dt)).normalize();
        s.vel.copy(dir).multiplyScalar(speed);
      }
      pos.addScaledVector(s.vel, dt);
      s.pulse += dt * 30;
      const sc = 1 + Math.sin(s.pulse) * 0.12;
      s.mesh.scale.setScalar(sc);
      s.mesh.lookAt(pos.x + s.vel.x, pos.y + s.vel.y, pos.z + s.vel.z);
      // traînée magique
      this.particles.emitAdd(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, -s.vel.z * 0.0 + 6, 0.35, 0.8, 0.05, 0x7dff5a, PALETTE.violet, 0, 1, 0.9);
      this.particles.emitAdd(pos.x, pos.y, pos.z + 1.2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 8, 0.25, 0.45, 0.02, 0xe0b0ff, 0x6a10b0, 0, 1, 0.8);

      let dead = s.life <= 0;
      if (!dead && !c.santa.dying && !c.santa.dead) {
        const d = pos.distanceTo(c.santa.hitCenter);
        if (d < c.santa.hitRadius + 0.5) {
          dead = true;
          c.santa.hit();
          this.ev.onSpellHitSanta(pos.clone());
        }
      }
      if (!dead) {
        for (const g of this.gifts) {
          if (!g.active) continue;
          if (pos.distanceTo(g.mesh.position) < 3.4) {
            dead = true;
            this.destroyGift(g, true);
            break;
          }
        }
      }
      if (dead) {
        s.active = false;
        s.mesh.visible = false;
      }
    }

    // --- cadeaux piégés ---
    for (const g of this.gifts) {
      if (!g.active) continue;
      g.age += dt;
      const gp = g.mesh.position;
      gp.addScaledVector(g.vel, dt);
      g.vel.y -= 1.2 * dt;
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
      const freq = g.armed ? 24 : 6;
      const blink = 0.5 + 0.5 * Math.sin(g.age * freq);
      setGlow(g.halo, blink > 0.5 ? 0xff3a2a : 0xffe070, 0.35 + blink * 0.9);
      g.mat.emissiveIntensity = 0.4 + blink * 1.8;
      g.ribbon.emissiveIntensity = 0.5 + blink * 1.2;
      g.mesh.scale.setScalar(g.armed ? 1 + (1 - blink) * 0.15 : 1);
      if (Math.random() < 0.5) this.particles.emitAdd(gp.x, gp.y, gp.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 2, 3, 0.5, 0.5, 0.05, 0xffd700, 0xff4a2a, 0, 0.5, 0.8);

      const dist = gp.distanceTo(p);
      if (!g.armed && !c.harmless && dist < GIFT_ARM_DIST && gp.z - p.z < 3) {
        g.armed = true;
        g.fuse = 0.3;
      }
      if (g.armed) {
        g.fuse -= dt;
        if (g.fuse <= 0) {
          const damaged = !c.harmless && !c.invuln && gp.distanceTo(p) < GIFT_BLAST_RADIUS + PLAYER_RADIUS * 0.5;
          this.ev.onGiftBlast(gp.clone(), damaged);
          this.explode(gp, 0xffd700, 0xff2a2a, 1.2);
          g.active = false;
          g.mesh.visible = false;
          continue;
        }
      }
      if (gp.z > p.z + 25 || g.age > 12) {
        g.active = false;
        g.mesh.visible = false;
      }
    }

    // --- anneaux de glace ---
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += dt;
      const m = r.mesh;
      m.position.z -= 12 * dt;
      m.scale.setScalar(Math.min(1, 0.2 + r.age * 2));
      m.rotation.z += dt * 0.6;
      r.bells.rotation.z = Math.sin(r.age * 3) * 0.1;
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        this.particles.emitAdd(m.position.x + Math.cos(a) * RING_R, m.position.y + Math.sin(a) * RING_R, m.position.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 2, 0.6, 0.6, 0.05, 0xe8fcff, 0x40c8ff, 0, 0.5, 0.8);
      }
      const rel = m.position.z - p.z;
      if (!r.crossed && r.prevRel < 0 && rel >= 0 && r.prevRel > -60) {
        r.crossed = true;
        const d = Math.hypot(p.x - m.position.x, p.y - m.position.y);
        if (!c.harmless && !c.invuln && Math.abs(d - RING_R) < RING_TUBE + PLAYER_RADIUS * 0.85) {
          this.ev.onIceRingHit(new THREE.Vector3(p.x, p.y, p.z));
          this.explode(p, 0xdcfbff, 0x40c8ff, 0.8);
        } else {
          // passage réussi : petit éclat
          this.particles.burst(true, m.position.x + (p.x - m.position.x) * 0.5, m.position.y + (p.y - m.position.y) * 0.5, p.z, 10, { c0: 0xe8fcff, c1: 0x40c8ff, speed: 6, life: 0.4, size: 0.5, size1: 0.05 });
        }
      }
      r.prevRel = rel;
      if (rel > 40 || r.age > 15) {
        r.active = false;
        m.visible = false;
      }
    }
  }

  private destroyGift(g: Gift, byPlayer: boolean) {
    g.active = false;
    g.mesh.visible = false;
    this.explode(g.mesh.position, 0xffd700, 0xff4a2a, 1);
    if (byPlayer) this.ev.onGiftShot(g.mesh.position.clone());
  }

  explode(pos: THREE.Vector3, c0: number, c1: number, scale: number) {
    this.particles.burst(true, pos.x, pos.y, pos.z, Math.floor(60 * scale), { c0, c1, speed: 24 * scale, life: 0.8, size: 1.6 * scale, size1: 0.1, drag: 2.2 });
    this.particles.burst(true, pos.x, pos.y, pos.z, 18, { c0: 0xffffff, c1, speed: 12 * scale, life: 0.4, size: 3 * scale, size1: 0.2, drag: 3 });
    this.particles.burst(false, pos.x, pos.y, pos.z, 14, { c0: 0x606a8a, c1: 0x151a30, speed: 6 * scale, life: 1.4, size: 2 * scale, size1: 7 * scale, drag: 1.4, alpha: 0.55 });
  }
}
