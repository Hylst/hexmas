import * as THREE from "three";
import { FIELD, MAX_HEARTS, MAX_MANA, PALETTE, PLAYER_RADIUS } from "./constants";
import { glowMaterial } from "./glow";
import { clamp, damp, lerp, makeLimb } from "./utils";

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  /** position normalisée du curseur (-1..1) */
  mx: number;
  my: number;
  mouseActive: boolean;
}

const MAX_VX = 34;
const MAX_VY = 28;

/** La sorcière sur son balai : modèle 3D procédural + dynamique de vol (ressort amorti). */
export class PlayerWitch {
  readonly root = new THREE.Group();
  readonly rig = new THREE.Group();
  readonly position = this.root.position;
  vel = new THREE.Vector2();
  targetX = 0;
  targetY = 14;
  hearts = MAX_HEARTS;
  mana = MAX_MANA;
  invuln = 0;
  roll = 0;

  private strands: THREE.Group[] = [];
  private capeGeo!: THREE.PlaneGeometry;
  private capeBase!: Float32Array;
  private legs: THREE.Group[] = [];
  private hair: THREE.Mesh[] = [];
  private tail!: THREE.Mesh;
  private muzzle!: THREE.Mesh;
  private muzzleHalo!: THREE.Mesh;
  private light: THREE.PointLight;
  private bodyMats: THREE.MeshStandardMaterial[] = [];
  private bodyBase: { e: THREE.Color; i: number }[] = [];
  private flashed = false;
  private muzzleKick = 0;
  private hurtFlash = 0;
  private t = 0;
  private tipLocal = new THREE.Vector3(0, 0, 4.15);
  private muzzleLocal = new THREE.Vector3(0, 0.12, -2.4);
  private tmp = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.root.add(this.rig);
    this.rig.scale.setScalar(0.85);
    this.rig.rotation.order = "YXZ";
    this.buildModel();
    this.light = new THREE.PointLight(PALETTE.toxic, 42, 30, 2);
    this.light.position.set(0, -1.3, -1.8);
    this.rig.add(this.light);
    scene.add(this.root);
  }

  private mat(color: number, emissive = 0x000000, rough = 0.7, ei = 1) {
    const m = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: ei, roughness: rough, metalness: 0.05 });
    this.bodyMats.push(m);
    this.bodyBase.push({ e: m.emissive.clone(), i: ei });
    return m;
  }

  private buildModel() {
    const rig = this.rig;
    const wood = this.mat(0x6b4423, 0x1a0d04, 0.6);
    const straw = this.mat(0xc99a3c, 0x3a2200, 0.9);
    const rope = this.mat(0x2e2016, 0x000000, 0.9);
    const robe = this.mat(0x1d1236, 0x120a26, 0.7);
    const purple = this.mat(0x3b1d6e, 0x1a0a3a, 0.6);
    const skin = this.mat(0x9bd69a, 0x112a12, 0.7);
    const black = this.mat(0x14111d, 0x05030a, 0.5);
    const hatMat = this.mat(0x1d1733, 0x0e0a22, 0.55);
    const gold = this.mat(0xffd700, 0x553d00, 0.3);

    // --- balai ---
    const handleGeo = new THREE.CylinderGeometry(0.075, 0.09, 4.3, 8);
    handleGeo.rotateX(Math.PI / 2);
    rig.add(new THREE.Mesh(handleGeo, wood));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), wood);
    tip.position.z = -2.15;
    rig.add(tip);
    const bind = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 10), rope);
    bind.rotation.x = Math.PI / 2;
    bind.position.z = 2.25;
    rig.add(bind);
    const strandGeo = new THREE.CylinderGeometry(0.04, 0.085, 1.55, 5);
    strandGeo.rotateX(Math.PI / 2);
    strandGeo.translate(0, 0, 0.78);
    const N = 18;
    for (let i = 0; i < N; i++) {
      const phi = (i / N) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.position.set(Math.cos(phi) * 0.1, Math.sin(phi) * 0.1, 2.4);
      const s = new THREE.Mesh(strandGeo, straw);
      pivot.add(s);
      pivot.userData = { phi, splay: 0.06 + (i % 3) * 0.025 };
      pivot.rotation.set(Math.sin(phi) * 0.12, Math.cos(phi) * 0.12, 0);
      rig.add(pivot);
      this.strands.push(pivot);
    }

    // --- orbe de magie au bout du balai (point de tir) ---
    this.muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: PALETTE.toxic }));
    this.muzzle.position.copy(this.muzzleLocal);
    this.muzzleHalo = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), glowMaterial(PALETTE.toxic, 0.9, 1.6));
    this.muzzle.add(this.muzzleHalo);
    rig.add(this.muzzle);

    // --- sorcière ---
    const witch = new THREE.Group();
    witch.position.set(0, 0.1, 0.35);
    rig.add(witch);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.85, 1.0, 14), robe);
    skirt.position.set(0, 0.55, 0.05);
    skirt.scale.set(1, 1, 1.15);
    witch.add(skirt);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.85, 10), purple);
    torso.position.set(0, 1.3, 0);
    torso.rotation.x = -0.12;
    witch.add(torso);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 6, 14), gold);
    belt.rotation.x = Math.PI / 2;
    belt.position.set(0, 1.03, 0);
    witch.add(belt);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 14, 12), skin);
    head.position.set(0, 1.95, -0.08);
    witch.add(head);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 6), skin);
    nose.position.set(0, 1.9, -0.4);
    nose.rotation.x = -Math.PI / 2 - 0.3;
    witch.add(nose);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), black);
    bun.position.set(0, 1.95, 0.25);
    witch.add(bun);
    for (let i = 0; i < 3; i++) {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.015, 0.9, 5), black);
      h.geometry.translate(0, -0.45, 0);
      h.position.set((i - 1) * 0.16, 2.0, 0.28);
      h.rotation.x = Math.PI / 2 + 0.3;
      witch.add(h);
      this.hair.push(h);
    }
    // chapeau
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.07, 22), hatMat);
    brim.position.set(0, 2.2, -0.05);
    brim.rotation.x = -0.08;
    witch.add(brim);
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.25, 16), hatMat);
    hat.position.set(0, 2.85, 0.0);
    hat.rotation.x = 0.1;
    witch.add(hat);
    const hatTip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 10), hatMat);
    hatTip.position.set(0, 3.6, 0.22);
    hatTip.rotation.x = 0.7;
    witch.add(hatTip);
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.5, 0.075, 8, 20),
      new THREE.MeshStandardMaterial({ color: PALETTE.violet, emissive: PALETTE.violet, emissiveIntensity: 1.2 }),
    );
    band.rotation.x = Math.PI / 2 + 0.1;
    band.position.set(0, 2.32, 0);
    witch.add(band);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.06), gold);
    buckle.position.set(0, 2.32, -0.52);
    witch.add(buckle);
    // bras
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(s * 0.36, 1.55, 0);
      const b = new THREE.Vector3(s * 0.2, 0.55, -1.0);
      witch.add(makeLimb(a, b, 0.11, 0.09, purple, 6));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), skin);
      hand.position.copy(b);
      witch.add(hand);
    }
    // jambes
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.25, 0.55, 0.1);
      const l = makeLimb(new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.12, -0.75, -0.25), 0.13, 0.1, robe, 6);
      leg.add(l);
      const boot = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 6), black);
      boot.position.set(s * 0.12, -0.85, -0.42);
      boot.rotation.x = -Math.PI / 2 + 0.3;
      leg.add(boot);
      witch.add(leg);
      this.legs.push(leg);
    }
    // cape ondulante
    this.capeGeo = new THREE.PlaneGeometry(1.25, 2.1, 8, 12);
    this.capeGeo.translate(0, -1.15, 0);
    this.capeBase = new Float32Array(this.capeGeo.attributes.position.array as Float32Array);
    const cape = new THREE.Mesh(
      this.capeGeo,
      new THREE.MeshStandardMaterial({ color: 0x2c1052, emissive: 0x13062c, emissiveIntensity: 0.8, roughness: 0.65, side: THREE.DoubleSide }),
    );
    cape.position.set(0, 1.78, 0.3);
    witch.add(cape);
    this.bodyMats.push(cape.material as THREE.MeshStandardMaterial);
    this.bodyBase.push({ e: (cape.material as THREE.MeshStandardMaterial).emissive.clone(), i: 0.8 });

    // chat noir (yeux verts luisants)
    const cat = new THREE.Group();
    cat.position.set(0, 0.38, 1.7);
    const cb = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), black);
    cb.scale.set(0.9, 0.9, 1.3);
    const ch = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), black);
    ch.position.set(0, 0.28, 0.2);
    cat.add(cb, ch);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 4), black);
      ear.position.set(s * 0.12, 0.5, 0.18);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 5), new THREE.MeshBasicMaterial({ color: PALETTE.toxic }));
      eye.position.set(s * 0.08, 0.3, 0.38);
      cat.add(ear, eye);
    }
    this.tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.7, 5), black);
    this.tail.geometry.translate(0, 0.35, 0);
    this.tail.position.set(0, 0.0, -0.3);
    this.tail.rotation.x = -0.6;
    cat.add(this.tail);
    rig.add(cat);
  }

  reset() {
    this.root.position.set(0, 14, 0);
    this.vel.set(0, 0);
    this.targetX = 0;
    this.targetY = 14;
    this.hearts = MAX_HEARTS;
    this.mana = MAX_MANA;
    this.invuln = 0;
    this.roll = 0;
    this.root.visible = true;
  }

  /** Muzzle en coordonnées monde. */
  getMuzzleWorld(out: THREE.Vector3) {
    return this.rig.localToWorld(out.copy(this.muzzleLocal));
  }
  getTipWorld(out: THREE.Vector3) {
    return this.rig.localToWorld(out.copy(this.tipLocal));
  }

  kickMuzzle() {
    this.muzzleKick = 1;
  }

  takeHit() {
    this.hurtFlash = 1;
  }

  heal() {
    this.hearts = Math.min(MAX_HEARTS, this.hearts + 1);
  }

  /** Mise à jour du vol : contrôles clavier OU souris avec inertie. */
  update(dt: number, input: InputState, boosting: boolean, speedRatio: number, autopilot?: { x: number; y: number }) {
    this.t += dt;
    const keyDx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const keyDy = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    if (autopilot) {
      this.targetX = autopilot.x;
      this.targetY = autopilot.y;
    } else if (keyDx || keyDy) {
      this.targetX += keyDx * 40 * dt;
      this.targetY += keyDy * 32 * dt;
      // la cible ne s'éloigne pas trop de la sorcière : évite l'effet "élastique"
      this.targetX = clamp(this.targetX, this.position.x - 12, this.position.x + 12);
      this.targetY = clamp(this.targetY, this.position.y - 10, this.position.y + 10);
    } else if (input.mouseActive) {
      this.targetX = input.mx * FIELD.x;
      this.targetY = lerp(FIELD.yMin, FIELD.yMax, clamp((1 - input.my) / 2, 0, 1));
    }
    this.targetX = clamp(this.targetX, -FIELD.x, FIELD.x);
    this.targetY = clamp(this.targetY, FIELD.yMin, FIELD.yMax);

    // ressort amorti (inertie)
    const k = 46, c = 9.5;
    this.vel.x += ((this.targetX - this.position.x) * k - this.vel.x * c) * dt;
    this.vel.y += ((this.targetY - this.position.y) * k - this.vel.y * c) * dt;
    this.vel.x = clamp(this.vel.x, -MAX_VX, MAX_VX);
    this.vel.y = clamp(this.vel.y, -MAX_VY, MAX_VY);
    this.position.x += this.vel.x * dt;
    this.position.y += this.vel.y * dt;
    if (this.position.x > FIELD.x || this.position.x < -FIELD.x) {
      this.position.x = clamp(this.position.x, -FIELD.x, FIELD.x);
      this.vel.x *= -0.2;
    }
    if (this.position.y > FIELD.yMax || this.position.y < FIELD.yMin) {
      this.position.y = clamp(this.position.y, FIELD.yMin, FIELD.yMax);
      this.vel.y *= -0.2;
    }

    // cinématique du balai : roll (axe Z, jusqu'à 35°), pitch (axe X), léger lacet
    const vxn = clamp(this.vel.x / MAX_VX, -1, 1);
    const vyn = clamp(this.vel.y / MAX_VY, -1, 1);
    const rollT = -vxn * THREE.MathUtils.degToRad(35);
    const pitchT = vyn * 0.4;
    this.roll = damp(this.roll, rollT, 9, dt);
    this.rig.rotation.z = this.roll + Math.sin(this.t * 1.7) * 0.025;
    this.rig.rotation.x = damp(this.rig.rotation.x, pitchT, 9, dt);
    this.rig.rotation.y = damp(this.rig.rotation.y, -vxn * 0.22, 7, dt);
    this.rig.position.y = Math.sin(this.t * 2.3) * 0.12;

    // invulnérabilité : clignotement
    if (this.invuln > 0) {
      this.invuln -= dt;
      this.rig.visible = Math.floor(this.t * 18) % 2 === 0 || this.invuln <= 0;
    } else this.rig.visible = true;

    this.animate(dt, boosting, speedRatio);
  }

  private animate(dt: number, boosting: boolean, speedRatio: number) {
    const t = this.t;
    // brins du balai
    const fan = boosting ? 1.6 : 1;
    for (let i = 0; i < this.strands.length; i++) {
      const p = this.strands[i];
      const { phi, splay } = p.userData as { phi: number; splay: number };
      const w = Math.sin(t * 8 + i * 1.3) * 0.045 * speedRatio;
      p.rotation.x = Math.sin(phi) * splay * fan + w + this.vel.y * 0.002;
      p.rotation.y = Math.cos(phi) * splay * fan + Math.cos(t * 7 + i) * 0.04 * speedRatio - this.vel.x * 0.002;
    }
    // cape : onde sinusoïdale, traîne vers l'arrière selon la vitesse
    const pos = this.capeGeo.attributes.position;
    const sweep = 0.22 + speedRatio * 0.2 + (boosting ? 0.18 : 0);
    for (let i = 0; i < pos.count; i++) {
      const bx = this.capeBase[i * 3];
      const by = this.capeBase[i * 3 + 1];
      const d = clamp(-by / 2.1, 0, 1);
      const wave = Math.sin(t * 9 - d * 5 + bx * 2) * 0.1 * d * (0.6 + speedRatio * 0.7);
      pos.setZ(i, d * d * sweep * 1.6 + wave + 0.02);
      pos.setX(i, bx * (1 + d * 0.1) - this.vel.x * 0.012 * d * d);
      pos.setY(i, by * (1 - d * 0.08));
    }
    pos.needsUpdate = true;
    this.capeGeo.computeVertexNormals();
    // jambes, cheveux, queue du chat
    this.legs.forEach((l, i) => {
      l.rotation.x = Math.sin(t * 3 + i * Math.PI) * 0.12 + this.vel.y * 0.004;
      l.rotation.z = (i ? -1 : 1) * 0.06 + Math.sin(t * 4 + i) * 0.04;
    });
    this.hair.forEach((h, i) => {
      h.rotation.x = Math.PI / 2 + 0.3 + Math.sin(t * 10 + i * 2) * 0.12 * speedRatio;
      h.rotation.z = Math.sin(t * 8 + i) * 0.1 * speedRatio;
    });
    this.tail.rotation.z = Math.sin(t * 4) * 0.5;
    // muzzle + flash de dégâts
    this.muzzleKick = Math.max(0, this.muzzleKick - dt * 6);
    const s = 1 + this.muzzleKick * 1.8 + Math.sin(t * 14) * 0.08;
    this.muzzle.scale.setScalar(s);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3);
    for (let i = 0; i < this.bodyMats.length; i++) {
      const m = this.bodyMats[i];
      const base = this.bodyBase[i];
      if (this.hurtFlash > 0) {
        m.emissive.setRGB(this.hurtFlash, 0.1 * this.hurtFlash, 0.05 * this.hurtFlash);
        m.emissiveIntensity = 1.5;
        this.flashed = true;
      } else if (this.flashed) {
        m.emissive.copy(base.e);
        m.emissiveIntensity = base.i;
      }
    }
    if (this.hurtFlash <= 0) this.flashed = false;
    this.light.intensity = 42 + Math.sin(t * 11) * 5 + this.muzzleKick * 80 + (boosting ? 26 : 0);
  }

  get hitRadius() {
    return PLAYER_RADIUS;
  }

  getCenter(out: THREE.Vector3) {
    return out.set(this.position.x, this.position.y + 0.4, this.position.z);
  }

  get speedVec() {
    return this.tmp.set(this.vel.x, this.vel.y, 0);
  }
}
