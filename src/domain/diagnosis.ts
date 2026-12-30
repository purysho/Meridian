import type { DerivedQuestion, HypothesisKey, Outcome } from "./types";

export const HYPOTHESIS_COPY: Readonly<Record<HypothesisKey, string>> = {
  "grid-swapped":
    "You may have read the northing first. Try the eastings before the northings: vertical grid line first, then horizontal grid line.",
  "grid-coarse-right-tenth-wrong":
    "You have identified the main square. Check the tenths inside it: count east, then north, and remember the landmark dot is in the middle of its small square.",
  "grid-adjacent-cell":
    "Check which side of the grid line the anchor dot is on. The square is named by its west and south edges.",
  "grid-outside-map":
    "That area is not inside this map. Check the border labels at the left and bottom edges.",
  "compass-opposite":
    "Check which landmark you are starting from. The question says ‘from’ the first landmark.",
  "bearing-reverse":
    "You may have measured towards the starting point. Start at the landmark named after ‘from’ and draw the north ray there.",
  "bearing-counterclockwise":
    "Check the direction in which bearings increase: clockwise from north.",
  "distance-manhattan":
    "This is the distance if you add both axis changes. The question asks for the straight line from anchor to anchor.",
  "unit-factor":
    "Check how many metres make one kilometre. The requested unit is printed beside the answer box.",
  "ratio-intermediate-or-reciprocal":
    "Check whether you are finding the ground length or the smaller map length, then convert the units before dividing or multiplying by the scale ratio.",
  "rounding":
    "You are close. The question asks for the stated precision; keep the full value until the final rounding step.",
  generic: "There are several ways to get this answer. Check the starting point, the map key or scale, and the question’s unit."
};

const GENERIC_BY_SKILL: Readonly<Record<DerivedQuestion["skill"], string>> = {
  grid: "Not quite. Read the easting from the vertical line first, then the northing from the horizontal line. Keep any leading zeros.",
  compass: "Not quite. Start at the first landmark, check the north arrow, and look at both the east–west and north–south changes.",
  bearing: "Not quite. Start at the landmark named after ‘from’, draw north, and turn clockwise to the line towards the other landmark.",
  scale: "Not quite. Check the map key or ratio, make the units match, and check whether the answer should be larger or smaller than the given length.",
  distance: "Not quite. Join the two anchor dots with a straight line, use the scale, and check the requested unit and rounding."
};

export function chooseFeedbackKey(outcome: Outcome): HypothesisKey {
  if (outcome.correct) return "generic";
  if (outcome.hypothesisKeys.length === 1) return outcome.hypothesisKeys[0]!;
  return "generic";
}

export function feedbackMessage(derived: DerivedQuestion, outcome: Outcome): string {
  if (outcome.correct) return "Correct. Your answer matches the map geometry.";
  if (outcome.hypothesisKeys.length === 1) return HYPOTHESIS_COPY[outcome.hypothesisKeys[0]!];
  if (outcome.hypothesisKeys.length > 1) return HYPOTHESIS_COPY.generic;
  return GENERIC_BY_SKILL[derived.skill];
}
