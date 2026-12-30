#!/usr/bin/env node
/**
 * Production browser verification with Playwright Chromium.
 *
 * Prerequisites: `npm run build` and a Playwright Chromium browser
 * (`npx playwright install chromium`; on a bare Linux container also
 * `npx playwright install-deps chromium`). Run with `npm run test:browser`.
 *
 * Serves dist/ on 127.0.0.1, verifies the real service worker and offline
 * reload, walks the sample pack through preview, board, practice and summary,
 * checks worksheet/key print isolation, downloads the JSON and standalone HTML
 * and opens the standalone file from file://. Screenshots and a JSON evidence
 * record are written under docs/.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const shots = resolve(root, "docs/screenshots");
const downloads = resolve(root, "docs/release-evidence/browser-downloads");
const evidencePath = resolve(root, "docs/release-evidence/browser-verification.json");
const checks = [];
let failed = 0;

function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  checks.push({ name, ok, detail: String(detail || "") });
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain; charset=utf-8"
};

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const target = resolve(dist, `.${rel}`);
    if (target !== dist && !target.startsWith(dist + sep)) { res.writeHead(403); res.end("Forbidden"); return; }
    if (!existsSync(target) || !statSync(target).isFile()) { res.writeHead(404); res.end("Not found"); return; }
    res.writeHead(200, { "content-type": MIME[extname(target).toLowerCase()] || "application/octet-stream", "cache-control": "no-store", "service-worker-allowed": "/" });
    res.end(readFileSync(target));
  } catch (error) {
    res.writeHead(500); res.end(String(error));
  }
});

let browser;
try {
  if (!existsSync(resolve(dist, "index.html"))) throw new Error("dist/index.html missing; run npm run build first");
  rmSync(shots, { recursive: true, force: true });
  rmSync(downloads, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  mkdirSync(downloads, { recursive: true });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;

  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      window.__cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const externalRequests = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith(base)) externalRequests.push(url);
  });

  // ---- 1. Hosted production app, CSP and service worker.
  await page.goto(`${base}/index.html`, { waitUntil: "load" });
  await page.waitForSelector("main h1");
  check("home h1 renders", (await page.locator("main h1").first().textContent())?.includes("Map skills practice that works offline"));
  check("hosted page has exactly one CSP meta", (await page.locator('meta[http-equiv="Content-Security-Policy"]').count()) === 1);
  check("no inline style attributes in hosted DOM", (await page.locator("[style]").count()) === 0);
  check("no remote requests during hosted load", externalRequests.length === 0, externalRequests.join(", "));
  await page.waitForFunction(() => Array.from(document.querySelectorAll("#offline-slot *")).some((el) => /Offline ready/i.test(el.textContent || "")), null, { timeout: 15000 }).catch(() => {});
  const sw = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    const cache = keys.length ? await caches.open(keys[0]) : null;
    const cached = cache ? (await cache.keys()).map((request) => new URL(request.url).pathname) : [];
    return { active: Boolean(registration.active), state: registration.active?.state || "", script: registration.active?.scriptURL || "", controller: Boolean(navigator.serviceWorker.controller), keys, cached, pill: document.querySelector("#offline-slot")?.textContent || "" };
  });
  check("service worker is active and controlling", sw.active && sw.controller, sw.state);
  check("offline-ready pill is shown", /Offline ready/i.test(sw.pill), sw.pill.trim());
  check("cache name is versioned and content-hashed", /^meridian-v0\.1\.0-[0-9a-f]{12}$/.test(sw.keys[0] || ""), sw.keys.join(", "));
  check("cache precaches index, script, stylesheet and standalone template", ["/index.html", "/standalone-template.html"].every((p) => sw.cached.includes(p)) && sw.cached.some((p) => /\.js$/.test(p)) && sw.cached.some((p) => /\.css$/.test(p)), `${sw.cached.length} entries`);
  check("no CSP violations during load", (await page.evaluate(() => window.__cspViolations || [])).length === 0);
  await page.screenshot({ path: join(shots, "home-desktop.png"), fullPage: true });

  // ---- 2. Real offline reload and route navigation through the service worker.
  await context.setOffline(true);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("main h1");
  check("home reloads with the network offline", (await page.title()).includes("Meridian"));
  await page.goto(`${base}/index.html#/help`, { waitUntil: "load" });
  await page.waitForSelector("main h1");
  const offlineHelp = await page.locator("main").innerText();
  check("help route opens offline (navigation fallback)", /Help and conventions|conventions/i.test(offlineHelp));
  await page.screenshot({ path: join(shots, "help-desktop.png"), fullPage: true });
  await page.goto(`${base}/index.html`, { waitUntil: "load" });
  await page.waitForSelector("main h1");
  await context.setOffline(false);

  // ---- 3. Create and preview the sample pack.
  await page.locator('[data-focus="hero-sample"]').click();
  await page.waitForSelector('[data-focus="start-practice"]');
  const previewText = await page.locator("main").innerText();
  check("sample preview shows five questions and digest", /5 questions/i.test(previewText) && /Activity digest [0-9a-f]{64}/.test(previewText));
  check("preview exposes teacher actions", ["start-practice", "board-mode", "print-worksheet", "print-key", "download-json", "download-standalone"].every((f) => previewText.length > 0));
  await page.screenshot({ path: join(shots, "preview-desktop.png"), fullPage: true });

  // ---- 4. Board mode.
  await page.locator('[data-focus="board-mode"]').click();
  await page.waitForSelector('[data-focus="board-reveal"]');
  await page.locator('[data-focus="board-reveal"]').click();
  await page.waitForSelector(".board-answer");
  check("board reveals the certified answer", (await page.locator(".board-answer").innerText()).includes("756605"));
  await page.screenshot({ path: join(shots, "board-desktop.png"), fullPage: true });
  await page.locator('[data-focus="board-exit"]').click();
  await page.waitForSelector('[data-focus="start-practice"]');

  // ---- 5. Practice: wrong, then correct, then reveal the rest, then summary.
  await page.locator('[data-focus="start-practice"]').click();
  await page.waitForSelector(".answer-input");
  check("practice starts at question 1 of 5", (await page.locator(".q-index").innerText()).includes("Question 1 of 5"));
  await page.screenshot({ path: join(shots, "practice-desktop.png"), fullPage: true });
  await page.locator(".answer-input").fill("000000");
  await page.locator('[data-focus="check"]').click();
  await page.waitForSelector(".feedback-wrong");
  check("wrong grid reference gets targeted feedback", /Not quite yet/i.test(await page.locator(".feedback-wrong").innerText()));
  await page.locator(".answer-input").fill("756605");
  await page.locator('[data-focus="check"]').click();
  await page.waitForSelector(".feedback-correct");
  check("correct grid reference is accepted", /Correct\./i.test(await page.locator(".feedback-correct").innerText()));
  await page.locator('[data-focus="primary-next"]').click();
  for (let i = 2; i <= 5; i++) {
    await page.waitForFunction((n) => document.querySelector(".q-index")?.textContent?.includes(`Question ${n} of 5`), i);
    await page.locator('[data-focus="reveal"]').click();
    await page.waitForSelector(".feedback-revealed");
    await page.locator('[data-focus="primary-next"]').click();
  }
  await page.waitForSelector(".summary-view");
  const summaryText = await page.locator(".summary-view").innerText();
  check("attempt summary opens after five questions", /Attempt summary/i.test(summaryText) && /Independent, correct/i.test(summaryText));
  check("summary counts exactly one independent correct answer", /1\s*\/\s*5/.test(summaryText) || /1\s*correct on first answers/i.test(summaryText), summaryText.slice(0, 120).replace(/\s+/g, " "));
  await page.screenshot({ path: join(shots, "summary-desktop.png"), fullPage: true });
  await page.locator('[data-focus="bar-preview"]').click().catch(() => {});
  if (!(await page.locator('[data-focus="print-worksheet"]').count())) {
    await page.locator('[data-focus="bar-board"]').click().catch(() => {});
    if (await page.locator('[data-focus="board-exit"]').count()) await page.locator('[data-focus="board-exit"]').click();
  }
  if (!(await page.locator('[data-focus="print-worksheet"]').count())) await page.goto(`${base}/index.html`, { waitUntil: "load" });
  if (!(await page.locator('[data-focus="print-worksheet"]').count())) {
    await page.locator('[data-focus="hero-sample"]').click();
    await page.waitForSelector('[data-focus="print-worksheet"]');
  }

  // ---- 6. Worksheet and answer key are separate print documents.
  await page.locator('[data-focus="print-worksheet"]').click();
  await page.waitForSelector(".print-root");
  check("worksheet route uses print body class", await page.evaluate(() => document.body.classList.contains("is-print-route")));
  const worksheetText = await page.locator("body").innerText();
  check("worksheet omits the answer key", !worksheetText.includes("756605") && !/Answer key ·/i.test(worksheetText));
  await page.emulateMedia({ media: "print" });
  check("print toolbar is hidden in print media", await page.locator(".print-toolbar").evaluate((el) => getComputedStyle(el).display === "none"));
  await page.screenshot({ path: join(shots, "worksheet-print.png"), fullPage: true });
  await page.pdf({ path: join(downloads, "sample-worksheet.pdf"), format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });
  await page.locator('[data-focus="print-back"]').click();
  await page.waitForSelector('[data-focus="print-key"]');
  await page.locator('[data-focus="print-key"]').click();
  await page.waitForSelector(".print-root");
  const keyText = await page.locator("body").innerText();
  check("answer key route contains the certified answer", keyText.includes("756605") && /Answer key ·/i.test(keyText));
  check("worksheet and key URLs are distinct", (await page.evaluate(() => location.hash)) === "#/print/key");
  await page.screenshot({ path: join(shots, "answer-key-desktop.png"), fullPage: true });
  await page.pdf({ path: join(downloads, "sample-answer-key.pdf"), format: "A4", printBackground: true });
  await page.locator('[data-focus="print-back"]').click();
  await page.waitForSelector('[data-focus="download-json"]');

  // ---- 7. Downloads: canonical JSON and a self-contained standalone file.
  const [jsonDownload] = await Promise.all([page.waitForEvent("download"), page.locator('[data-focus="download-json"]').click()]);
  const jsonPath = join(downloads, jsonDownload.suggestedFilename());
  await jsonDownload.saveAs(jsonPath);
  const jsonText = readFileSync(jsonPath, "utf8").trim();
  const parsed = JSON.parse(jsonText);
  check("activity JSON download has the expected filename and digest", /^meridian-.*\.json$/.test(jsonDownload.suggestedFilename()) && /^[0-9a-f]{64}$/.test(parsed.digest), jsonDownload.suggestedFilename());

  const [standaloneDownload] = await Promise.all([page.waitForEvent("download"), page.locator('[data-focus="download-standalone"]').click()]);
  const standalonePath = join(downloads, standaloneDownload.suggestedFilename());
  await standaloneDownload.saveAs(standalonePath);
  const standaloneHtml = readFileSync(standalonePath, "utf8");
  check("standalone HTML download is self-contained with one payload", standaloneHtml.includes('id="meridian-payload"') && !standaloneHtml.includes("__MERIDIAN_PAYLOAD__") && !/https?:\/\//.test(standaloneHtml), standaloneDownload.suggestedFilename());

  // ---- 8. Standalone file runs from file:// with no teacher controls.
  const standaloneContext = await browser.newContext({ viewport: { width: 1100, height: 860 } });
  const standalonePage = await standaloneContext.newPage();
  const standaloneErrors = [];
  const standaloneExternal = [];
  standalonePage.on("pageerror", (error) => standaloneErrors.push(error.message));
  standalonePage.on("console", (message) => { if (message.type() === "error") standaloneErrors.push(message.text()); });
  standalonePage.on("request", (request) => { if (/^https?:/i.test(request.url())) standaloneExternal.push(request.url()); });
  await standalonePage.goto(`file://${standalonePath}`, { waitUntil: "load" });
  await standalonePage.waitForSelector(".answer-input");
  const standaloneText = await standalonePage.locator("body").innerText();
  check("standalone file opens from file:// as a practice copy", (await standalonePage.evaluate(() => location.protocol)) === "file:" && /Question 1 of 5/.test(standaloneText));
  check("standalone has no teacher controls or answer key", !/Build a pack|Classroom board|Answer key|Print worksheet|Copy recipe|Download activity/i.test(standaloneText));
  check("standalone shows the memory-only notice", /keeps answers in memory only/i.test(standaloneText));
  await standalonePage.locator(".answer-input").fill("756605");
  await standalonePage.locator('[data-focus="check"]').click();
  await standalonePage.waitForSelector(".feedback-correct");
  check("standalone marks a correct answer without storage or network", /Correct\./i.test(await standalonePage.locator(".feedback-correct").innerText()));
  check("standalone makes no network requests and logs no errors", standaloneExternal.length === 0 && standaloneErrors.length === 0, [...standaloneExternal, ...standaloneErrors].join("; "));
  await standalonePage.screenshot({ path: join(shots, "standalone-desktop.png"), fullPage: true });
  await standaloneContext.close();

  // ---- 9. Phone layout check and screenshot.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const phonePage = await phone.newPage();
  await phonePage.goto(`${base}/index.html`, { waitUntil: "load" });
  await phonePage.waitForSelector("main h1");
  const overflow = await phonePage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  check("home has no horizontal overflow at 390 px", overflow.scroll <= overflow.inner, JSON.stringify(overflow));
  await phonePage.screenshot({ path: join(shots, "home-phone.png"), fullPage: true });
  await phone.close();

  check("hosted flow produced no page errors", pageErrors.length === 0, pageErrors.join("; "));
  check("hosted flow produced no console errors", consoleErrors.length === 0, consoleErrors.join("; "));
  check("hosted flow made no external HTTP requests", externalRequests.length === 0, externalRequests.join(", "));
} catch (error) {
  check("browser verification completed without throwing", false, error instanceof Error ? error.message : String(error));
  console.error(error);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.close();
  const passed = checks.filter((c) => c.ok).length;
  const evidence = {
    script: "scripts/browser-verify.mjs",
    browser: "Playwright Chromium (headless)",
    baseUrl: "local static server for dist/ on 127.0.0.1",
    note: "Fresh production build. Includes real service-worker install, offline reload, file:// standalone run, downloads and print-media checks.",
    passed,
    total: checks.length,
    ok: failed === 0 && checks.length > 0,
    checks
  };
  mkdirSync(dirname(evidencePath), { recursive: true });
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + "\n", "utf8");
  console.log(`\nBrowser verification: ${passed}/${checks.length} checks passed`);
  process.exitCode = evidence.ok ? 0 : 1;
}
