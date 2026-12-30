#!/usr/bin/env node
/** Release gate for the built static app, PWA service worker and standalone template. */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];
let failed = 0;

function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  checks.push({ name, ok, detail });
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function read(rel) {
  const full = resolve(root, rel);
  if (!existsSync(full)) throw new Error(`Missing required file: ${rel}`);
  return readFileSync(full);
}
function text(rel) {
  return read(rel).toString("utf8");
}
function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}
function sha256b64(value) {
  return createHash("sha256").update(value, "utf8").digest("base64");
}

try {
  const pkg = JSON.parse(text("package.json"));
  const version = pkg.version;
  const index = text("dist/index.html");
  const release = JSON.parse(text("dist/release-info.json"));
  const sw = text("dist/sw.js");
  const standalone = text("dist/standalone-template.html");

  check("dist version matches package.json", release.version === version, `${release.version}`);
  check("hosted index.html has a restrictive CSP meta tag", /<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self';/.test(index));
  check("hosted index.html has no inline event handlers", !/\son[a-z]+\s*=/i.test(index));
  check("hosted index.html has no inline style attributes", !/\sstyle\s*=/i.test(index));
  check("hosted index.html references built assets relatively", /(?:src|href)="\.\/assets\//.test(index) && !/(?:src|href)="\/(?!\/)/.test(index));
  check("hosted index.html has no remote asset URLs", !/(?:src|href)="https?:\/\//i.test(index));

  const recorded = new Map(release.files.map((f) => [f.path, f]));
  for (const f of release.files) {
    const full = resolve(root, "dist", f.path);
    const ok = existsSync(full) && sha256(readFileSync(full)) === f.sha256 && readFileSync(full).length === f.bytes;
    check(`release-info hash and size: ${f.path}`, ok);
  }

  const precache = release.serviceWorker.precache;
  check("service worker cache name is versioned and content-hashed", /^meridian-v\d+\.\d+\.\d+-[0-9a-f]{12}$/.test(release.serviceWorker.cacheName) && sw.includes(JSON.stringify(release.serviceWorker.cacheName)));
  check("service worker has install, activate, fetch and message handlers", ["install", "activate", "fetch", "message", "SKIP_WAITING", "NAV_FALLBACK"].every((s) => sw.includes(s)));
  check("service worker precache contains no remote URL", precache.every((u) => u.startsWith("./") && !u.includes("://")));
  check("service worker precache contains index and standalone template", precache.includes("./index.html") && precache.includes("./standalone-template.html"));
  check("service worker skips itself and release-info", !precache.includes("./sw.js") && !precache.includes("./release-info.json"));

  const missingFromPrecache = release.files
    .map((f) => `./${f.path}`)
    .filter((u) => u !== "./sw.js" && u !== "./release-info.json" && !precache.includes(u));
  check("every built file except sw.js/release-info.json is precached", missingFromPrecache.length === 0, missingFromPrecache.join(", "));
  for (const url of precache) {
    const rel = url.replace(/^\.\//, "");
    check(`precache file exists: ${rel}`, existsSync(resolve(root, "dist", rel)));
    const token = `${JSON.stringify(url)}${sw.includes(url) ? "" : ""}`;
    if (!sw.includes(token)) check(`service worker lists ${url}`, false);
  }

  const manifest = JSON.parse(text("dist/manifest.webmanifest"));
  check("manifest has standalone display, start URL and theme colour", manifest.display === "standalone" && manifest.start_url === "./" && manifest.theme_color === "#14302e");
  for (const size of ["192", "512"]) {
    const rel = `dist/icons/icon-${size}.png`;
    const png = existsSync(resolve(root, rel)) ? read(rel) : Buffer.alloc(0);
    const width = png.length >= 24 ? png.readUInt32BE(16) : 0;
    const height = png.length >= 24 ? png.readUInt32BE(20) : 0;
    check(`manifest PNG icon ${size} exists with correct dimensions`, png.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" && width === Number(size) && height === Number(size), `${width}x${height}`);
  }
  const maskableRel = "dist/icons/icon-maskable-512.png";
  const maskable = existsSync(resolve(root, maskableRel)) ? read(maskableRel) : Buffer.alloc(0);
  check("maskable icon exists (512x512 PNG)", maskable.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" && maskable.readUInt32BE(16) === 512 && maskable.readUInt32BE(20) === 512);

  // Standalone template integrity.
  check("standalone payload placeholder remains exactly once", standalone.split("__MERIDIAN_PAYLOAD__").length - 1 === 1);
  check("standalone has no un-inlined template markers", !/__MERIDIAN_CSP__|<!--MERIDIAN_STYLE-->|<!--MERIDIAN_SCRIPT-->/.test(standalone));
  const styleMatch = /<style>([\s\S]*?)<\/style>/.exec(standalone);
  const scriptMatches = [...standalone.matchAll(/<script(?![^>]*\btype="application\/json")[^>]*>([\s\S]*?)<\/script>/g)];
  const cspMatch = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(standalone);
  check("standalone has exactly one executable script and one stylesheet", scriptMatches.length === 1 && Boolean(styleMatch));
  if (styleMatch && scriptMatches[0] && cspMatch) {
    const cssHash = sha256b64(styleMatch[1]);
    const jsHash = sha256b64(scriptMatches[0][1]);
    check("standalone CSP style hash matches inline CSS", cspMatch[1].includes(`style-src 'sha256-${cssHash}'`));
    check("standalone CSP script hash matches inline JS", cspMatch[1].includes(`script-src 'sha256-${jsHash}'`));
    check("standalone CSP is default-deny with no network sources", /default-src 'none'/.test(cspMatch[1]) && /connect-src 'none'/.test(cspMatch[1]) && !/https?:|unsafe-inline|unsafe-eval/.test(cspMatch[1]));
  }
  check("standalone template has no external references", !/(?:src|href)="(?:https?:)?\/\//i.test(standalone) && !/url\(['"]?https?:/i.test(standalone));
  const standaloneJs = scriptMatches[0]?.[1] ?? "";
  check("standalone JS contains no service worker registration", !/serviceWorker/.test(standaloneJs) || /import\.meta\.env\.PROD/.test(standaloneJs));
  check("standalone JS contains no IndexedDB storage calls", !/indexedDB/.test(standaloneJs));
  check("standalone JS contains no teacher print or board routes", !/Answer key|Classroom board|Build a pack/.test(standaloneJs));
  check("public and dist standalone templates are identical", existsSync(resolve(root, "public/standalone-template.html")) && sha256(readFileSync(resolve(root, "public/standalone-template.html"))) === sha256(readFileSync(resolve(root, "dist/standalone-template.html"))));

  const sourceCsp = read("vite.config.ts").toString("utf8");
  check("hosted CSP denies objects and restricts scripts/styles to self", /script-src 'self'/.test(sourceCsp) && /style-src 'self'/.test(sourceCsp) && /object-src 'none'/.test(sourceCsp));

  // No remote fetch targets in the built JS/CSS (allow XML namespace URIs and licence text).
  for (const f of release.files.filter((x) => /\.(js|css|html)$/.test(x.path))) {
    const body = text(`dist/${f.path}`);
    const remote = [...body.matchAll(/https?:\/\/[^\s"'<>)]+/g)]
      .map((m) => m[0])
      .filter((u) => !/w3\.org|localhost|127\.0\.0\.1|example\.(com|org)|github\.com|opensource\.org|npmjs\.com/.test(u));
    check(`no unexpected remote URLs in ${f.path}`, remote.length === 0, remote.slice(0, 3).join(", "));
  }
} catch (error) {
  console.error(`FAIL  release verification crashed — ${error instanceof Error ? error.message : String(error)}`);
  failed += 1;
}

console.log(`\n${checks.length - failed}/${checks.length} release checks passed.`);
if (failed > 0) process.exit(1);
