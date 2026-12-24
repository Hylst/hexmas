// Pont entre le moteur de jeu et l'interface React : état du HUD (publié ~15 Hz) + réticule piloté directement dans le DOM.
import { DEFAULT_DIFFICULTY, DIFFICULTIES, type DifficultyId } from "./constants";

export type Screen = "menu" | "playing" | "paused" | "victory" | "defeat";
export type ToastKind = "info" | "good" | "bad" | "boost" | "biome" | "alert";

export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

export interface EndStats {
  time: number;
  accuracy: number;
  score: number;
  hits: number;
  shots: number;
  rings: number;
  potions: number;
  hearts: number;
  best: number;
  newBest: boolean;
  reason?: "escaped" | "crash";
}

export interface HudState {
  screen: Screen;
  difficulty: DifficultyId;
  best: number;
  santaHp: number;
  santaMaxHp: number;
  hearts: number;
  mana: number;
  boosting: boolean;
  boostLocked: boolean;
  progress: number;
  biome: number;
  quartier: number;
  quartierLocked: boolean;
  score: number;
  combo: number;
  speedRatio: number;
  time: number;
  locked: boolean;
  muted: boolean;
  toasts: Toast[];
  hurtId: number;
  healId: number;
  fadeId: number;
  stats: EndStats | null;
}

export type TouchAction = "left" | "right" | "up" | "down" | "fire" | "boost";

export interface UIHandlers {
  start: () => void;
  restart: () => void;
  resume: () => void;
  pause: () => void;
  menu: () => void;
  mute: () => void;
  difficulty: (id: DifficultyId) => void;
  touch: (action: TouchAction, pressed: boolean) => void;
}

export class UIManager {
  handlers: UIHandlers = { start() {}, restart() {}, resume() {}, pause() {}, menu() {}, mute() {}, difficulty() {}, touch() {} };
  private draft: HudState = {
    screen: "menu",
    difficulty: DEFAULT_DIFFICULTY,
    best: 0,
    santaHp: DIFFICULTIES[DEFAULT_DIFFICULTY].maxHp,
    santaMaxHp: DIFFICULTIES[DEFAULT_DIFFICULTY].maxHp,
    hearts: 3,
    mana: 100,
    boosting: false,
    boostLocked: false,
    progress: 0,
    biome: 0,
    quartier: 0,
    quartierLocked: false,
    score: 0,
    combo: 0,
    speedRatio: 1,
    time: 0,
    locked: false,
    muted: false,
    toasts: [],
    hurtId: 0,
    healId: 0,
    fadeId: 0,
    stats: null,
  };
  private state: HudState = { ...this.draft };
  private listeners = new Set<() => void>();
  private lastEmit = 0;
  private toastId = 1;
  private cross: HTMLElement | null = null;
  private lockEl: HTMLElement | null = null;
  private lockLabel: HTMLElement | null = null;
  private lastLocked = false;
  private lastLockVisible = false;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getSnapshot = () => this.state;

  private flush() {
    this.lastEmit = performance.now();
    this.state = { ...this.draft };
    this.listeners.forEach((l) => l());
  }

  /** Mise à jour du HUD, publiée au plus ~15 fois par seconde. */
  updateHud(p: Partial<HudState>) {
    Object.assign(this.draft, p);
    if (performance.now() - this.lastEmit >= 66) this.flush();
  }

  setScreen(screen: Screen, stats: EndStats | null = null) {
    this.draft.screen = screen;
    this.draft.stats = stats;
    if (screen !== "playing") {
      this.draft.toasts = [];
      this.draft.boosting = false;
    }
    this.flush();
  }

  toast(text: string, kind: ToastKind = "info") {
    const id = this.toastId++;
    this.draft.toasts = [...this.draft.toasts.slice(-3), { id, text, kind }];
    this.flush();
    window.setTimeout(() => {
      this.draft.toasts = this.draft.toasts.filter((t) => t.id !== id);
      this.flush();
    }, kind === "biome" ? 3200 : 2100);
  }

  flashHurt() {
    this.draft.hurtId++;
    this.flush();
  }
  flashHeal() {
    this.draft.healId++;
    this.flush();
  }
  flashFade() {
    this.draft.fadeId++;
    this.flush();
  }
  setMuted(m: boolean) {
    this.draft.muted = m;
    this.flush();
  }
  setMenuMeta(difficulty: DifficultyId, best: number) {
    this.draft.difficulty = difficulty;
    this.draft.best = best;
    this.flush();
  }

  // --- éléments DOM pilotés à chaque frame (sans passer par React) ---
  bindCrosshair(el: HTMLElement | null) {
    this.cross = el;
  }
  bindLock(el: HTMLElement | null, label: HTMLElement | null) {
    this.lockEl = el;
    this.lockLabel = label;
  }

  setCrosshair(x: number, y: number, visible: boolean, locked: boolean, cooldown: number) {
    const el = this.cross;
    if (!el) return;
    el.style.opacity = visible ? "1" : "0";
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    el.style.setProperty("--cd", cooldown.toFixed(2));
    if (locked !== this.lastLocked) {
      el.classList.toggle("locked", locked);
      this.lastLocked = locked;
    }
  }

  setLockMark(x: number, y: number, visible: boolean, locked: boolean, label: string) {
    const el = this.lockEl;
    if (!el) return;
    if (visible !== this.lastLockVisible) {
      el.style.opacity = visible ? "1" : "0";
      this.lastLockVisible = visible;
    }
    if (!visible) return;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    el.classList.toggle("locked", locked);
    if (this.lockLabel && this.lockLabel.textContent !== label) this.lockLabel.textContent = label;
  }
}
