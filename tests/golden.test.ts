import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalStringify } from "../src/domain/canonical";
import { makeConfig, presetConfig } from "../src/domain/config";
import { generateActivity } from "../src/domain/generator";
import { createEnvelope } from "../src/domain/interchange";
import { deriveQuestion } from "../src/domain/question";
import type { GenConfig, Skill } from "../src/domain/types";
import { ACTIVITY_SCHEMA, CONTENT_VERSION, GENERATOR_VERSION, MARKING_VERSION } from "../src/domain/version";

/**
 * Golden compatibility fixtures. These hashes and answer lines were first
 * recorded from the published v0.1.0 baseline (commit 24e1e35) and must not
 * change while the generator/marker/content versions stay MR-GEN-1 /
 * MR-MARK-1 / MR-CONTENT-1 / MR-ACT-1.
 *
 * To regenerate only after an intentional, reviewed version change:
 *   WRITE_GOLDEN=1 npx vitest run tests/golden.test.ts
 */
const ALL_SKILLS: Skill[] = ["grid", "compass", "bearing", "scale", "distance"];
const CASES: { id: string; description: string; config: GenConfig }[] = [
  { id: "sample-mixed-20261230", description: "Sample mixed pack, 5 questions, seed 20261230 (matches docs/samples)", config: makeConfig(20261230, 2, ALL_SKILLS, 5) },
  { id: "grid-starter-20261230", description: "Grid starter preset, seed 20261230", config: presetConfig("grid-starter", 20261230)! },
  { id: "compass-bearings-42", description: "Compass & bearings preset, seed 42", config: presetConfig("compass-bearings", 42)! },
  { id: "scale-distance-1", description: "Scale & distance preset, seed 1", config: presetConfig("scale-distance", 1)! },
  { id: "level3-all-skills-4294967295", description: "Level 3, all five skills, 15 questions, maximum seed", config: makeConfig(4294967295, 3, ALL_SKILLS, 15) }
];
const fixturePath = "tests/fixtures/golden-fixtures.json";

function buildCase(entry: { id: string; description: string; config: GenConfig }) {
  const generated = generateActivity(entry.config);
  if (!generated.ok) throw new Error(`Golden case ${entry.id} failed to generate: ${generated.error.message}`);
  const envelope = createEnvelope(generated.value);
  if (!envelope.ok) throw new Error(`Golden case ${entry.id} failed to seal: ${envelope.error.message}`);
  const derived = generated.value.questions.map((q) => {
    const d = deriveQuestion(generated.value, q.id);
    return { id: q.id, kind: q.kind, skill: d.skill, answerLine: d.answerLine, prompt: d.prompt };
  });
  return {
    id: entry.id,
    description: entry.description,
    config: entry.config,
    digest: envelope.value.digest,
    envelopeSha256: createHash("sha256").update(canonicalStringify(envelope.value), "utf8").digest("hex"),
    questionCount: generated.value.questions.length,
    mapCount: generated.value.maps.length,
    answers: derived
  };
}

describe("golden deterministic fixtures", () => {
  if (process.env.WRITE_GOLDEN === "1") {
    const fixture = {
      note: "Recorded from the v0.1.0 engine baseline. Do not regenerate unless MR-GEN/MR-MARK/MR-CONTENT/MR-ACT versions change with owner review.",
      versions: { generator: GENERATOR_VERSION, marking: MARKING_VERSION, content: CONTENT_VERSION, activity: ACTIVITY_SCHEMA },
      cases: CASES.map(buildCase)
    };
    mkdirSync("tests/fixtures", { recursive: true });
    writeFileSync(fixturePath, JSON.stringify(fixture, null, 2) + "\n", "utf8");
  }

  it("pins generator, marker, content and activity versions", () => {
    expect(GENERATOR_VERSION).toBe("MR-GEN-1");
    expect(MARKING_VERSION).toBe("MR-MARK-1");
    expect(CONTENT_VERSION).toBe("MR-CONTENT-1");
    expect(ACTIVITY_SCHEMA).toBe("MR-ACT-1");
  });

  it("reproduces every recorded digest, envelope hash and answer line exactly", () => {
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
    expect(fixture.cases.map((c: { id: string }) => c.id)).toEqual(CASES.map((c) => c.id));
    for (const entry of CASES) {
      const recorded = fixture.cases.find((c: { id: string }) => c.id === entry.id);
      expect(recorded, `missing golden fixture ${entry.id}`).toBeTruthy();
      const actual = buildCase(entry);
      expect(actual.config).toEqual(recorded.config);
      expect(actual.digest).toBe(recorded.digest);
      expect(actual.envelopeSha256).toBe(recorded.envelopeSha256);
      expect(actual.questionCount).toBe(recorded.questionCount);
      expect(actual.mapCount).toBe(recorded.mapCount);
      expect(actual.answers).toEqual(recorded.answers);
    }
  });
});
