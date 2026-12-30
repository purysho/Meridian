import { THEMES, THEME_IDS } from "../content/content";
import {
  bearingOfVector,
  compass4FromVector,
  compass8FromCertifiedBearing,
  isAxisVector,
  isDiagonalVector
} from "./bearing-catalogue";
import { validateGenConfig } from "./config";
import { exactTickRoot, squaredTickDistance } from "./distance";
import {
  applyTemplateTransform,
  LAYOUT_IDS,
  METRES_LISTS,
  OFFSETS,
  presentationFingerprint,
  validateMapModel
} from "./map-validator";
import { deriveFromQuestion, questionSignature, skillOfKind, unorderedPairKey } from "./question";
import { Rng, deriveSeed, shuffleInPlace } from "./prng";
import {
  GROUND_METRES_CHOICES,
  MAP_MM_CHOICES,
  RATIO_CHOICES
} from "./scale";
import type {
  ActivityCore,
  GenConfig,
  Landmark,
  LandmarkId,
  MapModel,
  Point,
  Question,
  Result,
  Skill
} from "./types";
import { LANDMARK_IDS, SKILLS } from "./types";
import { ACTIVITY_SCHEMA, CONTENT_VERSION, GENERATOR_VERSION, MARKING_VERSION } from "./version";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type QuestionDraft = DistributiveOmit<Question, "id"> & { id?: string };

export function skillSchedule(config: GenConfig): Skill[] {
  const out: Skill[] = [];
  for (let i = 0; i < config.count; i++) {
    out.push(config.skills[i % config.skills.length]!);
  }
  return out;
}

export function questionIdForIndex(index: number): string {
  return `Q${String(index + 1).padStart(2, "0")}`;
}

function gridKindsForLevel(level: 1 | 2 | 3): readonly ("read4" | "read6" | "locate4" | "locate6")[] {
  if (level === 1) return ["read4", "locate4"];
  if (level === 2) return ["read6", "locate6", "read4", "locate4"];
  return ["read6", "locate6"];
}

function makeGridDrafts(map: MapModel, level: 1 | 2 | 3): QuestionDraft[] {
  const out: QuestionDraft[] = [];
  for (const kind of gridKindsForLevel(level)) {
    for (const landmark of LANDMARK_IDS) {
      out.push({ kind, mapId: map.id, landmark } as QuestionDraft);
    }
  }
  return out;
}

function makeCompassDrafts(map: MapModel, level: 1 | 2 | 3): QuestionDraft[] {
  const out: QuestionDraft[] = [];
  const mode = level === 1 ? 4 : 8;
  for (const from of LANDMARK_IDS) {
    for (const to of LANDMARK_IDS) {
      if (from === to) continue;
      const a = map.landmarks.find((l) => l.id === from)!.point;
      const b = map.landmarks.find((l) => l.id === to)!.point;
      const de = b.e - a.e;
      const dn = b.n - a.n;
      if (mode === 4) {
        if (compass4FromVector(de, dn) === null) continue;
      } else {
        const bDeg = bearingOfVector(de, dn);
        if (bDeg === null || compass8FromCertifiedBearing(bDeg) === null) continue;
      }
      out.push({ kind: "compass", mapId: map.id, from, to, mode });
    }
  }
  return out;
}

function makeBearingDrafts(map: MapModel, level: 2 | 3): QuestionDraft[] {
  const out: QuestionDraft[] = [];
  for (const from of LANDMARK_IDS) {
    for (const to of LANDMARK_IDS) {
      if (from === to) continue;
      const a = map.landmarks.find((l) => l.id === from)!.point;
      const b = map.landmarks.find((l) => l.id === to)!.point;
      const de = b.e - a.e;
      const dn = b.n - a.n;
      if (bearingOfVector(de, dn) === null) continue;
      if (level === 2 && !(isAxisVector(de, dn) || isDiagonalVector(de, dn))) continue;
      out.push({ kind: "bearing", mapId: map.id, from, to });
    }
  }
  return out;
}

function makeScaleDrafts(map: MapModel, level: 1 | 2 | 3): QuestionDraft[] {
  const out: QuestionDraft[] = [];
  for (const cells of [1, 2, 3, 4] as const) {
    for (const unit of ["m", "km"] as const) {
      const places = unit === "m" ? 0 : 2;
      out.push({ kind: "scale_bar", mapId: map.id, cells, unit, places });
    }
  }
  if (level >= 2) {
    for (const ratio of RATIO_CHOICES) {
      for (const mapMm of MAP_MM_CHOICES) {
        for (const unit of ["m", "km"] as const) {
          const places = unit === "m" ? 0 : 2;
          out.push({ kind: "ratio_ground", mapId: map.id, ratio, mapMm, unit, places });
        }
      }
    }
  }
  if (level >= 3) {
    for (const ratio of RATIO_CHOICES) {
      for (const groundMetres of GROUND_METRES_CHOICES) {
        out.push({ kind: "ratio_map", mapId: map.id, ratio, groundMetres, places: 1 });
      }
    }
  }
  return out;
}

function makeDistanceDrafts(map: MapModel, level: 1 | 2 | 3): QuestionDraft[] {
  const out: QuestionDraft[] = [];
  for (let i = 0; i < LANDMARK_IDS.length; i++) {
    for (let j = i + 1; j < LANDMARK_IDS.length; j++) {
      const from = LANDMARK_IDS[i]!;
      const to = LANDMARK_IDS[j]!;
      const a = map.landmarks.find((l) => l.id === from)!.point;
      const b = map.landmarks.find((l) => l.id === to)!.point;
      const de = b.e - a.e;
      const dn = b.n - a.n;
      const axis = isAxisVector(de, dn);
      if (level === 1 && !axis) continue;
      const S = squaredTickDistance(de, dn);
      if (level === 1) {
        out.push({ kind: "distance", mapId: map.id, from, to, unit: "m", places: 0 });
        out.push({ kind: "distance", mapId: map.id, from, to, unit: "km", places: 2 });
      } else {
        out.push({ kind: "distance", mapId: map.id, from, to, unit: "km", places: 1 });
        const root = exactTickRoot(S);
        if (root !== null && (root * map.metresPerCell) % 100 === 0) {
          out.push({ kind: "distance", mapId: map.id, from, to, unit: "m", places: 0 });
        }
      }
    }
  }
  return out;
}

export function buildCandidatePool(map: MapModel, skill: Skill, level: 1 | 2 | 3): QuestionDraft[] {
  switch (skill) {
    case "grid":
      return makeGridDrafts(map, level);
    case "compass":
      return makeCompassDrafts(map, level);
    case "bearing":
      return level === 1 ? [] : makeBearingDrafts(map, level);
    case "scale":
      return makeScaleDrafts(map, level);
    case "distance":
      return makeDistanceDrafts(map, level);
  }
}

function pairVector(map: MapModel, from: LandmarkId, to: LandmarkId): { de: number; dn: number } {
  const a = map.landmarks.find((l) => l.id === from)!.point;
  const b = map.landmarks.find((l) => l.id === to)!.point;
  return { de: b.e - a.e, dn: b.n - a.n };
}

function subtypeFor(map: MapModel, q: QuestionDraft): string {
  if (q.kind === "bearing") {
    const { de, dn } = pairVector(map, q.from, q.to);
    return !isAxisVector(de, dn) && !isDiagonalVector(de, dn) ? "bearing-noncardinal" : "bearing-regular";
  }
  if (q.kind === "distance") {
    const { de, dn } = pairVector(map, q.from, q.to);
    return isAxisVector(de, dn) ? "distance-axis" : "distance-nonaxis";
  }
  if (q.kind === "scale_bar" || q.kind === "ratio_ground" || q.kind === "ratio_map") return q.kind;
  if (q.kind === "compass") return `compass${q.mode}`;
  return q.kind;
}

function candidatePairKey(q: QuestionDraft): string | null {
  if (q.kind === "compass" || q.kind === "bearing" || q.kind === "distance") {
    return unorderedPairKey(q.from, q.to);
  }
  return null;
}

function priorityTuple(
  map: MapModel,
  q: QuestionDraft,
  level: 1 | 2 | 3,
  gridCount: number,
  subtypeCounts: Map<string, number>,
  usedPairKeys: Set<string>
): number[] {
  let suitability = 0;
  const kind = q.kind;
  if (level === 3 && kind === "bearing") {
    suitability = subtypeFor(map, q) === "bearing-noncardinal" ? 0 : 1;
  } else if (level === 3 && kind === "distance") {
    suitability = subtypeFor(map, q) === "distance-nonaxis" ? 0 : 1;
  } else if (level === 2 && gridCount === 0 && skillOfKind(kind) === "grid") {
    suitability = kind === "read6" ? 0 : 1;
  } else if (level === 3 && (kind === "ratio_ground" || kind === "ratio_map")) {
    suitability = 0;
  } else if (level === 3 && kind === "scale_bar") {
    suitability = 1;
  }
  const balance = subtypeCounts.get(subtypeFor(map, q)) ?? 0;
  let redundant = 0;
  const pairKey = candidatePairKey(q);
  if (pairKey !== null && usedPairKeys.has(pairKey)) redundant = 1;
  return [suitability, balance, redundant];
}

function compareTuple(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function selectQuestionsForMap(
  map: MapModel,
  skills: readonly Skill[],
  level: 1 | 2 | 3,
  rng: Rng
): QuestionDraft[] | null {
  const pools = new Map<Skill, QuestionDraft[]>();
  for (const skill of SKILLS) {
    const pool = buildCandidatePool(map, skill, level);
    // Validate every candidate by deriving its expected answer and explanation before use.
    for (const candidate of pool) {
      try {
        const complete = { ...candidate, id: "Q00" } as Question;
        const derived = deriveFromQuestion(map, complete);
        if (!derived.answerLine) throw new Error("Missing answer");
      } catch {
        throw new Error(`Candidate derivation failed for ${candidate.kind} on ${map.id}`);
      }
    }
    pools.set(skill, pool);
  }

  const selected: QuestionDraft[] = [];
  const usedSignatures = new Set<string>();
  const usedGridLandmarks = new Set<string>();
  const usedDistancePairs = new Set<string>();
  const usedPairKeys = new Set<string>();
  const subtypeCounts = new Map<string, number>();
  let gridCount = 0;

  for (const skill of skills) {
    const pool = pools.get(skill) ?? [];
    const eligible: { q: QuestionDraft; index: number }[] = [];
    for (let index = 0; index < pool.length; index++) {
      const q = pool[index]!;
      if (usedSignatures.has(questionSignature(q))) continue;
      if (skill === "grid") {
        if (q.kind !== "read4" && q.kind !== "read6" && q.kind !== "locate4" && q.kind !== "locate6") continue;
        if (usedGridLandmarks.has(q.landmark)) continue;
      }
      if (skill === "distance") {
        if (q.kind !== "distance") continue;
        if (usedDistancePairs.has(unorderedPairKey(q.from, q.to))) continue;
      }
      eligible.push({ q, index });
    }
    if (eligible.length === 0) return null;

    const ranked = eligible.map((entry) => ({
      ...entry,
      priority: priorityTuple(map, entry.q, level, gridCount, subtypeCounts, usedPairKeys)
    }));
    ranked.sort((a, b) => compareTuple(a.priority, b.priority) || a.index - b.index);
    const best = ranked[0]!.priority;
    const tied = ranked.filter((entry) => compareTuple(entry.priority, best) === 0);
    const chosen = tied[rng.pickIndex(tied.length)]!;
    const q = chosen.q;

    selected.push(q);
    usedSignatures.add(questionSignature(q));
    const sub = subtypeFor(map, q);
    subtypeCounts.set(sub, (subtypeCounts.get(sub) ?? 0) + 1);
    const pairKey = candidatePairKey(q);
    if (pairKey !== null) usedPairKeys.add(pairKey);
    if (skill === "grid") {
      if (q.kind === "read4" || q.kind === "read6" || q.kind === "locate4" || q.kind === "locate6") {
        usedGridLandmarks.add(q.landmark);
        gridCount++;
      }
    }
    if (skill === "distance" && q.kind === "distance") {
      usedDistancePairs.add(unorderedPairKey(q.from, q.to));
    }
  }
  return selected;
}

export function generateAttemptMap(
  seed: number,
  mapIndex: number,
  attempt: number,
  level: 1 | 2 | 3
): MapModel {
  const rng = new Rng(deriveSeed(`MR-GEN-1|${seed}|map|${mapIndex}|attempt|${attempt}`));
  const layout = LAYOUT_IDS[rng.pickIndex(LAYOUT_IDS.length)]!;
  const reflect = rng.pickIndex(2) as 0 | 1;
  const rotation = rng.pickIndex(4) as 0 | 1 | 2 | 3;
  const dE = OFFSETS[rng.pickIndex(OFFSETS.length)]!;
  const dN = OFFSETS[rng.pickIndex(OFFSETS.length)]!;
  const originE = rng.pickIndex(94);
  const originN = rng.pickIndex(94);
  const themeId = THEME_IDS[rng.pickIndex(THEME_IDS.length)]!;
  const scaleList = METRES_LISTS[level];
  const metresPerCell = scaleList[rng.pickIndex(scaleList.length)]!;

  const points: Point[] = applyTemplateTransform(layout, reflect, rotation, dE, dN);
  const registry = [...THEMES[themeId].landmarks];
  shuffleInPlace(registry, rng);
  const landmarks: Landmark[] = registry.map((def, index) => ({
    id: LANDMARK_IDS[index]!,
    nameKey: def.nameKey,
    symbol: def.symbol,
    point: points[index]!
  }));

  return {
    id: `M0${mapIndex + 1}`,
    kind: "fictional-local",
    widthCells: 6,
    heightCells: 6,
    ticksPerCell: 100,
    originE,
    originN,
    metresPerCell,
    themeId,
    landmarks
  };
}

export function generateActivity(configInput: unknown): Result<ActivityCore> {
  const configResult = validateGenConfig(configInput);
  if (!configResult.ok) return configResult;
  const config = configResult.value;
  const schedule = skillSchedule(config);
  const mapCount = config.count / 5;
  const maps: MapModel[] = [];
  const questions: Question[] = [];
  const fingerprints = new Set<string>();
  let lastAttempt = 0;

  try {
    for (let mapIndex = 0; mapIndex < mapCount; mapIndex++) {
      let accepted = false;
      for (let attempt = 0; attempt < 16; attempt++) {
        lastAttempt = attempt;
        let map: MapModel;
        try {
          map = generateAttemptMap(config.seed, mapIndex, attempt, config.level);
        } catch {
          continue;
        }
        const valid = validateMapModel(map);
        if (!valid.ok) continue;
        const fp = presentationFingerprint(map);
        if (fingerprints.has(fp)) continue;
        const slots = schedule.slice(mapIndex * 5, mapIndex * 5 + 5);
        let drafts: QuestionDraft[] | null;
        try {
          const qRng = new Rng(
            deriveSeed(`MR-GEN-1|${config.seed}|questions|${mapIndex}|attempt|${attempt}`)
          );
          drafts = selectQuestionsForMap(map, slots, config.level, qRng);
        } catch {
          drafts = null;
        }
        if (!drafts || drafts.length !== 5) continue;
        maps.push(map);
        fingerprints.add(fp);
        drafts.forEach((draft, localIndex) => {
          const globalIndex = mapIndex * 5 + localIndex;
          questions.push({ ...draft, id: questionIdForIndex(globalIndex) } as Question);
        });
        accepted = true;
        break;
      }
      if (!accepted) {
        return {
          ok: false,
          error: {
            code: "generation-exhausted",
            message:
              "This seed did not produce enough suitable questions for your selection. Your current activity is still available. Try a new seed or use a verified preset.",
            detail: `mapIndex=${mapIndex + 1}; lastAttempt=${lastAttempt}`
          }
        };
      }
    }
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "generation-failed",
        message:
          "This seed did not produce enough suitable questions for your selection. Your current activity is still available. Try a new seed or use a verified preset.",
        detail: error instanceof Error ? error.message : "unknown"
      }
    };
  }

  const core: ActivityCore = {
    schema: ACTIVITY_SCHEMA,
    config: {
      generator: GENERATOR_VERSION,
      marking: MARKING_VERSION,
      content: CONTENT_VERSION,
      seed: config.seed,
      level: config.level,
      skills: [...config.skills],
      count: config.count
    },
    maps,
    questions
  };
  return { ok: true, value: core };
}
