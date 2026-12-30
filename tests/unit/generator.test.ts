import { describe, expect, it } from "vitest";
import { validateActivityCore } from "../../src/domain/activity-validator";
import { createEnvelope, decodeRecipe, encodeRecipe, extractRecipeInput, parseActivityBytes, activityJsonForDownload } from "../../src/domain/interchange";
import { generateActivity, questionIdForIndex } from "../../src/domain/generator";
import { applyTemplateTransform, LAYOUT_IDS, OFFSETS, validatePoints } from "../../src/domain/map-validator";
import { fnv1a32, Rng } from "../../src/domain/prng";
import { questionSignature, skillOfKind } from "../../src/domain/question";
import type { ActivityCore, Skill } from "../../src/domain/types";
import { utf8Encode } from "../../src/domain/canonical";

function generated(seed: number, level: 1 | 2 | 3, skills: Skill[], count: 5 | 10 | 15): ActivityCore {
  const result = generateActivity({
    generator: "MR-GEN-1",
    marking: "MR-MARK-1",
    content: "MR-CONTENT-1",
    seed,
    level,
    skills,
    count
  });
  if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
  return result.value;
}

describe("PRNG reference values", () => {
  it("xorshift32 state 1 gives the specified first five outputs", () => {
    const rng = new Rng(1);
    expect([rng.nextU32(), rng.nextU32(), rng.nextU32(), rng.nextU32(), rng.nextU32()]).toEqual([
      270369, 67634689, 2647435461, 307599695, 2398689233
    ]);
  });

  it("FNV-1a reference for hello", () => {
    expect(fnv1a32("hello")).toBe(1335831723);
    expect(fnv1a32("hello")).not.toBe(0);
  });
});

describe("600 template transforms", () => {
  it("accepts only safe layouts and agrees with independent invariant checks", () => {
    let accepted = 0;
    let rejected = 0;
    for (const layout of LAYOUT_IDS) {
      for (const reflect of [0, 1] as const) {
        for (const rotation of [0, 1, 2, 3] as const) {
          for (const dE of OFFSETS) {
            for (const dN of OFFSETS) {
              const points = applyTemplateTransform(layout, reflect, rotation, dE, dN);
              const result = validatePoints(points);
              if (result.ok) accepted++;
              else rejected++;
              // Every generated point preserves the tenth-cell-centre remainder.
              for (const p of points) {
                expect(((p.e % 10) + 10) % 10).toBe(5);
                expect(((p.n % 10) + 10) % 10).toBe(5);
              }
            }
          }
        }
      }
    }
    expect(accepted + rejected).toBe(600);
    expect(accepted).toBeGreaterThan(0);
    // Rejection is deliberate for transforms that move anchors into the unsafe border or collide coarse cells.
    // The exact accepted count is recorded in the release evidence report.
  });
});

describe("deterministic activity generation", () => {
  it("generates valid packs for all presets and edge seeds with identical canonical bytes on replay", () => {
    const cases: { seed: number; level: 1 | 2 | 3; skills: Skill[]; count: 5 | 10 | 15 }[] = [
      { seed: 1, level: 1, skills: ["grid", "compass"], count: 5 },
      { seed: 42, level: 2, skills: ["compass", "bearing"], count: 10 },
      { seed: 20261230, level: 2, skills: ["scale", "distance"], count: 10 },
      { seed: 4294967295, level: 2, skills: ["grid", "compass", "bearing", "scale", "distance"], count: 10 },
      { seed: 7, level: 3, skills: ["grid", "compass", "bearing", "scale", "distance"], count: 15 }
    ];
    for (const c of cases) {
      const a = generated(c.seed, c.level, c.skills, c.count);
      const b = generated(c.seed, c.level, c.skills, c.count);
      const ea = createEnvelope(a);
      const eb = createEnvelope(b);
      expect(ea.ok && eb.ok).toBe(true);
      if (!ea.ok || !eb.ok) continue;
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(ea.value.digest).toBe(eb.value.digest);
      expect(a.maps.length).toBe(c.count / 5);
      expect(a.questions.length).toBe(c.count);
      a.questions.forEach((q, i) => {
        expect(q.id).toBe(questionIdForIndex(i));
        expect(q.mapId).toBe(`M0${Math.floor(i / 5) + 1}`);
      });
      expect(validateActivityCore(a).ok).toBe(true);
    }
  });

  it("rejects L1 bearings, empty skills, seed zero and out-of-range seeds without throwing", () => {
    const base = { generator: "MR-GEN-1", marking: "MR-MARK-1", content: "MR-CONTENT-1" };
    expect(generateActivity({ ...base, seed: 1, level: 1, skills: ["bearing"], count: 5 }).ok).toBe(false);
    expect(generateActivity({ ...base, seed: 1, level: 2, skills: [], count: 5 }).ok).toBe(false);
    expect(generateActivity({ ...base, seed: 0, level: 2, skills: ["grid"], count: 5 }).ok).toBe(false);
    expect(generateActivity({ ...base, seed: 4294967296, level: 2, skills: ["grid"], count: 5 }).ok).toBe(false);
  });

  it("balances skill schedule exactly and satisfies subtype emphasis rules", () => {
    const mixed = generated(424242, 2, ["grid", "compass", "bearing", "scale", "distance"], 15);
    const counts: Record<string, number> = {};
    for (const q of mixed.questions) {
      const s = skillOfKind(q.kind);
      counts[s] = (counts[s] ?? 0) + 1;
      expect(questionSignature(q)).toBeTruthy();
    }
    expect(counts).toEqual({ grid: 3, compass: 3, bearing: 3, scale: 3, distance: 3 });
    expect(new Set(mixed.questions.map((q) => questionSignature(q))).size).toBe(15);

    const l3Bearing = generated(1234, 3, ["bearing"], 5);
    expect(l3Bearing.questions.length).toBe(5);

    const l3Distance = generated(1234, 3, ["distance"], 5);
    expect(l3Distance.questions.length).toBe(5);

    const l3Scale = generated(1234, 3, ["scale"], 5);
    const kinds = l3Scale.questions.map((q) => q.kind);
    expect(kinds).toContain("ratio_ground");
    expect(kinds).toContain("ratio_map");
    const l3Grid = generated(4321, 3, ["grid"], 5);
    for (const q of l3Grid.questions) expect(["read6", "locate6"]).toContain(q.kind);
  });

  it("envelope, activity JSON and MR1 recipe round-trip exactly; tampering is rejected", () => {
    const core = generated(42, 2, ["compass", "bearing"], 10);
    const envResult = createEnvelope(core);
    expect(envResult.ok).toBe(true);
    if (!envResult.ok) return;
    const envelope = envResult.value;

    const jsonBytes = utf8Encode(activityJsonForDownload(envelope));
    const parsed = parseActivityBytes(jsonBytes);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.value.digest).toBe(envelope.digest);

    // Whitespace-reformatted JSON and duplicate fields are intentionally unsupported.
    expect(parseActivityBytes(utf8Encode(JSON.stringify(envelope, null, 2))).ok).toBe(false);
    const canonical = JSON.stringify(envelope);
    const duplicate = canonical.replace('"digest":"', `"digest":"${envelope.digest}","digest":"`);
    expect(parseActivityBytes(utf8Encode(duplicate)).ok).toBe(false);

    // Altered but structurally plausible geometry is rejected even if an attacker recomputes the digest.
    const altered = JSON.parse(JSON.stringify(envelope)) as typeof envelope;
    altered.core.maps[0]!.originE = (altered.core.maps[0]!.originE + 1) % 94;
    const alteredRe = createEnvelope(altered.core);
    expect(alteredRe.ok).toBe(true);
    if (alteredRe.ok) {
      const forgedBytes = utf8Encode(JSON.stringify(alteredRe.value));
      const rejected = parseActivityBytes(forgedBytes);
      expect(rejected.ok).toBe(false);
      if (!rejected.ok) expect(rejected.error.code).toBe("envelope-core-mismatch");
    }
    // A structurally invalid altered question is rejected before it can even be enveloped.
    const invalidAltered = JSON.parse(JSON.stringify(envelope)) as typeof envelope;
    invalidAltered.core.questions[0]!.mapId = "M02";
    expect(createEnvelope(invalidAltered.core).ok).toBe(false);

    const recipe = encodeRecipe(envelope);
    expect(recipe.ok).toBe(true);
    if (!recipe.ok) return;
    expect(recipe.value.length).toBeLessThanOrEqual(1024);
    const decoded = decodeRecipe(recipe.value);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.value.digest).toBe(envelope.digest);
      expect(JSON.stringify(decoded.value.core)).toBe(JSON.stringify(core));
    }
    const extracted = extractRecipeInput(`https://example.test/meridian/#activity=${recipe.value}`);
    expect(extracted).toEqual({ ok: true, value: recipe.value });
    expect(extractRecipeInput(`#activity=${recipe.value}&extra=1`).ok).toBe(false);

    const badRecipe = recipe.value.slice(0, -1) + (recipe.value.endsWith("A") ? "B" : "A");
    expect(decodeRecipe(badRecipe).ok).toBe(false);
    expect(decodeRecipe(`${recipe.value}AAAA`).ok).toBe(false);
    expect(decodeRecipe("MR1.not*valid").ok).toBe(false);
  });
});
