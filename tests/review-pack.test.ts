import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeConfig } from "../src/domain/config";
import { generateActivity } from "../src/domain/generator";
import { activityJsonForDownload, createEnvelope } from "../src/domain/interchange";
import { deriveQuestion } from "../src/domain/question";
import type { GenConfig, Level, QuestionCount, Skill } from "../src/domain/types";
import { SKILL_LABELS } from "../src/content/content";

/**
 * Builds original, deterministic examples for the independent B09 educator
 * review pack: one original 5–15 question activity at each level with every
 * answer line and explanation. These are review materials, not evidence that
 * any educator reviewed them.
 */
const ALL_SKILLS: Skill[] = ["grid", "compass", "bearing", "scale", "distance"];
const REVIEW_CASES: { file: string; title: string; config: GenConfig }[] = [
  { file: "level-1", title: "Level 1 · Foundations (grid + compass, 5 questions)", config: makeConfig(20261230, 1 as Level, ["grid", "compass"], 5) },
  { file: "level-2", title: "Level 2 · Developing (all five skills, 10 questions)", config: makeConfig(20261231, 2 as Level, ALL_SKILLS, 10) },
  { file: "level-3", title: "Level 3 · Challenge (all five skills, 15 questions)", config: makeConfig(20261232, 3 as Level, ALL_SKILLS, 15 as QuestionCount) }
];

describe("B09 educator review packs", () => {
  it("writes original level 1–3 example activities and keys", () => {
    mkdirSync("docs/b09-review", { recursive: true });
    for (const entry of REVIEW_CASES) {
      const generated = generateActivity(entry.config);
      expect(generated.ok, `${entry.file} generates`).toBe(true);
      if (!generated.ok) continue;
      const envelope = createEnvelope(generated.value);
      expect(envelope.ok, `${entry.file} seals`).toBe(true);
      if (!envelope.ok) continue;
      const review = {
        title: entry.title,
        note: "Original fictional Meridian activity generated for independent educator review. Not classroom-tested or teacher-approved. Open the activity JSON in Meridian via Library > Choose JSON file, or print from the preview once opened.",
        digest: envelope.value.digest,
        config: envelope.value.core.config,
        questions: envelope.value.core.questions.map((q) => {
          const d = deriveQuestion(envelope.value.core, q.id);
          return {
            id: q.id,
            skill: SKILL_LABELS[d.skill],
            kind: q.kind,
            prompt: d.prompt,
            expected: d.expected,
            answerLine: d.answerLine,
            explanation: d.explanation,
            mapId: q.mapId
          };
        })
      };
      writeFileSync(`docs/b09-review/${entry.file}-activity.json`, activityJsonForDownload(envelope.value), "utf8");
      writeFileSync(`docs/b09-review/${entry.file}-key.json`, JSON.stringify(review, null, 2) + "\n", "utf8");
      if (entry.file !== "level-1") {
        const skills = new Set(generated.value.questions.map((q) => q.kind));
        expect(skills.size).toBeGreaterThanOrEqual(5);
      }
    }
  });
});
