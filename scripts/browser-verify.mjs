#!/usr/bin/env node
/**
 * Production browser verification with Playwright.
 *
 * Prerequisites: `npm run build` and the matching Playwright browser
 * (`npx playwright install chromium`; add `firefox` for the Firefox pass; on
 * a bare Linux container also `npx playwright install-deps chromium firefox`).
 *
 * Run with `npm run test:browser` (Chromium) or `npm run test:browser:firefox`.
 * `--browser=chromium|firefox|webkit` selects the engine explicitly.
 *
 * Serves dist/ on 127.0.0.1 and verifies the real service worker and offline
 * reload, preview, board, practice and summary, worksheet/key print isolation,
 * downloads, file:// standalone, import/recipe validation, persistence,
 * support disclosure, narrow/zoom layouts and a phone viewport. Screenshots
 * and a JSON evidence record are written under docs/.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, firefox, webkit } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const argBrowser = process.argv.find((a) => a.startsWith("--browser="))?.split("=")[1];
const browserName = String(argBrowser || process.env.MERIDIAN_BROWSER || "chromium").toLowerCase();
const engines = { chromium, firefox, webkit };
if (!engines[browserName]) {
  console.error(`Unknown browser "${browserName}". Use chromium, firefox or webkit.`);
  process.exit(2);
}
const isChromium = browserName === "chromium";
const shots = isChromium ? resolve(root, "docs/screenshots") : resolve(root, `docs/release-evidence/screenshots-${browserName}`);
const downloads = resolve(root, isChromium ? "docs/release-evidence/browser-downloads" : `docs/release-evidence/browser-downloads-${browserName}`);
const evidencePath = resolve(root, isChromium ? "docs/release-evidence/browser-verification.json" : `docs/release-evidence/browser-verification-${browserName}.json`);
const checks = [];
let failed = 0;

function check(name, condition, detail = "") {
  const ok = Boolean(condition);
  checks.push({ name, ok, detail: String(detail || "") });
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

/**
 * Evaluate after the page has settled. On a first visit the service worker can
 * claim the page and trigger the app's controllerchange reload between the
 * offline pill appearing and the inspection running (seen in Firefox). Retry
 * once the new document has loaded instead of failing on the navigation.
 */
async function evaluateAcrossNavigation(page, fn, arg) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await page.evaluate(fn, arg);
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!/Execution context was destroyed|most likely because of a navigation/i.test(message)) throw error;
      await page.waitForLoadState("load").catch(() => {});
      await page.waitForSelector("main h1").catch(() => {});
    }
  }
  throw lastError;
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
let browserVersion = "";
try {
  if (!existsSync(resolve(dist, "index.html"))) throw new Error("dist/index.html missing; run npm run build first");
  rmSync(shots, { recursive: true, force: true });
  rmSync(downloads, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  mkdirSync(downloads, { recursive: true });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${server.address().port}`;

  browser = await engines[browserName].launch({ headless: true, args: isChromium ? ["--no-sandbox"] : [] });
  browserVersion = browser.version();
  console.log(`Browser: Playwright ${browserName} ${browserVersion}`);
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  context.setDefaultTimeout(10000);
  context.setDefaultNavigationTimeout(15000);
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
  const sw = await evaluateAcrossNavigation(page, async () => {
    const registration = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    const cache = keys.length ? await caches.open(keys[0]) : null;
    const cached = cache ? (await cache.keys()).map((request) => new URL(request.url).pathname) : [];
    return { active: Boolean(registration.active), state: registration.active?.state || "", script: registration.active?.scriptURL || "", controller: Boolean(navigator.serviceWorker.controller), keys, cached, pill: document.querySelector("#offline-slot")?.textContent || "" };
  });
  check("service worker is active and controlling", sw.active && sw.controller, sw.state);
  check("offline-ready pill is shown", /Offline ready/i.test(sw.pill), sw.pill.trim());
  const cachePattern = new RegExp(`^meridian-v${pkg.version.replace(/\./g, "\\.")}-[0-9a-f]{12}$`);
  check("cache name is versioned and content-hashed", cachePattern.test(sw.keys[0] || ""), sw.keys.join(", "));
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
  const missingActions = [];
  for (const action of ["start-practice", "board-mode", "print-worksheet", "print-key", "download-json", "download-standalone"]) {
    if ((await page.locator(`[data-focus="${action}"]`).count()) === 0) missingActions.push(action);
  }
  check("preview exposes teacher actions", missingActions.length === 0, missingActions.join(", "));
  const focusAfterRoute = await page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el?.tagName || "", inMain: Boolean(el?.closest("main")), text: (el?.textContent || "").trim().slice(0, 60) };
  });
  check("route change moves focus into the main heading", focusAfterRoute.inMain && /^H[12]$/.test(focusAfterRoute.tag), JSON.stringify(focusAfterRoute));
  const unnamed = await page.evaluate(() => {
    const candidates = Array.from(document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, summary"));
    const missing = [];
    for (const el of candidates) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const labelledby = el.getAttribute("aria-labelledby");
      const labelledText = labelledby ? labelledby.split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join(" ") : "";
      const label = el.getAttribute("aria-label") || labelledText || el.getAttribute("title") || el.textContent || el.getAttribute("alt") || (el.id ? document.querySelector(`label[for="${el.id}"]`)?.textContent : "") || "";
      if (!String(label).trim()) missing.push(`${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(" ")[0]}` : ""}`);
    }
    return missing;
  });
  check("visible preview controls have accessible names", unnamed.length === 0, unnamed.join(", "));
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

  // ---- 5. Practice: wrong answer retained, then correct, then reveal the rest.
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
  const summaryReview = await page.locator(".summary-view").innerText();
  check("corrected first answer stays recorded as not independent", /corrected after a first wrong answer/i.test(summaryReview) && /1\s*correct on first answers/i.test(summaryReview));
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
  let worksheetPdfOk = !isChromium;
  let keyPdfOk = !isChromium;
  if (isChromium) {
    const wsPdf = join(downloads, "sample-worksheet.pdf");
    await page.pdf({ path: wsPdf, format: "A4", printBackground: true });
    worksheetPdfOk = existsSync(wsPdf) && readFileSync(wsPdf).subarray(0, 5).toString("latin1") === "%PDF-" && statSync(wsPdf).size > 1000;
  }
  await page.emulateMedia({ media: "screen" });
  await page.locator('[data-focus="print-back"]').click();
  await page.waitForSelector('[data-focus="print-key"]');
  await page.locator('[data-focus="print-key"]').click();
  await page.waitForSelector(".print-root");
  const keyText = await page.locator("body").innerText();
  check("answer key route contains the certified answer", keyText.includes("756605") && /Answer key ·/i.test(keyText));
  check("worksheet and key URLs are distinct", (await page.evaluate(() => location.hash)) === "#/print/key");
  await page.screenshot({ path: join(shots, "answer-key-desktop.png"), fullPage: true });
  if (isChromium) {
    const keyPdf = join(downloads, "sample-answer-key.pdf");
    await page.pdf({ path: keyPdf, format: "A4", printBackground: true });
    keyPdfOk = existsSync(keyPdf) && readFileSync(keyPdf).subarray(0, 5).toString("latin1") === "%PDF-" && statSync(keyPdf).size > 1000;
    check("A4 worksheet and answer-key PDFs are generated separately", worksheetPdfOk && keyPdfOk, `${statSync(join(downloads, "sample-worksheet.pdf")).size} / ${statSync(keyPdf).size} bytes`);
  } else {
    check("PDF generation is Chromium-only (not run in this engine)", true, `skipped for ${browserName}; print media and key separation still checked`);
  }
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
  standaloneContext.setDefaultTimeout(10000);
  const standalonePage = await standaloneContext.newPage();
  const standaloneErrors = [];
  const standaloneExternal = [];
  standalonePage.on("pageerror", (error) => standaloneErrors.push(error.message));
  standalonePage.on("console", (message) => { if (message.type() === "error") standaloneErrors.push(message.text()); });
  standalonePage.on("request", (request) => { if (/^https?:/i.test(request.url())) standaloneExternal.push(request.url()); });
  await standalonePage.goto(pathToFileURL(standalonePath).href, { waitUntil: "load" });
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
  phone.setDefaultTimeout(10000);
  const phonePage = await phone.newPage();
  await phonePage.goto(`${base}/index.html`, { waitUntil: "load" });
  await phonePage.waitForSelector("main h1");
  const overflow = await phonePage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  check("home has no horizontal overflow at 390 px", overflow.scroll <= overflow.inner, JSON.stringify(overflow));
  await phonePage.screenshot({ path: join(shots, "home-phone.png"), fullPage: true });
  await phone.close();

  // ---- 10. Narrow and simulated 200% zoom layouts.
  const narrow = await browser.newContext({ viewport: { width: 320, height: 800 }, deviceScaleFactor: 1 });
  narrow.setDefaultTimeout(10000);
  const narrowPage = await narrow.newPage();
  await narrowPage.goto(`${base}/index.html`, { waitUntil: "load" });
  await narrowPage.waitForSelector("main h1");
  const narrowHome = await narrowPage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  await narrowPage.locator('[data-focus="hero-sample"]').click();
  await narrowPage.waitForSelector('[data-focus="start-practice"]');
  const narrowPreview = await narrowPage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  check("320 CSS px home and preview avoid horizontal overflow", narrowHome.scroll <= narrowHome.inner && narrowPreview.scroll <= narrowPreview.inner, JSON.stringify({ narrowHome, narrowPreview }));
  await narrowPage.screenshot({ path: join(shots, "home-320.png"), fullPage: true });
  await narrowPage.setViewportSize({ width: 683, height: 450 });
  await narrowPage.waitForTimeout(100);
  const zoomed = await narrowPage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  check("half-width viewport (simulated 200% zoom) avoids horizontal overflow", zoomed.scroll <= zoomed.inner, JSON.stringify(zoomed));
  await narrowPage.screenshot({ path: join(shots, "preview-zoom-200.png"), fullPage: true });
  await narrow.close();

  // ---- 11. Support disclosure: a hint before the first answer is not independent.
  const support = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  support.setDefaultTimeout(10000);
  const supportPage = await support.newPage();
  await supportPage.goto(`${base}/index.html`, { waitUntil: "load" });
  await supportPage.locator('[data-focus="hero-sample"]').click();
  await supportPage.waitForSelector('[data-focus="start-practice"]');
  await supportPage.locator('[data-focus="start-practice"]').click();
  await supportPage.waitForSelector(".answer-input");
  await supportPage.locator('[data-focus="hint"]').click();
  await supportPage.waitForSelector(".hint-box");
  check("hint is shown after asking for one", /Hint/i.test(await supportPage.locator(".hint-box").innerText()));
  await supportPage.locator(".answer-input").fill("756605");
  await supportPage.locator('[data-focus="check"]').click();
  await supportPage.waitForSelector(".feedback-correct");
  await supportPage.locator('[data-focus="primary-next"]').click();
  for (let i = 2; i <= 5; i++) {
    await supportPage.waitForFunction((n) => document.querySelector(".q-index")?.textContent?.includes(`Question ${n} of 5`), i);
    await supportPage.locator('[data-focus="reveal"]').click();
    await supportPage.waitForSelector(".feedback-revealed");
    await supportPage.locator('[data-focus="primary-next"]').click();
  }
  await supportPage.waitForSelector(".summary-view");
  const supportSummary = await supportPage.locator(".summary-view").innerText();
  const supportHero = await supportPage.evaluate(() => ({
    independent: document.querySelector(".summary-big .big-num")?.textContent || "",
    chips: Array.from(document.querySelectorAll(".summary-chips li")).map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()),
    note: document.querySelector(".summary-note")?.textContent || ""
  }));
  check("hinted correct answer is reported as supported, not independent", supportHero.independent === "0" && supportHero.chips.some((c) => /^1Supported, correct$/.test(c)) && supportHero.chips.some((c) => /^4Solution shown$/.test(c)) && /5 questions involved a hint, tool or shown solution/i.test(supportHero.note), `${supportHero.independent}; ${supportHero.chips.join(" | ")}; ${supportHero.note}`);
  check("summary keeps hint disclosure visible", /Used support|hint/i.test(supportSummary));
  await support.close();

  // ---- 12. Import validation, recipe round-trip and library persistence.
  const regression = await browser.newContext({ viewport: { width: 1365, height: 900 }, acceptDownloads: true });
  regression.setDefaultTimeout(10000);
  const regPage = await regression.newPage();
  const regErrors = [];
  const regExternal = [];
  regPage.on("pageerror", (error) => regErrors.push(error.message));
  regPage.on("console", (message) => { if (message.type() === "error") regErrors.push(message.text()); });
  regPage.on("request", (request) => { const url = request.url(); if (/^https?:/i.test(url) && !url.startsWith(base)) regExternal.push(url); });
  await regPage.goto(`${base}/index.html`, { waitUntil: "load" });
  await regPage.waitForSelector("main h1");
  await regPage.locator('[data-focus="hero-sample"]').click();
  await regPage.waitForSelector('[data-focus="save-pack"]');
  await regPage.locator('[data-focus="save-pack"]').click();
  await regPage.waitForFunction(() => /Saved to your library/i.test(document.querySelector(".toast")?.textContent || ""));
  await regPage.reload({ waitUntil: "load" });
  await regPage.waitForSelector("main h1");
  await regPage.goto(`${base}/index.html#/library`, { waitUntil: "load" });
  await regPage.waitForSelector(".saved-row");
  check("saved pack survives a reload in IndexedDB", (await regPage.locator(".saved-row").count()) === 1 && /digest/i.test(await regPage.locator(".saved-row").first().innerText()));

  await regPage.locator("#library-recipe").fill("MR1.this-is-not-a-valid-recipe");
  await regPage.locator('[data-focus="open-recipe"]').click();
  await regPage.waitForFunction(() => /could not be opened/i.test(document.querySelector(".toast")?.textContent || ""));
  check("malformed MR1 recipe is refused with a visible message", /recipe could not be opened/i.test(await regPage.locator(".toast").innerText()) && (await regPage.evaluate(() => location.hash)) === "#/library");

  const tamperedPath = join(downloads, "tampered-activity.json");
  const tampered = JSON.parse(jsonText);
  tampered.digest = (tampered.digest[0] === "0" ? "1" : "0") + tampered.digest.slice(1);
  writeFileSync(tamperedPath, JSON.stringify(tampered), "utf8");
  await regPage.setInputFiles("#import-file", tamperedPath);
  await regPage.waitForFunction(() => /Import refused/i.test(document.querySelector(".toast")?.textContent || ""));
  check("altered digest JSON is refused and does not open", /Import refused/i.test(await regPage.locator(".toast").innerText()) && (await regPage.evaluate(() => location.hash)) === "#/library");

  const oldVersionPath = join(downloads, "unknown-version-activity.json");
  const oldVersion = JSON.parse(jsonText);
  oldVersion.core.config.generator = "MR-GEN-99";
  writeFileSync(oldVersionPath, JSON.stringify(oldVersion), "utf8");
  await regPage.setInputFiles("#import-file", oldVersionPath);
  await regPage.waitForFunction(() => /Import refused|different Meridian rule version/i.test(document.querySelector(".toast")?.textContent || ""));
  check("unknown generator version JSON is refused", /Import refused/i.test(await regPage.locator(".toast").innerText()) && (await regPage.evaluate(() => location.hash)) === "#/library");

  await regPage.setInputFiles("#import-file", jsonPath);
  await regPage.waitForFunction(() => location.hash === "#/preview");
  await regPage.waitForSelector(".digest-line");
  check("unmodified activity JSON reopens the identical digest", (await regPage.locator(".digest-line").innerText()).includes(parsed.digest));

  await regPage.goto(`${base}/index.html#/library`, { waitUntil: "load" });
  await regPage.waitForSelector("#library-recipe");
  const recipeText = readFileSync(resolve(root, "docs/samples/sample-recipe.txt"), "utf8").trim();
  await regPage.locator("#library-recipe").fill(recipeText);
  await regPage.locator('[data-focus="open-recipe"]').click();
  await regPage.waitForFunction(() => location.hash === "#/preview");
  await regPage.waitForSelector(".digest-line");
  check("MR1 recipe regenerates the identical digest", (await regPage.locator(".digest-line").innerText()).includes(parsed.digest));

  await regPage.goto(`${base}/index.html#/library`, { waitUntil: "load" });
  await regPage.waitForSelector('[data-focus="clear-all"]');
  regPage.once("dialog", (dialog) => dialog.accept());
  await regPage.locator('[data-focus="clear-all"]').click();
  await regPage.waitForFunction(() => /cleared/i.test(document.querySelector(".toast")?.textContent || ""));
  await regPage.waitForSelector(".empty-state");
  check("clear-all removes saved packs and attempts", (await regPage.locator(".saved-row").count()) === 0 && /No saved packs yet/i.test(await regPage.locator(".library-list-host").innerText()));
  check("regression flow made no page/console errors or external requests", regErrors.length === 0 && regExternal.length === 0, [...regErrors, ...regExternal].join("; "));
  await regression.close();

  check("hosted flow produced no page errors", pageErrors.length === 0, pageErrors.join("; "));
  check("hosted flow produced no console errors", consoleErrors.length === 0, consoleErrors.join("; "));
  check("hosted flow made no external HTTP requests", externalRequests.length === 0, externalRequests.join(", "));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  const hint = /Executable doesn't exist|browserType\.launch/i.test(message)
    ? ` — run: npx playwright install ${browserName}` + (process.platform === "linux" ? ` (and npx playwright install-deps ${browserName})` : "")
    : "";
  check("browser verification completed without throwing", false, message + hint);
  console.error(error);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.closeAllConnections?.();
  server.close();
  const passed = checks.filter((c) => c.ok).length;
  const evidence = {
    script: "scripts/browser-verify.mjs",
    browser: `Playwright ${browserName} (headless)`,
    browserName,
    browserVersion: browserVersion || "unavailable",
    baseUrl: "local static server for dist/ on 127.0.0.1",
    note: "Fresh production build. Includes real service-worker install, offline reload, file:// standalone run, downloads, print-media checks, import validation, library persistence, support disclosure and narrow/zoom layouts." + (isChromium ? " A4 PDFs generated with Chromium page.pdf." : " PDF generation skipped (Chromium-only); print media and key separation still checked."),
    passed,
    total: checks.length,
    ok: failed === 0 && checks.length > 0,
    checks
  };
  mkdirSync(dirname(evidencePath), { recursive: true });
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2) + "\n", "utf8");
  console.log(`\nBrowser verification (${browserName}): ${passed}/${checks.length} checks passed`);
  process.exitCode = evidence.ok ? 0 : 1;
}
