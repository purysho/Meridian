import { PRESETS } from "../content/content";
import type { GenConfig, Level, QuestionCount, Result, Skill } from "./types";
import { SKILLS } from "./types";
import { ACTIVITY_SCHEMA, CONTENT_VERSION, GENERATOR_VERSION, MARKING_VERSION } from "./version";

export function sortSkills(skills: readonly Skill[]): Skill[] {
  return SKILLS.filter((s) => skills.includes(s));
}

export function parseSeedText(text: string): number | null {
  const trimmed = text.trim();
  if (!/^[0-9]{1,10}$/.test(trimmed)) return null;
  if (trimmed.length > 1 && trimmed.startsWith("0")) {
    // Leading zeros are accepted for display normalization only when the numeric value is in range.
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 1 || value > 4294967295) return null;
  return value;
}

export function freshSeed(): number {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const arr = new Uint32Array(1);
      for (let i = 0; i < 4; i++) {
        crypto.getRandomValues(arr);
        const v = arr[0] ?? 0;
        if (v !== 0) return v;
      }
    }
  } catch {
    // Fall through to a documented local fallback. Seed choice is not security-sensitive.
  }
  const fallback = (Date.now() % 4294967295) + 1;
  return fallback === 0 ? 1 : fallback;
}

export function naturalQuestionCount(skillCount: number): QuestionCount {
  if (skillCount <= 1) return 5;
  if (skillCount <= 2) return 10;
  return 10;
}

export function skillsCompatible(skills: readonly Skill[], level: Level): { ok: boolean; message?: string } {
  if (skills.length === 0) return { ok: false, message: "Choose at least one skill." };
  if (level === 1 && skills.includes("bearing")) {
    return {
      ok: false,
      message: "Bearings are available at Levels 2 and 3. Choose one of those levels or untick Bearings."
    };
  }
  return { ok: true };
}

export function validateGenConfig(value: unknown): Result<GenConfig> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: { code: "config-object", message: "Configuration must be an object." } };
  }
  const c = value as Record<string, unknown>;
  const allowed = ["generator", "marking", "content", "seed", "level", "skills", "count"];
  for (const key of Object.keys(c)) {
    if (!allowed.includes(key)) {
      return { ok: false, error: { code: "config-unknown-field", message: "Configuration has an unknown field." } };
    }
  }
  if (c.generator !== GENERATOR_VERSION || c.marking !== MARKING_VERSION || c.content !== CONTENT_VERSION) {
    return {
      ok: false,
      error: {
        code: "config-version",
        message: "This activity uses a different Meridian rule version. Open it in the compatible version or ask your teacher for a new file."
      }
    };
  }
  if (!Number.isSafeInteger(c.seed) || (c.seed as number) < 1 || (c.seed as number) > 4294967295) {
    return { ok: false, error: { code: "config-seed", message: "Seed must be a whole number from 1 to 4294967295." } };
  }
  if (c.level !== 1 && c.level !== 2 && c.level !== 3) {
    return { ok: false, error: { code: "config-level", message: "Level must be 1, 2 or 3." } };
  }
  if (c.count !== 5 && c.count !== 10 && c.count !== 15) {
    return { ok: false, error: { code: "config-count", message: "Question count must be 5, 10 or 15." } };
  }
  if (!Array.isArray(c.skills) || c.skills.length === 0 || c.skills.length > SKILLS.length) {
    return { ok: false, error: { code: "config-skills", message: "Choose a non-empty set of supported skills." } };
  }
  const seen = new Set<string>();
  let lastIndex = -1;
  for (const raw of c.skills) {
    if (typeof raw !== "string" || !(SKILLS as readonly string[]).includes(raw)) {
      return { ok: false, error: { code: "config-skill", message: "Configuration contains an unsupported skill." } };
    }
    const skill = raw as Skill;
    const index = SKILLS.indexOf(skill);
    if (seen.has(skill) || index <= lastIndex) {
      return {
        ok: false,
        error: { code: "config-skill-order", message: "Skills must be unique and in Meridian skill order." }
      };
    }
    seen.add(skill);
    lastIndex = index;
  }
  const compat = skillsCompatible(c.skills as Skill[], c.level);
  if (!compat.ok) return { ok: false, error: { code: "config-incompatible", message: compat.message ?? "Incompatible selection." } };
  return { ok: true, value: c as unknown as GenConfig };
}

export function makeConfig(
  seed: number,
  level: Level,
  skills: readonly Skill[],
  count: QuestionCount
): GenConfig {
  return {
    generator: GENERATOR_VERSION,
    marking: MARKING_VERSION,
    content: CONTENT_VERSION,
    seed,
    level,
    skills: sortSkills(skills),
    count
  };
}

export function presetConfig(presetId: string, seed: number): GenConfig | null {
  const preset = PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;
  return makeConfig(seed, preset.level, preset.skills, preset.count);
}

export function maxMaps(count: QuestionCount): number {
  return count / 5;
}

export const SUPPORTED_ACTIVITY_SCHEMA = ACTIVITY_SCHEMA;
