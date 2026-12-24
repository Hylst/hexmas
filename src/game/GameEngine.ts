import * as THREE from "three";
import { AudioSynthesizer } from "./AudioSynthesizer";
import { BiomeGenerator } from "./BiomeGenerator";
import {
  BASE_SPEED, BIOMES, BOOST_FACTOR, DIFFICULTIES, FIELD, FIRE_COOLDOWN, FOV_BASE, FOV_BOOST, MAX_HEARTS, MAX_MANA, PLAYER_RADIUS, TRACK_LENGTH,
  biomeIndexAt, pathX, pathY, type DifficultyId,
} from "./constants";
import { ParticleSystem } from "./ParticleSystem";
import { InputState, PlayerWitch } from "./PlayerWitch";
import { ProjectileManager } from "./ProjectileManager";
import { SantaTarget } from "./SantaTarget";
import { SkyEnvironment } from "./SkyEnvironment";
import { readSave, recordScore, writeSave, type SaveState } from "./save";
import { EndStats, TouchAction, UIManager } from "./UIManager";
import { clamp, damp } from "./utils";

type State = "menu" | "playing" | "ending" | "crashing" | "paused" | "victory" | "defeat";

/** Orchestrateur : boucle de jeu, entrées, caméra, états et liaison entre tous les modules. */
export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private audio = new AudioSynthesizer();
  private particles: ParticleSystem;
  private sky: SkyEnvironment;
  private biomes: BiomeGenerator;
  private player: PlayerWitch;
  private santa: SantaTarget;
  private projectiles: ProjectileManager;

  private state: State = "menu";
  private prevState: State = "menu";
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private disposed = false;
  private seed = 1;
  private save: SaveState = readSave();
  private difficulty: DifficultyId = this.save.difficulte;
  private quartier = 0;
  private blockedToastQuartier = -1;

  private input: InputState = { left: false, right: false, up: false, down: false, mx: 0, my: 0, mouseActive: false };
  private emptyInput: InputState = { left: false, right: false, up: false, down: false, mx: 0, my: 0, mouseActive: false };
  private touch = { left: false, right: false, up: false, down: false, fire: false, boost: false };
  private fireHeld = false;
  private keyFire = false;
  private boostHeld = false;
  private keyBoost = false;
  private boostLock = false;
  private wasBoosting = false;
  private boosting = false;
  private miniBoost = 0;
  private fireCd = 0;
  private speed = BASE_SPEED * 0.85;
  private shake = 0;
  private fov = FOV_BASE;
  private crashT = 0;

  // statistiques de la partie
  private score = 0;
  private shots = 0;
  private hits = 0;
  private rings = 0;
  private potions = 0;
  private combo = 0;
  private comboT = 0;
  private playTime = 0;
  private lastBiome = 0;
  private lastLocked = false;
  private lastLockSfx = 0;

  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private resizeObs: ResizeObserver;

  constructor(
    private container: HTMLElement,
    private ui: UIManager,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.domElement.style.display = "block";
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(FOV_BASE, 1, 0.3, 1600);
    this.sky = new SkyEnvironment(this.scene, this.renderer);
    this.particles = new ParticleSystem();
    this.scene.add(this.particles.group);
    this.player = new PlayerWitch(this.scene);

    this.santa = new SantaTarget(this.scene, this.particles, {
      onThrowGift: (pos) => {
        this.projectiles.spawnGift(pos, this.player.position, this.speed);
        this.audio.playThrow();
      },
      onIceRing: (pos, i, n) => this.projectiles.spawnIceRing(pos, this.player.position, i, n),
      onHit: (pos) => {
        this.particles.burst(true, pos.x, pos.y, pos.z + 4, 30, { c0: 0xffffff, c1: 0xffd700, speed: 16, life: 0.6, size: 1.4, size1: 0.1, drag: 2 });
        this.particles.burst(true, pos.x, pos.y, pos.z + 4, 16, { c0: 0xff5a3a, c1: 0xff2a2a, speed: 10, life: 0.5, size: 1.8, size1: 0.1, drag: 2 });
      },
      onBlocked: (pos) => {
        this.particles.burst(true, pos.x, pos.y, pos.z + 4, 12, { c0: 0xffffff, c1: 0x9be7ff, speed: 8, life: 0.4, size: 1.2, size1: 0.1, drag: 2 });
        this.audio.playClick();
        if (this.state === "playing" && this.quartier < 3 && this.blockedToastQuartier !== this.quartier) {
          this.blockedToastQuartier = this.quartier;
          const next = ["la forêt", "la montagne", "le lac"][this.quartier];
          this.ui.toast(`Le traîneau file vers ${next} !`, "alert");
        }
      },
      onDefeated: (pos) => {
        this.particles.burst(true, pos.x, pos.y, pos.z + 3, 120, { c0: 0x9dff7a, c1: 0x0b7a22, speed: 34, life: 1.4, size: 2.6, size1: 0.2, drag: 1.6 });
        this.particles.burst(true, pos.x, pos.y, pos.z + 3, 60, { c0: 0xffd700, c1: 0xff2a2a, speed: 26, life: 1.2, size: 2, size1: 0.1, drag: 1.8 });
        this.particles.burst(false, pos.x, pos.y, pos.z + 3, 40, { c0: 0x3ad03a, c1: 0x0a2a14, speed: 14, life: 2.5, size: 5, size1: 16, drag: 1.2, alpha: 0.7 });
        this.shake = 1.6;
        this.audio.playExplosion();
        this.victory();
      },
      onQuartier: (quartier) => {
        if (this.state !== "playing") return;
        if (quartier === 2) {
          this.ui.toast("⚠ ONDES DE GLACE !", "alert");
          this.audio.playWarning();
        } else if (quartier === 3) {
          this.ui.toast("⚠ TEMPÊTE DE CLOCHETTES !", "alert");
          this.audio.playWarning();
        }
      },
    });

    this.projectiles = new ProjectileManager(this.scene, this.particles, {
      onSpellHitSanta: (pos) => {
        this.hits++;
        this.combo = Math.min(5, this.combo + 1);
        this.comboT = 3;
        this.score += 100 * this.combo;
        this.audio.playImpact();
        this.shake = Math.max(this.shake, 0.55);
        void pos;
      },
      onGiftShot: () => {
        this.score += 50;
        this.audio.playExplosion();
        this.ui.toast("+50 CADEAU DÉSAMORCÉ", "good");
      },
      onGiftBlast: (pos, damaged) => {
        this.audio.playExplosion();
        const d = pos.distanceTo(this.player.position);
        this.shake = Math.max(this.shake, clamp(1 - d / 40, 0, 1) * 0.9);
        if (damaged) this.damage();
      },
      onIceRingHit: () => this.damage(),
      onGiftThrown: () => {},
      onIceRingSpawn: () => this.audio.playIceRing(),
    });

    this.biomes = new BiomeGenerator(
      this.scene,
      this.particles,
      {
        onCollectRing: () => {
          this.player.mana = Math.min(MAX_MANA, this.player.mana + 30);
          this.miniBoost = 1.5;
          this.rings++;
          this.score += 250;
          this.boostLock = false;
          this.audio.playChime();
          this.ui.toast("+30 MANA · MINI-BOOST", "boost");
        },
        onCollectPotion: () => {
          if (this.player.hearts < MAX_HEARTS) {
            this.player.heal();
            this.ui.flashHeal();
            this.ui.toast("POTION VERTE · +1 ♥", "good");
          } else {
            this.score += 150;
            this.ui.toast("+150 POTION", "good");
          }
          this.potions++;
          this.audio.playPotion();
        },
        onGeyserWarn: () => {
          if (this.state === "playing") this.audio.playWarning();
        },
        onImpact: (pos, size) => {
          const d = pos.distanceTo(this.player.position);
          this.shake = Math.max(this.shake, clamp(1 - d / 60, 0, 1) * 0.18 * size);
        },
      },
      this.sky.iceEnv,
    );

    this.bindInput();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();

    this.ui.handlers = {
      start: () => this.startGame(),
      restart: () => this.startGame(),
      resume: () => this.resume(),
      pause: () => this.pause(),
      menu: () => this.toMenu(),
      mute: () => {
        this.audio.setMuted(!this.audio.muted);
        this.ui.setMuted(this.audio.muted);
      },
      difficulty: (id) => this.setDifficulty(id),
      touch: (action, pressed) => this.setTouch(action, pressed),
    };

    this.resetWorld(1);
    this.ui.setMenuMeta(this.difficulty, this.save.records[this.difficulty]);
    if (new URLSearchParams(window.location.search).has("debug")) (window as unknown as { __hexmas: GameEngine }).__hexmas = this;
    this.raf = requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ entrées
  private bindInput() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.container.addEventListener("contextmenu", this.onContext);
  }

  private onContext = (e: Event) => e.preventDefault();

  private setKey(code: string, down: boolean) {
    const i = this.input;
    switch (code) {
      case "ArrowLeft": case "KeyA": case "KeyQ": i.left = down; break;
      case "ArrowRight": case "KeyD": i.right = down; break;
      case "ArrowUp": case "KeyW": case "KeyZ": i.up = down; break;
      case "ArrowDown": case "KeyS": i.down = down; break;
      case "Space": this.keyBoost = down; break;
      case "Enter": case "NumpadEnter": this.keyFire = down; break;
      default: return false;
    }
    if (down && code !== "Space" && code !== "Enter" && code !== "NumpadEnter") i.mouseActive = false;
    return true;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "KeyP" || e.code === "Escape") {
      if (!e.repeat) {
        if (this.state === "playing") this.pause();
        else if (this.state === "paused") this.resume();
      }
      return;
    }
    if (e.code === "KeyM" && !e.repeat) {
      this.ui.handlers.mute();
      return;
    }
    const playing = this.state === "playing" || this.state === "ending";
    if (!playing) return;
    if (this.setKey(e.code, true)) e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.setKey(e.code, false);
  };

  private setTouch(action: TouchAction, pressed: boolean) {
    if (this.state !== "playing" && this.state !== "ending") {
      this.touch[action] = false;
      return;
    }
    this.touch[action] = pressed;
    if (pressed) this.input.mouseActive = false;
  }

  private onPointerMove = (e: PointerEvent) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.(".hx-touch-controls, button")) return;
    const r = this.container.getBoundingClientRect();
    this.input.mx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    this.input.my = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    this.input.mouseActive = true;
  };

  private onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement)?.closest?.("button, .hx-touch-controls")) return;
    this.onPointerMove(e);
    if (e.button === 0) this.fireHeld = true;
    if (e.button === 2) this.boostHeld = true;
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 0) this.fireHeld = false;
    if (e.button === 2) this.boostHeld = false;
  };

  private releaseInputs() {
    const i = this.input;
    i.left = i.right = i.up = i.down = false;
    this.fireHeld = this.keyFire = this.boostHeld = this.keyBoost = false;
    this.touch = { left: false, right: false, up: false, down: false, fire: false, boost: false };
  }

  private onBlur = () => {
    this.releaseInputs();
    if (this.state === "playing") this.pause();
  };

  private onVisibility = () => {
    if (document.hidden && this.state === "playing") this.pause();
  };

  private resize = () => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  // ------------------------------------------------------------ cycle de partie
  private resetWorld(seed: number) {
    this.seed = seed;
    this.biomes.reset(seed);
    this.player.reset();
    this.santa.configure(DIFFICULTIES[this.difficulty]);
    this.santa.reset();
    this.projectiles.reset();
    this.particles.clear();
    this.speed = BASE_SPEED * 0.85;
    this.shake = 0;
    this.miniBoost = 0;
    this.boostLock = false;
    this.fireCd = 0;
    this.crashT = 0;
    this.quartier = 0;
    this.blockedToastQuartier = -1;
    this.score = this.shots = this.hits = this.rings = this.potions = this.combo = 0;
    this.comboT = 0;
    this.playTime = 0;
    this.lastBiome = 0;
    this.releaseInputs();
    this.input.mouseActive = false;
    // pré-génère le monde et place santa / caméra
    for (let i = 0; i < 5; i++) this.biomes.update(0.016, this.player.position, this.speed);
    this.sky.update(this.time, this.camera, this.player.position.z);
    this.santa.update(0.016, { playerX: 0, playerY: 14, playerZ: 0, playerSpeed: this.speed, boosting: false, threat: null, combat: false });
    this.updateCamera(0, true);
  }

  private setDifficulty(id: DifficultyId) {
    if (this.state !== "menu" || id === this.difficulty) return;
    this.difficulty = id;
    this.save = writeSave({ ...this.save, difficulte: id });
    this.resetWorld(1);
    this.ui.setMenuMeta(id, this.save.records[id]);
  }

  startGame() {
    this.audio.init();
    this.audio.playClick();
    this.resetWorld((Math.random() * 1e6) | 0);
    this.state = "playing";
    const maxHp = DIFFICULTIES[this.difficulty].maxHp;
    this.ui.updateHud({
      santaHp: maxHp,
      santaMaxHp: maxHp,
      hearts: MAX_HEARTS,
      mana: MAX_MANA,
      score: 0,
      combo: 0,
      progress: 0,
      biome: 0,
      quartier: 0,
      quartierLocked: false,
      difficulty: this.difficulty,
      best: this.save.records[this.difficulty],
      time: 0,
      locked: false,
      muted: this.audio.muted,
    });
    this.ui.setScreen("playing");
    this.ui.flashFade();
    this.ui.toast(BIOMES[0].name, "biome");
  }

  toMenu() {
    this.audio.setPaused(false);
    this.resetWorld(1);
    this.state = "menu";
    this.ui.setScreen("menu");
    this.ui.flashFade();
  }

  pause() {
    if (this.state !== "playing") return;
    this.prevState = this.state;
    this.state = "paused";
    this.releaseInputs();
    this.audio.setPaused(true);
    this.ui.setScreen("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = this.prevState;
    this.last = performance.now();
    this.audio.setPaused(false);
    this.ui.setScreen("playing");
  }

  private damage() {
    if (this.state !== "playing" || this.player.invuln > 0) return;
    const p = this.player;
    p.hearts--;
    p.invuln = 1.7;
    p.takeHit();
    this.combo = 0;
    this.shake = Math.max(this.shake, 1.3);
    this.speed *= 0.62;
    this.audio.playDamage();
    this.particles.burst(true, p.position.x, p.position.y + 0.5, p.position.z, 40, { c0: 0xff5a3a, c1: 0xb026ff, speed: 18, life: 0.6, size: 1.4, size1: 0.1, drag: 2 });
    this.particles.burst(false, p.position.x, p.position.y + 0.5, p.position.z, 10, { c0: 0x707a9a, c1: 0x151a30, speed: 7, life: 1, size: 1.6, size1: 5, alpha: 0.6 });
    this.ui.flashHurt();
    if (p.hearts <= 0) {
      this.state = "crashing";
      this.crashT = 0;
      this.releaseInputs();
    }
  }

  private makeStats(win: boolean, reason?: "escaped" | "crash"): EndStats {
    const accuracy = this.shots > 0 ? Math.round((this.hits / this.shots) * 100) : 0;
    let score = this.score;
    if (win) score += this.player.hearts * 500 + Math.max(0, Math.round(180 - this.playTime)) * 10;
    const result = recordScore(this.difficulty, score);
    this.save = result.state;
    return { time: this.playTime, accuracy, score, hits: this.hits, shots: this.shots, rings: this.rings, potions: this.potions, hearts: this.player.hearts, best: result.best, newBest: result.newBest, reason };
  }

  private victory() {
    if (this.state === "victory") return;
    this.state = "victory";
    this.releaseInputs();
    this.audio.playVictory();
    this.ui.setScreen("victory", this.makeStats(true));
  }

  private defeat(reason: "escaped" | "crash") {
    if (this.state === "defeat" || this.state === "victory") return;
    this.state = "defeat";
    this.releaseInputs();
    this.audio.playDefeat();
    this.ui.setScreen("defeat", this.makeStats(false, reason));
  }

  // ------------------------------------------------------------ boucle
  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.state !== "paused") this.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private step(dt: number) {
    this.time += dt;
    const st = this.state;
    const control = st === "playing" || st === "ending";
    const p = this.player;

    // --- boost magique (consomme du mana) ---
    const touchActive = this.touch.left || this.touch.right || this.touch.up || this.touch.down;
    const combinedInput: InputState = touchActive
      ? {
          ...this.input,
          left: this.input.left || this.touch.left,
          right: this.input.right || this.touch.right,
          up: this.input.up || this.touch.up,
          down: this.input.down || this.touch.down,
          mouseActive: false,
        }
      : this.input;
    let boosting = false;
    if (control) {
      const want = this.boostHeld || this.keyBoost || this.touch.boost;
      if (this.boostLock && p.mana >= 22) this.boostLock = false;
      if (want && !this.boostLock && p.mana > 0.5) {
        boosting = true;
        p.mana = Math.max(0, p.mana - 26 * dt);
        if (p.mana <= 0.5) this.boostLock = true;
      } else p.mana = Math.min(MAX_MANA, p.mana + (want ? 1.5 : 6) * dt);
      if (boosting && !this.wasBoosting) this.audio.playBoost();
    }
    this.wasBoosting = boosting;
    this.boosting = boosting;
    this.miniBoost = Math.max(0, this.miniBoost - dt);

    // --- vitesse de défilement (axe -Z, automatique) ---
    let target = BASE_SPEED * 0.85;
    if (control) target = BASE_SPEED * (boosting ? BOOST_FACTOR : 1) * (this.miniBoost > 0 ? 1.35 : 1);
    else if (st === "victory") target = BASE_SPEED * 0.6;
    else if (st === "defeat") target = 8;
    else if (st === "crashing") target = 12;
    this.speed = damp(this.speed, target, boosting || this.miniBoost > 0 ? 5 : 2.2, dt);
    const speedRatio = this.speed / BASE_SPEED;

    // --- sorcière ---
    const z = p.position.z;
    let auto: { x: number; y: number } | undefined;
    if (!control) {
      auto = st === "crashing" ? { x: p.position.x, y: 0 } : { x: pathX(z) * 0.85 + Math.sin(this.time * 0.6) * 5, y: pathY(z) + Math.sin(this.time * 0.8) * 3 };
    }
    p.update(dt, control ? combinedInput : this.emptyInput, boosting, speedRatio, auto);
    p.position.z -= this.speed * dt;
    if (st === "crashing") {
      this.crashT += dt;
      p.rig.rotation.z += dt * (6 + this.crashT * 10);
      p.rig.visible = true;
      this.particles.emitNorm(p.position.x, p.position.y + 0.5, p.position.z + 1, 0, 1, 4, 1.2, 1.5, 5, 0x505a7a, 0x151a30, 0, 0.5, 0.6);
      if (this.crashT > 1.4) this.defeat("crash");
    }

    // --- étincelles vertes au bout du balai ---
    p.getTipWorld(this.v1);
    const n = boosting ? 4 : 2;
    for (let i = 0; i < n; i++) {
      this.particles.emitAdd(
        this.v1.x + (Math.random() - 0.5) * 0.5, this.v1.y + (Math.random() - 0.5) * 0.5, this.v1.z,
        (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3 - 0.5, 3 + Math.random() * 5,
        0.5 + Math.random() * 0.4, boosting ? 0.8 : 0.55, 0.04, boosting ? 0xe8b0ff : 0x39ff14, boosting ? 0xb026ff : 0x1a9a0a, 0, 0.8, 0.95,
      );
    }

    // --- quartier courant (un par biome) ---
    const quartier = biomeIndexAt(p.position.z);
    if (quartier !== this.quartier) {
      this.quartier = quartier;
      this.santa.setQuartier(quartier);
    }

    // --- Père Noël ---
    const threat = control ? this.projectiles.findThreat(this.santa) : null;
    this.santa.update(dt, { playerX: p.position.x, playerY: p.position.y, playerZ: p.position.z, playerSpeed: this.speed, boosting, threat, combat: st === "playing" });
    if (this.santa.dying && st === "playing") {
      this.state = "ending";
      this.audio.playImpact();
      this.shake = Math.max(this.shake, 1);
      this.ui.toast("LE TRAÎNEAU S'EFFONDRE !", "good");
    }

    // --- tirs ---
    this.fireCd -= dt;
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
    if (st === "playing" && (this.fireHeld || this.keyFire || this.touch.fire) && this.fireCd <= 0) {
      p.getMuzzleWorld(this.v2);
      if (this.projectiles.fire(this.v2, this.speed, this.santa)) {
        this.fireCd = FIRE_COOLDOWN;
        this.shots++;
        p.kickMuzzle();
        this.audio.playShoot();
      }
    }
    p.getCenter(this.v3);
    this.projectiles.update(dt, { player: this.v3, playerSpeed: this.speed, invuln: p.invuln > 0, santa: this.santa, harmless: st !== "playing" });

    // --- monde, collisions, objets ---
    this.biomes.healBias = p.hearts < MAX_HEARTS ? 0.22 : 0;
    this.biomes.update(dt, p.position, this.speed);
    if (st === "playing" && p.invuln <= 0 && this.biomes.checkCollision(this.v3, PLAYER_RADIUS)) this.damage();

    // --- ciel, particules, caméra ---
    this.sky.update(this.time, this.camera, p.position.z);
    this.particles.forestWeight = this.sky.forestWeight;
    this.updateCamera(dt, false);
    this.particles.update(dt, this.camera, this.renderer.domElement.height);

    // --- audio ---
    this.audio.setWind(speedRatio, boosting);

    // --- progression / fin de parcours ---
    if (st === "playing") {
      this.playTime += dt;
      if (this.sky.progress >= 1) this.defeat("escaped");
      const b = this.sky.dominantBiome;
      if (b !== this.lastBiome) {
        this.lastBiome = b;
        this.ui.toast(BIOMES[b].name, "biome");
      }
    } else if (st === "ending") this.playTime += dt;

    // --- HUD ---
    this.updateHud(speedRatio);
  }

  private updateCamera(dt: number, snap: boolean) {
    const p = this.player.position;
    const cam = this.camera;
    const tx = p.x * 0.7;
    const ty = p.y + 3.9;
    const tz = p.z + 13.2 + (this.boosting ? 2 : 0);
    if (snap) cam.position.set(tx, ty, tz);
    else {
      cam.position.x = damp(cam.position.x, tx, 7, dt);
      cam.position.y = damp(cam.position.y, ty, 7, dt);
      cam.position.z = damp(cam.position.z, tz, 16, dt);
    }
    this.shake *= Math.exp(-7 * dt);
    const sh = this.shake;
    const ox = (Math.random() - 0.5) * sh * 1.1;
    const oy = (Math.random() - 0.5) * sh * 1.1;
    cam.position.x += ox;
    cam.position.y += oy;
    this.camLook.set(p.x * 0.85, p.y * 0.9 + 4.6, p.z - 30);
    cam.lookAt(this.camLook);
    cam.rotateZ(-this.player.roll * 0.3 + (Math.random() - 0.5) * sh * 0.02);
    cam.position.x -= ox;
    cam.position.y -= oy;
    // FOV : 60° -> 80° pendant le boost
    const targetFov = this.boosting ? FOV_BOOST : this.miniBoost > 0 ? FOV_BASE + 9 : FOV_BASE;
    this.fov = snap ? FOV_BASE : damp(this.fov, targetFov, 5, dt);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }

  private updateHud(speedRatio: number) {
    const st = this.state;
    const p = this.player;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const showHud = st === "playing" || st === "ending";
    if (showHud) {
      // réticule : point visé 45 unités devant la sorcière
      const r = this.v1.set(p.position.x, p.position.y + 0.3, p.position.z - 45).project(this.camera);
      p.getMuzzleWorld(this.v2);
      const locked = this.projectiles.isLocked(this.v2, this.santa);
      this.ui.setCrosshair(((r.x + 1) / 2) * w, ((1 - r.y) / 2) * h, true, locked, clamp(this.fireCd / FIRE_COOLDOWN, 0, 1));
      const s = this.v3.copy(this.santa.hitCenter).project(this.camera);
      const visible = st === "playing" && s.z < 1 && Math.abs(s.x) < 1.1 && Math.abs(s.y) < 1.1 && !this.santa.dying;
      this.ui.setLockMark(((s.x + 1) / 2) * w, ((1 - s.y) / 2) * h, visible, locked, `${Math.round(this.santa.dist)} m`);
      if (locked && !this.lastLocked && this.time - this.lastLockSfx > 0.6) {
        this.audio.playClick();
        this.lastLockSfx = this.time;
      }
      this.lastLocked = locked;
    } else {
      this.ui.setCrosshair(0, 0, false, false, 0);
      this.ui.setLockMark(0, 0, false, false, "");
    }
    this.ui.updateHud({
      santaHp: this.santa.hp,
      santaMaxHp: this.santa.maxHp,
      hearts: p.hearts,
      mana: p.mana,
      boosting: this.boosting,
      boostLocked: this.boostLock,
      progress: clamp(this.sky.progress, 0, 1),
      biome: this.sky.dominantBiome,
      quartier: this.quartier,
      quartierLocked: this.santa.hp <= this.santa.hpFloor,
      difficulty: this.difficulty,
      best: this.save.records[this.difficulty],
      score: this.score,
      combo: this.combo,
      speedRatio,
      time: this.playTime,
      locked: this.lastLocked,
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.container.removeEventListener("contextmenu", this.onContext);
    this.resizeObs.disconnect();
    this.audio.dispose();
    this.particles.dispose();
    this.biomes.dispose();
    this.sky.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Outils de débogage (activés avec ?debug dans l'URL). */
  debugJump(progress: number) {
    this.biomes.reset(this.seed);
    this.player.position.z = -progress * TRACK_LENGTH;
    for (let i = 0; i < 5; i++) this.biomes.update(0.016, this.player.position, this.speed);
    this.updateCamera(0, true);
  }
  debugSantaHp(hp: number) {
    this.santa.hp = Math.min(this.santa.maxHp, Math.max(this.santa.hpFloor, Math.round(hp)));
  }
  debugDamage() {
    this.player.invuln = 0;
    this.damage();
  }
  debugHit() {
    return this.santa.hit();
  }

  /** Utile pour les tests / le débogage. */
  get debug() {
    return {
      state: this.state,
      x: this.player.position.x,
      y: this.player.position.y,
      z: this.player.position.z,
      speed: this.speed,
      hp: this.santa.hp,
      maxHp: this.santa.maxHp,
      hpFloor: this.santa.hpFloor,
      quartier: this.quartier,
      difficulty: this.difficulty,
      hearts: this.player.hearts,
      shots: this.shots,
      hitCount: this.hits,
      score: this.score,
      keyFire: this.keyFire,
      touchFire: this.touch.fire,
      fireCd: this.fireCd,
      muted: this.audio.muted,
      track: TRACK_LENGTH,
      field: FIELD.x,
    };
  }
}
