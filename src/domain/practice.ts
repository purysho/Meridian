import { evaluateAnswer } from "./evaluate";
import { deriveQuestion } from "./question";
import type { ActivityCore, Answer, Outcome, Skill } from "./types";

export const PRACTICE_SCHEMA = "MR-PRACTICE-1" as const;
export const MAX_VALID_ATTEMPTS_PER_ITEM = 10;

export const SUPPORT_KINDS = [
  "hint",
  "tenthOverlay",
  "compassGuide",
  "bearingGuide",
  "ruler",
  "preciseCoordinates"
] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

export type ValidAttempt = {
  answer: Answer;
  correct: boolean;
};

export type ItemState = {
  qid: string;
  supportBeforeFirst: SupportKind[];
  supportAfterFirst: SupportKind[];
  firstValid: ValidAttempt | null;
  lastValid: ValidAttempt | null;
  validAttemptCount: number;
  everRevealed: boolean;
  revealBeforeFirst: boolean;
  everSkipped: boolean;
  skippedBeforeFirst: boolean;
};

export type PracticeState = {
  schema: typeof PRACTICE_SCHEMA;
  digest: string;
  currentIndex: number;
  completed: boolean;
  items: Record<string, ItemState>;
};

export type PracticeAction =
  | { type: "move"; index: number }
  | { type: "finish" }
  | { type: "skip"; qid: string }
  | { type: "reveal"; qid: string }
  | { type: "support"; qid: string; kind: SupportKind }
  | { type: "validAnswer"; qid: string; answer: Answer; correct: boolean };

export type ItemCategory =
  | "independent-correct"
  | "independent-wrong"
  | "aided-correct"
  | "aided-wrong"
  | "revealed"
  | "skipped"
  | "not-attempted";

export type CategoryCounts = {
  independentCorrect: number;
  independentWrong: number;
  aidedCorrect: number;
  aidedWrong: number;
  revealed: number;
  skipped: number;
  notAttempted: number;
  total: number;
};

export type PracticeSummary = {
  all: CategoryCounts;
  independentDenominator: number;
  independentCorrect: number;
  perSkill: Record<Skill, CategoryCounts>;
  flags: {
    laterCorrected: number;
    eventualCorrect: number;
    everRevealed: number;
    everSkipped: number;
    anySupport: number;
  };
};

function cloneItem(item: ItemState): ItemState {
  return {
    ...item,
    supportBeforeFirst: [...item.supportBeforeFirst],
    supportAfterFirst: [...item.supportAfterFirst],
    firstValid: item.firstValid ? { ...item.firstValid, answer: { ...item.firstValid.answer } as Answer } : null,
    lastValid: item.lastValid ? { ...item.lastValid, answer: { ...item.lastValid.answer } as Answer } : null
  };
}

function emptyItem(qid: string): ItemState {
  return {
    qid,
    supportBeforeFirst: [],
    supportAfterFirst: [],
    firstValid: null,
    lastValid: null,
    validAttemptCount: 0,
    everRevealed: false,
    revealBeforeFirst: false,
    everSkipped: false,
    skippedBeforeFirst: false
  };
}

export function createPracticeState(core: ActivityCore, digest: string): PracticeState {
  const items: Record<string, ItemState> = {};
  for (const q of core.questions) items[q.id] = emptyItem(q.id);
  return { schema: PRACTICE_SCHEMA, digest, currentIndex: 0, completed: false, items };
}

function withItem(state: PracticeState, qid: string, update: (item: ItemState) => ItemState): PracticeState {
  const current = state.items[qid];
  if (!current) return state;
  return { ...state, items: { ...state.items, [qid]: update(cloneItem(current)) } };
}

export function reducePractice(
  state: PracticeState,
  action: PracticeAction,
  totalQuestions: number
): PracticeState {
  switch (action.type) {
    case "move": {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= totalQuestions) return state;
      return { ...state, currentIndex: action.index };
    }
    case "finish":
      return { ...state, completed: true };
    case "skip":
      return withItem(state, action.qid, (item) => {
        item.everSkipped = true;
        if (!item.firstValid) item.skippedBeforeFirst = true;
        return item;
      });
    case "reveal":
      return withItem(state, action.qid, (item) => {
        item.everRevealed = true;
        if (!item.firstValid) item.revealBeforeFirst = true;
        return item;
      });
    case "support":
      return withItem(state, action.qid, (item) => {
        const target = item.firstValid ? item.supportAfterFirst : item.supportBeforeFirst;
        if (!target.includes(action.kind)) target.push(action.kind);
        return item;
      });
    case "validAnswer":
      return withItem(state, action.qid, (item) => {
        if (item.validAttemptCount >= MAX_VALID_ATTEMPTS_PER_ITEM) return item;
        const attempt: ValidAttempt = { answer: { ...action.answer } as Answer, correct: action.correct };
        item.validAttemptCount += 1;
        item.lastValid = attempt;
        if (!item.firstValid) item.firstValid = { answer: { ...action.answer } as Answer, correct: action.correct };
        return item;
      });
  }
}

export function categoryOfItem(item: ItemState): ItemCategory {
  if (item.firstValid) {
    if (item.revealBeforeFirst) return "revealed";
    if (item.supportBeforeFirst.length > 0) return item.firstValid.correct ? "aided-correct" : "aided-wrong";
    return item.firstValid.correct ? "independent-correct" : "independent-wrong";
  }
  if (item.everRevealed) return "revealed";
  if (item.everSkipped) return "skipped";
  return "not-attempted";
}

function emptyCounts(): CategoryCounts {
  return {
    independentCorrect: 0,
    independentWrong: 0,
    aidedCorrect: 0,
    aidedWrong: 0,
    revealed: 0,
    skipped: 0,
    notAttempted: 0,
    total: 0
  };
}

function addCategory(counts: CategoryCounts, category: ItemCategory): void {
  counts.total += 1;
  switch (category) {
    case "independent-correct":
      counts.independentCorrect += 1;
      break;
    case "independent-wrong":
      counts.independentWrong += 1;
      break;
    case "aided-correct":
      counts.aidedCorrect += 1;
      break;
    case "aided-wrong":
      counts.aidedWrong += 1;
      break;
    case "revealed":
      counts.revealed += 1;
      break;
    case "skipped":
      counts.skipped += 1;
      break;
    case "not-attempted":
      counts.notAttempted += 1;
      break;
  }
}

export function summarizePractice(core: ActivityCore, state: PracticeState): PracticeSummary {
  const all = emptyCounts();
  const perSkill: Record<Skill, CategoryCounts> = {
    grid: emptyCounts(),
    compass: emptyCounts(),
    bearing: emptyCounts(),
    scale: emptyCounts(),
    distance: emptyCounts()
  };
  const flags = { laterCorrected: 0, eventualCorrect: 0, everRevealed: 0, everSkipped: 0, anySupport: 0 };
  for (const q of core.questions) {
    const item = state.items[q.id];
    if (!item) continue;
    const category = categoryOfItem(item);
    addCategory(all, category);
    const derived = deriveQuestion(core, q.id);
    addCategory(perSkill[derived.skill], category);
    if (item.firstValid && !item.firstValid.correct && item.lastValid?.correct) flags.laterCorrected += 1;
    if (item.lastValid?.correct) flags.eventualCorrect += 1;
    if (item.everRevealed) flags.everRevealed += 1;
    if (item.everSkipped) flags.everSkipped += 1;
    if (
      item.supportBeforeFirst.length > 0 ||
      item.supportAfterFirst.length > 0 ||
      item.everRevealed
    ) {
      flags.anySupport += 1;
    }
  }
  const independentDenominator = all.independentCorrect + all.independentWrong;
  return { all, independentDenominator, independentCorrect: all.independentCorrect, perSkill, flags };
}

const ANSWER_KEYS: Record<Answer["kind"], readonly string[]> = {
  grid: ["kind", "value"],
  compass: ["kind", "value"],
  bearing: ["kind", "degrees"],
  quantity: ["kind", "numerator", "denominator", "unit"]
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactKeys(obj: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(obj).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((k, i) => k === expected[i]);
}

function parseStoredAnswer(value: unknown): Answer | null {
  if (!isPlainObject(value) || typeof value.kind !== "string") return null;
  if (!(value.kind in ANSWER_KEYS)) return null;
  if (!exactKeys(value, ANSWER_KEYS[value.kind as Answer["kind"]])) return null;
  switch (value.kind) {
    case "grid":
      return typeof value.value === "string" && /^[0-9]{4,6}$/.test(value.value)
        ? { kind: "grid", value: value.value }
        : null;
    case "compass":
      return typeof value.value === "string" && ["N", "NE", "E", "SE", "S", "SW", "W", "NW"].includes(value.value)
        ? { kind: "compass", value: value.value as Extract<Answer, { kind: "compass" }>["value"] }
        : null;
    case "bearing":
      return Number.isInteger(value.degrees) && (value.degrees as number) >= 0 && (value.degrees as number) < 360
        ? { kind: "bearing", degrees: value.degrees as number }
        : null;
    case "quantity":
      if (
        typeof value.numerator !== "string" ||
        typeof value.denominator !== "string" ||
        !/^[0-9]{1,12}$/.test(value.numerator) ||
        !/^[0-9]{1,12}$/.test(value.denominator) ||
        Number(value.denominator) === 0 ||
        (value.unit !== "m" && value.unit !== "km" && value.unit !== "cm")
      ) {
        return null;
      }
      return {
        kind: "quantity",
        numerator: value.numerator,
        denominator: value.denominator,
        unit: value.unit
      };
    default:
      return null;
  }
}

function parseSupportList(value: unknown): SupportKind[] | null {
  if (!Array.isArray(value) || value.length > SUPPORT_KINDS.length) return null;
  const out: SupportKind[] = [];
  for (const v of value) {
    if (typeof v !== "string" || !(SUPPORT_KINDS as readonly string[]).includes(v) || out.includes(v as SupportKind)) {
      return null;
    }
    out.push(v as SupportKind);
  }
  return out;
}

function recompute(core: ActivityCore, qid: string, answer: Answer): Outcome {
  const derived = deriveQuestion(core, qid);
  return evaluateAnswer(derived.question, derived.map, derived.expected, answer);
}

/** Validate stored practice state against the immutable core and recompute every stored verdict. */
export function restorePracticeState(core: ActivityCore, digest: string, value: unknown): PracticeState | null {
  try {
    if (!isPlainObject(value)) return null;
    if (!exactKeys(value, ["schema", "digest", "currentIndex", "completed", "items"])) return null;
    if (value.schema !== PRACTICE_SCHEMA || value.digest !== digest) return null;
    if (!Number.isInteger(value.currentIndex) || (value.currentIndex as number) < 0 || (value.currentIndex as number) >= core.questions.length) return null;
    if (typeof value.completed !== "boolean") return null;
    if (!isPlainObject(value.items)) return null;
    const expectedIds = core.questions.map((q) => q.id);
    const actualIds = Object.keys(value.items);
    if (actualIds.length !== expectedIds.length || !expectedIds.every((id) => actualIds.includes(id))) return null;

    const items: Record<string, ItemState> = {};
    for (const qid of expectedIds) {
      const raw = value.items[qid];
      if (!isPlainObject(raw)) return null;
      if (
        !exactKeys(raw, [
          "qid",
          "supportBeforeFirst",
          "supportAfterFirst",
          "firstValid",
          "lastValid",
          "validAttemptCount",
          "everRevealed",
          "revealBeforeFirst",
          "everSkipped",
          "skippedBeforeFirst"
        ])
      ) {
        return null;
      }
      if (raw.qid !== qid) return null;
      const supportBeforeFirst = parseSupportList(raw.supportBeforeFirst);
      const supportAfterFirst = parseSupportList(raw.supportAfterFirst);
      if (!supportBeforeFirst || !supportAfterFirst) return null;
      if (!Number.isInteger(raw.validAttemptCount) || (raw.validAttemptCount as number) < 0 || (raw.validAttemptCount as number) > MAX_VALID_ATTEMPTS_PER_ITEM) {
        return null;
      }
      if (typeof raw.everRevealed !== "boolean" || typeof raw.revealBeforeFirst !== "boolean" || typeof raw.everSkipped !== "boolean" || typeof raw.skippedBeforeFirst !== "boolean") {
        return null;
      }
      const parseAttempt = (attemptRaw: unknown): ValidAttempt | null | "bad" => {
        if (attemptRaw === null) return null;
        if (!isPlainObject(attemptRaw) || !exactKeys(attemptRaw, ["answer", "correct"])) return "bad";
        if (typeof attemptRaw.correct !== "boolean") return "bad";
        const answer = parseStoredAnswer(attemptRaw.answer);
        if (!answer) return "bad";
        const outcome = recompute(core, qid, answer);
        if (outcome.correct !== attemptRaw.correct) return "bad";
        return { answer, correct: outcome.correct };
      };
      const firstValid = parseAttempt(raw.firstValid);
      const lastValid = parseAttempt(raw.lastValid);
      if (firstValid === "bad" || lastValid === "bad") return null;
      const count = raw.validAttemptCount as number;
      if ((count === 0) !== (firstValid === null) || (count === 0) !== (lastValid === null)) return null;
      if (raw.revealBeforeFirst && !raw.everRevealed) return null;
      if (raw.skippedBeforeFirst && !raw.everSkipped) return null;
      if (raw.revealBeforeFirst && firstValid !== null) {
        // Allowed only when the reveal happened before that first response, which stored flags cannot order further.
      }
      items[qid] = {
        qid,
        supportBeforeFirst,
        supportAfterFirst,
        firstValid,
        lastValid,
        validAttemptCount: count,
        everRevealed: raw.everRevealed,
        revealBeforeFirst: raw.revealBeforeFirst,
        everSkipped: raw.everSkipped,
        skippedBeforeFirst: raw.skippedBeforeFirst
      };
    }
    return {
      schema: PRACTICE_SCHEMA,
      digest,
      currentIndex: value.currentIndex as number,
      completed: value.completed,
      items
    };
  } catch {
    return null;
  }
}

export function canTakeAnotherValidAttempt(item: ItemState): boolean {
  return item.validAttemptCount < MAX_VALID_ATTEMPTS_PER_ITEM;
}
