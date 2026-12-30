#!/usr/bin/env node
/**
 * Strict expected-file, size and SHA-256 checks for Meridian desktop installers.
 *
 *   node scripts/verify-installer-artifacts.mjs --single <dir> <filename>
 *   node scripts/verify-installer-artifacts.mjs --finalize <dir>
 *   node scripts/verify-installer-artifacts.mjs --check <dir>
 *   node scripts/verify-installer-artifacts.mjs --self-test
 *
 * `--single` runs on each native runner after electron-builder, refusing a
 * missing, empty or implausibly small output and writing a signed-off JSON
 * manifest for that one artifact.
 * `--finalize` runs in the release job: it requires exactly the three expected
 * installer files plus their manifests, re-hashes every file, writes
 * SHA256SUMS.txt and then verifies it.
 * `--check` re-verifies an existing directory and SHA256SUMS.txt.
 * Nothing here installs or launches an installer, and nothing claims signing.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";

const MIB = 1024 * 1024;
export const EXPECTED = [
  { name: "Meridian-Windows-Setup.exe", platform: "win32-x64", minBytes: 20 * MIB, maxBytes: 400 * MIB },
  { name: "Meridian-macOS.dmg", platform: "darwin-universal", minBytes: 20 * MIB, maxBytes: 800 * MIB },
  { name: "Meridian-Linux.AppImage", platform: "linux-x64", minBytes: 20 * MIB, maxBytes: 400 * MIB }
];
const BY_NAME = new Map(EXPECTED.map((e) => [e.name, e]));

export function sha256File(path) {
  const hash = createHash("sha256");
  const fd = readFileSync(path);
  hash.update(fd);
  return hash.digest("hex");
}

function fail(message) {
  throw new Error(message);
}

export function verifySingle(dir, filename) {
  const spec = BY_NAME.get(filename) || fail(`Unexpected installer filename "${filename}". Expected: ${EXPECTED.map((e) => e.name).join(", ")}`);
  const full = join(dir, filename);
  if (!existsSync(full) || !statSync(full).isFile()) fail(`Missing expected installer: ${filename}`);
  const bytes = statSync(full).size;
  if (bytes <= 0) fail(`${filename} is empty`);
  if (bytes < spec.minBytes) fail(`${filename} is only ${bytes} bytes; expected at least ${spec.minBytes}`);
  if (bytes > spec.maxBytes) fail(`${filename} is ${bytes} bytes; above the ${spec.maxBytes} sanity ceiling`);
  const sha256 = sha256File(full);
  if (!/^[0-9a-f]{64}$/.test(sha256)) fail(`Bad digest for ${filename}`);
  const manifest = { name: filename, platform: spec.platform, bytes, sha256, minBytes: spec.minBytes, signed: false, verifiedOnTarget: false };
  writeFileSync(join(dir, `manifest-${filename}.json`), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

function readManifests(dir) {
  const manifests = new Map();
  for (const name of readdirSync(dir).filter((n) => /^manifest-Meridian-.*\.json$/.test(n))) {
    const data = JSON.parse(readFileSync(join(dir, name), "utf8"));
    if (BY_NAME.has(data.name)) {
      if (manifests.has(data.name)) fail(`Duplicate manifest for ${data.name}`);
      manifests.set(data.name, data);
    }
  }
  return manifests;
}

export function verifyFinal(dir, writeChecksums = true) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`Installer directory missing: ${dir}`);
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => e.name);
  const manifests = readManifests(dir);
  const unexpected = files.filter((name) => {
    if (name === "SHA256SUMS.txt") return false;
    if (/^manifest-Meridian-.*\.json$/.test(name)) return false;
    return !BY_NAME.has(name);
  });
  if (unexpected.length) fail(`Unexpected files in installer set: ${unexpected.join(", ")}`);
  const missing = EXPECTED.filter((e) => !files.includes(e.name)).map((e) => e.name);
  if (missing.length) fail(`Missing expected installers: ${missing.join(", ")}`);
  const lines = [];
  for (const spec of EXPECTED) {
    const manifest = manifests.get(spec.name) || fail(`Missing manifest for ${spec.name}`);
    const full = join(dir, spec.name);
    const bytes = statSync(full).size;
    if (bytes !== manifest.bytes) fail(`${spec.name} size ${bytes} does not match manifest ${manifest.bytes}`);
    if (bytes < spec.minBytes || bytes > spec.maxBytes) fail(`${spec.name} size ${bytes} is outside the expected range`);
    const digest = sha256File(full);
    if (digest !== manifest.sha256) fail(`${spec.name} digest ${digest} does not match manifest ${manifest.sha256}`);
    if (manifest.platform !== spec.platform) fail(`${spec.name} manifest platform ${manifest.platform} does not match ${spec.platform}`);
    lines.push(`${digest}  ${spec.name}`);
  }
  const checksumPath = join(dir, "SHA256SUMS.txt");
  if (existsSync(checksumPath) && !writeChecksums) {
    const existing = readFileSync(checksumPath, "utf8").trim();
    if (existing !== lines.join("\n")) fail("SHA256SUMS.txt does not match the installer files");
  }
  if (writeChecksums) writeFileSync(checksumPath, lines.join("\n") + "\n", "utf8");
  if (!existsSync(checksumPath)) fail("SHA256SUMS.txt was not written");
  const recorded = readFileSync(checksumPath, "utf8").trim().split("\n").map((line) => line.split(/\s{2}/));
  if (recorded.length !== EXPECTED.length) fail("SHA256SUMS.txt does not list exactly three installers");
  for (const spec of EXPECTED) {
    const row = recorded.find((r) => r[1] === spec.name) || fail(`SHA256SUMS.txt is missing ${spec.name}`);
    const actual = sha256File(join(dir, spec.name));
    if (row[0] !== actual) fail(`SHA256SUMS.txt digest mismatch for ${spec.name}`);
  }
  return {
    ok: true,
    files: EXPECTED.map((spec) => {
      const m = manifests.get(spec.name);
      return { name: spec.name, platform: spec.platform, bytes: m.bytes, sha256: m.sha256, signed: false, verifiedOnTarget: false };
    })
  };
}

function selfTest() {
  const base = mkdtempSync(join(tmpdir(), "meridian-installer-check-"));
  const run = (name, fn, shouldFail) => {
    let failed = false;
    let message = "";
    try { fn(); } catch (error) { failed = true; message = error instanceof Error ? error.message : String(error); }
    if (failed !== shouldFail) {
      rmSync(base, { recursive: true, force: true });
      console.error(`FAIL  self-test: ${name} (${failed ? message : "expected failure but passed"})`);
      process.exit(1);
    }
    console.log(`PASS  self-test: ${name}${failed ? ` — ${message}` : ""}`);
  };
  const makeDir = (label, sizes) => {
    const dir = join(base, label);
    mkdirSync(dir, { recursive: true });
    for (const spec of EXPECTED) {
      const size = sizes?.[spec.name] ?? 20 * MIB;
      const path = join(dir, spec.name);
      writeFileSync(path, "Meridian installer test fixture\n", "utf8");
      truncateSync(path, size);
    }
    return dir;
  };
  try {
    const good = makeDir("good");
    for (const spec of EXPECTED) verifySingle(good, spec.name);
    run("valid set finalizes and checks", () => verifyFinal(good, true) && verifyFinal(good, false), false);
    run("rejects unexpected installer name", () => verifySingle(good, "Meridian-Other.exe"), true);
    run("rejects missing expected file", () => { const d = makeDir("missing"); rmSync(join(d, "Meridian-macOS.dmg")); verifyFinal(d, true); }, true);
    run("rejects empty/too-small installer", () => verifySingle(makeDir("small", { "Meridian-Windows-Setup.exe": 1024 }), "Meridian-Windows-Setup.exe"), true);
    run("rejects mismatched manifest", () => { const d = makeDir("mismatch"); for (const s of EXPECTED) verifySingle(d, s.name); const p = join(d, "Meridian-Linux.AppImage"); const fd = readFileSync(p); fd[fd.length - 1] ^= 1; writeFileSync(p, fd); verifyFinal(d, false); }, true);
    run("rejects missing manifest", () => { const d = makeDir("nomanifest"); verifyFinal(d, true); }, true);
    run("rejects tampered SHA256SUMS.txt", () => { const d = makeDir("badsums"); for (const s of EXPECTED) verifySingle(d, s.name); verifyFinal(d, true); const p = join(d, "SHA256SUMS.txt"); writeFileSync(p, readFileSync(p, "utf8").replace(/^[0-9a-f]/, "0"), "utf8"); verifyFinal(d, false); }, true);
    console.log("\nInstaller artifact gate: 8/8 self-tests passed");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
try {
  if (args.includes("--self-test")) {
    selfTest();
  } else if (args[0] === "--single") {
    const dir = resolve(args[1] || ".");
    const filename = args[2] || fail("Usage: --single <dir> <filename>");
    const manifest = verifySingle(dir, filename);
    console.log(`OK  ${manifest.name} — ${manifest.bytes} bytes, sha256 ${manifest.sha256}`);
  } else if (args[0] === "--finalize" || args[0] === "--check") {
    const dir = resolve(args[1] || ".");
    const result = verifyFinal(dir, args[0] === "--finalize");
    console.log(`OK  ${result.files.length} installers verified${args[0] === "--finalize" ? " and SHA256SUMS.txt written" : ""}:`);
    for (const f of result.files) console.log(`  ${f.sha256}  ${f.name} (${f.bytes} bytes, unsigned, not launched on target)`);
  } else {
    console.error("Usage: verify-installer-artifacts.mjs --single <dir> <filename> | --finalize <dir> | --check <dir> | --self-test");
    process.exit(2);
  }
} catch (error) {
  console.error(`FAIL  installer artifact verification: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
