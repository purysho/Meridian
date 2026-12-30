import { LEVEL_LABELS, PRESETS, SKILL_LABELS, THEMES } from "../content/content";
import { makeConfig, parseSeedText, presetConfig, skillsCompatible } from "../domain/config";
import { generateActivity } from "../domain/generator";
import {
  activityJsonForDownload,
  createEnvelope,
  decodeRecipe,
  encodeRecipe,
  extractRecipeInput,
  parseActivityBytes,
  shareLinkForRecipe
} from "../domain/interchange";
import { deriveQuestion } from "../domain/question";
import { SKILLS } from "../domain/types";
import type { ActivityEnvelope, Level, QuestionCount, Skill } from "../domain/types";
import { APP_VERSION } from "../domain/version";
import {
  clearAllMeridianData,
  clearSessionPointer,
  deleteActivityBundle,
  deletePractice,
  getActivity,
  getSessionPointer,
  getStoredPractice,
  listActivities,
  saveActivity,
  savePractice,
  setSessionPointer,
  type SessionPointer,
  type StoredActivity
} from "../storage/db";
import {
  downloadText,
  copyText,
  safeFilePart
} from "./download";
import { h, replaceChildren, clear, scrollToTop, type Child } from "./dom";
import { icon, logomark, type IconName } from "./icons";
import { formatWhen, packMeta, packTitle, skillsTitle } from "./labels";
import { renderMapSvg } from "./map-svg";
import type { OfflineState } from "../offline/register";
import { PracticeView, type Persistence } from "./student";
import { buildBoardView } from "./board";
import { buildPrintPages } from "./print";

type RouteName =
  | "home"
  | "create"
  | "preview"
  | "practice"
  | "library"
  | "help"
  | "board"
  | "worksheet"
  | "key"
  | "missing"
  | "notfound";

type PackOrigin = "created" | "imported" | "opened" | "recipe" | "sample";

type CreateDraft = {
  presetId: string;
  level: Level;
  skills: Skill[];
  count: QuestionCount;
  seedText: string;
};

type Destroyable = { destroy?: () => void };

const SKILL_BLURBS: Record<Skill, string> = {
  grid: "Four- and six-figure references, read from the map or located on it. Eastings always come before northings.",
  compass: "Four-point and eight-point directions, found by comparing a landmark’s position with north.",
  bearing: "Three-figure grid bearings measured clockwise from north, with a 2° tolerance on answers.",
  scale: "Grid-square scale bars and ratio scales, converting between map and ground units.",
  distance: "Straight-line ground distance between anchor dots, using Pythagoras and the map scale."
};

const ROUTE_TITLES: Record<RouteName, string> = {
  home: "Meridian — map skills practice, offline",
  create: "Build a pack · Meridian",
  preview: "Pack overview · Meridian",
  practice: "Practice · Meridian",
  library: "Library · Meridian",
  help: "Help and conventions · Meridian",
  board: "Classroom board · Meridian",
  worksheet: "Student worksheet · Meridian",
  key: "Answer key · Meridian",
  missing: "No pack open · Meridian",
  notfound: "Page not found · Meridian"
};

const STORAGE_SINGLE_MESSAGE =
  "Another tab changed this pack’s progress. This tab has switched to working in memory so nothing is overwritten; reload to pick up the other tab’s saved attempt.";

function parseRoute(hash: string): RouteName {
  const raw = hash.replace(/^#/, "");
  const path = raw.startsWith("/") ? raw : `/${raw}`;
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return "home";
  if (parts.length === 1) {
    switch (parts[0]) {
      case "create":
      case "preview":
      case "practice":
      case "library":
      case "help":
      case "board":
        return parts[0];
      default:
        return "notfound";
    }
  }
  if (parts.length === 2 && parts[0] === "print" && (parts[1] === "worksheet" || parts[1] === "key")) {
    return parts[1];
  }
  return "notfound";
}

export class MeridianApp {
  private readonly root: HTMLElement;
  private view: Destroyable | null = null;
  private route: RouteName = "home";

  private envelope: ActivityEnvelope | null = null;
  private origin: PackOrigin | null = null;
  private savedDigests = new Set<string>();
  private storageOk = true;
  private storageMessage = "";
  private lastSession: SessionPointer | null = null;
  private lastSessionActivity: StoredActivity | null = null;

  private draft: CreateDraft = {
    presetId: "mixed",
    level: 2,
    skills: ["grid", "compass", "bearing", "scale", "distance"],
    count: 10,
    seedText: ""
  };
  private draftForDigest: string | null = null;
  private sampleEnvelope: ActivityEnvelope | null = null;

  private toastTimer: number | null = null;
  private toastEl: HTMLElement;
  private updateEl: HTMLElement;
  private offline: OfflineState = { kind: "dev" };
  private installPrompt: { prompt: () => Promise<void>; userChoice?: Promise<unknown> } | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.draft.seedText = "20261230";
    this.toastEl = h("div", { class: "toast", role: "status", "aria-live": "polite", hidden: true });
    this.updateEl = h("div", { class: "update-banner", role: "status", hidden: true });
    document.body.appendChild(this.toastEl);
    document.body.appendChild(this.updateEl);
  }

  // ---------------------------------------------------------------- boot

  async start(): Promise<void> {
    window.addEventListener("hashchange", () => void this.handleRoute());
    await this.refreshLibraryState();
    const recipeHandled = await this.tryHandleRecipeHash();
    if (!recipeHandled) await this.handleRoute();
  }

  private async refreshLibraryState(): Promise<void> {
    try {
      const rows = await listActivities();
      this.savedDigests = new Set(rows.map((r) => r.digest));
      this.storageOk = true;
    } catch (error) {
      this.storageOk = false;
      this.storageMessage = `This browser is not letting Meridian save to local storage (${error instanceof Error ? error.message : "storage unavailable"}). Everything else works; packs and progress last only until this tab closes.`;
    }
    try {
      this.lastSession = await getSessionPointer();
      this.lastSessionActivity = this.lastSession ? await getActivity(this.lastSession.digest) : null;
      if (this.lastSession && !this.lastSessionActivity) this.lastSession = null;
    } catch {
      this.lastSession = null;
      this.lastSessionActivity = null;
    }
  }

  private async tryHandleRecipeHash(): Promise<boolean> {
    if (!location.hash.startsWith("#activity=")) return false;
    const input = location.hash;
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      // Keep the hash; the pack still opens.
    }
    const result = await this.openRecipeInput(input, "recipe");
    if (result.ok) {
      await this.renderRouteAndFocus("preview");
    } else {
      this.toast(`That share link could not be opened: ${result.message}`, true);
      await this.handleRoute();
    }
    return true;
  }

  // ---------------------------------------------------------------- chrome

  setOfflineState(state: OfflineState): void {
    this.offline = state;
    this.renderOfflineSlot();
  }

  setUpdateReady(apply: (() => void) | null): void {
    if (!apply) {
      this.updateEl.hidden = true;
      return;
    }
    replaceChildren(
      this.updateEl,
      h("span", { class: "update-text" }, "A newer version of Meridian is ready."),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-primary btn-small",
          onclick: () => {
            this.updateEl.hidden = true;
            apply();
          }
        },
        "Reload to update"
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-ghost btn-small update-dismiss",
          "aria-label": "Dismiss update notice",
          onclick: () => {
            this.updateEl.hidden = true;
          }
        },
        "Later"
      )
    );
    this.updateEl.hidden = false;
  }

  setInstallPrompt(prompt: (() => Promise<void>) | null): void {
    this.installPrompt = prompt ? { prompt } : null;
    this.renderOfflineSlot();
  }

  private renderOfflineSlot(): void {
    const slot = document.getElementById("offline-slot");
    if (!slot) return;
    clear(slot);
    const chips: HTMLElement[] = [];
    if (this.offline.kind === "ready") {
      chips.push(
        h(
          "span",
          { class: "pill pill-offline", title: "The app is cached on this device and reloads without a network connection." },
          h("span", { html: icon("wifiOff", 15) }),
          "Offline ready"
        )
      );
    } else if (this.offline.kind === "registering") {
      chips.push(h("span", { class: "pill", title: "Caching the app for offline use." }, "Preparing offline copy"));
    } else if (this.offline.kind === "offline-error") {
      chips.push(h("span", { class: "pill pill-warn", title: this.offline.message }, "Offline cache unavailable"));
    }
    if (this.installPrompt) {
      chips.push(
        h(
          "button",
          {
            type: "button",
            class: "pill pill-button",
            onclick: () => {
              try {
                void this.installPrompt?.prompt();
              } catch {
                // The browser withdrew the prompt.
              }
            }
          },
          h("span", { html: icon("download", 15) }),
          "Install app"
        )
      );
    }
    for (const chip of chips) slot.appendChild(chip);
  }

  private buildHeader(): HTMLElement {
    const link = (href: string, label: string, routeKeys: RouteName[], focus: string): HTMLElement =>
      h(
        "a",
        {
          class: `nav-link${routeKeys.includes(this.route) ? " is-active" : ""}`,
          href,
          "aria-current": routeKeys.includes(this.route) ? "page" : null,
          "data-focus": focus
        },
        label
      );
    return h(
      "header",
      { class: "site-head no-print" },
      h(
        "div",
        { class: "site-head-inner" },
        h(
          "a",
          { class: "brand", href: "#/", "aria-label": "Meridian home" },
          h("span", { class: "brand-mark", html: logomark(32) }),
          h(
            "span",
            { class: "brand-text" },
            h("span", { class: "brand-name" }, "Meridian"),
            h("span", { class: "brand-tag" }, "Map skills workshop")
          )
        ),
        h(
          "nav",
          { class: "site-nav", "aria-label": "Primary" },
          link("#/", "Home", ["home"], "nav-home"),
          link("#/create", "Create", ["create", "preview", "board", "worksheet", "key", "missing"], "nav-create"),
          link("#/library", "Library", ["library"], "nav-library"),
          link("#/help", "Help", ["help"], "nav-help")
        ),
        h("div", { id: "offline-slot", class: "offline-slot" })
      )
    );
  }

  private buildFooter(): HTMLElement {
    return h(
      "footer",
      { class: "site-foot no-print" },
      h(
        "div",
        { class: "site-foot-inner" },
        h(
          "p",
          { class: "foot-brand" },
          h("span", { class: "foot-mark", html: logomark(22) }),
          "Meridian ",
          APP_VERSION
        ),
        h(
          "p",
          { class: "foot-note" },
          "Free and open source under the MIT licence. Fictional local maps only — no accounts, no pupil logins, no tracking and no network requests after the app has loaded."
        ),
        h(
          "p",
          { class: "foot-links" },
          h("a", { href: "#/help" }, "Help and conventions"),
          h("a", { href: "#/create" }, "Build a pack"),
          h("a", { href: "#/library" }, "Your library")
        )
      )
    );
  }

  // ---------------------------------------------------------------- routing

  private async handleRoute(): Promise<void> {
    const route = parseRoute(location.hash || "#/");
    await this.renderRouteAndFocus(route);
  }

  private async renderRouteAndFocus(route: RouteName, focusKey?: string | null): Promise<void> {
    this.renderRoute(route);
    if (this.view && "init" in this.view && typeof (this.view as { init?: () => Promise<void> }).init === "function") {
      await (this.view as { init: () => Promise<void> }).init();
    }
    if (focusKey) {
      const target = this.root.querySelector<HTMLElement>(`[data-focus="${focusKey}"]`);
      target?.focus({ preventScroll: false });
    } else {
      const heading = this.root.querySelector<HTMLElement>("main h1, main h2");
      if (heading) {
        if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    }
    scrollToTop();
  }

  private rerender(focusKey?: string | null): void {
    void this.renderRouteAndFocus(this.route, focusKey);
  }

  navigate(hash: string): void {
    if (location.hash === hash) {
      void this.handleRoute();
    } else {
      location.hash = hash;
    }
  }

  private renderRoute(route: RouteName): void {
    if (this.view?.destroy) {
      try {
        this.view.destroy();
      } catch {
        // A view failing to clean up must not block navigation.
      }
    }
    this.view = null;
    this.route = route;
    document.title = ROUTE_TITLES[route];
    document.body.dataset.route = route === "notfound" ? "notfound" : route;
    document.body.classList.toggle("is-print-route", route === "worksheet" || route === "key");

    let content: HTMLElement = this.buildNotFound();
    switch (route) {
      case "home":
        content = this.buildHome();
        break;
      case "create":
        content = this.buildCreate();
        break;
      case "preview":
        content = this.envelope ? this.buildPreview() : this.buildMissing();
        break;
      case "practice":
        content = this.buildPracticeRoute();
        break;
      case "library":
        content = this.buildLibrary();
        break;
      case "help":
        content = this.buildHelp();
        break;
      case "board":
        content = this.envelope ? this.buildBoardRoute() : this.buildMissing();
        break;
      case "worksheet":
      case "key":
        content = this.envelope ? this.buildPrintRoute(route) : this.buildMissing();
        break;
      case "notfound":
        content = this.buildNotFound();
        break;
    }
    if (route === "worksheet" || route === "key") {
      replaceChildren(this.root, content);
      return;
    }
    replaceChildren(this.root, this.buildHeader(), h("main", { id: "main", class: "app-main", tabindex: "-1" }, content), this.buildFooter());
    this.renderOfflineSlot();
  }

  // ---------------------------------------------------------------- pack helpers

  private getSampleEnvelope(): ActivityEnvelope | null {
    if (this.sampleEnvelope) return this.sampleEnvelope;
    const config = presetConfig("mixed", 20261230);
    if (!config) return null;
    const core = generateActivity({ ...config, count: 5 });
    if (!core.ok) return null;
    const env = createEnvelope(core.value);
    if (!env.ok) return null;
    this.sampleEnvelope = env.value;
    return env.value;
  }

  private setEnvelope(envelope: ActivityEnvelope, origin: PackOrigin): void {
    this.envelope = envelope;
    this.origin = origin;
    if (origin === "sample") {
      // A sample is only remembered as the open pack, never auto-saved.
    }
    try {
      history.replaceState(null, "", `${location.pathname}${location.search}${location.hash || "#/preview"}`);
    } catch {
      // Ignore history restrictions on file://.
    }
  }

  private openStored(activity: StoredActivity): void {
    this.setEnvelope(activity.envelope, "opened");
  }

  private async openRecipeInput(input: string, origin: PackOrigin): Promise<{ ok: true } | { ok: false; message: string }> {
    const extracted = extractRecipeInput(input);
    if (!extracted.ok) return { ok: false, message: extracted.error.message };
    const decoded = decodeRecipe(extracted.value);
    if (!decoded.ok) return { ok: false, message: decoded.error.message };
    this.setEnvelope(decoded.value, origin);
    return { ok: true };
  }

  private toast(message: string, isError = false): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.toggle("toast-error", isError);
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
    }, 4200);
  }

  // ---------------------------------------------------------------- HOME

  private buildHome(): HTMLElement {
    const wrap = h("div", { class: "page page-home" });
    const sample = this.getSampleEnvelope();
    const sampleMap = sample?.core.maps[0];

    const resume =
      this.lastSession && this.lastSessionActivity
        ? h(
            "section",
            { class: "resume-card", "aria-label": "Continue practising" },
            h("div", { class: "resume-copy" }, h("p", { class: "resume-kicker" }, "Saved on this device"), h("h2", null, "Continue where you left off"), h("p", null, `${packTitle(this.lastSessionActivity.envelope.core.config)} · ${packMeta(this.lastSessionActivity.envelope.core.config)}`)),
            h(
              "div",
              { class: "resume-actions" },
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-primary",
                  "data-focus": "resume-practice",
                  onclick: () => {
                    this.openStored(this.lastSessionActivity!);
                    this.navigate("#/practice");
                  }
                },
                h("span", { html: icon("play", 16) }),
                "Resume practice"
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-secondary",
                  onclick: () => {
                    this.openStored(this.lastSessionActivity!);
                    this.navigate("#/preview");
                  }
                },
                "Open pack"
              )
            )
          )
        : null;

    wrap.appendChild(
      h(
        "section",
        { class: "hero" },
        h(
          "div",
          { class: "hero-copy" },
          h("p", { class: "hero-kicker" }, "Geography practice · built for classrooms and kitchens"),
          h("h1", null, "Map skills practice that works offline."),
          h(
            "p",
            { class: "hero-lead" },
            "Meridian draws fictional six-by-six local maps and turns them into short, self-marking practice: grid references, compass directions, bearings, scale and straight-line distance. Everything runs in the browser. No account, no tracking, no network after the page has loaded."
          ),
          h(
            "div",
            { class: "hero-actions" },
            h("a", { class: "btn btn-accent btn-large", href: "#/create", "data-focus": "hero-create" }, h("span", { html: icon("create", 18) }), "Build a pack"),
            h(
              "button",
              {
                type: "button",
                class: "btn btn-outline-light btn-large",
                "data-focus": "hero-sample",
                onclick: () => {
                  const env = this.getSampleEnvelope();
                  if (!env) {
                    this.toast("The sample pack could not be generated.", true);
                    return;
                  }
                  this.setEnvelope(env, "sample");
                  this.navigate("#/preview");
                }
              },
              h("span", { html: icon("map", 18) }),
              "Open a sample pack"
            )
          ),
          h(
            "ul",
            { class: "hero-facts" },
            h("li", null, h("span", { html: icon("wifiOff", 17) }), "Installs for offline use, or runs from one HTML file"),
            h("li", null, h("span", { html: icon("lock", 17) }), "No accounts, pupil logins or analytics"),
            h("li", null, h("span", { html: icon("check", 17) }), "Seeded, reproducible maps and answer keys")
          )
        ),
        h(
          "figure",
          { class: "hero-stage" },
          h(
            "div",
            { class: "sheet" },
            sampleMap
              ? h("div", { class: "sheet-map", html: renderMapSvg(sampleMap, { idSuffix: "hero" }) })
              : h("div", { class: "sheet-missing" }, "Sample map"),
            h("div", { class: "sheet-stamp" }, h("strong", null, "Sample sheet"), h("span", null, "Fictional map · regenerated from seed 20261230"))
          ),
          h("figcaption", { class: "hero-caption" }, "Every map here is invented. Six landmarks, a six-by-six grid, one unmistakable north arrow.")
        )
      )
    );

    if (resume) wrap.appendChild(resume);

    wrap.appendChild(
      h(
        "section",
        { class: "section", "aria-labelledby": "how-title" },
        h("h2", { id: "how-title", class: "section-title" }, "One lesson, from planning to marking"),
        h(
          "ol",
          { class: "steps" },
          h(
            "li",
            { class: "step" },
            h("span", { class: "step-num" }, "1"),
            h("h3", null, "Build a pack"),
            h(
              "p",
              null,
              "Pick a preset or set the level, skills, question count and a seed. The same seed always rebuilds the same maps, questions and answers, so a pack can be checked against its recipe."
            )
          ),
          h(
            "li",
            { class: "step" },
            h("span", { class: "step-num" }, "2"),
            h("h3", null, "Share it your way"),
            h(
              "p",
              null,
              "Copy a short seed link, export a canonical JSON file, print a worksheet with a separate answer key, or export a single HTML file that runs offline from a shared drive or USB stick."
            )
          ),
          h(
            "li",
            { class: "step" },
            h("span", { class: "step-num" }, "3"),
            h("h3", null, "Practise and review"),
            h(
              "p",
              null,
              "Students check answers one at a time and get a targeted next step when something slips. The summary headlines first answers with no support, and lists hint, tool and solution use separately."
            )
          )
        )
      )
    );

    wrap.appendChild(
      h(
        "section",
        { class: "section", "aria-labelledby": "roles-title" },
        h("h2", { id: "roles-title", class: "section-title" }, "Made for both sides of the desk"),
        h(
          "div",
          { class: "role-grid" },
          h(
            "article",
            { class: "role-card role-teacher" },
            h("span", { class: "role-icon", html: icon("create", 22) }),
            h("h3", null, "Teachers"),
            h(
              "p",
              null,
              "Plan a five, ten or fifteen question pack in under a minute. Show the answers on the board, print a worksheet and keep the key separate, and know that a shared link will reproduce exactly the same map."
            ),
            h("a", { class: "text-link", href: "#/create" }, "Start building")
          ),
          h(
            "article",
            { class: "role-card role-student" },
            h("span", { class: "role-icon", html: icon("compass", 22) }),
            h("h3", null, "Students"),
            h(
              "p",
              null,
              "Work one question at a time. Type a reference, pick a square on the map, tap a compass point, or enter a measurement. A hint or a tool is always allowed; it is simply recorded so your summary stays honest."
            ),
            h(
              "button",
              {
                type: "button",
                class: "text-link text-link-button",
                onclick: () => {
                  const env = this.getSampleEnvelope();
                  if (!env) return;
                  this.setEnvelope(env, "sample");
                  this.navigate("#/preview");
                }
              },
              "Open the sample pack"
            )
          ),
          h(
            "article",
            { class: "role-card role-classroom" },
            h("span", { class: "role-icon", html: icon("board", 22) }),
            h("h3", null, "Classroom and home"),
            h(
              "p",
              null,
              "Install it once, then keep working with the Wi-Fi off. Progress is stored only in this browser, and a standalone file keeps a single lesson in memory with a clear reminder to finish it in one sitting."
            ),
            h("a", { class: "text-link", href: "#/help" }, "Read how it works")
          )
        )
      )
    );

    wrap.appendChild(
      h(
        "section",
        { class: "section skills-section", "aria-labelledby": "skills-title" },
        h("h2", { id: "skills-title", class: "section-title" }, "Five skills, one map language"),
        h(
          "ul",
          { class: "skill-list" },
          SKILLS.map((skill) =>
            h(
              "li",
              { class: "skill-item" },
              h("h3", null, SKILL_LABELS[skill]),
              h("p", null, SKILL_BLURBS[skill]),
              h("span", { class: "skill-levels" }, skill === "bearing" ? "Levels 2 and 3" : "Levels 1, 2 and 3")
            )
          )
        )
      )
    );

    wrap.appendChild(
      h(
        "section",
        { class: "cta-band" },
        h("h2", null, "Ready when the internet is not."),
        h("p", null, "Build a pack now, save it to this browser’s library, and print or export it for the room."),
        h(
          "div",
          { class: "cta-actions" },
          h("a", { class: "btn btn-accent btn-large", href: "#/create" }, "Build a pack"),
          h("a", { class: "btn btn-outline-light btn-large", href: "#/help" }, "Read the conventions")
        )
      )
    );

    return wrap;
  }

  // ---------------------------------------------------------------- CREATE

  private syncDraftFromEnvelope(): void {
    if (!this.envelope) return;
    if (this.draftForDigest === this.envelope.digest) return;
    const c = this.envelope.core.config;
    const preset = PRESETS.find(
      (p) => p.level === c.level && p.count === c.count && p.skills.length === c.skills.length && p.skills.every((s, i) => s === c.skills[i])
    );
    this.draft = {
      presetId: preset ? preset.id : "custom",
      level: c.level,
      skills: [...c.skills],
      count: c.count,
      seedText: String(c.seed)
    };
    this.draftForDigest = this.envelope.digest;
  }

  private buildCreate(): HTMLElement {
    this.syncDraftFromEnvelope();
    const draft = this.draft;
    const wrap = h("div", { class: "page page-create" });

    wrap.appendChild(
      h(
        "header",
        { class: "page-head" },
        h("h1", null, "Build a pack"),
        h(
          "p",
          { class: "page-lead" },
          "Start from a preset or set everything yourself. Generation is deterministic: the same seed and settings always give exactly the same maps and questions, so a pack can be shared as a short recipe or a link."
        )
      )
    );

    // Presets
    const presetGrid = h(
      "div",
      { class: "preset-grid", role: "group", "aria-label": "Starting presets" },
      PRESETS.map((p) =>
        h(
          "button",
          {
            type: "button",
            class: `preset-card${draft.presetId === p.id ? " is-selected" : ""}`,
            "aria-pressed": draft.presetId === p.id,
            "data-focus": `preset-${p.id}`,
            onclick: () => {
              this.draft = { ...draft, presetId: p.id, level: p.level, skills: [...p.skills], count: p.count };
              this.rerender(`preset-${p.id}`);
            }
          },
          h("span", { class: "preset-top" }, h("strong", null, p.title), h("span", { class: "preset-check", "aria-hidden": "true", html: icon("check", 16) })),
          h("span", { class: "preset-desc" }, p.description),
          h("span", { class: "preset-meta" }, `Level ${p.level} · ${p.count} questions`)
        )
      )
    );

    // Level
    const levelRow = h(
      "div",
      { class: "seg", role: "group", "aria-label": "Level" },
      ([1, 2, 3] as const).map((level) =>
        h(
          "button",
          {
            type: "button",
            class: `seg-btn${draft.level === level ? " is-selected" : ""}`,
            "aria-pressed": draft.level === level,
            "data-focus": `level-${level}`,
            onclick: () => {
              let skills = draft.skills;
              if (level === 1 && skills.includes("bearing")) skills = skills.filter((s) => s !== "bearing");
              if (skills.length === 0) skills = ["grid"];
              this.draft = { ...draft, presetId: "custom", level, skills };
              this.rerender(`level-${level}`);
            }
          },
          level === 1 ? "Foundations" : level === 2 ? "Developing" : "Challenge",
          h("span", { class: "seg-sub" }, `Level ${level}`)
        )
      )
    );

    // Skills
    const skillChecks = h(
      "div",
      { class: "check-grid" },
      SKILLS.map((skill) => {
        const on = draft.skills.includes(skill);
        const blocked = draft.level === 1 && skill === "bearing";
        return h(
          "label",
          { class: `check-chip${on ? " is-on" : ""}${blocked ? " is-disabled" : ""}` },
          h("input", {
            type: "checkbox",
            checked: on,
            disabled: blocked,
            "data-focus": `skill-${skill}`,
            onchange: () => {
              const next = on ? draft.skills.filter((s) => s !== skill) : [...draft.skills, skill];
              this.draft = { ...draft, presetId: "custom", skills: SKILLS.filter((s) => next.includes(s)) };
              this.rerender(`skill-${skill}`);
            }
          }),
          h(
            "span",
            { class: "check-text" },
            h("strong", null, SKILL_LABELS[skill]),
            h("span", null, blocked ? "Available from Level 2" : skillHintLine(skill))
          )
        );
      })
    );

    // Count
    const countRow = h(
      "div",
      { class: "seg", role: "group", "aria-label": "Number of questions" },
      ([5, 10, 15] as const).map((count) =>
        h(
          "button",
          {
            type: "button",
            class: `seg-btn${draft.count === count ? " is-selected" : ""}`,
            "aria-pressed": draft.count === count,
            "data-focus": `count-${count}`,
            onclick: () => {
              this.draft = { ...draft, presetId: "custom", count };
              this.rerender(`count-${count}`);
            }
          },
          `${count} questions`,
          h("span", { class: "seg-sub" }, `${count / 5} map${count === 5 ? "" : "s"}`)
        )
      )
    );

    // Seed
    const seedInput = h("input", {
      id: "seed-input",
      class: "text-input seed-input",
      type: "text",
      inputmode: "numeric",
      autocomplete: "off",
      spellcheck: "false",
      maxlength: "10",
      value: draft.seedText,
      "aria-describedby": "seed-help",
      "data-focus": "seed",
      oninput: (event) => {
        draft.seedText = (event.target as HTMLInputElement).value;
      }
    });
    const seedRow = h(
      "div",
      { class: "seed-row" },
      seedInput,
      h(
        "button",
        {
          type: "button",
          class: "btn btn-secondary",
          "data-focus": "seed-random",
          onclick: () => {
            const next = Math.floor(Math.random() * 4294967294) + 1;
            this.draft = { ...draft, presetId: "custom", seedText: String(next) };
            this.rerender("seed");
          }
        },
        h("span", { html: icon("shuffle", 17) }),
        "New seed"
      )
    );

    const formCol = h(
      "div",
      { class: "create-form" },
      h("section", { class: "form-section" }, h("h2", null, "Starting point"), presetGrid),
      h(
        "section",
        { class: "form-section" },
        h("h2", null, "Fine-tune"),
        h("div", { class: "field" }, h("h3", { class: "field-label" }, "Level"), levelRow, h("p", { class: "field-help" }, LEVEL_LABELS[draft.level])),
        h("div", { class: "field" }, h("h3", { class: "field-label" }, "Skills"), skillChecks),
        h("div", { class: "field" }, h("h3", { class: "field-label" }, "Questions"), countRow, h("p", { class: "field-help" }, "Every five questions share a map, so each map gets its own sheet.")),
        h(
          "div",
          { class: "field" },
          h("label", { class: "field-label", for: "seed-input" }, "Seed"),
          seedRow,
          h("p", { class: "field-help", id: "seed-help" }, "A whole number from 1 to 4,294,967,295. Keep it to rebuild this exact pack later, or share it as an MR1 recipe.")
        )
      )
    );

    // Preview summary aside
    const preset = PRESETS.find((p) => p.id === draft.presetId);
    const sortOrder = SKILLS.filter((s) => draft.skills.includes(s));
    const aside = h(
      "aside",
      { class: "create-aside", "aria-label": "Pack summary" },
      h("p", { class: "aside-kicker" }, "Will be generated"),
      h("h2", { class: "aside-title" }, preset ? preset.title : "Custom pack"),
      h(
        "dl",
        { class: "fact-list" },
        h("div", null, h("dt", null, "Level"), h("dd", null, LEVEL_LABELS[draft.level])),
        h("div", null, h("dt", null, "Skills"), h("dd", null, sortOrder.length ? skillsTitle(sortOrder) : "None chosen yet")),
        h("div", null, h("dt", null, "Questions"), h("dd", null, `${draft.count} across ${draft.count / 5} fictional map${draft.count === 5 ? "" : "s"}`)),
        h("div", null, h("dt", null, "Seed"), h("dd", null, parseSeedText(draft.seedText) === null ? "Not valid yet" : draft.seedText.trim()))
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-primary btn-large btn-block",
          "data-focus": "generate",
          onclick: () => this.generateFromDraft()
        },
        h("span", { html: icon("spark", 18) }),
        "Generate pack"
      ),
      h("p", { class: "aside-note" }, "Next you will see the maps, questions and answers before anything is shared or saved.")
    );

    wrap.appendChild(h("div", { class: "create-layout" }, formCol, aside));
    return wrap;
  }

  private generateFromDraft(): void {
    const draft = this.draft;
    const seed = parseSeedText(draft.seedText);
    if (seed === null) {
      this.toast("Seed must be a whole number from 1 to 4294967295.", true);
      return;
    }
    const compat = skillsCompatible(draft.skills, draft.level);
    if (!compat.ok) {
      this.toast(compat.message ?? "Choose compatible skills and level.", true);
      return;
    }
    const config = makeConfig(seed, draft.level, draft.skills, draft.count);
    const generated = generateActivity(config);
    if (!generated.ok) {
      this.toast(`The pack could not be generated: ${generated.error.message}`, true);
      return;
    }
    const envelope = createEnvelope(generated.value);
    if (!envelope.ok) {
      this.toast(`The pack could not be sealed: ${envelope.error.message}`, true);
      return;
    }
    this.setEnvelope(envelope.value, "created");
    this.draftForDigest = envelope.value.digest;
    this.navigate("#/preview");
  }

  // ---------------------------------------------------------------- PREVIEW

  private buildPreview(): HTMLElement {
    const envelope = this.envelope!;
    const core = envelope.core;
    const config = core.config;
    const wrap = h("div", { class: "page page-preview" });
    const isSaved = this.savedDigests.has(envelope.digest);

    const head = h(
      "header",
      { class: "page-head pack-head" },
      h("p", { class: "pack-origin" }, originLabel(this.origin)),
      h("h1", { tabindex: "-1" }, packTitle(config)),
      h("p", { class: "page-lead" }, packMeta(config)),
      h(
        "p",
        { class: "digest-line" },
        "Activity digest ",
        h("code", { title: "SHA-256 of the canonical activity core; identifies this exact pack." }, envelope.digest)
      )
    );

    const actionBtn = (opts: {
      label: string;
      iconName: IconName;
      cls?: string;
      focus: string;
      onclick: () => void;
      disabled?: boolean;
      title?: string;
    }): HTMLElement =>
      h(
        "button",
        {
          type: "button",
          class: `btn ${opts.cls ?? "btn-secondary"}`,
          "data-focus": opts.focus,
          disabled: opts.disabled ?? false,
          title: opts.title ?? null,
          onclick: opts.onclick
        },
        h("span", { html: icon(opts.iconName, 17) }),
        opts.label
      );

    const actions = h(
      "div",
      { class: "action-bar", role: "group", "aria-label": "Pack actions" },
      actionBtn({
        label: "Start practice",
        iconName: "play",
        cls: "btn-primary btn-large",
        focus: "start-practice",
        onclick: () => this.navigate("#/practice")
      }),
      actionBtn({
        label: isSaved ? "Saved in library" : "Save to library",
        iconName: isSaved ? "check" : "library",
        focus: "save-pack",
        disabled: isSaved || !this.storageOk,
        title: isSaved ? "This pack is already in your library." : !this.storageOk ? this.storageMessage : "Save this pack in this browser’s library.",
        onclick: () => void this.saveCurrentToLibrary()
      }),
      actionBtn({ label: "Board mode", iconName: "board", focus: "board-mode", onclick: () => this.navigate("#/board") }),
      actionBtn({ label: "Print worksheet", iconName: "print", focus: "print-worksheet", onclick: () => this.navigate("#/print/worksheet") }),
      actionBtn({ label: "Print answer key", iconName: "print", focus: "print-key", onclick: () => this.navigate("#/print/key") }),
      actionBtn({ label: "Download activity JSON", iconName: "download", focus: "download-json", onclick: () => this.downloadActivityJson() }),
      actionBtn({
        label: "Export standalone HTML",
        iconName: "download",
        focus: "download-standalone",
        title: "One self-contained file that runs this pack offline with no teacher controls.",
        onclick: () => this.downloadStandalone()
      }),
      actionBtn({ label: "Copy recipe", iconName: "copy", focus: "copy-recipe", onclick: () => void this.copyRecipe() }),
      actionBtn({ label: "Copy share link", iconName: "link", focus: "copy-link", onclick: () => void this.copyShareLink() }),
      actionBtn({ label: "Edit settings", iconName: "create", cls: "btn-quiet", focus: "edit-settings", onclick: () => this.navigate("#/create") })
    );

    if (!this.storageOk) {
      wrap.appendChild(h("div", { class: "notice notice-warn", role: "status" }, h("span", { html: icon("library") }), h("p", null, this.storageMessage)));
    }

    wrap.appendChild(head);
    wrap.appendChild(actions);

    const recipeBox = h("input", {
      class: "recipe-input",
      type: "text",
      readonly: true,
      value: encodeRecipeOnce(envelope),
      "aria-label": "MR1 recipe for this pack",
      onfocus: (event) => (event.target as HTMLInputElement).select()
    });
    wrap.appendChild(
      h(
        "details",
        { class: "recipe-details" },
        h("summary", null, "Seed recipe and share link"),
        h(
          "div",
          { class: "recipe-body" },
          h("p", null, "The recipe stores only your settings, seed and the expected digest. Meridian rebuilds the whole pack from it, so it is a compact, verifiable way to share or archive a pack."),
          h("label", { class: "field-label", for: "recipe-field" }, "MR1 recipe"),
          recipeBox,
          h("p", { class: "field-help" }, "Share links add this recipe after #activity=. Links work wherever this version of Meridian is hosted.")
        )
      )
    );

    // Maps and questions
    const mapsWrap = h("div", { class: "preview-maps" });
    for (const map of core.maps) {
      const questions = core.questions.filter((q) => q.mapId === map.id);
      const answerItems = questions.map((q) => {
        const d = deriveQuestion(core, q.id);
        return h("li", null, h("span", { class: "answer-qid" }, q.id), h("span", null, d.answerLine));
      });
      const frame = h("div", { class: "preview-map-frame" });
      frame.innerHTML = renderMapSvg(map, { idSuffix: `preview-${map.id}` });
      mapsWrap.appendChild(
        h(
          "article",
          { class: "preview-map" },
          frame,
          h(
            "div",
            { class: "preview-qlist" },
            h(
              "div",
              { class: "preview-map-head" },
              h("h2", null, `${map.id} · ${THEMES[map.themeId].title}`),
              h("p", null, `${map.landmarks.length} landmarks · one grid square = ${map.metresPerCell} m`)
            ),
            h(
              "ol",
              { class: "preview-questions" },
              questions.map((q) => {
                const d = deriveQuestion(core, q.id);
                return h(
                  "li",
                  null,
                  h("span", { class: "preview-qid" }, q.id),
                  h("div", null, h("p", { class: "preview-prompt" }, d.prompt), h("span", { class: `skill-tag skill-${d.skill}` }, SKILL_LABELS[d.skill]))
                );
              })
            ),
            h(
              "details",
              { class: "answer-details" },
              h("summary", null, `Show answers for ${map.id} (${questions.length})`),
              h("ul", { class: "answer-list" }, answerItems)
            )
          )
        )
      );
    }
    wrap.appendChild(h("section", { class: "preview-section", "aria-labelledby": "pack-contents" }, h("h2", { id: "pack-contents", class: "section-title" }, "What is in the pack"), mapsWrap));
    wrap.appendChild(
      h(
        "p",
        { class: "preview-footnote" },
        "Students see one question at a time with its map. Answers and working stay out of the student view until a question is checked or the solution is shown."
      )
    );
    return wrap;
  }

  private async saveCurrentToLibrary(): Promise<void> {
    const envelope = this.envelope;
    if (!envelope) return;
    const result = await saveActivity(envelope);
    if (result.ok) {
      this.savedDigests.add(envelope.digest);
      this.toast(result.created ? "Saved to your library on this device." : "This pack was already in your library.");
      this.rerender("save-pack");
    } else {
      this.toast(result.message, true);
    }
  }

  private downloadActivityJson(): void {
    const envelope = this.envelope;
    if (!envelope) return;
    const name = `meridian-${safeFilePart(packTitle(envelope.core.config))}-${envelope.core.config.seed}-${envelope.digest.slice(0, 8)}.json`;
    downloadText(name, activityJsonForDownload(envelope), "application/json");
    this.toast("Activity JSON downloaded. It is canonical and verified by regeneration on import.");
  }

  private async downloadStandalone(): Promise<void> {
    const envelope = this.envelope;
    if (!envelope) return;
    try {
      const response = await fetch("./standalone-template.html", { cache: "no-cache" });
      if (!response.ok) throw new Error(`template request failed (${response.status})`);
      const template = await response.text();
      if (!template.includes("__MERIDIAN_PAYLOAD__")) throw new Error("template is missing its payload slot");
      const payload = base64UrlForJson({ core: envelope.core, digest: envelope.digest });
      const safePayload = payload.replace(/[^A-Za-z0-9_-]/g, "");
      const html = template.split("__MERIDIAN_PAYLOAD__").join(safePayload);
      const name = `meridian-practice-${safeFilePart(packTitle(envelope.core.config))}-${envelope.core.config.seed}.html`;
      downloadText(name, html, "text/html");
      this.toast("Standalone HTML downloaded. It runs offline from any folder and keeps answers in memory only.");
    } catch (error) {
      this.toast(
        `Standalone export is not available here: ${error instanceof Error ? error.message : "template missing"}. Standalone files are produced by the production build.`,
        true
      );
    }
  }

  private async copyRecipe(): Promise<void> {
    const envelope = this.envelope;
    if (!envelope) return;
    const ok = await copyText(encodeRecipeOnce(envelope));
    this.toast(ok ? "Recipe copied to the clipboard." : "Copying was blocked by the browser. Select the recipe under “Seed recipe and share link” instead.", !ok);
  }

  private async copyShareLink(): Promise<void> {
    const envelope = this.envelope;
    if (!envelope) return;
    const link = shareLinkForRecipe(encodeRecipeOnce(envelope), location.href);
    const ok = await copyText(link);
    this.toast(ok ? "Share link copied to the clipboard." : "Copying was blocked by the browser. Use the recipe instead.", !ok);
  }

  // ---------------------------------------------------------------- PRACTICE

  private hostedPersistence(digest: string): Persistence {
    const tryDelete = async (): Promise<void> => {
      try {
        await deletePractice(digest);
      } catch {
        // Best effort only.
      }
    };
    return {
      memoryOnly: !this.storageOk,
      load: async () => {
        try {
          const stored = await getStoredPractice(digest);
          if (!stored) return null;
          return { state: stored.state, version: stored.stateVersion };
        } catch (error) {
          await tryDelete();
          throw error;
        }
      },
      save: async (state, expectedVersion) => {
        const result = await savePractice(digest, state, expectedVersion);
        if (result.ok) return { ok: true, version: result.stateVersion };
        return { ok: false, message: result.code === "conflict" ? STORAGE_SINGLE_MESSAGE : result.message };
      }
    };
  }

  private buildPracticeRoute(): HTMLElement {
    const wrap = h("div", { class: "page page-practice" });
    const envelope = this.envelope;
    if (!envelope) return this.buildMissing();
    const host = h("div", { class: "practice-host" });
    wrap.appendChild(host);
    const persistence = this.hostedPersistence(envelope.digest);
    const view = new PracticeView(host, {
      envelope,
      persistence,
      memoryNotice: "Local saving is unavailable, so this attempt is kept in memory only.",
      barActions: [
        {
          label: "Pack overview",
          iconName: "map",
          onClick: () => this.navigate("#/preview")
        }
      ],
      boardHref: "#/board",
      boardLabel: "Board"
    });
    this.view = view;
    void view.init().then(() => {
      if (this.storageOk) {
        void setSessionPointer({ kind: "practice", digest: envelope.digest, updatedAt: Date.now() }).catch(() => undefined);
      }
    });
    return wrap;
  }

  private buildBoardRoute(): HTMLElement {
    const envelope = this.envelope!;
    const host = h("div", { class: "page page-board" });
    const board = buildBoardView(envelope, {
      onExit: () => this.navigate("#/preview")
    });
    host.appendChild(board.el);
    this.view = board;
    return host;
  }

  private buildPrintRoute(kind: "worksheet" | "key"): HTMLElement {
    const envelope = this.envelope!;
    return buildPrintPages(envelope, kind, {
      onBack: () => this.navigate("#/preview"),
      onPrint: () => window.print()
    });
  }

  // ---------------------------------------------------------------- LIBRARY

  private buildLibrary(): HTMLElement {
    const wrap = h("div", { class: "page page-library" });
    wrap.appendChild(
      h(
        "header",
        { class: "page-head" },
        h("h1", null, "Your library"),
        h(
          "p",
          { class: "page-lead" },
          "Packs saved in this browser on this device, up to 20. Nothing here is uploaded or synced. Share a pack with a recipe, a JSON file or a standalone HTML file instead."
        )
      )
    );

    if (!this.storageOk) {
      wrap.appendChild(h("div", { class: "notice notice-warn", role: "status" }, h("span", { html: icon("library") }), h("p", null, this.storageMessage)));
    }

    // Import tools
    const fileInput = h("input", {
      id: "import-file",
      class: "visually-hidden",
      type: "file",
      accept: ".json,application/json",
      onchange: () => void this.importActivityFile(fileInput)
    });
    const recipeField = h("input", {
      id: "library-recipe",
      class: "text-input",
      type: "text",
      placeholder: "MR1.… or paste a full share link",
      autocomplete: "off",
      spellcheck: "false",
      "data-focus": "library-recipe"
    });
    const importPanel = h(
      "section",
      { class: "library-import", "aria-labelledby": "import-title" },
      h("h2", { id: "import-title", class: "section-title" }, "Open a pack someone shared"),
      h(
        "div",
        { class: "import-grid" },
        h(
          "div",
          { class: "import-card" },
          h("h3", null, "From a recipe or link"),
          h("p", null, "Paste an MR1 recipe or a Meridian share link. Meridian rebuilds the pack and checks it matches the expected digest."),
          h(
            "form",
            {
              class: "recipe-form",
              onsubmit: (event) => {
                event.preventDefault();
                void this.importFromLibraryField(recipeField.value);
              }
            },
            h("label", { class: "visually-hidden", for: "library-recipe" }, "MR1 recipe or share link"),
            recipeField,
            h("button", { type: "submit", class: "btn btn-primary", "data-focus": "open-recipe" }, h("span", { html: icon("link", 17) }), "Open recipe")
          )
        ),
        h(
          "div",
          { class: "import-card" },
          h("h3", null, "From an activity JSON file"),
          h("p", null, "Meridian accepts only unmodified, canonical files it generated itself: the digest must match and the pack must regenerate exactly from its seed."),
          h("label", { class: "btn btn-secondary file-button", for: "import-file", tabindex: "0", onkeydown: (event) => { if ((event as KeyboardEvent).key === "Enter" || (event as KeyboardEvent).key === " ") { event.preventDefault(); fileInput.click(); } } }, h("span", { html: icon("upload", 17) }), "Choose JSON file"),
          fileInput
        )
      )
    );
    wrap.appendChild(importPanel);

    const listHost = h("div", { class: "library-list-host" }, h("p", { class: "loading-note" }, "Reading your library…"));
    wrap.appendChild(h("section", { class: "library-list", "aria-labelledby": "saved-title" }, h("h2", { id: "saved-title", class: "section-title" }, "Saved packs"), listHost));

    const clearRow = h(
      "section",
      { class: "library-danger", "aria-label": "Data controls" },
      h("div", null, h("h2", null, "Clear everything"), h("p", null, "Removes every saved pack, every saved attempt and all Meridian preferences from this browser. Other sites and apps are untouched.")),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-danger",
          "data-focus": "clear-all",
          onclick: () => void this.clearAllData()
        },
        h("span", { html: icon("trash", 17) }),
        "Clear all Meridian data"
      )
    );
    wrap.appendChild(clearRow);

    void this.fillLibraryList(listHost);
    return wrap;
  }

  private async fillLibraryList(host: HTMLElement): Promise<void> {
    let rows: StoredActivity[] = [];
    try {
      rows = await listActivities();
      this.savedDigests = new Set(rows.map((r) => r.digest));
    } catch (error) {
      replaceChildren(
        host,
        h("div", { class: "notice notice-warn", role: "status" }, h("span", { html: icon("library") }), h("p", null, `Your library could not be read: ${error instanceof Error ? error.message : "storage error"}.`))
      );
      return;
    }
    if (rows.length === 0) {
      replaceChildren(
        host,
        h(
          "div",
          { class: "empty-state" },
          h("span", { class: "empty-icon", html: icon("library", 28) }),
          h("h3", null, "No saved packs yet"),
          h("p", null, "Build a pack, open its overview, then choose “Save to library”. You can also open a recipe or JSON file above."),
          h("a", { class: "btn btn-primary", href: "#/create" }, h("span", { html: icon("create", 17) }), "Build a pack")
        )
      );
      return;
    }
    const list = h("ul", { class: "saved-list" });
    for (const row of rows) {
      const saved = row.envelope;
      const config = saved.core.config;
      list.appendChild(
        h(
          "li",
          { class: "saved-row" },
          h(
            "div",
            { class: "saved-thumb", "aria-hidden": "true", html: renderMapSvg(saved.core.maps[0]!, { idSuffix: `thumb-${row.digest.slice(0, 8)}`, compact: true }) }
          ),
          h(
            "div",
            { class: "saved-main" },
            h("h3", null, packTitle(config)),
            h("p", { class: "saved-meta" }, `${packMeta(config)}`),
            h("p", { class: "saved-meta saved-meta-quiet" }, `Last opened ${formatWhen(row.lastOpenedAt)} · digest ${row.digest.slice(0, 12)}…`),
            h(
              "div",
              { class: "saved-actions" },
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-primary btn-small",
                  "data-focus": `open-${row.digest.slice(0, 8)}`,
                  onclick: () => {
                    this.openStored(row);
                    this.navigate("#/preview");
                  }
                },
                h("span", { html: icon("eye", 16) }),
                "Open"
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-secondary btn-small",
                  onclick: () => {
                    this.openStored(row);
                    this.navigate("#/practice");
                  }
                },
                h("span", { html: icon("play", 15) }),
                "Practise"
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-quiet btn-small",
                  onclick: () => {
                    this.openStored(row);
                    this.navigate("#/print/worksheet");
                  }
                },
                h("span", { html: icon("print", 15) }),
                "Worksheet"
              ),
              h(
                "button",
                {
                  type: "button",
                  class: "btn btn-quiet btn-small btn-danger-quiet",
                  "aria-label": `Delete ${packTitle(config)}`,
                  onclick: () => void this.deleteSaved(row)
                },
                h("span", { html: icon("trash", 15) }),
                "Delete"
              )
            )
          )
        )
      );
    }
    replaceChildren(host, list);
  }

  private async importActivityFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > 128 * 1024) {
      this.toast("That file is larger than the 128 KiB activity limit.", true);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = parseActivityBytes(bytes);
      if (!parsed.ok) {
        this.toast(`Import refused: ${parsed.error.message}`, true);
        return;
      }
      this.setEnvelope(parsed.value, "imported");
      this.setEnvelopeHash("preview");
    } catch (error) {
      this.toast(`The file could not be read: ${error instanceof Error ? error.message : "unknown error"}`, true);
    }
  }

  private setEnvelopeHash(route: "preview" | "practice"): void {
    const target = `#/${route}`;
    if (location.hash === target) this.rerender("pack-title");
    else location.hash = target;
  }

  private async importFromLibraryField(value: string): Promise<void> {
    const result = await this.openRecipeInput(value, "recipe");
    if (!result.ok) {
      this.toast(`That recipe could not be opened: ${result.message}`, true);
      return;
    }
    this.setEnvelopeHash("preview");
  }

  private async deleteSaved(row: StoredActivity): Promise<void> {
    const config = row.envelope.core.config;
    const ok = window.confirm(
      `Delete “${packTitle(config)}” (seed ${config.seed}) from this browser? Its saved practice progress will be removed too. This cannot be undone.`
    );
    if (!ok) return;
    try {
      await deleteActivityBundle(row.digest);
      this.savedDigests.delete(row.digest);
      if (this.lastSession?.digest === row.digest) {
        this.lastSession = null;
        this.lastSessionActivity = null;
      }
      this.toast("Pack deleted from your library.");
    } catch (error) {
      this.toast(`The pack could not be deleted: ${error instanceof Error ? error.message : "storage error"}`, true);
    }
    const host = this.root.querySelector<HTMLElement>(".library-list-host");
    if (host) await this.fillLibraryList(host);
  }

  private async clearAllData(): Promise<void> {
    const ok = window.confirm(
      "Clear all Meridian data from this browser? Every saved pack, saved attempt and preference will be removed. This cannot be undone."
    );
    if (!ok) return;
    try {
      await clearAllMeridianData();
      await clearSessionPointer().catch(() => undefined);
      this.savedDigests.clear();
      this.lastSession = null;
      this.lastSessionActivity = null;
      this.toast("All Meridian data has been cleared from this browser.");
    } catch (error) {
      this.toast(`Data could not be cleared: ${error instanceof Error ? error.message : "storage error"}`, true);
    }
    const host = this.root.querySelector<HTMLElement>(".library-list-host");
    if (host) await this.fillLibraryList(host);
  }

  // ---------------------------------------------------------------- HELP

  private buildHelp(): HTMLElement {
    const wrap = h("div", { class: "page page-help" });
    wrap.appendChild(
      h(
        "header",
        { class: "page-head" },
        h("h1", null, "Help and conventions"),
        h(
          "p",
          { class: "page-lead" },
          "Everything Meridian marks follows a small, fixed set of rules. This page states them in full so a teacher, student or parent can check any answer by hand."
        )
      )
    );

    const sections: { id: string; title: string; body: Child[] }[] = [
      {
        id: "conventions",
        title: "Map conventions",
        body: [
          h("h3", null, "Grid references"),
          h(
            "ul",
            null,
            h("li", null, "Eastings come first, northings second: walk along the corridor, then up the stairs."),
            h("li", null, "A four-figure reference names a main grid square by its south-west corner. A six-figure reference adds tenths east and tenths north inside that square."),
            h("li", null, "Leading zeros are always kept. 043076 is a six-figure reference; 4376 is not."),
            h("li", null, "A square owns its west and south edges and not its east or north edge, which suits a landmark anchor dot sitting in the middle of its square.")
          ),
          h("h3", null, "Compass directions"),
          h(
            "ul",
            null,
            h("li", null, "North is always up. Four-point questions use north, east, south and west, decided only when the two landmarks share a column or a row."),
            h("li", null, "Eight-point questions add north-east, south-east, south-west and north-west. Diagonal pairs are exactly diagonal, and no answer sits within 3.5° of a sector boundary.")
          ),
          h("h3", null, "Bearings"),
          h(
            "ul",
            null,
            h("li", null, "A three-figure grid bearing is measured clockwise from north at the starting landmark, written 000° to 359°."),
            h("li", null, "Maps use only a certified list of whole-degree directions (0°, 18°, 27°, 34°, 37°, 45°, 53°, 56°, 63°, 72°, 90° and their reflections), so every key bearing is exact."),
            h("li", null, "Practice answers are accepted within 2°, counting the short way round the circle: 359° is within 2° of 000°. Answer keys always print the exact whole degree.")
          ),
          h("h3", null, "Scale"),
          h(
            "ul",
            null,
            h("li", null, "On the map, one grid square represents the distance printed in the scale bar (100, 200, 500, 1,000 or 2,000 metres depending on the level and map)."),
            h("li", null, "Ratio questions are separate paper-map examples at 1:10,000, 1:25,000 or 1:50,000. They ask for exact arithmetic in the stated unit, not a measurement from the screen."),
            h("li", null, "Answers are rounded half-up at the requested precision, using exact arithmetic rather than floating-point shortcuts.")
          ),
          h("h3", null, "Distance"),
          h(
            "ul",
            null,
            h("li", null, "Distance means the straight line between the two anchor dots, never a route along grid lines."),
            h("li", null, "The squared length in map ticks is the sum of the squared easting and northing changes; multiplying by the scale and rounding gives the answer.")
          )
        ]
      },
      {
        id: "marking",
        title: "How marking and the summary work",
        body: [
          h(
            "ul",
            null,
            h("li", null, "Choose Check answer to submit. A response that does not parse, or that uses the wrong unit, gets a format message and is not counted as an attempt."),
            h("li", null, "Each question allows up to 10 counted attempts. A wrong answer gives one targeted suggestion where the pattern is clear."),
            h("li", null, "Hints, working tools (tenth-square grid, compass guide, protractor guide, ruler, coordinate builder), a shown solution and a skip are all recorded, and only ever once each."),
            h("li", null, "The summary headline is the number of questions answered correctly on the first counted attempt with no hint, tool or shown solution before it."),
            h("li", null, "Support used after a first answer does not change that headline; it is counted in “Used support” so the picture stays complete.")
          )
        ]
      },
      {
        id: "offline",
        title: "Offline use and sharing",
        body: [
          h(
            "ul",
            null,
            h("li", null, "After the first full visit, the hosted app is cached and reopens without a connection. The header shows “Offline ready” when the cache is active."),
            h("li", null, "Export standalone HTML creates one file that contains the map engine, student interface and this pack. It opens from a USB stick or shared drive by double-clicking; no server is needed."),
            h("li", null, "A standalone file keeps answers in memory only. Finishing in one sitting keeps the summary; closing or reloading clears it."),
            h("li", null, "An MR1 recipe is a short text string holding the settings, seed and expected digest. A Meridian share link carries the same recipe after #activity=."),
            h("li", null, "Activity JSON is accepted only in Meridian’s exact canonical form. Meridian recomputes the digest and regenerates the pack from its seed, so edited or reformatted files are refused with a reason.")
          )
        ]
      },
      {
        id: "privacy",
        title: "Privacy and storing work",
        body: [
          h(
            "ul",
            null,
            h("li", null, "Meridian has no accounts, no pupil logins, no analytics and no third-party requests. After the app has loaded it makes no network requests at all."),
            h("li", null, "Saved packs and practice progress are kept in this browser’s local database for this site only. Up to 20 packs can be saved; when the library is full, Meridian asks you to delete one rather than silently removing another."),
            h("li", null, "Progress is saved per pack. If two tabs edit the same pack’s progress, the second tab detects the conflict and continues in memory instead of overwriting."),
            h("li", null, "Library → Clear all Meridian data removes packs, progress and preferences from this browser. Deleting a pack removes its progress too.")
          )
        ]
      },
      {
        id: "accessibility",
        title: "Accessibility and devices",
        body: [
          h(
            "ul",
            null,
            h("li", null, "Everything works with a keyboard: grid squares can be chosen with a six-by-six pad (and a ten-by-ten pad for six-figure references), using Tab or the arrow keys."),
            h("li", null, "Feedback and summary changes are announced through live regions, focus moves with you between questions, and colour is never the only signal."),
            h("li", null, "Text meets WCAG AA contrast in the main interface, touch targets are at least 44 pixels on phones, and reduced-motion preferences are respected."),
            h("li", null, "Meridian is tested in current versions of Chrome, Edge, Firefox and Safari. Saving to the library needs IndexedDB; everything else, including standalone files, works without it.")
          )
        ]
      },
      {
        id: "versions",
        title: "Version details",
        body: [
          h(
            "dl",
            { class: "fact-list" },
            h("div", null, h("dt", null, "App version"), h("dd", null, `${APP_VERSION} (technical preview)`)),
            h("div", null, h("dt", null, "Generator"), h("dd", null, "MR-GEN-1")),
            h("div", null, h("dt", null, "Marking"), h("dd", null, "MR-MARK-1")),
            h("div", null, h("dt", null, "Content"), h("dd", null, "MR-CONTENT-1")),
            h("div", null, h("dt", null, "Activity schema"), h("dd", null, "MR-ACT-1")),
            h("div", null, h("dt", null, "Licence"), h("dd", null, "MIT"))
          ),
          h(
            "p",
            { class: "help-note" },
            "This is a technical preview. It has not yet been through a teacher-led content review or a classroom pilot, and it is not presented as a finished curriculum product."
          )
        ]
      }
    ];

    const toc = h(
      "nav",
      { class: "help-toc", "aria-label": "On this page" },
      h("h2", null, "On this page"),
      h(
        "ul",
        null,
        sections.map((s) => h("li", null, h("button", { type: "button", class: "text-link text-link-button", onclick: () => { document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" }); document.getElementById(`${s.id}-title`)?.focus({ preventScroll: true }); } }, s.title)))
      )
    );

    const body = h(
      "div",
      { class: "help-grid" },
      toc,
      h(
        "div",
        { class: "help-sections" },
        sections.map((s) =>
          h("section", { class: "help-section", id: s.id, "aria-labelledby": `${s.id}-title` }, h("h2", { id: `${s.id}-title`, tabindex: "-1" }, s.title), ...s.body)
        )
      )
    );
    wrap.appendChild(body);
    return wrap;
  }

  // ---------------------------------------------------------------- fallbacks

  private buildMissing(): HTMLElement {
    return h(
      "div",
      { class: "page page-missing" },
      h(
        "div",
        { class: "empty-state" },
        h("span", { class: "empty-icon", html: icon("map", 28) }),
        h("h1", null, "No pack is open"),
        h("p", null, "Open a saved pack from your library, paste a recipe, or build a new pack. This tab does not keep a pack once you close or reload it — save it to the library to come back later."),
        h(
          "div",
          { class: "empty-actions" },
          h("a", { class: "btn btn-primary", href: "#/create" }, h("span", { html: icon("create", 17) }), "Build a pack"),
          h("a", { class: "btn btn-secondary", href: "#/library" }, h("span", { html: icon("library", 17) }), "Open your library")
        )
      )
    );
  }

  private buildNotFound(): HTMLElement {
    return h(
      "div",
      { class: "page page-missing" },
      h(
        "div",
        { class: "empty-state" },
        h("span", { class: "empty-icon", html: icon("compass", 28) }),
        h("h1", null, "That page is off the map"),
        h("p", null, "The address does not match a page in Meridian. Head back to the start and try again."),
        h("div", { class: "empty-actions" }, h("a", { class: "btn btn-primary", href: "#/" }, "Back to the start"))
      )
    );
  }
}

function originLabel(origin: PackOrigin | null): string {
  switch (origin) {
    case "created":
      return "Newly generated from your settings";
    case "imported":
      return "Opened from an activity JSON file";
    case "recipe":
      return "Rebuilt from an MR1 recipe";
    case "opened":
      return "Opened from your library";
    case "sample":
      return "Sample pack, not saved";
    default:
      return "Pack overview";
  }
}

function skillHintLine(skill: Skill): string {
  switch (skill) {
    case "grid":
      return "Borders, squares and small squares";
    case "compass":
      return "Four-point, then eight-point";
    case "bearing":
      return "Clockwise from north";
    case "scale":
      return "Scale bar and ratio scales";
    case "distance":
      return "Straight line, with Pythagoras";
  }
}

function encodeRecipeOnce(envelope: ActivityEnvelope): string {
  const result = encodeRecipe(envelope);
  return result.ok ? result.value : "";
}

function base64UrlForJson(value: unknown): string {
  // Canonical text keeps the payload minimal and stable for the same pack.
  const text = JSON.stringify(value);
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
