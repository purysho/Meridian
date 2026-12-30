import type {
  ACTIVITY_SCHEMA,
  CONTENT_VERSION,
  GENERATOR_VERSION,
  MARKING_VERSION
} from "./version";

export const SKILLS = ["grid", "compass", "bearing", "scale", "distance"] as const;
export type Skill = (typeof SKILLS)[number];
export type Level = 1 | 2 | 3;
export type QuestionCount = 5 | 10 | 15;

export type LandmarkId = "A" | "B" | "C" | "D" | "E" | "F";
export const LANDMARK_IDS: readonly LandmarkId[] = ["A", "B", "C", "D", "E", "F"];

export type ThemeId = "field" | "town" | "meadow";
export type SymbolId = "school" | "library" | "park" | "hall" | "garden" | "tower" | "market";
export type MetresPerCell = 100 | 200 | 500 | 1000 | 2000;
export type Unit = "m" | "km";
export type AnswerUnit = Unit | "cm";
export type DirectionMode = 4 | 8;
export type Compass4 = "N" | "E" | "S" | "W";
export type Compass8 = Compass4 | "NE" | "SE" | "SW" | "NW";
export type CompassAnswer = Compass4 | Compass8;

export type Point = { e: number; n: number };

export type GenConfig = {
  generator: typeof GENERATOR_VERSION;
  marking: typeof MARKING_VERSION;
  content: typeof CONTENT_VERSION;
  seed: number;
  level: Level;
  skills: Skill[];
  count: QuestionCount;
};

export type Landmark = {
  id: LandmarkId;
  nameKey: string;
  symbol: SymbolId;
  point: Point;
};

export type MapModel = {
  id: string;
  kind: "fictional-local";
  widthCells: 6;
  heightCells: 6;
  ticksPerCell: 100;
  originE: number;
  originN: number;
  metresPerCell: MetresPerCell;
  themeId: ThemeId;
  landmarks: Landmark[];
};

type MapQuestion = { id: string; mapId: string };

export type QuestionVariant =
  | { kind: "read4"; landmark: LandmarkId }
  | { kind: "read6"; landmark: LandmarkId }
  | { kind: "locate4"; landmark: LandmarkId }
  | { kind: "locate6"; landmark: LandmarkId }
  | { kind: "compass"; from: LandmarkId; to: LandmarkId; mode: DirectionMode }
  | { kind: "bearing"; from: LandmarkId; to: LandmarkId }
  | { kind: "scale_bar"; cells: 1 | 2 | 3 | 4; unit: Unit; places: 0 | 2 }
  | { kind: "ratio_ground"; ratio: number; mapMm: number; unit: Unit; places: 0 | 2 }
  | { kind: "ratio_map"; ratio: number; groundMetres: number; places: 1 }
  | { kind: "distance"; from: LandmarkId; to: LandmarkId; unit: Unit; places: 0 | 1 | 2 };

export type Question = QuestionVariant & MapQuestion;

export type ActivityCore = {
  schema: typeof ACTIVITY_SCHEMA;
  config: GenConfig;
  maps: MapModel[];
  questions: Question[];
};

export type ActivityEnvelope = {
  core: ActivityCore;
  digest: string;
};

export type Expected =
  | { kind: "grid"; format: 4 | 6; value: string }
  | { kind: "compass"; value: CompassAnswer }
  | { kind: "bearing"; degrees: number; tolerance: 2 }
  | { kind: "quantity"; scaled: number; places: 0 | 1 | 2; unit: AnswerUnit; display: string };

export type GridAnswer = { kind: "grid"; value: string };
export type CompassAnswerValue = { kind: "compass"; value: CompassAnswer };
export type BearingAnswer = { kind: "bearing"; degrees: number };
export type QuantityAnswer = {
  kind: "quantity";
  numerator: string;
  denominator: string;
  unit: AnswerUnit;
};
export type Answer = GridAnswer | CompassAnswerValue | BearingAnswer | QuantityAnswer;

export type FormatIssueCode =
  | "empty"
  | "too-long"
  | "grid-format"
  | "compass-format"
  | "bearing-format"
  | "quantity-format"
  | "unit-mismatch";

export type FormatIssue = { code: FormatIssueCode; message: string };

export type ParseResult =
  | { state: "invalid"; issue: FormatIssue }
  | { state: "valid"; answer: Answer };

export type HypothesisKey =
  | "grid-swapped"
  | "grid-coarse-right-tenth-wrong"
  | "grid-adjacent-cell"
  | "grid-outside-map"
  | "compass-opposite"
  | "bearing-reverse"
  | "bearing-counterclockwise"
  | "distance-manhattan"
  | "unit-factor"
  | "ratio-intermediate-or-reciprocal"
  | "rounding"
  | "generic";

export type Outcome = {
  correct: boolean;
  canonical: Expected;
  hypothesisKeys: HypothesisKey[];
  nearTolerance?: boolean;
};

export type ResponseType = "grid4" | "grid6" | "compass4" | "compass8" | "bearing" | "quantity";

export type DerivedQuestion = {
  question: Question;
  map: MapModel;
  skill: Skill;
  expected: Expected;
  responseType: ResponseType;
  prompt: string;
  responseLabel: string;
  responseHelp: string;
  formatHint: string;
  explanation: string[];
  answerLine: string;
  reveals: {
    kind: Question["kind"];
    point?: Point;
    region?: { e: number; n: number; size: number };
    from?: Point;
    to?: Point;
    bearing?: number;
    compass?: CompassAnswer;
  };
};

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: string; message: string; detail?: string } };
