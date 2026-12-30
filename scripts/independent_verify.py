#!/usr/bin/env python3
"""Independent verification of a Meridian sample activity.

This script deliberately shares no code with the TypeScript engine. It reads
only the exported sample files, rebuilds the canonical JSON and SHA-256 digest
with Python's standard library, checks the MR1 recipe and share link, and
recomputes every expected answer from the map geometry and question settings.

Run after `npm test` has written docs/samples (or run `npm run test:independent`).
Exit status is 0 only when every check passes. Evidence is written to
docs/release-evidence/independent-verification.json.
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import re
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLES = ROOT / "docs" / "samples"
EVIDENCE = ROOT / "docs" / "release-evidence" / "independent-verification.json"

checks: list[dict] = []


def check(name: str, condition: bool, detail: str = "") -> bool:
    checks.append({"name": name, "ok": bool(condition), **({"detail": detail} if detail else {})})
    return bool(condition)


def canonical(value: object) -> str:
    """Canonical JSON: ASCII-sorted keys, no whitespace, literal non-ASCII."""
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def b64url_decode(text: str) -> bytes:
    if not re.fullmatch(r"[A-Za-z0-9_-]*", text) or len(text) % 4 == 1:
        raise ValueError("invalid base64url")
    return base64.urlsafe_b64decode(text + "=" * ((4 - len(text) % 4) % 4))


def round_half_up(value: Fraction) -> int:
    """Exact round-half-up for a non-negative rational."""
    if value < 0:
        raise ValueError("negative rounding input")
    q, r = divmod(value.numerator, value.denominator)
    return q + (1 if 2 * r >= value.denominator else 0)


def format_scaled(value: int, places: int) -> str:
    if places == 0:
        return str(value)
    scale = 10**places
    return f"{value // scale}.{value % scale:0{places}d}"


def rounded_sqrt_scaled(squared_ticks: int, metres_per_cell: int, unit: str, places: int) -> int:
    """Round-half-up of sqrt(S) * metresPerCell / unitDenominator * 10**places."""
    scale = metres_per_cell * (10**places)
    denominator = 100 if unit == "m" else 100000
    a = squared_ticks * scale * scale
    b = denominator
    k = math.isqrt(a) // b
    # sqrt(a) >= b*(k + 1/2)  <=>  4a >= b^2 (2k+1)^2
    if 4 * a >= b * b * (2 * k + 1) ** 2:
        k += 1
    return k


def compass4(de: int, dn: int) -> str | None:
    if de == 0 and dn > 0:
        return "N"
    if de > 0 and dn == 0:
        return "E"
    if de == 0 and dn < 0:
        return "S"
    if de < 0 and dn == 0:
        return "W"
    return None


LABELS8 = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]


def compass8_from_bearing(bearing: int) -> str | None:
    doubled = 2 * bearing
    nearest = float("inf")
    for k in range(8):
        d = abs(doubled - (45 + 90 * k))
        if d > 360:
            d = 720 - d
        nearest = min(nearest, d)
    if nearest < 7:  # within 3.5 degrees of a sector boundary
        return None
    return LABELS8[((doubled + 45) // 90) % 8]


def bearing_of(de: int, dn: int) -> int:
    angle = math.degrees(math.atan2(de, dn)) % 360.0
    value = int(math.floor(angle + 0.5)) % 360
    return value


def point_of(map_model: dict, landmark_id: str) -> tuple[int, int]:
    for lm in map_model["landmarks"]:
        if lm["id"] == landmark_id:
            return lm["point"]["e"], lm["point"]["n"]
    raise KeyError(landmark_id)


def expected_for(map_model: dict, q: dict) -> dict:
    kind = q["kind"]
    if kind in ("read4", "read6", "locate4", "locate6"):
        e, n = point_of(map_model, q["landmark"])
        fmt = 4 if kind in ("read4", "locate4") else 6
        if fmt == 4:
            east = str(map_model["originE"] + e // 100).zfill(2)
            north = str(map_model["originN"] + n // 100).zfill(2)
        else:
            east = str(10 * map_model["originE"] + e // 10).zfill(3)
            north = str(10 * map_model["originN"] + n // 10).zfill(3)
        return {"kind": "grid", "format": fmt, "value": east + north}

    if kind == "compass":
        e1, n1 = point_of(map_model, q["from"])
        e2, n2 = point_of(map_model, q["to"])
        de, dn = e2 - e1, n2 - n1
        if q["mode"] == 4:
            value = compass4(de, dn)
        else:
            value = compass8_from_bearing(bearing_of(de, dn))
        if value is None:
            raise ValueError("compass question has no certified direction")
        return {"kind": "compass", "value": value}

    if kind == "bearing":
        e1, n1 = point_of(map_model, q["from"])
        e2, n2 = point_of(map_model, q["to"])
        return {"kind": "bearing", "degrees": bearing_of(e2 - e1, n2 - n1), "tolerance": 2}

    if kind == "scale_bar":
        metres = Fraction(q["cells"] * map_model["metresPerCell"])
        ground = metres if q["unit"] == "m" else metres / 1000
        scaled = round_half_up(ground * 10 ** q["places"])
        return quantity(scaled, q["places"], q["unit"])

    if kind == "ratio_ground":
        ground_metres = Fraction(q["mapMm"] * q["ratio"], 1000)
        ground = ground_metres if q["unit"] == "m" else ground_metres / 1000
        scaled = round_half_up(ground * 10 ** q["places"])
        return quantity(scaled, q["places"], q["unit"])

    if kind == "ratio_map":
        length_cm = Fraction(q["groundMetres"] * 100, q["ratio"])
        scaled = round_half_up(length_cm * 10 ** q["places"])
        return quantity(scaled, q["places"], "cm")

    if kind == "distance":
        e1, n1 = point_of(map_model, q["from"])
        e2, n2 = point_of(map_model, q["to"])
        squared = (e2 - e1) ** 2 + (n2 - n1) ** 2
        scaled = rounded_sqrt_scaled(squared, map_model["metresPerCell"], q["unit"], q["places"])
        return quantity(scaled, q["places"], q["unit"])

    raise ValueError(f"unknown question kind {kind}")


def quantity(scaled: int, places: int, unit: str) -> dict:
    return {
        "kind": "quantity",
        "scaled": scaled,
        "places": places,
        "unit": unit,
        "display": f"{format_scaled(scaled, places)} {unit}",
    }


def main() -> int:
    paths = {
        "activity": SAMPLES / "sample-activity.json",
        "recipe": SAMPLES / "sample-recipe.txt",
        "share": SAMPLES / "sample-share-link.txt",
        "answers": SAMPLES / "sample-answers.json",
    }
    missing = [str(p.relative_to(ROOT)) for p in paths.values() if not p.is_file()]
    if missing:
        print(f"Missing sample files: {', '.join(missing)}. Run `npm test` first.", file=sys.stderr)
        return 2

    raw = paths["activity"].read_text(encoding="utf-8")
    check("activity file ends with one newline and has no BOM", raw.endswith("\n") and not raw.startswith("\ufeff"))
    body = raw[:-1] if raw.endswith("\n") else raw
    check("activity JSON is a single line", "\n" not in body and "\r" not in body)
    envelope = json.loads(body)
    check("envelope has exactly core and digest", set(envelope.keys()) == {"core", "digest"})
    core = envelope["core"]
    digest = envelope["digest"]

    rebuilt = canonical(envelope)
    check("activity bytes equal Python canonical JSON", rebuilt == body)
    computed = sha256_hex(canonical(core))
    check("SHA-256 of canonical core matches recorded digest", computed == digest, computed)
    check("digest is 64 lowercase hex characters", bool(re.fullmatch(r"[0-9a-f]{64}", digest)))

    recipe = paths["recipe"].read_text(encoding="utf-8").strip()
    check("recipe starts with MR1.", recipe.startswith("MR1."))
    try:
        payload_text = b64url_decode(recipe[4:]).decode("utf-8")
        payload = json.loads(payload_text)
        check("recipe payload is canonical JSON", canonical(payload) == payload_text)
        check("recipe payload has exactly config and digest", set(payload.keys()) == {"config", "digest"})
        check("recipe config equals activity config", payload["config"] == core["config"])
        check("recipe digest equals activity digest", payload["digest"] == digest)
    except Exception as error:  # noqa: BLE001 - report any decode failure as a failed check
        payload = {}
        check("recipe decodes as base64url canonical JSON", False, str(error))

    share = paths["share"].read_text(encoding="utf-8").strip()
    match = re.search(r"#activity=(MR1\.[A-Za-z0-9_-]+)$", share)
    check("share link carries the same recipe fragment", bool(match) and match.group(1) == recipe, share)

    maps = {m["id"]: m for m in core["maps"]}
    computed_answers = []
    for q in core["questions"]:
        expected = expected_for(maps[q["mapId"]], q)
        computed_answers.append({"id": q["id"], "kind": q["kind"], "expected": expected})

    recorded = json.loads(paths["answers"].read_text(encoding="utf-8"))
    check("question count matches sample answers", len(computed_answers) == len(recorded) == len(core["questions"]))

    for mine, theirs in zip(computed_answers, recorded):
        qid = mine["id"]
        check(f"{qid}: kind matches ({mine['kind']})", mine["kind"] == theirs.get("kind"))
        check(f"{qid}: expected answer matches ({answer_summary(mine['expected'])})", mine["expected"] == theirs.get("expected"),
              f"computed {canonical(mine['expected'])}")

    passed = sum(1 for c in checks if c["ok"])
    total = len(checks)
    evidence = {
        "script": "scripts/independent_verify.py",
        "note": "Stdlib-only Python cross-check with no shared engine code. Recomputes canonical JSON, SHA-256, the MR1 recipe and every sample answer.",
        "sample": "docs/samples/sample-activity.json",
        "activityDigest": digest,
        "passed": passed,
        "total": total,
        "ok": passed == total,
        "checks": checks,
    }
    EVIDENCE.parent.mkdir(parents=True, exist_ok=True)
    EVIDENCE.write_text(json.dumps(evidence, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    for c in checks:
        mark = "PASS" if c["ok"] else "FAIL"
        print(f"[{mark}] {c['name']}" + (f" — {c['detail']}" if c.get("detail") and not c["ok"] else ""))
    print(f"\nIndependent verification: {passed}/{total} checks passed")
    return 0 if passed == total else 1


def answer_summary(expected: dict) -> str:
    if expected["kind"] == "grid":
        return expected["value"]
    if expected["kind"] == "compass":
        return expected["value"]
    if expected["kind"] == "bearing":
        return f"{expected['degrees']:03d} deg"
    return expected["display"]


if __name__ == "__main__":
    raise SystemExit(main())
