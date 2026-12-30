import {
  bearingOfVector,
  compass4FromVector,
  compass8FromCertifiedBearing,
  isAxisVector,
  isDiagonalVector
} from "./bearing-catalogue";
import { validateGenConfig } from "./config";
import { exactTickRoot, squaredTickDistance } from "./distance";
import { presentationFingerprint } from "./map-validator";
import {
  deriveFromQuestion,
  findMap,
  orderedPairKey,
  questionSignature,
  skillOfKind,
  unorderedPairKey
} from "./question";
import {
  GROUND_METRES_CHOICES,
  MAP_MM_CHOICES,
  RATIO_CHOICES
} from "./scale";
import { skillSchedule, questionIdForIndex } from "./generator";
import type {
  ActivityCore,
  GenConfig,
  LandmarkId,
  MapModel,
  Question,
  Result
} from "./types";
import { LANDMARK_IDS, SKILLS } from "./types";
import { ACTIVITY_SCHEMA } from "./version";

function fail(code: string, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(obj: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(obj).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((k, i) => k === expected[i]);
}

function isLandmarkId(value: unknown): value is LandmarkId {
  return typeof value === "string" && (LANDMARK_IDS as readonly string[]).includes(value);
}

function validateQuestionShape(map: MapModel, q: unknown, config: GenConfig): Result<true> {
  if (!isPlainObject(q)) return fail("question-object", "Question must be an object.");
  const kind = q.kind;
  const common = ["id", "mapId", "kind"];
  if (q.mapId !== map.id || typeof q.id !== "string") return fail("question-map", "Question map does not match.");
  const pairVector = (from: LandmarkId, to: LandmarkId) => {
    const a = map.landmarks.find((l) => l.id === from)!.point;
    const b = map.landmarks.find((l) => l.id === to)!.point;
    return { de: b.e - a.e, dn: b.n - a.n };
  };

  if (kind === "read4" || kind === "read6" || kind === "locate4" || kind === "locate6") {
    if (!exactKeys(q, [...common, "landmark"]) || !isLandmarkId(q.landmark)) {
      return fail("question-grid", "Malformed grid question.");
    }
    if (kind === "read4" || kind === "locate4") {
      if (config.level === 3) return fail("question-level", "Level 3 uses six-figure grids only.");
    }
    if ((kind === "read6" || kind === "locate6") && config.level === 1) {
      return fail("question-level", "Six-figure grids are not available at Level 1.");
    }
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Grid question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  if (kind === "compass") {
    if (!exactKeys(q, [...common, "from", "to", "mode"]) || !isLandmarkId(q.from) || !isLandmarkId(q.to) || q.from === q.to) {
      return fail("question-compass", "Malformed compass question.");
    }
    const expectedMode = config.level === 1 ? 4 : 8;
    if (q.mode !== expectedMode) return fail("question-mode", "Compass mode does not match the level.");
    const { de, dn } = pairVector(q.from, q.to);
    if (q.mode === 4) {
      if (compass4FromVector(de, dn) === null) return fail("question-compass-axis", "Four-point compass needs an exact axis.");
    } else {
      const b = bearingOfVector(de, dn);
      if (b === null || compass8FromCertifiedBearing(b) === null) {
        return fail("question-compass-sector", "Compass vector is not certified for a unique eight-point sector.");
      }
    }
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Compass question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  if (kind === "bearing") {
    if (config.level === 1) return fail("question-level", "Bearings are not available at Level 1.");
    if (!exactKeys(q, [...common, "from", "to"]) || !isLandmarkId(q.from) || !isLandmarkId(q.to) || q.from === q.to) {
      return fail("question-bearing", "Malformed bearing question.");
    }
    const { de, dn } = pairVector(q.from, q.to);
    if (bearingOfVector(de, dn) === null) return fail("question-bearing-slope", "Bearing vector is off the certified catalogue.");
    if (config.level === 2 && !(isAxisVector(de, dn) || isDiagonalVector(de, dn))) {
      return fail("question-bearing-level", "Level 2 bearings use axis or 45-degree diagonal vectors only.");
    }
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Bearing question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  if (kind === "scale_bar") {
    if (!exactKeys(q, [...common, "cells", "unit", "places"]) || ![1, 2, 3, 4].includes(q.cells as number)) {
      return fail("question-scale", "Malformed scale-bar question.");
    }
    if (q.unit !== "m" && q.unit !== "km") return fail("question-scale-unit", "Invalid scale unit.");
    if (q.places !== (q.unit === "m" ? 0 : 2)) return fail("question-scale-places", "Invalid precision for scale unit.");
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Scale-bar question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  if (kind === "ratio_ground") {
    if (config.level === 1) return fail("question-level", "Ratio scale is not available at Level 1.");
    if (!exactKeys(q, [...common, "ratio", "mapMm", "unit", "places"])) return fail("question-ratio", "Malformed ratio-ground question.");
    if (!(RATIO_CHOICES as readonly number[]).includes(q.ratio as number)) return fail("question-ratio", "Unsupported scale ratio.");
    if (!(MAP_MM_CHOICES as readonly number[]).includes(q.mapMm as number)) return fail("question-ratio", "Unsupported map length.");
    if (q.unit !== "m" && q.unit !== "km") return fail("question-scale-unit", "Invalid ratio unit.");
    if (q.places !== (q.unit === "m" ? 0 : 2)) return fail("question-scale-places", "Invalid precision for ratio unit.");
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Ratio-ground question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  if (kind === "ratio_map") {
    if (config.level !== 3) return fail("question-level", "Inverse ratio map is a Level 3 task.");
    if (!exactKeys(q, [...common, "ratio", "groundMetres", "places"])) return fail("question-ratio", "Malformed ratio-map question.");
    if (!(RATIO_CHOICES as readonly number[]).includes(q.ratio as number)) return fail("question-ratio", "Unsupported scale ratio.");
    if (!(GROUND_METRES_CHOICES as readonly number[]).includes(q.groundMetres as number)) return fail("question-ratio", "Unsupported ground length.");
    if (q.places !== 1) return fail("question-scale-places", "Invalid precision for inverse ratio.");
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Ratio-map question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  if (kind === "distance") {
    if (!exactKeys(q, [...common, "from", "to", "unit", "places"]) || !isLandmarkId(q.from) || !isLandmarkId(q.to)) {
      return fail("question-distance", "Malformed distance question.");
    }
    if (!(q.from < q.to)) return fail("question-distance-order", "Distance pair must be in A–F order without repeats.");
    if (q.unit !== "m" && q.unit !== "km") return fail("question-distance-unit", "Invalid distance unit.");
    const { de, dn } = pairVector(q.from, q.to);
    const axis = isAxisVector(de, dn);
    if (config.level === 1) {
      if (!axis) return fail("question-distance-level", "Level 1 distance uses axis-aligned pairs only.");
      if (!((q.unit === "m" && q.places === 0) || (q.unit === "km" && q.places === 2))) {
        return fail("question-distance-precision", "Invalid Level 1 distance precision.");
      }
    } else {
      if (!((q.unit === "km" && q.places === 1) || (q.unit === "m" && q.places === 0))) {
        return fail("question-distance-precision", "Invalid distance precision.");
      }
      if (q.unit === "m") {
        const root = exactTickRoot(squaredTickDistance(de, dn));
        if (root === null || (root * map.metresPerCell) % 100 !== 0) {
          return fail("question-distance-precision", "Whole-metre answers require an exact integer metre length.");
        }
      }
    }
    try {
      deriveFromQuestion(map, q as unknown as Question);
    } catch {
      return fail("question-derive", "Distance question cannot be derived.");
    }
    return { ok: true, value: true };
  }

  return fail("question-kind", "Unsupported question kind.");
}

export function validateActivityCore(core: unknown): Result<ActivityCore> {
  if (!isPlainObject(core)) return fail("core-object", "Activity core must be an object.");
  if (!exactKeys(core, ["schema", "config", "maps", "questions"])) return fail("core-fields", "Activity core has unexpected or missing fields.");
  if (core.schema !== ACTIVITY_SCHEMA) {
    return fail(
      "core-schema",
      "This activity uses a different Meridian rule version. Open it in the compatible version or ask your teacher for a new file."
    );
  }
  const configResult = validateGenConfig(core.config);
  if (!configResult.ok) return configResult;
  const config = configResult.value;
  if (!Array.isArray(core.maps) || !Array.isArray(core.questions)) return fail("core-arrays", "Maps and questions must be arrays.");
  const mapCount = config.count / 5;
  if (core.maps.length !== mapCount) return fail("core-map-count", "Activity has the wrong number of maps.");
  if (core.questions.length !== config.count) return fail("core-question-count", "Activity has the wrong number of questions.");

  const fingerprints = new Set<string>();
  for (let i = 0; i < core.maps.length; i++) {
    const map = core.maps[i] as MapModel;
    if (!isPlainObject(map) || map.id !== `M0${i + 1}`) return fail("core-map-order", "Maps must be ordered M01 onward.");
    const expectedMap = { ...map } as unknown as Record<string, unknown>;
    if (!exactKeys(expectedMap, ["id", "kind", "widthCells", "heightCells", "ticksPerCell", "originE", "originN", "metresPerCell", "themeId", "landmarks"])) {
      return fail("core-map-fields", "Map has unexpected or missing fields.");
    }
    if (!Array.isArray(map.landmarks)) return fail("core-landmarks", "Landmarks must be an array.");
    for (const lm of map.landmarks) {
      if (!isPlainObject(lm) || !exactKeys(lm, ["id", "nameKey", "symbol", "point"])) {
        return fail("core-landmark-fields", "Landmark has unexpected or missing fields.");
      }
      const point = lm.point;
      if (!isPlainObject(point) || !exactKeys(point, ["e", "n"])) return fail("core-point-fields", "Point must contain only e and n.");
      if (!Number.isSafeInteger(point.e) || !Number.isSafeInteger(point.n)) return fail("core-point-integer", "Point coordinates must be integers.");
    }
    // Imported shape is now closed; semantic map checks run through the map validator.
    const mapCheck = validateMapViaActivity(map);
    if (!mapCheck.ok) return mapCheck;
    const fp = presentationFingerprint(map);
    if (fingerprints.has(fp)) return fail("core-duplicate-map", "Map presentations must be distinct within an activity.");
    fingerprints.add(fp);
  }

  const schedule = skillSchedule(config);
  const usedSignatures = new Set<string>();
  const gridLandmarksByMap = new Map<string, Set<string>>();
  const distancePairsByMap = new Map<string, Set<string>>();
  for (let i = 0; i < core.questions.length; i++) {
    const q = core.questions[i] as Question;
    if (!isPlainObject(q)) return fail("core-question-object", "Question must be an object.");
    if (q.id !== questionIdForIndex(i)) return fail("core-question-order", "Questions must be ordered Q01 onward.");
    const map = core.maps.find((m) => m.id === q.mapId);
    if (!map) return fail("core-question-map", "Question refers to a missing map.");
    const expectedMapIndex = Math.floor(i / 5);
    if (q.mapId !== `M0${expectedMapIndex + 1}`) return fail("core-map-question-schedule", "Each map must carry its five consecutive questions.");
    const expectedSkill = schedule[i]!;
    if (skillOfKind(q.kind) !== expectedSkill) return fail("core-skill-schedule", "Question skill does not follow the balanced schedule.");
    if (usedSignatures.has(questionSignature(q))) return fail("core-duplicate-question", "Duplicate question signature.");
    usedSignatures.add(questionSignature(q));

    const shape = validateQuestionShape(map, q, config);
    if (!shape.ok) return shape;

    if (q.kind === "read4" || q.kind === "read6" || q.kind === "locate4" || q.kind === "locate6") {
      const set = gridLandmarksByMap.get(map.id) ?? new Set<string>();
      if (set.has(q.landmark)) return fail("core-grid-repeat", "Grid questions on one map must use distinct landmarks.");
      set.add(q.landmark);
      gridLandmarksByMap.set(map.id, set);
    }
    if (q.kind === "compass" || q.kind === "bearing") {
      void orderedPairKey(q.from, q.to);
    }
    if (q.kind === "distance") {
      const set = distancePairsByMap.get(map.id) ?? new Set<string>();
      const key = unorderedPairKey(q.from, q.to);
      if (set.has(key)) return fail("core-distance-repeat", "Distance questions on one map must use distinct unordered pairs.");
      set.add(key);
      distancePairsByMap.set(map.id, set);
    }
  }

  for (const skill of config.skills) {
    if (!core.questions.some((q) => skillOfKind((q as Question).kind) === skill)) {
      return fail("core-skill-coverage", "Every selected skill must be represented.");
    }
  }
  // Unselected skills are excluded by the schedule check above.
  for (const skill of SKILLS) {
    if (!config.skills.includes(skill) && core.questions.some((q) => skillOfKind((q as Question).kind) === skill)) {
      return fail("core-unselected-skill", "An unselected skill appeared in the questions.");
    }
  }
  return { ok: true, value: core as unknown as ActivityCore };
}

// Local import indirection avoids a second circular module edge for shape validation.
import { validateMapModel } from "./map-validator";
function validateMapViaActivity(map: MapModel): Result<true> {
  return validateMapModel(map);
}

export function locateCoreForQuestion(core: ActivityCore, question: Question): MapModel {
  return findMap(core, question.mapId);
}
