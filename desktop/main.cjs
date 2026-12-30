/*
 * Meridian desktop shell (Electron).
 *
 * The built static app is served from a private, secure custom scheme
 * (meridian://app/) so that relative fetches, IndexedDB and downloads behave
 * the same as on the hosted site without opening a network port. All node
 * integration is disabled in the renderer; external navigation and popups are
 * refused. The desktop package contains no remote URLs.
 */
"use strict";

const { app, BrowserWindow, Menu, dialog, protocol, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SCHEME = "meridian";
const HOST = "app";
const START_URL = `${SCHEME}://${HOST}/index.html`;
// @electron/packager staging keeps the site in ./app; electron-builder puts
// desktop/main.cjs beside dist/ inside app.asar. Support both layouts.
const STAGED_APP_DIR = path.join(__dirname, "app");
const APP_DIR = fs.existsSync(path.join(STAGED_APP_DIR, "index.html"))
  ? STAGED_APP_DIR
  : path.join(__dirname, "..", "dist");
const SMOKE = process.argv.includes("--smoke-test");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8"
};

protocol.registerSchemesAsPrivileged([
  {
    scheme: SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true }
  }
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

app.setName("Meridian");
app.setAppUserModelId("org.meridian.mapskills");
if (process.platform === "linux") app.commandLine.appendSwitch("disable-gpu");

function registerAppProtocol() {
  protocol.handle(SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      if (url.host !== HOST) return new Response("Not found", { status: 404 });
      let rel = decodeURIComponent(url.pathname);
      if (rel === "/" || rel === "") rel = "/index.html";
      const target = path.normalize(path.join(APP_DIR, rel));
      if (target !== APP_DIR && !target.startsWith(APP_DIR + path.sep)) {
        return new Response("Forbidden", { status: 403 });
      }
      const body = await fs.promises.readFile(target);
      const type = MIME[path.extname(target).toLowerCase()] || "application/octet-stream";
      return new Response(body, {
        status: 200,
        headers: {
          "content-type": type,
          "cache-control": "no-store",
          "x-content-type-options": "nosniff"
        }
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: "Meridian",
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { type: "separator" },
              { role: "quit" }
            ]
          }
        ]
      : []),
    {
      label: "File",
      submenu: [{ role: "print" }, { type: "separator" }, isMac ? { role: "close" } : { role: "quit" }]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" }
      ]
    },
    {
      role: "help",
      submenu: [{ label: "About Meridian", click: () => app.showAboutPanel() }]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 360,
    minHeight: 560,
    show: false,
    backgroundColor: "#f3f5ef",
    title: "Meridian",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged && !SMOKE
    }
  });

  win.once("ready-to-show", () => {
    if (!SMOKE) win.show();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${SCHEME}://${HOST}/`)) event.preventDefault();
  });
  win.webContents.on("will-attach-webview", (event) => event.preventDefault());

  win.webContents.on("did-finish-load", () => {
    if (!SMOKE) return;
    const script = `(async () => {
      const heading = document.querySelector("h1") ? document.querySelector("h1").textContent : "";
      let templateStatus = 0;
      try { templateStatus = (await fetch("./standalone-template.html", { cache: "no-store" })).status; } catch (e) { templateStatus = -1; }
      return { title: document.title, heading, templateStatus, protocol: location.protocol, host: location.host };
    })()`;
    win.webContents
      .executeJavaScript(script, true)
      .then((result) => {
        console.log(`MERIDIAN_DESKTOP_SMOKE=${JSON.stringify(result)}`);
        app.exit(result && result.templateStatus === 200 && String(result.heading).length > 0 ? 0 : 1);
      })
      .catch((error) => {
        console.error(`MERIDIAN_DESKTOP_SMOKE_ERROR=${error && error.message ? error.message : String(error)}`);
        app.exit(1);
      });
  });

  win.webContents.on("did-fail-load", (_event, code, description) => {
    if (SMOKE) {
      console.error(`MERIDIAN_DESKTOP_SMOKE_ERROR=load ${code} ${description}`);
      app.exit(1);
    }
  });

  void win.loadURL(START_URL);
  return win;
}

app.on("second-instance", () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  registerAppProtocol();
  buildMenu();
  app.setAboutPanelOptions({
    applicationName: "Meridian",
    applicationVersion: app.getVersion(),
    version: "MR-GEN-1 · MR-MARK-1 · MR-CONTENT-1 · MR-ACT-1",
    copyright: "MIT licence · technical preview · fictional maps only",
    credits: "Free, offline map skills practice for grid references, compass directions, bearings, scale and distance."
  });

  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === "clipboard-sanitized-write");
  });
  ses.setPermissionCheckHandler((_wc, permission) => permission === "clipboard-sanitized-write");

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
