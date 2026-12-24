import { describe, expect, it } from "vitest";
import { DEFAULT_DIFFICULTY } from "./constants";
import { LEGACY_BEST_KEY, SAVE_KEY, parseSave, readSave, recordScore, writeSave } from "./save";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

const defaults = {
  difficulte: DEFAULT_DIFFICULTY,
  records: { lutin: 0, sorciere: 0, tempete: 0 },
};

describe("sauvegarde Hexmas", () => {
  it("retombe sur les valeurs par defaut si la sauvegarde est absente ou abimee", () => {
    expect(parseSave(null)).toEqual(defaults);
    expect(parseSave("{broken")).toEqual(defaults);
    expect(parseSave("null")).toEqual(defaults);
    expect(parseSave("[]")).toEqual(defaults);
  });

  it("nettoie les champs et accepte une chaine numerique", () => {
    const raw = JSON.stringify({
      difficulte: "tempete",
      records: { lutin: 1200.9, sorciere: -5, tempete: "800" },
    });
    expect(parseSave(raw)).toEqual({
      difficulte: "tempete",
      records: { lutin: 1200, sorciere: 0, tempete: 800 },
    });
  });

  it("retombe sur Sorciere si la difficulte est inconnue", () => {
    const raw = JSON.stringify({ difficulte: "normal", records: { lutin: 42 } });
    expect(parseSave(raw)).toMatchObject({ difficulte: "sorciere", records: { lutin: 42, sorciere: 0, tempete: 0 } });
  });

  it("migre l ancien record vers Sorciere quand hexmas-v2 est absent", () => {
    const storage = memoryStorage({ [LEGACY_BEST_KEY]: "12500" });
    expect(readSave(storage)).toEqual({
      difficulte: "sorciere",
      records: { lutin: 0, sorciere: 12500, tempete: 0 },
    });
  });

  it("ignore l ancienne cle quand hexmas-v2 existe", () => {
    const storage = memoryStorage({
      [LEGACY_BEST_KEY]: "12500",
      [SAVE_KEY]: JSON.stringify({ difficulte: "lutin", records: { lutin: 300 } }),
    });
    expect(readSave(storage)).toEqual({
      difficulte: "lutin",
      records: { lutin: 300, sorciere: 0, tempete: 0 },
    });
  });

  it("survit a un stockage qui leve une exception", () => {
    const storage = {
      getItem: () => {
        throw new Error("refuse");
      },
      setItem: () => {
        throw new Error("refuse");
      },
    };
    expect(readSave(storage)).toEqual(defaults);
    expect(writeSave({ difficulte: "tempete", records: { lutin: 0, sorciere: 0, tempete: 900 } }, storage)).toEqual({
      difficulte: "tempete",
      records: { lutin: 0, sorciere: 0, tempete: 900 },
    });
    expect(recordScore("lutin", 900, storage)).toMatchObject({ best: 900, newBest: true });
  });

  it("ecrit un etat normalise dans hexmas-v2", () => {
    const storage = memoryStorage();
    const state = writeSave({ difficulte: "tempete", records: { lutin: 0, sorciere: 0, tempete: 900 } }, storage);
    expect(state.difficulte).toBe("tempete");
    expect(JSON.parse(storage.data.get(SAVE_KEY) ?? "{}")).toEqual(state);
  });

  it("enregistre un nouveau record par difficulte sans ecraser les autres", () => {
    const storage = memoryStorage();
    const first = recordScore("lutin", 900, storage);
    expect(first).toMatchObject({ best: 900, newBest: true });
    expect(first.state.records).toEqual({ lutin: 900, sorciere: 0, tempete: 0 });

    const stored = storage.data.get(SAVE_KEY) ?? "";
    const lower = recordScore("lutin", 500, storage);
    expect(lower).toMatchObject({ best: 900, newBest: false });
    expect(storage.data.get(SAVE_KEY)).toBe(stored);

    const zero = recordScore("lutin", 0, storage);
    expect(zero).toMatchObject({ best: 900, newBest: false });

    const other = recordScore("tempete", 1200, storage);
    expect(other).toMatchObject({ best: 1200, newBest: true });
    expect(other.state.records).toEqual({ lutin: 900, sorciere: 0, tempete: 1200 });
  });

  it("ne cree pas de record pour un score nul ou invalide", () => {
    const storage = memoryStorage();
    expect(recordScore("lutin", 0, storage)).toMatchObject({ best: 0, newBest: false });
    expect(recordScore("lutin", Number.NaN, storage)).toMatchObject({ best: 0, newBest: false });
    expect(storage.data.has(SAVE_KEY)).toBe(false);
  });
});
