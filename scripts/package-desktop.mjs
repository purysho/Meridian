#!/usr/bin/env node
/**
 * Package the built static app as a native Electron desktop application.
 *
 * Usage:
 *   node scripts/package-desktop.mjs win32-x64
 *   node scripts/package-desktop.mjs darwin-arm64
 *   node scripts/package-desktop.mjs linux-x64
 *   node scripts/package-desktop.mjs all
 *
 * Cross-packaged apps are unsigned. macOS builds must be signed/notarised by a
 * maintainer on a Mac before public distribution; Windows SmartScreen may warn
 * until the build is signed. Run `npm run test:desktop` on a machine with a
 * display to exercise the packaged Linux app.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { packager } from "@electron/packager";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const electronPkg = JSON.parse(readFileSync(resolve(root, "node_modules/electron/package.json"), "utf8"));

const TARGETS = {
  "win32-x64": { platform: "win32", arch: "x64" },
  "darwin-arm64": { platform: "darwin", arch: "arm64" },
  "darwin-x64": { platform: "darwin", arch: "x64" },
  "linux-x64": { platform: "linux", arch: "x64" }
};

const requested = process.argv.slice(2).flatMap((arg) => (arg === "all" ? Object.keys(TARGETS) : [arg]));
if (requested.length === 0) {
  console.error(`Choose a target: ${Object.keys(TARGETS).join(", ")}, or all`);
  process.exit(1);
}
for (const t of requested) {
  if (!TARGETS[t]) {
    console.error(`Unknown target ${t}. Choose: ${Object.keys(TARGETS).join(", ")}, or all`);
    process.exit(1);
  }
}
if (!existsSync(resolve(root, "dist/index.html"))) {
  console.error("dist/index.html is missing. Run npm run build first.");
  process.exit(1);
}

// 1. Assemble a minimal staging directory: no service worker, no release metadata.
const stage = resolve(root, "desktop/stage");
rmSync(stage, { recursive: true, force: true });
mkdirSync(join(stage, "app"), { recursive: true });
mkdirSync(join(stage, "assets"), { recursive: true });
cpSync(resolve(root, "desktop/main.cjs"), join(stage, "main.cjs"));
cpSync(resolve(root, "dist"), join(stage, "app"), {
  recursive: true,
  filter: (src) => !/[/\\](sw\.js|release-info\.json)$/.test(src)
});
cpSync(resolve(root, "public/icons/icon-512.png"), join(stage, "assets/icon-512.png"));
cpSync(resolve(root, "public/icons/icon-192.png"), join(stage, "assets/icon-192.png"));

const stagePkg = {
  name: "meridian-desktop",
  productName: "Meridian",
  version: pkg.version,
  description: "Meridian — offline map skills practice desktop app",
  main: "main.cjs",
  private: true,
  license: "MIT",
  author: "Meridian contributors"
};
writeFileSync(join(stage, "package.json"), JSON.stringify(stagePkg, null, 2) + "\n", "utf8");
writeFileSync(
  join(stage, "DESKTOP-README.txt"),
  [
    "Meridian desktop app",
    "====================",
    "",
    "This desktop build wraps the same offline Meridian web app in a private, secure",
    "application window. It has no network features, no accounts and no telemetry.",
    "",
    `Version: ${pkg.version} (technical preview)`,
    "",
    "Windows: run Meridian.exe.",
    "macOS: open Meridian.app (unsigned builds may need right-click > Open).",
    "Linux: run the meridian executable (or AppRun if extracted from an AppImage).",
    "",
    "The app's File > Print command (Ctrl+P / Cmd+P) prints the worksheet or answer key",
    "that is currently open. Answer keys print only from the teacher's Print answer key view.",
    "",
    "This package is unsigned. See the project README for signing and verification notes.",
    ""
  ].join("\n"),
  "utf8"
);

const outRoot = resolve(root, "release/desktop-unpacked");
mkdirSync(outRoot, { recursive: true });
const built = [];

for (const key of requested) {
  const { platform, arch } = TARGETS[key];
  const paths = await packager({
    dir: stage,
    out: outRoot,
    platform,
    arch,
    electronVersion: electronPkg.version,
    overwrite: true,
    asar: true,
    prune: true,
    appVersion: pkg.version,
    buildVersion: pkg.version,
    appBundleId: "org.meridian.mapskills",
    appCategoryType: "education",
    executableName: "Meridian",
    name: "Meridian",
    quiet: true,
    ...(platform === "darwin" ? { osxSign: undefined, extendInfo: { NSHighResolutionCapable: true } } : {})
  });
  for (const p of paths) {
    const size = directorySize(p);
    built.push({ target: key, platform, arch, path: p.replace(root + "/", ""), bytes: size, signed: false, verifiedOnTarget: false });
    console.log(`packaged ${key}: ${p.replace(root + "/", "")} (${(size / 1024 / 1024).toFixed(1)} MiB)`);
  }
}

mkdirSync(resolve(root, "docs/release-evidence"), { recursive: true });
const evidencePath = resolve(root, "docs/release-evidence/desktop-builds.json");
const previous = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath, "utf8")) : { builds: [] };
const byTarget = new Map(previous.builds.map((b) => [b.target, b]));
for (const b of built) byTarget.set(b.target, { ...b, packagedAt: new Date().toISOString() });
writeFileSync(
  evidencePath,
  JSON.stringify(
    {
      note: "Produced on Linux with @electron/packager. Unsigned cross-builds; target-OS launch was not verified unless a separate smoke-test record exists.",
      electronVersion: electronPkg.version,
      builds: [...byTarget.values()].sort((a, b) => a.target.localeCompare(b.target))
    },
    null,
    2
  ) + "\n",
  "utf8"
);

function directorySize(dir) {
  const st = statSync(dir);
  if (!st.isDirectory()) return st.size;
  let total = 0;
  for (const name of readdirSafe(dir)) total += directorySize(join(dir, name));
  return total;
}
function readdirSafe(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}
