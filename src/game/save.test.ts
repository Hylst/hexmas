import { describe, expect, it } from "vitest";
import { BEST_KEY, parseBestScore, readBestScore, writeBestScore } from "./save";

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

describe("sauvegarde Hexmas", () => {
  it("lit un record valide", () => {
    const storage = memoryStorage({ [BEST_KEY]: "12500" });
    expect(readBestScore(storage)).toBe(12500);
  });

  it("ignore les valeurs corrompues, negatives ou infinies", () => {
    expect(parseBestScore(null)).toBe(0);
    expect(parseBestScore("")).toBe(0);
    expect(parseBestScore("{broken")).toBe(0);
    expect(parseBestScore("-40")).toBe(0);
    expect(parseBestScore("Infinity")).toBe(0);
    expect(parseBestScore("12.9")).toBe(12);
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
    expect(readBestScore(storage)).toBe(0);
    expect(writeBestScore(900, storage)).toBe(900);
  });

  it("n ecrit jamais un score nul ou invalide", () => {
    const storage = memoryStorage();
    expect(writeBestScore(0, storage)).toBe(0);
    expect(storage.data.has(BEST_KEY)).toBe(false);
    expect(writeBestScore(321, storage)).toBe(321);
    expect(storage.data.get(BEST_KEY)).toBe("321");
  });
});
