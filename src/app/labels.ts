import { LEVEL_LABELS, PRESETS, SKILL_LABELS } from "../content/content";
import type { GenConfig, Skill } from "../domain/types";
import type { ItemCategory } from "../domain/practice";

export function presetTitle(config: GenConfig): string | null {
  const match = PRESETS.find(
    (p) =>
      p.level === config.level &&
      p.count === config.count &&
      p.skills.length === config.skills.length &&
      p.skills.every((s, i) => s === config.skills[i])
  );
  return match ? match.title : null;
}

/** Teacher-facing pack title, e.g. "Compass & bearings" or "Level 3 · Grid references + Scale". */
export function packTitle(config: GenConfig): string {
  return presetTitle(config) ?? `${skillsTitle(config.skills)} · Level ${config.level}`;
}

export function skillsTitle(skills: readonly Skill[]): string {
  return skills.map((s) => SKILL_LABELS[s]).join(" + ");
}

export function packMeta(config: GenConfig): string {
  return `${LEVEL_LABELS[config.level]} · ${config.count} questions · seed ${config.seed.toLocaleString("en-GB")}`;
}

export function packShortMeta(config: GenConfig): string {
  return `Level ${config.level} · ${config.skills.length} skill${config.skills.length === 1 ? "" : "s"} · ${config.count} questions`;
}

export const CATEGORY_LABELS: Readonly<Record<ItemCategory, string>> = {
  "independent-correct": "Independent, correct",
  "independent-wrong": "Independent, not yet correct",
  "aided-correct": "Used support, correct",
  "aided-wrong": "Used support, not yet correct",
  revealed: "Solution shown",
  skipped: "Skipped",
  "not-attempted": "Not attempted"
};

export const CATEGORY_SHORT: Readonly<Record<ItemCategory, string>> = {
  "independent-correct": "Independent ✓",
  "independent-wrong": "Independent ✗",
  "aided-correct": "Supported ✓",
  "aided-wrong": "Supported ✗",
  revealed: "Revealed",
  skipped: "Skipped",
  "not-attempted": "To do"
};

export function formatWhen(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "Unknown date";
  }
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
