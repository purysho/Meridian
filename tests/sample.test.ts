import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { presetConfig } from "../src/domain/config";
import { generateActivity } from "../src/domain/generator";
import {
  activityJsonForDownload,
  createEnvelope,
  encodeRecipe,
  parseActivityBytes,
  shareLinkForRecipe
} from "../src/domain/interchange";
import { utf8Encode } from "../src/domain/canonical";
import { deriveQuestion } from "../src/domain/question";

/**
 * Writes the small checked sample pack used by docs, the independent Python
 * verifier and the downloadable standalone demo. The test also proves that the
 * exported bytes round-trip through the strict import path unchanged.
 */
describe("release sample pack", () => {
  it("writes a canonical sample activity, recipe and share link that round-trip", () => {
    const config = presetConfig("mixed", 20261230);
    expect(config).not.toBeNull();
    const generated = generateActivity({ ...config!, count: 5 });
    expect(generated.ok).toBe(true);
    if (!generated.ok) return;
    const envelopeResult = createEnvelope(generated.value);
    expect(envelopeResult.ok).toBe(true);
    if (!envelopeResult.ok) return;
    const envelope = envelopeResult.value;

    const json = activityJsonForDownload(envelope);
    const parsed = parseActivityBytes(utf8Encode(json));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.digest).toBe(envelope.digest);

    const recipe = encodeRecipe(envelope);
    expect(recipe.ok).toBe(true);
    if (!recipe.ok) return;

    mkdirSync("docs/samples", { recursive: true });
    writeFileSync("docs/samples/sample-activity.json", json, "utf8");
    writeFileSync("docs/samples/sample-recipe.txt", `${recipe.value}\n`, "utf8");
    writeFileSync(
      "docs/samples/sample-share-link.txt",
      `${shareLinkForRecipe(recipe.value, "https://example.org/meridian/index.html")}\n`,
      "utf8"
    );
    // Engine-derived answers, cross-checked independently by scripts/independent_verify.py.
    const answers = envelope.core.questions.map((q) => {
      const d = deriveQuestion(envelope.core, q.id);
      return { id: q.id, kind: q.kind, expected: d.expected, answerLine: d.answerLine };
    });
    writeFileSync("docs/samples/sample-answers.json", JSON.stringify(answers, null, 2) + "\n", "utf8");
    expect(envelope.core.maps).toHaveLength(1);
    expect(envelope.core.questions).toHaveLength(5);
  });
});
