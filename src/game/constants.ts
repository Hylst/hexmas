// Constantes globales, définition des biomes et fonctions utilitaires de parcours.
import { smoothstep } from "./utils";

export const TRACK_LENGTH = 6600; // ≈ 2 min 40 à vitesse de croisière
export const CHUNK_LEN = 60;
export const BASE_SPEED = 42;
export const BOOST_FACTOR = 1.6; // +60 %
export const FOV_BASE = 60;
export const FOV_BOOST = 80;

export const FIELD = { x: 26, yMin: 2.4, yMax: 27 } as const;
export const CORRIDOR = { w: 7.5, h: 6.5 } as const; // couloir toujours libre (garantit un passage)
export const PLAYER_RADIUS = 1.35;

export const SANTA_MAX_HP = 400;
export const SPELL_DAMAGE = 5;
export const FIRE_COOLDOWN = 0.35;
export const MAX_HEARTS = 3;
export const MAX_MANA = 100;

export type DifficultyId = "lutin" | "sorciere" | "tempete";

export interface DifficultyDef {
  id: DifficultyId;
  label: string;
  description: string;
  maxHp: number;
  attackIntervalMult: number;
  jukeChance: number;
  jukeCdMult: number;
}

export const DIFFICULTY_ORDER: DifficultyId[] = ["lutin", "sorciere", "tempete"];
export const DEFAULT_DIFFICULTY: DifficultyId = "sorciere";

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  lutin: {
    id: "lutin",
    label: "Lutin",
    description: "Cadeaux espacés, esquive molle",
    maxHp: 300,
    attackIntervalMult: 1.35,
    jukeChance: 0.4,
    jukeCdMult: 1.25,
  },
  sorciere: {
    id: "sorciere",
    label: "Sorcière",
    description: "La poursuite de référence",
    maxHp: 400,
    attackIntervalMult: 1,
    jukeChance: 0.6,
    jukeCdMult: 1,
  },
  tempete: {
    id: "tempete",
    label: "Tempête",
    description: "Cadeaux rapides, esquive vive",
    maxHp: 520,
    attackIntervalMult: 0.75,
    jukeChance: 0.8,
    jukeCdMult: 0.8,
  },
};

export interface QuartierDef {
  label: string;
  attackLabel: string;
  giftInterval: number;
}

export const QUARTIERS: QuartierDef[] = [
  { label: "Ville", attackLabel: "Cadeaux piégés", giftInterval: 4.0 },
  { label: "Forêt", attackLabel: "Cadeaux et esquive", giftInterval: 3.3 },
  { label: "Montagne", attackLabel: "Ondes de glace", giftInterval: 2.8 },
  { label: "Lac", attackLabel: "Tempête de clochettes", giftInterval: 2.3 },
];

const clampQuartier = (quartier: number) => Math.min(3, Math.max(0, Math.floor(quartier)));

export function hpFloor(maxHp: number, quartier: number): number {
  const q = clampQuartier(quartier);
  return Math.ceil((maxHp * (3 - q)) / 4);
}

export function giftIntervalFor(quartier: number, difficulty: DifficultyDef): number {
  return QUARTIERS[clampQuartier(quartier)].giftInterval * difficulty.attackIntervalMult;
}

export function ringPatternFor(quartier: number, difficulty: DifficultyDef): { period: number; count: number } | null {
  const q = clampQuartier(quartier);
  if (q === 2) return { period: 7 * difficulty.attackIntervalMult, count: 1 };
  if (q === 3) return { period: 6 * difficulty.attackIntervalMult, count: 3 };
  return null;
}

export function jukeChanceFor(quartier: number, difficulty: DifficultyDef): number {
  return Math.min(0.9, difficulty.jukeChance + 0.05 * clampQuartier(quartier));
}

export function jukeCooldownFor(quartier: number, difficulty: DifficultyDef): number {
  const q = clampQuartier(quartier);
  return (1.5 + (0.85 - 1.5) * (q / 3)) * difficulty.jukeCdMult;
}

export const PALETTE = {
  night: 0x0a0e1a,
  toxic: 0x39ff14,
  violet: 0xb026ff,
  gold: 0xffd700,
  red: 0xff2a2a,
  ice: 0x9be7ff,
  snow: 0xf4f8ff,
} as const;

// Courbe de vol "idéale" : tous les obstacles statiques laissent le couloir autour d'elle libre.
export const pathX = (z: number) => 11 * Math.sin(z * 0.0043 + 0.7) + 4 * Math.sin(z * 0.0121 + 2.1);
export const pathY = (z: number) => 12 + 4.6 * Math.sin(z * 0.0057 + 1.3) + 2.2 * Math.sin(z * 0.0163);

export const progressAt = (z: number) => Math.min(1, Math.max(0, -z / TRACK_LENGTH));
export const biomeIndexAt = (z: number) => Math.min(3, Math.max(0, Math.floor(progressAt(z) * 4 + 1e-6)));

export interface BiomeDef {
  name: string;
  short: string;
  fog: number; // couleur d'horizon + brouillard
  skyTop: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  moonIntensity: number;
  fogDensity: number;
  stars: number;
  moonScale: number;
  aurora: number;
  groundColor: number;
  groundRough: number;
  groundMetal: number;
  envIntensity: number;
}

export const BIOMES: BiomeDef[] = [
  {
    name: "La Ville Endormie",
    short: "Ville",
    fog: 0x232c52,
    skyTop: 0x060a1c,
    hemiSky: 0x7a8cdc,
    hemiGround: 0x1d2446,
    hemiIntensity: 1.5,
    moonIntensity: 1.7,
    fogDensity: 0.0068,
    stars: 0.9,
    moonScale: 0.75,
    aurora: 0,
    groundColor: 0xdbe6ff,
    groundRough: 0.85,
    groundMetal: 0,
    envIntensity: 0,
  },
  {
    name: "La Forêt de Sapins Noirs",
    short: "Forêt",
    fog: 0x0c1a3a,
    skyTop: 0x03050e,
    hemiSky: 0x4a64b8,
    hemiGround: 0x0c1428,
    hemiIntensity: 1.25,
    moonIntensity: 0.9,
    fogDensity: 0.0165,
    stars: 0.12,
    moonScale: 0.4,
    aurora: 0,
    groundColor: 0xb8c8ec,
    groundRough: 0.9,
    groundMetal: 0,
    envIntensity: 0,
  },
  {
    name: "Les Pics Montagneux",
    short: "Montagne",
    fog: 0x2c3e78,
    skyTop: 0x050818,
    hemiSky: 0x93a8ff,
    hemiGround: 0x232c52,
    hemiIntensity: 1.6,
    moonIntensity: 2.6,
    fogDensity: 0.0072,
    stars: 1,
    moonScale: 2.6,
    aurora: 0,
    groundColor: 0xe6efff,
    groundRough: 0.8,
    groundMetal: 0,
    envIntensity: 0,
  },
  {
    name: "Le Lac Gelé",
    short: "Lac",
    fog: 0x0f3a52,
    skyTop: 0x02050f,
    hemiSky: 0x70d4e0,
    hemiGround: 0x123650,
    hemiIntensity: 1.5,
    moonIntensity: 1.5,
    fogDensity: 0.0046,
    stars: 1,
    moonScale: 1,
    aurora: 1,
    groundColor: 0xa6dcf4,
    groundRough: 0.07,
    groundMetal: 0.55,
    envIntensity: 1.4,
  },
];

// Poids de chaque biome pour une progression donnée (transition douce autour de 25/50/75 %).
export function biomeWeights(p: number, out: number[]): number[] {
  const b1 = smoothstep(0.21, 0.29, p);
  const b2 = smoothstep(0.46, 0.54, p);
  const b3 = smoothstep(0.71, 0.79, p);
  out[0] = 1 - b1;
  out[1] = b1 * (1 - b2);
  out[2] = b1 * b2 * (1 - b3);
  out[3] = b3 * b2 * b1;
  return out;
}
