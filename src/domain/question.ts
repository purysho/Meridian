import { KEY_TO_LANDMARK, SKILL_LABELS } from "../content/content";
import {
  bearingDisplay,
  bearingOfVector,
  COMPASS_NAMES,
  compass4FromVector,
  compass8FromCertifiedBearing
} from "./bearing-catalogue";
import { canonicalStringify } from "./canonical";
import { formatScaled, roundedDistanceScaled, squaredTickDistance } from "./distance";
import { ref4, ref6, inverseRef } from "./grid";
import { quantityDisplay, ratioGroundScaled, ratioMapScaled, scaleBarScaled } from "./scale";
import type {
  ActivityCore,
  CompassAnswer,
  DerivedQuestion,
  Expected,
  Landmark,
  LandmarkId,
  MapModel,
  Point,
  Question,
  ResponseType,
  Skill
} from "./types";
import { LANDMARK_IDS } from "./types";

export type QuestionKind = Question["kind"];

export function skillOfKind(kind: QuestionKind): Skill {
  switch (kind) {
    case "read4":
    case "read6":
    case "locate4":
    case "locate6":
      return "grid";
    case "compass":
      return "compass";
    case "bearing":
      return "bearing";
    case "scale_bar":
    case "ratio_ground":
    case "ratio_map":
      return "scale";
    case "distance":
      return "distance";
  }
}

export function findMap(core: ActivityCore, mapId: string): MapModel {
  const map = core.maps.find((m) => m.id === mapId);
  if (!map) throw new Error(`Map not found: ${mapId}`);
  return map;
}

export function findLandmark(map: MapModel, id: LandmarkId): Landmark {
  const landmark = map.landmarks.find((l) => l.id === id);
  if (!landmark) throw new Error(`Landmark not found: ${id}`);
  return landmark;
}

export function landmarkLabel(lm: Landmark): string {
  const def = KEY_TO_LANDMARK[lm.nameKey];
  return `${def?.name ?? "Landmark"} (${lm.id})`;
}

export function landmarkName(lm: Landmark): string {
  return KEY_TO_LANDMARK[lm.nameKey]?.name ?? "Landmark";
}

export function vectorBetween(map: MapModel, from: LandmarkId, to: LandmarkId): { de: number; dn: number } {
  const a = findLandmark(map, from).point;
  const b = findLandmark(map, to).point;
  return { de: b.e - a.e, dn: b.n - a.n };
}

export function orderedPairKey(from: LandmarkId, to: LandmarkId): string {
  return `${from}${to}`;
}

export function unorderedPairKey(a: LandmarkId, b: LandmarkId): string {
  return a < b ? `${a}${b}` : `${b}${a}`;
}

export function questionSignature(q: Question | Omit<Question, "id">): string {
  const rest: Record<string, unknown> = { ...q };
  delete rest.id;
  return canonicalStringify(rest);
}

export function subtypeOf(q: Question): string {
  switch (q.kind) {
    case "read4":
    case "read6":
    case "locate4":
    case "locate6":
      return q.kind;
    case "compass":
      return `compass${q.mode}`;
    case "bearing": {
      const map = { from: q.from, to: q.to };
      return `${map.from}-${map.to}`;
    }
    case "scale_bar":
    case "ratio_ground":
    case "ratio_map":
      return q.kind;
    case "distance":
      return q.places === 2 || q.unit === "km" ? "distance-km" : "distance-m";
  }
}

function unitName(unit: string): string {
  if (unit === "m") return "metres";
  if (unit === "km") return "kilometres";
  return "centimetres";
}

function gridExplanation(point: Point, map: MapModel, format: 4 | 6): string[] {
  const ce = Math.floor(point.e / 100);
  const cn = Math.floor(point.n / 100);
  const east4 = String(map.originE + ce).padStart(2, "0");
  const north4 = String(map.originN + cn).padStart(2, "0");
  if (format === 4) {
    return [
      `Find the grid square containing the landmark's anchor dot.`,
      `Read the vertical grid line at the square's west side for the easting: ${east4}. Then read the horizontal line at its south side for the northing: ${north4}.`,
      `Put the easting first and keep leading zeros: ${east4} ${north4} → ${east4}${north4}.`
    ];
  }
  const fe = Math.floor(point.e / 10);
  const fn = Math.floor(point.n / 10);
  const subE = fe - ce * 10;
  const subN = fn - cn * 10;
  const east6 = String(10 * map.originE + fe).padStart(3, "0");
  const north6 = String(10 * map.originN + fn).padStart(3, "0");
  return [
    `The landmark's anchor dot is inside coarse square ${east4}${north4}.`,
    `Imagine splitting that square into 10 equal columns and 10 equal rows. Count tenths east from the west edge: ${subE}. Count tenths north from the south edge: ${subN}.`,
    `Combine each border label with its tenth: easting ${east6}, northing ${north6}. Easting comes first: ${east6}${north6}.`
  ];
}

function regionOfPoint(point: Point, format: 4 | 6): { e: number; n: number; size: 100 | 10 } {
  if (format === 4) return { e: Math.floor(point.e / 100) * 100, n: Math.floor(point.n / 100) * 100, size: 100 };
  return { e: Math.floor(point.e / 10) * 10, n: Math.floor(point.n / 10) * 10, size: 10 };
}

export function deriveFromQuestion(map: MapModel, question: Question): DerivedQuestion {
  const skill = skillOfKind(question.kind);
  const base = { question, map, skill };
  switch (question.kind) {
    case "read4":
    case "read6":
    case "locate4":
    case "locate6": {
      const lm = findLandmark(map, question.landmark);
      const format: 4 | 6 = question.kind === "read4" || question.kind === "locate4" ? 4 : 6;
      const value = format === 4 ? ref4(lm.point, map.originE, map.originN) : ref6(lm.point, map.originE, map.originN);
      const region = regionOfPoint(lm.point, format);
      const expected: Expected = { kind: "grid", format, value };
      const isRead = question.kind === "read4" || question.kind === "read6";
      const prompt = isRead
        ? `What is the ${format === 4 ? "four" : "six"}-figure grid reference for ${landmarkName(lm)} (${lm.id})?`
        : `Select ${format === 4 ? "grid square" : "the small square identified by"} ${value}.`;
      const responseType: ResponseType = format === 4 ? "grid4" : "grid6";
      const explain = gridExplanation(lm.point, map, format);
      const explanation = isRead
        ? explain
        : [
            `${format === 4 ? "Grid square" : "Small square"} ${value} starts at its south-west corner.`,
            explain[1] ?? explain[0]!,
            explanationRegionLine(region)
          ];
      return {
        ...base,
        expected,
        responseType,
        prompt,
        responseLabel: isRead
          ? `${format === 4 ? "Four" : "Six"}-figure grid reference`
          : `Selected ${format === 4 ? "grid square" : "small square"}`,
        responseHelp: isRead
          ? `Type ${format} digits. Eastings come first, then northings. Keep leading zeros; one space between the two parts is optional.`
          : `Choose the ${format === 4 ? "main grid square" : "small tenth-square"} on the map or in the grid controls, then select Confirm selection.`,
        formatHint: `Use ${format} digits, eastings first and northings second. Keep any leading zero.`,
        explanation,
        answerLine: value,
        reveals: { kind: question.kind, point: lm.point, region }
      };
    }
    case "compass": {
      const from = findLandmark(map, question.from);
      const to = findLandmark(map, question.to);
      const { de, dn } = vectorBetween(map, question.from, question.to);
      let value: CompassAnswer | null;
      if (question.mode === 4) {
        value = compass4FromVector(de, dn);
      } else {
        const b = bearingOfVector(de, dn);
        value = b === null ? null : compass8FromCertifiedBearing(b);
      }
      if (!value) throw new Error("Compass vector does not yield a certified direction");
      const expected: Expected = { kind: "compass", value };
      const eastWest = de === 0 ? "no east or west movement" : `${Math.abs(de)} ticks ${de > 0 ? "east" : "west"}`;
      const northSouth = dn === 0 ? "no north or south movement" : `${Math.abs(dn)} ticks ${dn > 0 ? "north" : "south"}`;
      return {
        ...base,
        expected,
        responseType: question.mode === 4 ? "compass4" : "compass8",
        prompt: `In which compass direction is ${landmarkLabel(to)} from ${landmarkLabel(from)}?`,
        responseLabel: "Compass direction",
        responseHelp: "Choose one direction. Each choice shows its full name and abbreviation.",
        formatHint: "Choose one of the compass directions shown.",
        explanation: [
          `Start at ${from.id}, ${landmarkName(from)}, and face north (up on the map).`,
          `Move from ${from.id} to ${to.id}: ${eastWest} and ${northSouth}.`,
          `That arrow points ${value === "N" ? "north" : value === "E" ? "east" : value === "S" ? "south" : value === "W" ? "west" : COMPASS_NAMES[value].toLowerCase()}. Answer: ${value} (${COMPASS_NAMES[value]}).`
        ],
        answerLine: `${value} · ${COMPASS_NAMES[value]}`,
        reveals: { kind: "compass", from: from.point, to: to.point, compass: value }
      };
    }
    case "bearing": {
      const from = findLandmark(map, question.from);
      const to = findLandmark(map, question.to);
      const { de, dn } = vectorBetween(map, question.from, question.to);
      const b = bearingOfVector(de, dn);
      if (b === null) throw new Error("Off-catalogue bearing");
      const expected: Expected = { kind: "bearing", degrees: b, tolerance: 2 };
      return {
        ...base,
        expected,
        responseType: "bearing",
        prompt: `Start at ${landmarkLabel(from)}. What is the three-figure grid bearing of ${landmarkLabel(to)} from ${landmarkLabel(from)}? Give the answer to the nearest degree (within 2° is accepted).`,
        responseLabel: "Three-figure grid bearing",
        responseHelp: "Enter a whole number of degrees from 0 to 360. North is 000°. Write 360 if you prefer; it is treated as 000°.",
        formatHint: "Enter a whole angle from 0 to 360. We write north as 000°.",
        explanation: [
          `Start at ${from.id} and draw the north ray straight up. The bearing turns clockwise from that ray to the line towards ${to.id}.`,
          `The line from ${from.id} to ${to.id} goes ${Math.abs(de)} ticks ${de >= 0 ? "east" : "west"} and ${Math.abs(dn)} ticks ${dn >= 0 ? "north" : "south"}.`,
          `On this map's grid, that direction has the certified three-figure grid bearing ${bearingDisplay(b)}. The key uses the exact whole degree; practice answers within 2° are accepted.`
        ],
        answerLine: `${bearingDisplay(b)} (within 2° accepted)`,
        reveals: { kind: "bearing", from: from.point, to: to.point, bearing: b }
      };
    }
    case "scale_bar": {
      const scaled = scaleBarScaled(question.cells, map.metresPerCell, question.unit, question.places);
      const expected: Expected = {
        kind: "quantity",
        scaled,
        places: question.places,
        unit: question.unit,
        display: quantityDisplay(scaled, question.places, question.unit)
      };
      const ground = question.cells * map.metresPerCell;
      const conversion =
        question.unit === "km"
          ? ` Convert to kilometres: ${ground} ÷ 1000 = ${formatScaled(scaled, question.places)} km.`
          : "";
      return {
        ...base,
        expected,
        responseType: "quantity",
        prompt: `One grid square represents ${map.metresPerCell} m. What ground distance do ${question.cells} grid square${question.cells === 1 ? "" : "s"} represent? Give the answer in ${unitName(question.unit)}${question.unit === "km" ? " to 2 decimal places" : " as a whole number"}.`,
        responseLabel: `Distance in ${unitName(question.unit)}`,
        responseHelp: `Enter a number in ${question.unit}. You may include the unit ${question.unit} after the number.`,
        formatHint: `Enter a number in ${question.unit}. Do not change the stated unit.`,
        explanation: [
          `The legend gives the scale for one grid square: ${map.metresPerCell} m.`,
          `Multiply by the number of squares: ${question.cells} × ${map.metresPerCell} m = ${ground} m.${conversion}`,
          `Answer: ${quantityDisplay(scaled, question.places, question.unit)}.`
        ],
        answerLine: expected.display,
        reveals: { kind: "scale_bar" }
      };
    }
    case "ratio_ground": {
      const scaled = ratioGroundScaled(question.ratio, question.mapMm, question.unit, question.places);
      const expected: Expected = {
        kind: "quantity",
        scaled,
        places: question.places,
        unit: question.unit,
        display: quantityDisplay(scaled, question.places, question.unit)
      };
      const cm = question.mapMm / 10;
      const groundCm = (question.mapMm * question.ratio) / 10;
      const conversion =
        question.unit === "km"
          ? `${groundCm.toLocaleString("en-GB")} cm ÷ 100,000 = ${formatScaled(scaled, question.places)} km.`
          : `${groundCm.toLocaleString("en-GB")} cm ÷ 100 = ${formatScaled(scaled, question.places)} m.`;
      return {
        ...base,
        expected,
        responseType: "quantity",
        prompt: `In a separate paper-map example at a scale of 1:${question.ratio.toLocaleString("en-GB")}, a line measures ${cm} cm. What ground distance is this in ${unitName(question.unit)}? Give the answer ${question.unit === "km" ? "to 2 decimal places" : "as a whole number"}.`,
        responseLabel: `Ground distance in ${unitName(question.unit)}`,
        responseHelp: `Enter a number in ${question.unit}. You may include the unit ${question.unit} after the number.`,
        formatHint: `Enter a number in ${question.unit}. Do not change the stated unit.`,
        explanation: [
          `A ratio scale of 1:${question.ratio.toLocaleString("en-GB")} means 1 unit on the paper represents ${question.ratio.toLocaleString("en-GB")} of the same units on the ground.`,
          `${cm} cm × ${question.ratio.toLocaleString("en-GB")} = ${groundCm.toLocaleString("en-GB")} cm.`,
          `Convert to the requested unit: ${conversion} Answer: ${expected.display}.`
        ],
        answerLine: expected.display,
        reveals: { kind: "ratio_ground" }
      };
    }
    case "ratio_map": {
      const scaled = ratioMapScaled(question.ratio, question.groundMetres, question.places);
      const expected: Expected = {
        kind: "quantity",
        scaled,
        places: question.places,
        unit: "cm",
        display: quantityDisplay(scaled, question.places, "cm")
      };
      const groundCm = question.groundMetres * 100;
      return {
        ...base,
        expected,
        responseType: "quantity",
        prompt: `On a separate paper map at a scale of 1:${question.ratio.toLocaleString("en-GB")}, the ground distance is ${question.groundMetres.toLocaleString("en-GB")} m. How many centimetres long is the line on that paper map? Give the answer to 1 decimal place.`,
        responseLabel: "Map length in centimetres",
        responseHelp: "Enter a number in cm. You may include the unit cm after the number.",
        formatHint: "Enter a number in cm. Do not change the stated unit.",
        explanation: [
          `First make the units the same. ${question.groundMetres.toLocaleString("en-GB")} m = ${groundCm.toLocaleString("en-GB")} cm.`,
          `At 1:${question.ratio.toLocaleString("en-GB")}, the paper length is the ground length divided by ${question.ratio.toLocaleString("en-GB")}.`,
          `${groundCm.toLocaleString("en-GB")} cm ÷ ${question.ratio.toLocaleString("en-GB")} = ${expected.display}.`
        ],
        answerLine: expected.display,
        reveals: { kind: "ratio_map" }
      };
    }
    case "distance": {
      const from = findLandmark(map, question.from);
      const to = findLandmark(map, question.to);
      const de = to.point.e - from.point.e;
      const dn = to.point.n - from.point.n;
      const S = squaredTickDistance(de, dn);
      const scaled = roundedDistanceScaled(S, map.metresPerCell, question.unit, question.places);
      const expected: Expected = {
        kind: "quantity",
        scaled,
        places: question.places,
        unit: question.unit,
        display: quantityDisplay(scaled, question.places, question.unit)
      };
      const metres2 = roundedDistanceScaled(S, map.metresPerCell, "m", 2);
      const metresText = `${formatScaled(metres2, 2)} m`;
      const axis = de === 0 || dn === 0;
      return {
        ...base,
        expected,
        responseType: "quantity",
        prompt: `What is the straight-line ground distance from ${landmarkLabel(from)} to ${landmarkLabel(to)}? Give the answer in ${unitName(question.unit)} to ${question.places === 0 ? "the nearest metre" : `the nearest ${question.places === 1 ? "0.1" : "0.01"} ${question.unit}`}.`,
        responseLabel: `Straight-line distance in ${unitName(question.unit)}`,
        responseHelp: `Measure the straight line between the two anchor dots—not a route along grid lines. Enter a number in ${question.unit}; the unit ${question.unit} may follow the number.`,
        formatHint: `Enter a number in ${question.unit}. Do not change the stated unit.`,
        explanation: [
          `Start at ${from.id} and join the anchor dots at ${from.id} and ${to.id} with one straight line.`,
          axis
            ? `The change is ${Math.abs(de)} ticks east–west and ${Math.abs(dn)} ticks north–south, so the squared tick length is ${Math.abs(de)}² + ${Math.abs(dn)}² = ${S}.`
            : `The change is ${Math.abs(de)} ticks east–west and ${Math.abs(dn)} ticks north–south. Using Pythagoras, the squared tick length is ${Math.abs(de)}² + ${Math.abs(dn)}² = ${S}.`,
          `Using the scale 1 grid square (100 ticks) = ${map.metresPerCell} m: √${S} × ${map.metresPerCell} ÷ 100 metres ≈ ${metresText}. Applying the requested rounding gives ${expected.display}.`
        ],
        answerLine: expected.display,
        reveals: { kind: "distance", from: from.point, to: to.point }
      };
    }
  }
}

function explanationRegionLine(region: { e: number; n: number; size: number }): string {
  return region.size === 100
    ? `The revealed square has its south-west corner at local grid (${region.e}, ${region.n}) and covers 100 × 100 ticks.`
    : `The revealed small square has its south-west corner at local grid (${region.e}, ${region.n}) and covers 10 × 10 ticks; the landmark anchor dot sits at its centre.`;
}

export function deriveQuestion(core: ActivityCore, questionId: string): DerivedQuestion {
  const question = core.questions.find((q) => q.id === questionId);
  if (!question) throw new Error(`Question not found: ${questionId}`);
  return deriveFromQuestion(findMap(core, question.mapId), question);
}

export function expectedFor(core: ActivityCore, questionId: string): Expected {
  return deriveQuestion(core, questionId).expected;
}

export function allQuestionsInOrder(core: ActivityCore): Question[] {
  return [...core.questions].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function landmarkIds(): readonly LandmarkId[] {
  return LANDMARK_IDS;
}

export function skillLabelForKind(kind: QuestionKind): string {
  return SKILL_LABELS[skillOfKind(kind)];
}

export function inverseExpectedRegion(expected: Expected, map: MapModel) {
  if (expected.kind !== "grid") return null;
  return inverseRef(expected.value, map.originE, map.originN, expected.format);
}
