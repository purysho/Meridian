import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateActivityCore } from "../src/domain/activity-validator";
import { compass4FromVector, COMPASS8_LABELS } from "../src/domain/bearing-catalogue";
import { canonicalStringify } from "../src/domain/canonical";
import { generateActivity } from "../src/domain/generator";
import { applyTemplateTransform, LAYOUT_IDS, OFFSETS, validatePoints } from "../src/domain/map-validator";
import { deriveQuestion, findLandmark, questionSignature, skillOfKind } from "../src/domain/question";
import { SKILLS, type ActivityCore, type GenConfig, type Level, type Question, type Skill } from "../src/domain/types";

function allVariants(): { level: Level; skills: Skill[] }[] {
  const out: { level: Level; skills: Skill[] }[] = [];
  for (const level of [1, 2, 3] as const) {
    for (let mask = 1; mask < 1 << SKILLS.length; mask++) {
      const skills = SKILLS.filter((_, i) => mask & (1 << i));
      if (level === 1 && skills.includes("bearing")) continue;
      out.push({ level, skills });
    }
  }
  return out;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

/** Independent reference using global fictional coordinates and floor division. */
function independentExpected(core: ActivityCore, q: Question): string {
  const map = core.maps.find((m) => m.id === q.mapId)!;
  const a = map.landmarks.find((l) => l.id === ("from" in q ? q.from : "A"))!;
  const b = "to" in q ? map.landmarks.find((l) => l.id === q.to)! : a;
  switch (q.kind) {
    case "read4":
    case "locate4": {
      const lm = findLandmark(map, q.landmark);
      const gE = map.originE * 100 + lm.point.e;
      const gN = map.originN * 100 + lm.point.n;
      return `${pad(Math.floor(gE / 100), 2)}${pad(Math.floor(gN / 100), 2)}`;
    }
    case "read6":
    case "locate6": {
      const lm = findLandmark(map, q.landmark);
      const gE = map.originE * 100 + lm.point.e;
      const gN = map.originN * 100 + lm.point.n;
      return `${pad(Math.floor(gE / 10), 3)}${pad(Math.floor(gN / 10), 3)}`;
    }
    case "compass": {
      const de = b.point.e - a.point.e;
      const dn = b.point.n - a.point.n;
      if (q.mode === 4) return compass4FromVector(de, dn) ?? "INVALID";
      const deg = ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360;
      return COMPASS8_LABELS[Math.floor((deg + 22.5) / 45) % 8] ?? "INVALID";
    }
    case "bearing": {
      const de = b.point.e - a.point.e;
      const dn = b.point.n - a.point.n;
      const deg = ((Math.atan2(de, dn) * 180) / Math.PI + 360) % 360;
      const rounded = Math.floor(deg + 0.5) % 360;
      // Generated questions must not sit near a half-degree tie.
      expect(Math.abs(deg - Math.floor(deg) - 0.5)).toBeGreaterThan(0.06);
      return String(rounded).padStart(3, "0");
    }
    case "scale_bar": {
      const metres = q.cells * map.metresPerCell;
      const value = q.unit === "m" ? metres : metres / 1000;
      return `${value.toFixed(q.places)} ${q.unit}`;
    }
    case "ratio_ground": {
      const value = (q.mapMm * q.ratio) / (q.unit === "m" ? 1000 : 1_000_000);
      return `${value.toFixed(q.places)} ${q.unit}`;
    }
    case "ratio_map": {
      const value = (q.groundMetres * 100) / q.ratio;
      return `${value.toFixed(q.places)} cm`;
    }
    case "distance": {
      const de = b.point.e - a.point.e;
      const dn = b.point.n - a.point.n;
      const tick = Math.sqrt(de * de + dn * dn);
      const denom = q.unit === "m" ? 100 : 100000;
      const raw = (tick * map.metresPerCell) / denom;
      const scaled = Math.floor(raw * 10 ** q.places + 0.5);
      return `${(scaled / 10 ** q.places).toFixed(q.places)} ${q.unit}`;
    }
  }
}

describe("deterministic 10,000-case generation corpus", () => {
  it("never exhausts, always validates, and agrees with the independent geometry oracle", () => {
    const variants = allVariants();
    const counts = [5, 10, 15] as const;
    const seeds: number[] = [];
    let exhausted = 0;
    let invalid = 0;
    let questionCount = 0;
    let replayChecks = 0;
    let replayFailures = 0;
    const subtypeTotals: Record<string, number> = {};
    const kindsByLevel: Record<string, Record<string, number>> = { "1": {}, "2": {}, "3": {} };

    for (let i = 0; i < 10000; i++) {
      const variant = variants[i % variants.length]!;
      const count = counts[Math.floor(i / variants.length) % counts.length]!;
      // Distinct nonzero seeds; include the specified edge seeds explicitly below.
      const seed = ((i * 7919) % 4294967295) + 1;
      seeds.push(seed);
      const config: GenConfig = {
        generator: "MR-GEN-1",
        marking: "MR-MARK-1",
        content: "MR-CONTENT-1",
        seed,
        level: variant.level,
        skills: variant.skills,
        count
      };
      const result = generateActivity(config);
      if (!result.ok) {
        exhausted++;
        if (exhausted <= 3) console.error("EXHAUSTED", JSON.stringify(config), result.error);
        continue;
      }
      const core = result.value;
      if (!validateActivityCore(core).ok) {
        invalid++;
        if (invalid <= 3) console.error("INVALID", JSON.stringify(config));
        continue;
      }
      questionCount += core.questions.length;
      const signatures = new Set<string>();
      for (const q of core.questions) {
        const sig = questionSignature(q);
        if (signatures.has(sig)) invalid++;
        signatures.add(sig);
        const derived = deriveQuestion(core, q.id);
        const oracle = independentExpected(core, q);
        const actual = derived.answerLine.split(" (within 2° accepted)")[0]!;
        if (derived.expected.kind === "compass") {
          if (derived.expected.value !== oracle) {
            invalid++;
            if (invalid <= 3) console.error("COMPASS MISMATCH", JSON.stringify({ config, q, actual, oracle }));
          }
        } else if (derived.expected.kind === "bearing") {
          if (pad(derived.expected.degrees, 3) !== oracle) {
            invalid++;
            if (invalid <= 3) console.error("BEARING MISMATCH", JSON.stringify({ config, q, actual, oracle }));
          }
        } else if (derived.expected.kind === "quantity") {
          if (derived.expected.display !== oracle) {
            invalid++;
            if (invalid <= 3) console.error("QUANTITY MISMATCH", JSON.stringify({ config, q, actual, oracle }));
          }
        } else if (derived.expected.value !== oracle) {
          invalid++;
          if (invalid <= 3) console.error("GRID MISMATCH", JSON.stringify({ config, q, actual, oracle }));
        }
        const skill = skillOfKind(q.kind);
        const key = `${variant.level}:${skill}:${q.kind}`;
        subtypeTotals[key] = (subtypeTotals[key] ?? 0) + 1;
        const levelMap = kindsByLevel[String(variant.level)]!;
        levelMap[skill] = (levelMap[skill] ?? 0) + 1;
      }
      if (i % 97 === 0) {
        replayChecks++;
        const again = generateActivity(config);
        if (!again.ok || canonicalStringify(again.value) !== canonicalStringify(core)) {
          replayFailures++;
        }
      }
    }

    // Explicit edge seeds beyond the systematic sweep.
    for (const seed of [1, 42, 20261230, 4294967295]) {
      for (const variant of variants) {
        for (const count of counts) {
          const result = generateActivity({
            generator: "MR-GEN-1",
            marking: "MR-MARK-1",
            content: "MR-CONTENT-1",
            seed,
            level: variant.level,
            skills: variant.skills,
            count
          });
          if (!result.ok) exhausted++;
          else if (!validateActivityCore(result.value).ok) invalid++;
        }
      }
    }

    let transformsAccepted = 0;
    for (const layout of LAYOUT_IDS) {
      for (const reflect of [0, 1] as const) {
        for (const rotation of [0, 1, 2, 3] as const) {
          for (const dE of OFFSETS) {
            for (const dN of OFFSETS) {
              if (validatePoints(applyTemplateTransform(layout, reflect, rotation, dE, dN)).ok) transformsAccepted++;
            }
          }
        }
      }
    }

    const summary = {
      generatedAtNote: "Produced by tests/corpus.test.ts; rerun npm run test:corpus to regenerate.",
      systematicCases: 10000,
      variants: variants.length,
      counts,
      seedsSampled: seeds.length,
      edgeSeeds: [1, 42, 20261230, 4294967295],
      exhausted,
      invalid,
      questionsChecked: questionCount,
      replayChecks,
      replayFailures,
      transformsTotal: 600,
      transformsAccepted,
      transformsRejected: 600 - transformsAccepted,
      kindsByLevel,
      subtypeTotals
    };
    mkdirSync("docs/release-evidence", { recursive: true });
    writeFileSync("docs/release-evidence/corpus-summary.json", JSON.stringify(summary, null, 2) + "\n");

    expect(exhausted).toBe(0);
    expect(invalid).toBe(0);
    expect(replayFailures).toBe(0);
    expect(questionCount).toBeGreaterThan(90000);
    expect(transformsAccepted).toBeGreaterThan(0);
  }, 120000);
});
