export const BEST_KEY = "hexmas-best-score";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function parseBestScore(raw: string | null): number {
  if (!raw) return 0;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

export function readBestScore(storage: StorageLike | null = defaultStorage()): number {
  try {
    return parseBestScore(storage?.getItem(BEST_KEY) ?? null);
  } catch {
    return 0;
  }
}

export function writeBestScore(score: number, storage: StorageLike | null = defaultStorage()): number {
  const clean = Number.isFinite(score) && score > 0 ? Math.floor(score) : 0;
  try {
    if (clean > 0) storage?.setItem(BEST_KEY, String(clean));
  } catch {
    /* stockage indisponible : le record reste en memoire de session */
  }
  return clean;
}
