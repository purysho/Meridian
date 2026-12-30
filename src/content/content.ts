import type { Skill, SymbolId, ThemeId } from "../domain/types";

export type LandmarkDefinition = {
  nameKey: string;
  name: string;
  symbol: SymbolId;
  typeLabel: string;
};

export type ThemeDefinition = {
  id: ThemeId;
  title: string;
  landmarks: readonly LandmarkDefinition[];
};

export const THEMES: Readonly<Record<ThemeId, ThemeDefinition>> = {
  field: {
    id: "field",
    title: "Alder Vale",
    landmarks: [
      { nameKey: "field-school", name: "Oak School", symbol: "school", typeLabel: "school" },
      { nameKey: "field-library", name: "Birch Library", symbol: "library", typeLabel: "library" },
      { nameKey: "field-park", name: "Fern Park", symbol: "park", typeLabel: "park" },
      { nameKey: "field-hall", name: "Willow Hall", symbol: "hall", typeLabel: "hall" },
      { nameKey: "field-garden", name: "Clover Garden", symbol: "garden", typeLabel: "garden" },
      { nameKey: "field-tower", name: "Wind Tower", symbol: "tower", typeLabel: "tower" }
    ]
  },
  town: {
    id: "town",
    title: "Heather Cross",
    landmarks: [
      { nameKey: "town-school", name: "Cedar School", symbol: "school", typeLabel: "school" },
      { nameKey: "town-library", name: "Hill Library", symbol: "library", typeLabel: "library" },
      { nameKey: "town-park", name: "Maple Park", symbol: "park", typeLabel: "park" },
      { nameKey: "town-hall", name: "Stone Hall", symbol: "hall", typeLabel: "hall" },
      { nameKey: "town-market", name: "Hazel Market", symbol: "market", typeLabel: "market" },
      { nameKey: "town-garden", name: "Brook Garden", symbol: "garden", typeLabel: "garden" }
    ]
  },
  meadow: {
    id: "meadow",
    title: "Lark Meadow",
    landmarks: [
      { nameKey: "meadow-library", name: "Reed Library", symbol: "library", typeLabel: "library" },
      { nameKey: "meadow-park", name: "Lark Park", symbol: "park", typeLabel: "park" },
      { nameKey: "meadow-hall", name: "Pine Hall", symbol: "hall", typeLabel: "hall" },
      { nameKey: "meadow-market", name: "Meadow Market", symbol: "market", typeLabel: "market" },
      { nameKey: "meadow-tower", name: "Beacon Tower", symbol: "tower", typeLabel: "tower" },
      { nameKey: "meadow-garden", name: "Moss Garden", symbol: "garden", typeLabel: "garden" }
    ]
  }
};

export const THEME_IDS: readonly ThemeId[] = ["field", "town", "meadow"];

export const SYMBOL_LABELS: Readonly<Record<SymbolId, string>> = {
  school: "School",
  library: "Library",
  park: "Park",
  hall: "Hall",
  garden: "Garden",
  tower: "Tower",
  market: "Market"
};

export const NAME_TO_KEY: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(THEMES).flatMap((theme) => theme.landmarks.map((l) => [l.name, l.nameKey]))
);

export const KEY_TO_LANDMARK: Readonly<Record<string, LandmarkDefinition>> = Object.fromEntries(
  Object.values(THEMES).flatMap((theme) => theme.landmarks.map((l) => [l.nameKey, l]))
);

export type Preset = {
  id: string;
  title: string;
  description: string;
  level: 1 | 2 | 3;
  skills: Skill[];
  count: 5 | 10 | 15;
};

export const PRESETS: readonly Preset[] = [
  {
    id: "grid-starter",
    title: "Grid starter",
    description: "Four-figure references and the four main compass points. A calm first map.",
    level: 1,
    skills: ["grid", "compass"],
    count: 5
  },
  {
    id: "compass-bearings",
    title: "Compass & bearings",
    description: "Eight compass directions and three-figure grid bearings to the nearest degree.",
    level: 2,
    skills: ["compass", "bearing"],
    count: 10
  },
  {
    id: "scale-distance",
    title: "Scale & distance",
    description: "Grid and paper-map scale, then straight-line ground distance.",
    level: 2,
    skills: ["scale", "distance"],
    count: 10
  },
  {
    id: "mixed",
    title: "Mixed map skills",
    description: "Ten questions across grids, compass, bearings, scale and distance.",
    level: 2,
    skills: ["grid", "compass", "bearing", "scale", "distance"],
    count: 10
  }
];

export const LEVEL_LABELS: Readonly<Record<1 | 2 | 3, string>> = {
  1: "Level 1 · Foundations",
  2: "Level 2 · Developing",
  3: "Level 3 · Challenge"
};

export const SKILL_LABELS: Readonly<Record<Skill, string>> = {
  grid: "Grid references",
  compass: "Compass directions",
  bearing: "Bearings",
  scale: "Scale",
  distance: "Distance"
};
