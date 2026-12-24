import { DEFAULT_DIFFICULTY, DIFFICULTY_ORDER, type DifficultyId } from "./constants";

export const SAVE_KEY = "hexmas-v2";
export const LEGACY_BEST_KEY = "hexmas-best-score";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export interface SaveState {
  difficulte: DifficultyId;
  records: Record<DifficultyId, number>;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function cleanScore(value: unknown): number {
  if (typeof value !== "number" && typeof value !== "string") return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.floor(number);
}

function emptyRecords(): Record<DifficultyId, number> {
  return { lutin: 0, sorciere: 0, tempete: 0 };
}

function defaultState(): SaveState {
  return { difficulte: DEFAULT_DIFFICULTY, records: emptyRecords() };
}

function isDifficulty(value: unknown): value is DifficultyId {
  return typeof value === "string" && (DIFFICULTY_ORDER as string[]).includes(value);
}

function normalizeState(value: unknown): SaveState {
  const state = defaultState();
  if (!value || typeof value !== "object" || Array.isArray(value)) return state;
  const record = value as { difficulte?: unknown; records?: unknown };
  if (isDifficulty(record.difficulte)) state.difficulte = record.difficulte;
  if (record.records && typeof record.records === "object" && !Array.isArray(record.records)) {
    const scores = record.records as Record<string, unknown>;
    for (const id of DIFFICULTY_ORDER) state.records[id] = cleanScore(scores[id]);
  }
  return state;
}

export function parseSave(raw: string | null): SaveState {
  if (!raw) return defaultState();
  try {
    return normalizeState(JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

export function readSave(storage: StorageLike | null = defaultStorage()): SaveState {
  try {
    const raw = storage?.getItem(SAVE_KEY) ?? null;
    if (raw !== null) return parseSave(raw);
    // Migration douce : l'ancien record unique devient celui de Sorciere.
    const legacy = cleanScore(storage?.getItem(LEGACY_BEST_KEY) ?? null);
    const state = defaultState();
    if (legacy > 0) state.records.sorciere = legacy;
    return state;
  } catch {
    return defaultState();
  }
}

export function writeSave(state: SaveState, storage: StorageLike | null = defaultStorage()): SaveState {
  const clean = normalizeState(state);
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(clean));
  } catch {
    /* stockage indisponible : la sauvegarde reste en memoire de session */
  }
  return clean;
}

export function recordScore(
  difficulty: DifficultyId,
  score: number,
  storage: StorageLike | null = defaultStorage(),
): { best: number; newBest: boolean; state: SaveState } {
  const state = readSave(storage);
  const best = state.records[difficulty];
  const clean = cleanScore(score);
  if (clean <= best) return { best, newBest: false, state };
  state.records[difficulty] = clean;
  const saved = writeSave(state, storage);
  return { best: clean, newBest: true, state: saved };
}
