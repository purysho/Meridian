import "./styles.css";
import { h, replaceChildren } from "./app/dom";
import { icon, logomark } from "./app/icons";
import { packTitle } from "./app/labels";
import { PracticeView, type Persistence } from "./app/student";
import { base64UrlToBytes, utf8Decode } from "./domain/canonical";
import { MAX_ACTIVITY_BYTES, verifyEnvelope } from "./domain/interchange";
import { APP_VERSION } from "./domain/version";
import type { ActivityEnvelope, Result } from "./domain/types";

/**
 * Standalone practice copy. This bundle intentionally contains no teacher
 * screens, storage library, exports or service worker. The activity is embedded
 * as base64url JSON and is verified by digest and by regeneration from its seed
 * before anything is shown.
 */

function memoryPersistence(): Persistence {
  let version = 0;
  let stored: unknown = null;
  return {
    memoryOnly: true,
    async load() {
      return stored === null ? null : { state: stored, version };
    },
    async save(state) {
      stored = state;
      version += 1;
      return { ok: true, version };
    }
  };
}

function readEmbeddedEnvelope(): Result<ActivityEnvelope> {
  const holder = document.getElementById("meridian-payload");
  const raw = (holder?.textContent ?? "").trim();
  if (!raw || raw.startsWith("__")) {
    return {
      ok: false,
      error: { code: "standalone-payload", message: "This practice file does not contain an activity. Export it again from Meridian." }
    };
  }
  try {
    const bytes = base64UrlToBytes(raw);
    if (bytes.length > MAX_ACTIVITY_BYTES) {
      return { ok: false, error: { code: "activity-too-large", message: "The embedded activity is larger than the 128 KiB limit." } };
    }
    const text = utf8Decode(bytes);
    const parsed: unknown = JSON.parse(text);
    return verifyEnvelope(parsed);
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "standalone-payload",
        message: `The embedded activity could not be read: ${error instanceof Error ? error.message : "unknown error"}`
      }
    };
  }
}

function mount(content: HTMLElement, title: string): void {
  const app = document.getElementById("standalone-app");
  if (!app) return;
  document.title = title;
  replaceChildren(
    app,
    h(
      "header",
      { class: "standalone-head" },
      h(
        "div",
        { class: "standalone-head-inner" },
        h(
          "span",
          { class: "brand" },
          h("span", { class: "brand-mark", html: logomark(28) }),
          h(
            "span",
            { class: "brand-text" },
            h("span", { class: "brand-name" }, "Meridian"),
            h("span", { class: "brand-tag" }, "Practice copy")
          )
        ),
        h(
          "span",
          { class: "pill pill-offline" },
          h("span", { html: icon("wifiOff", 15) }),
          "Offline · nothing is sent"
        )
      )
    ),
    h("main", { id: "main", class: "standalone-main" }, content),
    h(
      "footer",
      { class: "standalone-foot" },
      `Meridian ${APP_VERSION} technical preview · fictional maps only · this file makes no network requests.`
    )
  );
}

async function boot(): Promise<void> {
  const result = readEmbeddedEnvelope();
  if (!result.ok) {
    const box = h(
      "div",
      { class: "panel panel-error" },
      h("h1", null, "This practice file can’t be opened"),
      h("p", null, result.error.message),
      h("p", { class: "panel-note" }, "Ask your teacher for a fresh export, or open Meridian online to rebuild the pack.")
    );
    mount(box, "Meridian practice — file problem");
    return;
  }

  const envelope = result.value;
  const host = h("div", { class: "practice-host" });
  mount(host, `Meridian practice — ${packTitle(envelope.core.config)}`);

  const view = new PracticeView(host, {
    envelope,
    persistence: memoryPersistence(),
    memoryNotice:
      "This standalone copy keeps answers in memory only. Everything works offline, but reloading or closing this page clears your attempt — finish in one sitting to see the summary.",
    barActions: []
  });
  await view.init();
}

void boot();
