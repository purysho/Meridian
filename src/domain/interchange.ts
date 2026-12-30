import { validateActivityCore } from "./activity-validator";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  canonicalStringify,
  digestCanonicalCore,
  utf8Decode,
  utf8Encode
} from "./canonical";
import { validateGenConfig } from "./config";
import { generateActivity } from "./generator";
import type { ActivityCore, ActivityEnvelope, GenConfig, Result } from "./types";

export const MAX_ACTIVITY_BYTES = 128 * 1024;
export const MAX_RECIPE_CHARS = 1024;

function fail(code: string, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

export function createEnvelope(core: ActivityCore): Result<ActivityEnvelope> {
  const check = validateActivityCore(core);
  if (!check.ok) return check;
  try {
    const digest = digestCanonicalCore(core);
    return { ok: true, value: { core, digest } };
  } catch (error) {
    return fail(
      "envelope-canonical",
      `Activity could not be canonicalised: ${error instanceof Error ? error.message : "unknown error"}`
    );
  }
}

export function canonicalEnvelopeText(envelope: ActivityEnvelope): string {
  return canonicalStringify(envelope);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Semantic + exact-regeneration validation for an already-parsed envelope. */
export function verifyEnvelope(value: unknown): Result<ActivityEnvelope> {
  if (!isPlainObject(value)) return fail("envelope-object", "Activity file must contain a JSON object.");
  const keys = Object.keys(value);
  if (keys.length !== 2 || !keys.includes("core") || !keys.includes("digest")) {
    return fail("envelope-fields", "Activity file has unexpected or missing fields.");
  }
  if (typeof value.digest !== "string" || !/^[0-9a-f]{64}$/.test(value.digest)) {
    return fail("envelope-digest-format", "Activity digest is malformed.");
  }
  const coreCheck = validateActivityCore(value.core);
  if (!coreCheck.ok) return coreCheck;
  const core = coreCheck.value;

  let digest: string;
  try {
    digest = digestCanonicalCore(core);
  } catch {
    return fail("envelope-canonical", "Activity geometry cannot be canonicalised.");
  }
  if (digest !== value.digest) {
    return fail("envelope-digest-mismatch", "This activity file has changed or is incomplete (digest mismatch).");
  }

  // P0 imports only generator-produced activities. Recompute and require exact core equality.
  const regenerated = generateActivity(core.config);
  if (!regenerated.ok) {
    return fail("envelope-regenerate", "This activity could not be reproduced by the compatible generator.");
  }
  let actualCore: string;
  let expectedCore: string;
  try {
    actualCore = canonicalStringify(core);
    expectedCore = canonicalStringify(regenerated.value);
  } catch {
    return fail("envelope-canonical", "Activity geometry cannot be canonicalised.");
  }
  if (actualCore !== expectedCore) {
    return fail(
      "envelope-core-mismatch",
      "This activity’s maps or questions do not match its seed and settings. Import only unmodified Meridian-generated files."
    );
  }
  return { ok: true, value: { core, digest } };
}

export function parseActivityBytes(bytes: Uint8Array): Result<ActivityEnvelope> {
  if (bytes.length > MAX_ACTIVITY_BYTES) {
    return fail("activity-too-large", "Activity file is larger than the 128 KiB limit.");
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return fail("activity-bom", "Activity file must be canonical UTF-8 without a byte-order mark.");
  }
  let text: string;
  try {
    text = utf8Decode(bytes);
  } catch {
    return fail("activity-utf8", "Activity file is not valid UTF-8.");
  }
  if (text.endsWith("\n")) text = text.slice(0, -1);
  if (text.includes("\n") || text.includes("\r")) {
    return fail("activity-noncanonical", "Activity JSON must be a single canonical line without extra whitespace.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail("activity-json", "Activity file is not valid JSON.");
  }
  const verified = verifyEnvelope(parsed);
  if (!verified.ok) return verified;
  let canonical: string;
  try {
    canonical = canonicalStringify(verified.value);
  } catch {
    return fail("activity-noncanonical", "Activity file is not canonical JSON.");
  }
  if (canonical !== text) {
    return fail(
      "activity-noncanonical",
      "Activity JSON must use Meridian’s exact one-line canonical format. Re-export it from Meridian rather than reformatting it."
    );
  }
  return verified;
}

export function activityJsonForDownload(envelope: ActivityEnvelope): string {
  return `${canonicalStringify(envelope)}\n`;
}

export function encodeRecipe(envelope: ActivityEnvelope): Result<string> {
  try {
    const payload = canonicalStringify({ config: envelope.core.config, digest: envelope.digest });
    const token = `MR1.${bytesToBase64Url(utf8Encode(payload))}`;
    if (token.length > MAX_RECIPE_CHARS) return fail("recipe-too-large", "Seed recipe is too long.");
    return { ok: true, value: token };
  } catch {
    return fail("recipe-encode", "Seed recipe could not be created.");
  }
}

export function decodeRecipe(tokenInput: string): Result<ActivityEnvelope> {
  const token = tokenInput.trim();
  if (token.length === 0) return fail("recipe-empty", "Paste a Meridian seed recipe or share link first.");
  if (token.length > MAX_RECIPE_CHARS) return fail("recipe-too-large", "Seed recipe is longer than the 1024-character limit.");
  if (!/^MR1\.[A-Za-z0-9_-]+$/.test(token)) {
    return fail("recipe-format", "That is not a Meridian MR1 seed recipe.");
  }
  let text: string;
  try {
    const bytes = base64UrlToBytes(token.slice(4));
    text = utf8Decode(bytes);
  } catch {
    return fail("recipe-encoding", "Seed recipe payload is not valid base64url UTF-8.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail("recipe-json", "Seed recipe payload is not valid JSON.");
  }
  try {
    if (canonicalStringify(parsed) !== text) {
      return fail("recipe-noncanonical", "Seed recipe payload is not in canonical form.");
    }
  } catch {
    return fail("recipe-noncanonical", "Seed recipe payload is not in canonical form.");
  }
  if (!isPlainObject(parsed)) return fail("recipe-payload", "Seed recipe payload must be an object.");
  const keys = Object.keys(parsed);
  if (keys.length !== 2 || !keys.includes("config") || !keys.includes("digest")) {
    return fail("recipe-payload", "Seed recipe has unexpected or missing fields.");
  }
  if (typeof parsed.digest !== "string" || !/^[0-9a-f]{64}$/.test(parsed.digest)) {
    return fail("recipe-digest", "Seed recipe digest is malformed.");
  }
  const configCheck = validateGenConfig(parsed.config);
  if (!configCheck.ok) return configCheck;
  const generated = generateActivity(configCheck.value);
  if (!generated.ok) return generated;
  const envelopeResult = createEnvelope(generated.value);
  if (!envelopeResult.ok) return envelopeResult;
  if (envelopeResult.value.digest !== parsed.digest) {
    return fail("recipe-digest-mismatch", "Seed recipe digest does not match the activity produced by this Meridian version.");
  }
  return envelopeResult;
}

/** Accept a recipe token, '#activity=<recipe>', or a full URL containing that exact fragment. */
export function extractRecipeInput(input: string): Result<string> {
  const trimmed = input.trim();
  if (trimmed.startsWith("MR1.")) return { ok: true, value: trimmed };
  const hashMatch = /^#activity=(MR1\.[A-Za-z0-9_-]+)$/.exec(trimmed);
  if (hashMatch) return { ok: true, value: hashMatch[1]! };
  try {
    const url = new URL(trimmed);
    const match = /^#activity=(MR1\.[A-Za-z0-9_-]+)$/.exec(url.hash);
    if (match) return { ok: true, value: match[1]! };
    return fail("recipe-link", "That link does not contain a single Meridian #activity=… recipe fragment.");
  } catch {
    return fail("recipe-format", "Paste an MR1 recipe or a Meridian share link with a #activity=… fragment.");
  }
}

export function shareLinkForRecipe(recipe: string, baseHref: string): string {
  const url = new URL(baseHref);
  url.hash = "";
  url.search = "";
  url.pathname = url.pathname.replace(/index\.html$/, "");
  return `${url.origin}${url.pathname}#activity=${recipe}`;
}

export function configFromEnvelope(envelope: ActivityEnvelope): GenConfig {
  return envelope.core.config;
}
