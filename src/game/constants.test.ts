import { describe, expect, it } from "vitest";
import {
  BIOMES,
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  QUARTIERS,
  TRACK_LENGTH,
  biomeIndexAt,
  giftIntervalFor,
  hpFloor,
  jukeChanceFor,
  jukeCooldownFor,
  pathX,
  pathY,
  progressAt,
  ringPatternFor,
} from "./constants";

describe("parcours Hexmas", () => {
  it("borne la progression entre 0 et 1", () => {
    expect(progressAt(0)).toBe(0);
    expect(progressAt(-TRACK_LENGTH / 2)).toBe(0.5);
    expect(progressAt(-TRACK_LENGTH * 2)).toBe(1);
    expect(progressAt(120)).toBe(0);
  });

  it("traverse quatre biomes dans l ordre", () => {
    expect(biomeIndexAt(0)).toBe(0);
    expect(biomeIndexAt(-TRACK_LENGTH * 0.26)).toBe(1);
    expect(biomeIndexAt(-TRACK_LENGTH * 0.51)).toBe(2);
    expect(biomeIndexAt(-TRACK_LENGTH * 0.76)).toBe(3);
    expect(biomeIndexAt(-TRACK_LENGTH)).toBe(3);
    expect(BIOMES).toHaveLength(4);
  });

  it("produit une courbe deterministe et finie", () => {
    for (const z of [0, -500, -2200, -6600]) {
      expect(Number.isFinite(pathX(z))).toBe(true);
      expect(Number.isFinite(pathY(z))).toBe(true);
    }
    expect(pathX(-1234)).toBe(pathX(-1234));
    expect(pathY(-1234)).toBe(pathY(-1234));
  });
});

describe("difficultes et quartiers Hexmas", () => {
  it("definit trois difficultes dans l ordre avec leurs valeurs", () => {
    expect(DIFFICULTY_ORDER).toEqual(["lutin", "sorciere", "tempete"]);
    expect(DEFAULT_DIFFICULTY).toBe("sorciere");
    expect(DIFFICULTIES.lutin).toMatchObject({ maxHp: 300, attackIntervalMult: 1.35, jukeChance: 0.4, jukeCdMult: 1.25 });
    expect(DIFFICULTIES.sorciere).toMatchObject({ maxHp: 400, attackIntervalMult: 1, jukeChance: 0.6, jukeCdMult: 1 });
    expect(DIFFICULTIES.tempete).toMatchObject({ maxHp: 520, attackIntervalMult: 0.75, jukeChance: 0.8, jukeCdMult: 0.8 });
  });

  it("decrit les quatre quartiers et leurs intervalles de cadeaux", () => {
    expect(QUARTIERS).toHaveLength(4);
    expect(QUARTIERS.map((q) => q.label)).toEqual(["Ville", "Forêt", "Montagne", "Lac"]);
    expect(QUARTIERS.map((q) => q.giftInterval)).toEqual([4, 3.3, 2.8, 2.3]);
  });

  it("calcule le plancher de PV par quartier", () => {
    expect([0, 1, 2, 3].map((q) => hpFloor(400, q))).toEqual([300, 200, 100, 0]);
    expect([0, 1, 2].map((q) => hpFloor(300, q))).toEqual([225, 150, 75]);
    expect([0, 1, 2].map((q) => hpFloor(520, q))).toEqual([390, 260, 130]);
    expect(hpFloor(400, -3)).toBe(300);
    expect(hpFloor(400, 9)).toBe(0);
    expect(hpFloor(401, 0)).toBe(301);
  });

  it("module les intervalles de cadeaux par la difficulte", () => {
    expect(giftIntervalFor(0, DIFFICULTIES.sorciere)).toBe(4);
    expect(giftIntervalFor(3, DIFFICULTIES.tempete)).toBeCloseTo(1.725);
    expect(giftIntervalFor(2, DIFFICULTIES.lutin)).toBeCloseTo(3.78);
  });

  it("definit les motifs d anneaux selon le quartier", () => {
    expect(ringPatternFor(1, DIFFICULTIES.sorciere)).toBeNull();
    expect(ringPatternFor(2, DIFFICULTIES.sorciere)).toEqual({ period: 7, count: 1 });
    expect(ringPatternFor(3, DIFFICULTIES.sorciere)).toEqual({ period: 6, count: 3 });
    expect(ringPatternFor(3, DIFFICULTIES.tempete)).toEqual({ period: 4.5, count: 3 });
  });

  it("borne la chance d esquive et acclimate la recharge", () => {
    expect(jukeChanceFor(0, DIFFICULTIES.lutin)).toBe(0.4);
    expect(jukeChanceFor(3, DIFFICULTIES.sorciere)).toBeCloseTo(0.75);
    expect(jukeChanceFor(3, DIFFICULTIES.tempete)).toBe(0.9);
    expect(jukeCooldownFor(0, DIFFICULTIES.sorciere)).toBe(1.5);
    expect(jukeCooldownFor(3, DIFFICULTIES.sorciere)).toBeCloseTo(0.85);
    expect(jukeCooldownFor(0, DIFFICULTIES.lutin)).toBeCloseTo(1.875);
  });
});
