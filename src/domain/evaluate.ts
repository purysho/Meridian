import { oppositeCompass } from "./bearing-catalogue";
import { isqrtBigInt } from "./distance";
import { inverseRef } from "./grid";
import type {
  Answer,
  Expected,
  HypothesisKey,
  MapModel,
  Outcome,
  Question
} from "./types";

function gcdBig(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function quantityFraction(answer: Extract<Answer, { kind: "quantity" }>): { n: bigint; d: bigint } {
  let n = BigInt(answer.numerator);
  let d = BigInt(answer.denominator);
  const g = gcdBig(n, d);
  n /= g;
  d /= g;
  return { n, d };
}

function equalsScaled(answer: Extract<Answer, { kind: "quantity" }>, scaled: number, places: number): boolean {
  const { n, d } = quantityFraction(answer);
  return n * 10n ** BigInt(places) === d * BigInt(scaled);
}

function equalsRational(answer: Extract<Answer, { kind: "quantity" }>, numerator: bigint, denominator: bigint): boolean {
  const { n, d } = quantityFraction(answer);
  return n * denominator === d * numerator;
}

function roundRationalHalfUp(n: bigint, d: bigint, places: number): bigint {
  if (d <= 0n || n < 0n) return -1n;
  const t = 10n ** BigInt(places);
  return (2n * n * t + d) / (2n * d);
}

function coarseRef(ref: string, format: 4 | 6): string {
  if (format === 4) return ref;
  return `${ref.slice(0, 2)}${ref.slice(3, 5)}`;
}

function adjacentCoarse(refA: string, refB: string, originE: number, originN: number): boolean {
  const a = { e: Number(refA.slice(0, 2)) - originE, n: Number(refA.slice(2, 4)) - originN };
  const b = { e: Number(refB.slice(0, 2)) - originE, n: Number(refB.slice(2, 4)) - originN };
  return Math.abs(a.e - b.e) + Math.abs(a.n - b.n) === 1;
}

function gridHypotheses(answerRef: string, expectedRef: string, format: 4 | 6, map: MapModel): HypothesisKey[] {
  const region = inverseRef(answerRef, map.originE, map.originN, format);
  if (!region) return ["grid-outside-map"];
  const keys: HypothesisKey[] = [];
  const half = answerRef.length / 2;
  const swapped = answerRef.slice(half) + answerRef.slice(0, half);
  if (swapped === expectedRef) keys.push("grid-swapped");
  if (format === 6 && coarseRef(answerRef, 6) === coarseRef(expectedRef, 6)) {
    keys.push("grid-coarse-right-tenth-wrong");
  }
  if (adjacentCoarse(coarseRef(answerRef, format), coarseRef(expectedRef, format), map.originE, map.originN)) {
    keys.push("grid-adjacent-cell");
  }
  return keys;
}

export function evaluateAnswer(
  question: Question,
  map: MapModel,
  expected: Expected,
  answer: Answer
): Outcome {
  if (expected.kind === "grid") {
    if (answer.kind !== "grid") throw new Error("Answer kind does not match grid question");
    const correct = answer.value === expected.value;
    return {
      correct,
      canonical: expected,
      hypothesisKeys: correct ? [] : gridHypotheses(answer.value, expected.value, expected.format, map)
    };
  }

  if (expected.kind === "compass") {
    if (answer.kind !== "compass") throw new Error("Answer kind does not match compass question");
    const correct = answer.value === expected.value;
    const keys: HypothesisKey[] = [];
    if (!correct && oppositeCompass(expected.value) === answer.value) keys.push("compass-opposite");
    return { correct, canonical: expected, hypothesisKeys: correct ? [] : keys };
  }

  if (expected.kind === "bearing") {
    if (answer.kind !== "bearing") throw new Error("Answer kind does not match bearing question");
    const error = Math.min(Math.abs(answer.degrees - expected.degrees), 360 - Math.abs(answer.degrees - expected.degrees));
    if (error <= expected.tolerance) {
      return { correct: true, canonical: expected, hypothesisKeys: [] };
    }
    const keys: HypothesisKey[] = [];
    const reverse = (expected.degrees + 180) % 360;
    const revErr = Math.min(Math.abs(answer.degrees - reverse), 360 - Math.abs(answer.degrees - reverse));
    const ccw = (360 - expected.degrees) % 360;
    const ccwErr = Math.min(Math.abs(answer.degrees - ccw), 360 - Math.abs(answer.degrees - ccw));
    if (revErr <= expected.tolerance) keys.push("bearing-reverse");
    if (ccwErr <= expected.tolerance) keys.push("bearing-counterclockwise");
    return { correct: false, canonical: expected, hypothesisKeys: keys };
  }

  if (answer.kind !== "quantity") throw new Error("Answer kind does not match quantity question");
  const correct = equalsScaled(answer, expected.scaled, expected.places);
  if (correct) return { correct: true, canonical: expected, hypothesisKeys: [] };

  const keys: HypothesisKey[] = [];

  if (question.kind === "distance") {
    const a = map.landmarks.find((l) => l.id === question.from);
    const b = map.landmarks.find((l) => l.id === question.to);
    if (!a || !b) throw new Error("Distance endpoints missing");
    const manhattanTicks = Math.abs(b.point.e - a.point.e) + Math.abs(b.point.n - a.point.n);
    const t = 10n ** BigInt(expected.places);
    const unitDenom = expected.unit === "m" ? 100n : expected.unit === "km" ? 100000n : 1n;
    const manhattanScaled = Number(
      (2n * BigInt(manhattanTicks) * BigInt(map.metresPerCell) * t + unitDenom) / (2n * unitDenom)
    );
    const straightScaled = expected.scaled;
    if (manhattanScaled !== straightScaled && equalsScaled(answer, manhattanScaled, 0)) {
      keys.push("distance-manhattan");
    }
  }

  if (question.kind === "scale_bar" || question.kind === "ratio_ground" || question.kind === "distance") {
    if (expected.unit === "m" || expected.unit === "km") {
      const { n, d } = quantityFraction(answer);
      const t = 10n ** BigInt(expected.places);
      // answer == expected × 1000  OR  answer == expected ÷ 1000
      const expectedTimes1000 = BigInt(expected.scaled) * 1000n;
      const expectedDiv1000 = BigInt(expected.scaled);
      const denom1000 = 1000n * t;
      if (
        (n * t === d * expectedTimes1000) ||
        (n * denom1000 === d * expectedDiv1000)
      ) {
        keys.push("unit-factor");
      }
    }
  }

  if (question.kind === "ratio_ground" && !keys.includes("unit-factor")) {
    const intermediateCm = BigInt(question.mapMm) * BigInt(question.ratio);
    if (equalsRational(answer, intermediateCm, 1n)) keys.push("ratio-intermediate-or-reciprocal");
  }
  if (question.kind === "ratio_map") {
    const groundCm = BigInt(question.groundMetres) * 100n;
    const multiplyInstead = groundCm * BigInt(question.ratio);
    if (equalsRational(answer, groundCm, 1n) || equalsRational(answer, multiplyInstead, 1n)) {
      keys.push("ratio-intermediate-or-reciprocal");
    }
  }

  const { n, d } = quantityFraction(answer);
  const rounded = roundRationalHalfUp(n, d, expected.places);
  if (rounded === BigInt(expected.scaled)) keys.push("rounding");

  return { correct: false, canonical: expected, hypothesisKeys: keys };
}

export function sqrtTickFloorText(squared: number): string {
  return isqrtBigInt(BigInt(squared)).toString();
}
