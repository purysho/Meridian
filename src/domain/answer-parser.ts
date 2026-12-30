import { COMPASS4_LABELS, normalizeCompassAlias } from "./bearing-catalogue";
import { normalizeGridText } from "./grid";
import type { Answer, Expected, FormatIssue, ParseResult, ResponseType, Unit } from "./types";

function asciiTrim(text: string): string {
  return text.replace(/^[\x09-\x0d\x20]+|[\x09-\x0d\x20]+$/g, "");
}

function invalid(code: FormatIssue["code"], message: string): ParseResult {
  return { state: "invalid", issue: { code, message } };
}

function gcdBig(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function unitName(unit: Unit | "cm"): string {
  return unit === "m" ? "metres" : unit === "km" ? "kilometres" : "centimetres";
}

export function parseAnswer(raw: string, expected: Expected, responseType: ResponseType): ParseResult {
  if (raw.length > 32) return invalid("too-long", "That answer is too long. Enter a short answer using the requested format.");
  const text = asciiTrim(raw);
  if (text.length === 0) return invalid("empty", "Enter an answer before checking.");

  if (expected.kind === "grid") {
    const normalized = normalizeGridText(text);
    const requiredLength = expected.format === 4 ? 4 : 6;
    if (!normalized || normalized.length !== requiredLength) {
      return invalid(
        "grid-format",
        `Use ${requiredLength} digits, eastings first and northings second. Keep any leading zero.`
      );
    }
    return { state: "valid", answer: { kind: "grid", value: normalized } };
  }

  if (expected.kind === "compass") {
    const value = normalizeCompassAlias(text);
    if (!value) {
      return invalid("compass-format", "Choose one of the compass directions shown.");
    }
    if (responseType === "compass4" && !(COMPASS4_LABELS as readonly string[]).includes(value)) {
      return invalid("compass-format", "Choose one of the four main compass directions: north, east, south or west.");
    }
    if (responseType === "compass8" && value.length === 1 && text.toLowerCase().length > 1) {
      // Full names are accepted for any of the eight directions.
    }
    return { state: "valid", answer: { kind: "compass", value } };
  }

  if (expected.kind === "bearing") {
    const m = /^([0-9]{1,3})°?$/.exec(text);
    if (!m) {
      return invalid("bearing-format", "Enter a whole angle from 0 to 360. We write north as 000°.");
    }
    const n = Number(m[1]);
    if (!Number.isInteger(n) || n < 0 || n > 360) {
      return invalid("bearing-format", "Enter a whole angle from 0 to 360. We write north as 000°.");
    }
    return { state: "valid", answer: { kind: "bearing", degrees: n % 360 } };
  }

  // Quantity: ASCII digits, optional 1-3 decimal places, optional exact requested unit suffix.
  const m = /^([0-9]{1,7})(?:\.([0-9]{1,3}))?(?: ?([A-Za-z]+))?$/.exec(text);
  if (!m) {
    return invalid(
      "quantity-format",
      `Enter a plain number in ${unitName(expected.unit)}. Use a decimal point; do not use commas, signs or exponents.`
    );
  }
  const whole = m[1] ?? "0";
  const frac = m[2] ?? "";
  const suffix = m[3];
  if (suffix !== undefined && suffix.toLowerCase() !== expected.unit) {
    return invalid(
      "unit-mismatch",
      `This question asks for ${unitName(expected.unit)}. Enter a number in ${expected.unit}; do not change the unit.`
    );
  }
  let numerator = BigInt(whole + frac);
  let denominator = 10n ** BigInt(frac.length);
  const g = gcdBig(numerator, denominator);
  numerator /= g;
  denominator /= g;
  return {
    state: "valid",
    answer: { kind: "quantity", numerator: numerator.toString(), denominator: denominator.toString(), unit: expected.unit }
  };
}

export function isEmptyAnswerText(raw: string): boolean {
  return asciiTrim(raw).length === 0;
}

export function describeAnswer(answer: Answer): string {
  switch (answer.kind) {
    case "grid":
      return answer.value;
    case "compass":
      return answer.value;
    case "bearing":
      return String(answer.degrees).padStart(3, "0") + "°";
    case "quantity": {
      const n = BigInt(answer.numerator);
      const d = BigInt(answer.denominator);
      if (d === 1n) return `${n.toString()} ${answer.unit}`;
      return `${Number(n) / Number(d)} ${answer.unit}`;
    }
  }
}
