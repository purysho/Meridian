import { describe, expect, it } from "vitest";
import { parseAnswer } from "../../src/domain/answer-parser";
import { evaluateAnswer } from "../../src/domain/evaluate";
import { createPracticeState, reducePractice, restorePracticeState, summarizePractice } from "../../src/domain/practice";
import type { ActivityCore, Expected, MapModel, Question } from "../../src/domain/types";

const map: MapModel = {
  id: "M01",
  kind: "fictional-local",
  widthCells: 6,
  heightCells: 6,
  ticksPerCell: 100,
  originE: 2,
  originN: 7,
  metresPerCell: 500,
  themeId: "field",
  landmarks: [
    { id: "A", nameKey: "field-school", symbol: "school", point: { e: 55, n: 155 } },
    { id: "B", nameKey: "field-library", symbol: "library", point: { e: 155, n: 155 } },
    { id: "C", nameKey: "field-park", symbol: "park", point: { e: 355, n: 155 } },
    { id: "D", nameKey: "field-hall", symbol: "hall", point: { e: 455, n: 155 } },
    { id: "E", nameKey: "field-garden", symbol: "garden", point: { e: 255, n: 355 } },
    { id: "F", nameKey: "field-tower", symbol: "tower", point: { e: 455, n: 455 } }
  ]
};

function q(partial: Partial<Question> & Pick<Question, "kind">): Question {
  return { id: "Q01", mapId: "M01", ...partial } as Question;
}

describe("typed parsers", () => {
  it("grid parser accepts exact lengths, optional single space and ASCII surrounding whitespace", () => {
    const expected: Expected = { kind: "grid", format: 4, value: "0309" };
    expect(parseAnswer("03 09", expected, "grid4")).toEqual({ state: "valid", answer: { kind: "grid", value: "0309" } });
    expect(parseAnswer(" 0309 ", expected, "grid4")).toEqual({ state: "valid", answer: { kind: "grid", value: "0309" } });
    expect(parseAnswer("030900", expected, "grid4").state).toBe("invalid");
    for (const bad of ["309", "-309", "03,09", "03  09", "", "03-09"]) {
      expect(parseAnswer(bad, expected, "grid4").state).toBe("invalid");
    }
  });

  it("G26: bearing notation accepts whole 0..360 with optional degree sign; 360 maps to 000", () => {
    const expected: Expected = { kind: "bearing", degrees: 27, tolerance: 2 };
    for (const bad of ["361", "-1", "27.5", "", "27.0°", "1e2"]) {
      expect(parseAnswer(bad, expected, "bearing").state).toBe("invalid");
    }
    expect(parseAnswer("27°", expected, "bearing")).toEqual({ state: "valid", answer: { kind: "bearing", degrees: 27 } });
    expect(parseAnswer("360", expected, "bearing")).toEqual({ state: "valid", answer: { kind: "bearing", degrees: 0 } });
    expect(parseAnswer("027", expected, "bearing")).toEqual({ state: "valid", answer: { kind: "bearing", degrees: 27 } });
  });

  it("G31/G37/G38: quantity parser separates syntax, unit mismatch and valid wrong zero", () => {
    const expected: Expected = { kind: "quantity", scaled: 250, places: 2, unit: "km", display: "2.50 km" };
    const ok = parseAnswer("2.50 km", expected, "quantity");
    expect(ok.state).toBe("valid");
    const noSuffix = parseAnswer("2.5", expected, "quantity");
    expect(noSuffix).toEqual(ok);
    const mismatch = parseAnswer("2500 m", expected, "quantity");
    expect(mismatch.state === "invalid" && mismatch.issue.code).toBe("unit-mismatch");
    for (const bad of ["1e3", "1,000", ".5", "NaN", "-1", "+2", "2.5000", "2.5.1"]) {
      const result = parseAnswer(bad, expected, "quantity");
      expect(result.state === "invalid" && result.issue.code).toBe("quantity-format");
    }
    const zero = parseAnswer("0", expected, "quantity");
    expect(zero.state).toBe("valid");
    if (zero.state === "valid") {
      expect(evaluateAnswer(q({ kind: "distance", from: "A", to: "F", unit: "km", places: 2 }), map, expected, zero.answer).correct).toBe(false);
    }
  });

  it("accepts full compass names only from the closed alias table", () => {
    const expected: Expected = { kind: "compass", value: "NE" };
    expect(parseAnswer("north east", expected, "compass8")).toEqual({ state: "valid", answer: { kind: "compass", value: "NE" } });
    expect(parseAnswer("NE", expected, "compass8").state).toBe("valid");
    expect(parseAnswer("up-right", expected, "compass8").state).toBe("invalid");
  });
});

describe("G24/G25/G41/G42 bearing and practice marking", () => {
  it("bearing check uses circular tolerance and 360 equals 000", () => {
    const question = q({ kind: "bearing", from: "A", to: "B" });
    const expected: Expected = { kind: "bearing", degrees: 0, tolerance: 2 };
    for (const entered of ["358", "359", "360", "0", "2"]) {
      const parsed = parseAnswer(entered, expected, "bearing");
      expect(parsed.state).toBe("valid");
      if (parsed.state === "valid") expect(evaluateAnswer(question, map, expected, parsed.answer).correct).toBe(true);
    }
    const wrong = parseAnswer("3", expected, "bearing");
    expect(wrong.state).toBe("valid");
    if (wrong.state === "valid") expect(evaluateAnswer(question, map, expected, wrong.answer).correct).toBe(false);
  });

  it("distinguishes valid wrong, near-tolerance accepted and canonical display", () => {
    const expected: Expected = { kind: "bearing", degrees: 27, tolerance: 2 };
    const question = q({ kind: "bearing", from: "A", to: "E" });
    for (const [entered, correct] of [["25", true], ["26", true], ["29", true], ["30", false]] as const) {
      const parsed = parseAnswer(entered, expected, "bearing");
      if (parsed.state !== "valid") throw new Error("expected valid");
      expect(evaluateAnswer(question, map, expected, parsed.answer).correct).toBe(correct);
    }
  });

  it("quantity equivalent forms and unit-factor / rounding hypotheses", () => {
    const question = q({ kind: "distance", from: "A", to: "F", unit: "km", places: 1 });
    // A(55,155) -> F(455,455): 400 east, 300 north = 500 ticks = 5 cells at 500 m = 2.5 km.
    const expected: Expected = { kind: "quantity", scaled: 25, places: 1, unit: "km", display: "2.5 km" };
    const exact = parseAnswer("2.50 km", expected, "quantity");
    if (exact.state !== "valid") throw new Error("expected valid");
    expect(evaluateAnswer(question, map, expected, exact.answer).correct).toBe(true);

    const manhattan = parseAnswer("35", expected, "quantity"); // 7 cells = 3.5 km
    if (manhattan.state !== "valid") throw new Error("expected valid");
    const mOutcome = evaluateAnswer(question, map, expected, manhattan.answer);
    expect(mOutcome.correct).toBe(false);
    expect(mOutcome.hypothesisKeys).toContain("distance-manhattan");

    const unitFactor = parseAnswer("2500", expected, "quantity");
    if (unitFactor.state !== "valid") throw new Error("expected valid");
    expect(evaluateAnswer(question, map, expected, unitFactor.answer).hypothesisKeys).toContain("unit-factor");

    const rounding = parseAnswer("2.47", expected, "quantity");
    if (rounding.state !== "valid") throw new Error("expected valid");
    expect(evaluateAnswer(question, map, expected, rounding.answer).hypothesisKeys).toContain("rounding");
  });

  it("grid, compass and bearing wrong-answer patterns are conditional and never forced", () => {
    const gridExp: Expected = { kind: "grid", format: 6, value: "033098" };
    const gridQ = q({ kind: "read6", landmark: "A" });
    const swappedMap: MapModel = { ...map, originN: 2 };
    const swappedExp: Expected = { kind: "grid", format: 4, value: "0305" };
    const swapped = parseAnswer("0503", swappedExp, "grid4");
    if (swapped.state !== "valid") throw new Error("valid expected");
    expect(evaluateAnswer(q({ kind: "read4", landmark: "A" }), swappedMap, swappedExp, swapped.answer).hypothesisKeys).toContain("grid-swapped");
    const coarseRight = parseAnswer("033099", gridExp, "grid6");
    if (coarseRight.state !== "valid") throw new Error("valid expected");
    expect(evaluateAnswer(gridQ, map, gridExp, coarseRight.answer).hypothesisKeys).toContain("grid-coarse-right-tenth-wrong");
    const outside = parseAnswer("999999", gridExp, "grid6");
    if (outside.state !== "valid") throw new Error("valid expected");
    expect(evaluateAnswer(gridQ, map, gridExp, outside.answer).hypothesisKeys).toEqual(["grid-outside-map"]);

    const compassExp: Expected = { kind: "compass", value: "NE" };
    const compassQ = q({ kind: "compass", from: "A", to: "E", mode: 8 });
    expect(
      evaluateAnswer(compassQ, map, compassExp, { kind: "compass", value: "SW" }).hypothesisKeys
    ).toEqual(["compass-opposite"]);
    expect(
      evaluateAnswer(compassQ, map, compassExp, { kind: "compass", value: "E" }).hypothesisKeys
    ).toEqual([]);

    const bearingExp: Expected = { kind: "bearing", degrees: 27, tolerance: 2 };
    const bearingQ = q({ kind: "bearing", from: "A", to: "E" });
    expect(
      evaluateAnswer(bearingQ, map, bearingExp, { kind: "bearing", degrees: 207 }).hypothesisKeys
    ).toContain("bearing-reverse");
    expect(
      evaluateAnswer(bearingQ, map, bearingExp, { kind: "bearing", degrees: 333 }).hypothesisKeys
    ).toContain("bearing-counterclockwise");
  });
});

describe("practice reducer summary and assistance history", () => {
  const core: ActivityCore = {
    schema: "MR-ACT-1",
    config: {
      generator: "MR-GEN-1",
      marking: "MR-MARK-1",
      content: "MR-CONTENT-1",
      seed: 42,
      level: 2,
      skills: ["bearing"],
      count: 5
    },
    maps: [map],
    questions: [
      q({ id: "Q01", kind: "bearing", from: "A", to: "B" }),
      q({ id: "Q02", kind: "bearing", from: "A", to: "E" }),
      q({ id: "Q03", kind: "bearing", from: "B", to: "E" }),
      q({ id: "Q04", kind: "bearing", from: "C", to: "E" }),
      q({ id: "Q05", kind: "bearing", from: "A", to: "F" })
    ]
  };
  const digest = "a".repeat(64);

  it("G41/G42: first valid is immutable; hint/reveal/skip are disclosed, not penalties", () => {
    let state = createPracticeState(core, digest);
    // Q01: first valid wrong, retry correct without aids.
    state = reducePractice(state, { type: "validAnswer", qid: "Q01", answer: { kind: "bearing", degrees: 180 }, correct: false }, 5);
    state = reducePractice(state, { type: "validAnswer", qid: "Q01", answer: { kind: "bearing", degrees: 90 }, correct: true }, 5);
    // Q02: hint before first valid, then correct.
    state = reducePractice(state, { type: "support", qid: "Q02", kind: "hint" }, 5);
    state = reducePractice(state, { type: "validAnswer", qid: "Q02", answer: { kind: "bearing", degrees: 45 }, correct: true }, 5);
    // Q03: reveal before response.
    state = reducePractice(state, { type: "reveal", qid: "Q03" }, 5);
    state = reducePractice(state, { type: "validAnswer", qid: "Q03", answer: { kind: "bearing", degrees: 27 }, correct: true }, 5);
    // Q04: skipped, no response.
    state = reducePractice(state, { type: "skip", qid: "Q04" }, 5);
    // Q05: untouched.
    const summary = summarizePractice(core, state);
    expect(summary.all).toEqual({
      independentCorrect: 0,
      independentWrong: 1,
      aidedCorrect: 1,
      aidedWrong: 0,
      revealed: 1,
      skipped: 1,
      notAttempted: 1,
      total: 5
    });
    expect(summary.independentDenominator).toBe(1);
    expect(summary.flags.laterCorrected).toBe(1);
    expect(summary.flags.eventualCorrect).toBe(3);

    // Support after first valid never rewrites the independent first response.
    state = reducePractice(state, { type: "support", qid: "Q01", kind: "bearingGuide" }, 5);
    expect(state.items.Q01!.firstValid).toEqual({ answer: { kind: "bearing", degrees: 180 }, correct: false });
    expect(state.items.Q01!.supportBeforeFirst).toEqual([]);
    expect(state.items.Q01!.supportAfterFirst).toEqual(["bearingGuide"]);

    const restored = restorePracticeState(core, digest, JSON.parse(JSON.stringify(state)));
    expect(restored).not.toBeNull();
    expect(summarizePractice(core, restored!).all).toEqual(summary.all);
  });

  it("skip then independent correct counts first valid independently and keeps skipped flag", () => {
    let state = createPracticeState(core, digest);
    state = reducePractice(state, { type: "skip", qid: "Q01" }, 5);
    state = reducePractice(state, { type: "validAnswer", qid: "Q01", answer: { kind: "bearing", degrees: 90 }, correct: true }, 5);
    const summary = summarizePractice(core, state);
    expect(summary.all.independentCorrect).toBe(1);
    expect(summary.all.skipped).toBe(0);
    expect(summary.flags.everSkipped).toBe(1);
  });

  it("caps valid attempts at ten without changing the verdict rule", () => {
    let state = createPracticeState(core, digest);
    for (let i = 0; i < 12; i++) {
      state = reducePractice(state, { type: "validAnswer", qid: "Q01", answer: { kind: "bearing", degrees: 180 }, correct: false }, 5);
    }
    expect(state.items.Q01!.validAttemptCount).toBe(10);
    expect(state.items.Q01!.firstValid?.correct).toBe(false);
    expect(restorePracticeState(core, digest, state)).not.toBeNull();
  });

  it("restore rejects tampered verdicts", () => {
    const state = createPracticeState(core, digest);
    const tampered = JSON.parse(JSON.stringify(state));
    tampered.items.Q01.firstValid = { answer: { kind: "bearing", degrees: 180 }, correct: true };
    tampered.items.Q01.lastValid = { answer: { kind: "bearing", degrees: 180 }, correct: true };
    tampered.items.Q01.validAttemptCount = 1;
    expect(restorePracticeState(core, digest, tampered)).toBeNull();
  });
});
