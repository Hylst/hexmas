import { describe, expect, it } from "vitest";
import { BIOMES, TRACK_LENGTH, biomeIndexAt, pathX, pathY, progressAt } from "./constants";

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
