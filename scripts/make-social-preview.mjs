#!/usr/bin/env node
/**
 * Render docs/assets/social-preview.svg to a 1280x640 PNG for GitHub's
 * Settings > General > Social preview upload.
 *
 * Needs Playwright Chromium (`npm install --no-save playwright@1.56.1` then
 * `npx playwright install chromium`). Run: node scripts/make-social-preview.mjs
 */
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "docs/assets/social-preview.svg");
const target = resolve(root, "docs/assets/social-preview.png");
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(source).href, { waitUntil: "load" });
  await page.screenshot({ path: target, type: "png" });
  console.log(`wrote ${target}`);
} finally {
  await browser.close();
}
