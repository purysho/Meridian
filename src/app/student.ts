import { KEY_TO_LANDMARK, SKILL_LABELS } from "../content/content";
import { parseAnswer } from "../domain/answer-parser";
import { COMPASS4_LABELS, COMPASS8_LABELS, COMPASS_NAMES } from "../domain/bearing-catalogue";
import { feedbackMessage } from "../domain/diagnosis";
import { evaluateAnswer } from "../domain/evaluate";
import { inverseRef, isPointInDomain, pad2, refFromCells, svgToModel } from "../domain/grid";
import {
  canTakeAnotherValidAttempt,
  categoryOfItem,
  createPracticeState,
  reducePractice,
  restorePracticeState,
  summarizePractice,
  type ItemCategory,
  type PracticeAction,
  type PracticeState,
  type PracticeSummary,
  type SupportKind
} from "../domain/practice";
import { deriveQuestion } from "../domain/question";
import { SKILLS } from "../domain/types";
import type {
  ActivityCore,
  ActivityEnvelope,
  Answer,
  CompassAnswer,
  DerivedQuestion,
  Point,
  Skill
} from "../domain/types";
import { h, readFocusKey, replaceChildren, restoreFocusKey } from "./dom";
import { icon, type IconName } from "./icons";
import { CATEGORY_LABELS, packMeta, packTitle, plural } from "./labels";
import {
  renderMapSvg,
  rulerSquaresScaled,
  zoomToCoarseCell,
  type MapRenderOptions,
  type MapSelection,
  type MapSolution
} from "./map-svg";

export type Persistence = {
  memoryOnly: boolean;
  load(): Promise<{ state: unknown; version: number } | null>;
  save(state: PracticeState, expectedVersion: number): Promise<{ ok: true; version: number } | { ok: false; message: string }>;
};

export type BarAction = { label: string; iconName?: IconName; onClick: () => void };

export type PracticeOptions = {
  envelope: ActivityEnvelope;
  persistence: Persistence;
  memoryNotice: string;
  barTitle?: string;
  barActions?: BarAction[];
  boardHref?: string;
  boardLabel?: string;
};

type UiStatus = "idle" | "correct" | "wrong" | "revealed";

type UiState = {
  draft: string;
  coarse: { e: number; n: number } | null;
  tenth: { e: number; n: number } | null;
  compass: CompassAnswer | null;
  status: UiStatus;
  feedback: string;
  hint: boolean;
  reveal: boolean;
  supports: SupportKind[];
  zoomed: boolean;
  padOpen: boolean;
  toolsOpen: boolean;
};

function blankUi(): UiState {
  return {
    draft: "",
    coarse: null,
    tenth: null,
    compass: null,
    status: "idle",
    feedback: "",
    hint: false,
    reveal: false,
    supports: [],
    zoomed: false,
    padOpen: false,
    toolsOpen: false
  };
}

function selectionOf(ui: UiState): MapSelection | undefined {
  if (!ui.coarse) return undefined;
  return { format: ui.tenth ? 6 : 4, coarse: ui.coarse, tenth: ui.tenth ?? undefined };
}

export function solutionFor(derived: DerivedQuestion): MapSolution | null {
  const r = derived.reveals;
  switch (r.kind) {
    case "read4":
    case "read6":
      return {
        region: r.region,
        point: r.point,
        showTenthCell:
          r.kind === "read6" && r.region ? { e: Math.floor(r.region.e / 100), n: Math.floor(r.region.n / 100) } : undefined
      };
    case "locate4":
    case "locate6":
      return {
        region: r.region,
        showTenthCell:
          r.kind === "locate6" && r.region ? { e: Math.floor(r.region.e / 100), n: Math.floor(r.region.n / 100) } : undefined
      };
    case "compass":
      return { from: r.from, to: r.to };
    case "bearing":
      return { from: r.from, to: r.to, bearing: r.bearing };
    case "distance":
      return { from: r.from, to: r.to, line: true };
    default:
      return null;
  }
}

function hintFor(derived: DerivedQuestion): string {
  const q = derived.question;
  switch (q.kind) {
    case "read4":
      return "Find the grid square holding the landmark's anchor dot, then read the border labels at its west and south sides.";
    case "read6":
      return `${derived.explanation[0] ?? ""} Next, count tenths east and north from that square's south-west corner.`;
    case "locate4":
      return "Start at the map's south-west corner. Count columns east from the left, then rows north from the bottom, and meet where they cross.";
    case "locate6":
      return "First choose the main grid square. Then pick the small square inside it: count tenths east from the west side and tenths north from the south side.";
    case "compass":
      return q.mode === 4
        ? "Start at the first landmark and face north. Decide whether the other landmark is mainly north, east, south or west; ignore any smaller sideways or up–down change."
        : "Start at the first landmark and face north. Find the main direction and check whether the line leans exactly diagonal or closer to a cardinal point.";
    case "bearing":
      return "Draw a ray pointing north from the starting landmark, then turn clockwise to the line joining the two anchor dots. North is 000°, east is 090°, south is 180° and west is 270°.";
    case "scale_bar":
      return "The scale bar gives the ground distance for one grid square. Multiply by the number of squares, then convert to the unit asked for.";
    case "ratio_ground":
      return "A ratio of 1 : n means every 1 unit on the paper stands for n of the same units on the ground. Turn the paper length into the same unit, then convert.";
    case "ratio_map":
      return "Make the ground distance and the ratio use the same unit first, then check whether the paper line should be smaller or larger than the ground distance.";
    case "distance":
      return "Join the two anchor dots with one straight line. Count how far it goes east and how far north, then use those two changes to work out the straight-line length in grid squares.";
  }
}

function toolDefs(derived: DerivedQuestion): { kind: SupportKind; label: string; hint: string }[] {
  const q = derived.question;
  switch (q.kind) {
    case "read6":
      return [{ kind: "tenthOverlay", label: "Tenth-square grid", hint: "Split every main square into ten columns and ten rows." }];
    case "locate6":
      return [
        { kind: "tenthOverlay", label: "Tenth-square grid", hint: "Show the ten-by-ten small squares inside the chosen main square." },
        { kind: "preciseCoordinates", label: "Coordinate builder", hint: "Show the selected square as separate easting and northing parts." }
      ];
    case "compass":
      return [{ kind: "compassGuide", label: "Compass guide at start point", hint: "Overlay an eight-point compass on the starting landmark." }];
    case "bearing":
      return [{ kind: "bearingGuide", label: "Protractor guide at start point", hint: "Overlay a degree ring turning clockwise from north at the starting landmark." }];
    case "distance":
      return [{ kind: "ruler", label: "Straight-line ruler", hint: "Draw the straight line and read its length in grid squares." }];
    default:
      return [];
  }
}

function compassLayout(mode: 4 | 8): (CompassAnswer | null)[] {
  // Row-major 3x3: NW N NE / W · E / SW S SE
  if (mode === 4) return [null, "N", null, "W", null, "E", null, "S", null];
  return ["NW", "N", "NE", "W", null, "E", "SW", "S", "SE"];
}

export class PracticeView {
  private readonly container: HTMLElement;
  private readonly options: PracticeOptions;
  private readonly core: ActivityCore;
  private readonly digest: string;
  private state: PracticeState;
  private version = 0;
  private memoryOnly: boolean;
  private notice: string | null = null;
  private ui: Record<string, UiState> = {};
  private summaryOpen: boolean;
  private saveChain: Promise<void> = Promise.resolve();
  private focusTarget: string | null | undefined = undefined;
  private destroyed = false;

  constructor(container: HTMLElement, options: PracticeOptions) {
    this.container = container;
    this.options = options;
    this.core = options.envelope.core;
    this.digest = options.envelope.digest;
    this.memoryOnly = options.persistence.memoryOnly;
    this.state = createPracticeState(this.core, this.digest);
    this.summaryOpen = false;
  }

  async init(): Promise<void> {
    if (!this.memoryOnly) {
      try {
        const stored = await this.options.persistence.load();
        if (stored) {
          this.version = stored.version;
          const restored = restorePracticeState(this.core, this.digest, stored.state);
          if (restored) this.state = restored;
        }
      } catch (error) {
        this.memoryOnly = true;
        this.notice = `Saved progress could not be read: ${error instanceof Error ? error.message : "storage error"}. This attempt stays in memory until the tab closes.`;
      }
    }
    this.summaryOpen = this.state.completed;
    this.render();
  }

  destroy(): void {
    this.destroyed = true;
  }

  // ---------------------------------------------------------------- state

  private uiFor(qid: string): UiState {
    const existing = this.ui[qid];
    if (existing) return existing;
    const fresh = blankUi();
    const item = this.state.items[qid];
    if (item?.lastValid?.correct) {
      fresh.status = "correct";
      fresh.reveal = true;
      fresh.feedback = "Correct. Your answer matches the map geometry.";
    } else if (item?.everRevealed) {
      fresh.status = "revealed";
      fresh.reveal = true;
      fresh.feedback = "The solution has been shown for this question.";
    }
    this.ui[qid] = fresh;
    return fresh;
  }

  private apply(action: PracticeAction, focusKey?: string | null): void {
    const next = reducePractice(this.state, action, this.core.questions.length);
    const changed = next !== this.state;
    this.state = next;
    if (changed) this.queueSave();
    if (focusKey !== undefined) this.focusTarget = focusKey;
    this.render();
  }

  private queueSave(): void {
    if (this.memoryOnly) return;
    const snapshot = this.state;
    this.saveChain = this.saveChain.then(async () => {
      if (this.memoryOnly || this.destroyed) return;
      try {
        const result = await this.options.persistence.save(snapshot, this.version);
        if (result.ok) {
          this.version = result.version;
        } else {
          this.memoryOnly = true;
          this.notice = result.message;
          this.render();
        }
      } catch (error) {
        this.memoryOnly = true;
        this.notice = `Progress could not be saved locally (${error instanceof Error ? error.message : "storage error"}). Your work stays in memory.`;
        this.render();
      }
    });
  }

  private refresh(focusKey?: string | null): void {
    if (focusKey !== undefined) this.focusTarget = focusKey;
    this.render();
  }

  // ---------------------------------------------------------------- render

  private render(): void {
    const focusKey = this.focusTarget !== undefined ? this.focusTarget : readFocusKey(this.container);
    this.focusTarget = undefined;
    replaceChildren(this.container, this.summaryOpen ? this.buildSummary() : this.buildPractice());
    restoreFocusKey(this.container, focusKey);
  }

  private memoryBanner(): HTMLElement | null {
    if (!this.memoryOnly && !this.options.persistence.memoryOnly) return null;
    const text = this.notice ?? this.options.memoryNotice;
    if (!text) return null;
    return h("div", { class: "notice notice-warn", role: "status" }, h("span", { html: icon("wifiOff") }), h("p", null, text));
  }

  // ---------------------------------------------------------------- practice view

  private buildPractice(): HTMLElement {
    const core = this.core;
    const index = this.state.currentIndex;
    const q = core.questions[index]!;
    const derived = deriveQuestion(core, q.id);
    const item = this.state.items[q.id]!;
    const ui = this.uiFor(q.id);
    const total = core.questions.length;

    const wrap = h("div", { class: "practice-view" });

    // Top bar: pack identity, progress dots, host actions.
    const dots = h(
      "ol",
      { class: "progress-dots", "aria-label": "Question progress" },
      core.questions.map((qq, i) => {
        const it = this.state.items[qq.id]!;
        const category = categoryOfItem(it);
        const d = deriveQuestion(core, qq.id);
        return h(
          "li",
          null,
          h(
            "button",
            {
              type: "button",
              class: `progress-dot dot-${category}${i === index ? " is-current" : ""}`,
              "aria-current": i === index ? "step" : null,
              "aria-label": `Question ${i + 1}, ${SKILL_LABELS[d.skill]}: ${CATEGORY_LABELS[category]}`,
              title: `Question ${i + 1}: ${CATEGORY_LABELS[category]}`,
              "data-focus": `dot-${i}`,
              onclick: () => {
                this.summaryOpen = false;
                this.apply({ type: "move", index: i }, "prompt");
              }
            },
            String(i + 1)
          )
        );
      })
    );

    const bar = h(
      "div",
      { class: "practice-bar" },
      h(
        "div",
        { class: "practice-bar-id" },
        h("p", { class: "practice-bar-title" }, this.options.barTitle ?? packTitle(core.config)),
        h("p", { class: "practice-bar-meta" }, packMeta(core.config))
      ),
      dots,
      h(
        "div",
        { class: "practice-bar-actions" },
        ...(this.options.barActions ?? []).map((a) =>
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-small",
              "data-focus": `bar-${a.label}`,
              onclick: a.onClick
            },
            a.iconName ? h("span", { html: icon(a.iconName, 16) }) : null,
            a.label
          )
        ),
        this.options.boardHref
          ? h(
              "a",
              { class: "btn btn-quiet btn-small", href: this.options.boardHref, "data-focus": "bar-board" },
              h("span", { html: icon("board", 16) }),
              this.options.boardLabel ?? "Board"
            )
          : null,
        h(
          "button",
          {
            type: "button",
            class: "btn btn-ink btn-small",
            "data-focus": "bar-summary",
            onclick: () => {
              this.summaryOpen = true;
              this.refresh("summary-title");
            }
          },
          "Summary"
        )
      )
    );

    wrap.appendChild(bar);
    const banner = this.memoryBanner();
    if (banner) wrap.appendChild(banner);

    const grid = h(
      "div",
      { class: `practice-grid${q.kind === "compass" ? " is-compass" : ""}` },
      this.buildMapPanel(derived, ui),
      this.buildQuestionPanel(derived, ui, item, index, total)
    );
    wrap.appendChild(grid);
    return wrap;
  }

  private buildMapPanel(derived: DerivedQuestion, ui: UiState): HTMLElement {
    const q = derived.question;
    const isLocate = q.kind === "locate4" || q.kind === "locate6";
    const showSolution = ui.status === "correct" || ui.status === "revealed";
    const selection = isLocate && !showSolution ? selectionOf(ui) : undefined;
    const r = derived.reveals;

    const options: MapRenderOptions = {
      interactive: isLocate && !showSolution,
      selection,
      solution: showSolution ? solutionFor(derived) : undefined,
      showTenthOverlay: ui.supports.includes("tenthOverlay"),
      tenthCell: ui.coarse ?? undefined,
      aidCompassAt: q.kind === "compass" && ui.supports.includes("compassGuide") ? r.from : undefined,
      aidBearingAt: q.kind === "bearing" && ui.supports.includes("bearingGuide") ? r.from : undefined,
      rulerLine:
        q.kind === "distance" && ui.supports.includes("ruler") && r.from && r.to
          ? { from: r.from, to: r.to, ticks: rulerSquaresScaled(r.from, r.to) }
          : undefined,
      zoomViewBox: q.kind === "locate6" && ui.zoomed && ui.coarse ? zoomToCoarseCell(ui.coarse.e, ui.coarse.n) : undefined,
      idSuffix: "practice"
    };

    const frame = h("div", { class: "map-frame" });
    frame.innerHTML = renderMapSvg(derived.map, options);
    frame.addEventListener("click", (event) => this.onMapClick(event, derived, ui));

    const tools = h("div", { class: "map-tools" });
    if (isLocate && !showSolution) {
      let caption: string;
      if (q.kind === "locate6" && ui.zoomed && ui.coarse) {
        const coarseRef = refFromCells(4, ui.coarse.e, ui.coarse.n, derived.map.originE, derived.map.originN) ?? "";
        caption =
          ui.tenth && ui.coarse
            ? `Zoomed on square ${coarseRef}. Click again to adjust the small square, or return to the whole map.`
            : `Zoomed on square ${coarseRef}. Click the small square the landmark sits in.`;
      } else if (q.kind === "locate6") {
        caption = "Click a main grid square to zoom in. You can also use the grid controls beside the question.";
      } else {
        caption = "Click the grid square the landmark sits in, or use the grid controls beside the question.";
      }
      tools.appendChild(h("p", { class: "map-caption" }, caption));
      if (q.kind === "locate6" && ui.zoomed) {
        tools.appendChild(
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-small",
              "data-focus": "zoom-reset",
              onclick: () => {
                ui.zoomed = false;
                this.refresh("zoom-reset");
              }
            },
            h("span", { html: icon("zoom", 16) }),
            "Whole map"
          )
        );
      }
    } else {
      tools.appendChild(
        h(
          "p",
          { class: "map-caption" },
          `${KEY_TO_LANDMARK[derived.map.landmarks[0]?.nameKey ?? ""] ? "Fictional map" : "Map"} ${derived.map.id} · north is up · one grid square = ${derived.map.metresPerCell} m`
        )
      );
    }

    return h("section", { class: "map-panel", "aria-label": "Map" }, frame, tools);
  }

  private onMapClick(event: Event, derived: DerivedQuestion, ui: UiState): void {
    const q = derived.question;
    if (q.kind !== "locate4" && q.kind !== "locate6") return;
    if (ui.status === "correct" || ui.status === "revealed") return;
    const frame = event.currentTarget as HTMLElement;
    const plot = frame.querySelector<SVGGraphicsElement>("[data-plot-group]");
    const svg = frame.querySelector<SVGSVGElement>("svg");
    if (!plot || !svg) return;
    const ctm = plot.getScreenCTM();
    if (!ctm) return;
    const mouse = event as MouseEvent;
    const pt = svg.createSVGPoint();
    pt.x = mouse.clientX;
    pt.y = mouse.clientY;
    const local = pt.matrixTransform(ctm.inverse());
    // Half-open selection: floor after converting to the model plane.
    const raw = svgToModel(local.x, local.y);
    const point: Point = { e: Math.floor(raw.e), n: Math.floor(raw.n) };
    if (!isPointInDomain(point)) return;

    let focus = "map-frame";
    if (q.kind === "locate4") {
      ui.coarse = { e: Math.floor(point.e / 100), n: Math.floor(point.n / 100) };
      ui.tenth = null;
      focus = "map-frame";
    } else if (!ui.zoomed || !ui.coarse) {
      ui.coarse = { e: Math.floor(point.e / 100), n: Math.floor(point.n / 100) };
      ui.tenth = null;
      ui.zoomed = true;
      focus = "map-frame";
    } else {
      ui.tenth = { e: Math.floor(point.e / 10), n: Math.floor(point.n / 10) };
      focus = "check";
    }
    if (ui.status === "wrong") {
      ui.status = "idle";
      ui.feedback = "";
    }
    this.refresh(focus);
  }

  private buildQuestionPanel(derived: DerivedQuestion, ui: UiState, item: PracticeState["items"][string], index: number, total: number): HTMLElement {
    const q = derived.question;
    const expected = derived.expected;
    const isLocate = q.kind === "locate4" || q.kind === "locate6";
    const answered = ui.status === "correct" || ui.status === "revealed";
    const capReached = !canTakeAnotherValidAttempt(item);

    const panel = h("section", { class: "q-panel", "aria-labelledby": "q-prompt" });

    panel.appendChild(
      h(
        "div",
        { class: "q-head" },
        h("span", { class: "q-index" }, `Question ${index + 1} of ${total}`),
        h("span", { class: `skill-tag skill-${derived.skill}` }, SKILL_LABELS[derived.skill]),
        h("span", { class: "q-id" }, `${derived.map.id} · ${q.id}`)
      )
    );

    const prompt = h("h2", { class: "q-prompt", id: "q-prompt", tabindex: "-1", "data-focus": "prompt" }, derived.prompt);
    panel.appendChild(prompt);

    // ---- response widgets
    const responseBox = h("div", { class: "q-response" });
    if (isLocate) {
      responseBox.appendChild(this.buildLocateResponse(derived, ui));
    } else if (expected.kind === "compass") {
      responseBox.appendChild(this.buildCompassResponse(derived, ui, answered));
    } else {
      responseBox.appendChild(this.buildInputResponse(derived, ui, answered));
    }
    panel.appendChild(responseBox);

    // ---- actions
    const actions = h("div", { class: "q-actions" });
    if (answered) {
      actions.appendChild(this.primaryNextButton(index, total));
    } else if (capReached) {
      actions.appendChild(
        h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet",
            "data-focus": "reveal",
            onclick: () => this.showSolution(derived, ui)
          },
          h("span", { html: icon("eye", 17) }),
          "Show solution"
        )
      );
    } else {
      actions.appendChild(
        h(
          "button",
          {
            type: "button",
            class: "btn btn-primary",
            "data-focus": "check",
            onclick: () => this.checkAnswer(derived, ui)
          },
          h("span", { html: icon("check", 17) }),
          "Check answer"
        )
      );
      actions.appendChild(
        h(
          "button",
          {
            type: "button",
            class: "btn btn-secondary",
            "data-focus": "reveal",
            onclick: () => this.showSolution(derived, ui)
          },
          h("span", { html: icon("eye", 17) }),
          "Show solution"
        )
      );
    }
    if (!ui.hint) {
      actions.appendChild(
        h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet",
            "data-focus": "hint",
            onclick: () => {
              ui.hint = true;
              this.apply({ type: "support", qid: q.id, kind: "hint" }, "prompt");
            }
          },
          "Need a hint?"
        )
      );
    }
    if (!answered) {
      actions.appendChild(
        h(
          "button",
          {
            type: "button",
            class: "btn btn-ghost",
            "data-focus": "skip",
            onclick: () => this.skipQuestion(derived, index, total)
          },
          "Skip for now"
        )
      );
    }
    panel.appendChild(actions);

    if (capReached && !answered) {
      panel.appendChild(
        h(
          "p",
          { class: "q-note" },
          "You have used all 10 answer checks for this question. Show the solution, or move on and come back in a fresh attempt."
        )
      );
    }

    if (ui.hint) {
      panel.appendChild(
        h("div", { class: "hint-box" }, h("strong", null, "Hint"), h("p", null, hintFor(derived)))
      );
    }

    // ---- feedback
    if (ui.status === "wrong") {
      panel.appendChild(
        h(
          "div",
          { class: "feedback feedback-wrong", role: "status" },
          h("strong", null, "Not quite yet."),
          h("p", null, ui.feedback),
          h("p", { class: "feedback-small" }, "Your first answer is kept for the summary. Use a tool, try again, or show the solution.")
        )
      );
    } else if (ui.status === "correct") {
      panel.appendChild(
        h(
          "div",
          { class: "feedback feedback-correct", role: "status" },
          h("strong", null, "Correct."),
          h("p", null, "Your answer matches the map geometry.")
        )
      );
    } else if (ui.status === "revealed") {
      panel.appendChild(
        h(
          "div",
          { class: "feedback feedback-revealed", role: "status" },
          h("strong", null, "Solution shown."),
          h("p", null, `Answer: ${derived.answerLine}. Read the working below, then move on when you are ready.`)
        )
      );
    } else if (ui.feedback) {
      panel.appendChild(
        h("div", { class: "feedback feedback-format", role: "alert" }, h("strong", null, "Check the format."), h("p", null, ui.feedback))
      );
    }

    if (answered) {
      panel.appendChild(
        h(
          "div",
          { class: "working" },
          h("h3", null, ui.status === "correct" ? "Why it works" : "Working"),
          h("ol", null, ...derived.explanation.map((step) => h("li", null, step)))
        )
      );
    }

    // ---- tools
    const tools = toolDefs(derived);
    if (tools.length > 0 && !answered) {
      const body = h("div", { class: "tool-list" });
      for (const tool of tools) {
        const on = ui.supports.includes(tool.kind);
        body.appendChild(
          h(
            "label",
            { class: `tool-toggle${on ? " is-on" : ""}` },
            h("input", {
              type: "checkbox",
              checked: on,
              "data-focus": `aid-${tool.kind}`,
              onchange: () => {
                if (ui.supports.includes(tool.kind)) {
                  ui.supports = ui.supports.filter((k) => k !== tool.kind);
                  this.refresh(`aid-${tool.kind}`);
                } else {
                  ui.supports = [...ui.supports, tool.kind];
                  this.apply({ type: "support", qid: q.id, kind: tool.kind }, `aid-${tool.kind}`);
                }
              }
            }),
            h("span", { class: "tool-text" }, h("strong", null, tool.label), h("span", null, tool.hint))
          )
        );
      }
      panel.appendChild(
        h(
          "details",
          {
            class: "aid-drawer",
            open: ui.toolsOpen ? true : null,
            ontoggle: (event) => {
              ui.toolsOpen = (event.currentTarget as HTMLDetailsElement).open;
            }
          },
          h("summary", null, "Working tools"),
          body
        )
      );
    }

    // ---- previous / next
    panel.appendChild(
      h(
        "nav",
        { class: "q-nav", "aria-label": "Question navigation" },
        h(
          "button",
          {
            type: "button",
            class: "btn btn-quiet",
            disabled: index === 0,
            "data-focus": "prev",
            onclick: () => this.goTo(index - 1, "prompt")
          },
          h("span", { html: icon("left", 17) }),
          "Previous"
        ),
        index === total - 1
          ? h(
              "button",
              { type: "button", class: "btn btn-ink", "data-focus": "nav-next", onclick: () => this.finishPack() },
              "Finish pack",
              h("span", { html: icon("flag", 16) })
            )
          : h(
              "button",
              { type: "button", class: "btn btn-ink", "data-focus": "nav-next", onclick: () => this.goTo(index + 1, "prompt") },
              "Next question",
              h("span", { html: icon("right", 17) })
            )
      )
    );

    return panel;
  }

  private primaryNextButton(index: number, total: number): HTMLElement {
    return index === total - 1
      ? h(
          "button",
          { type: "button", class: "btn btn-primary", "data-focus": "primary-next", onclick: () => this.finishPack() },
          "Finish pack",
          h("span", { html: icon("flag", 16) })
        )
      : h(
          "button",
          { type: "button", class: "btn btn-primary", "data-focus": "primary-next", onclick: () => this.goTo(index + 1, "prompt") },
          "Next question",
          h("span", { html: icon("right", 17) })
        );
  }

  private buildInputResponse(derived: DerivedQuestion, ui: UiState, answered: boolean): HTMLElement {
    const expected = derived.expected;
    let placeholder = "Your answer";
    let addon: string | null = null;
    let inputMode = "text";
    if (expected.kind === "grid") {
      placeholder = expected.format === 4 ? "4 digits" : "6 digits";
      inputMode = "numeric";
    } else if (expected.kind === "bearing") {
      placeholder = "000";
      addon = "°";
      inputMode = "numeric";
    } else if (expected.kind === "quantity") {
      placeholder = expected.places === 0 ? "0" : expected.places === 1 ? "0.0" : "0.00";
      addon = expected.unit;
      inputMode = "decimal";
    }
    const input = h("input", {
      id: "answer-input",
      class: "answer-input",
      type: "text",
      inputmode: inputMode,
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
      maxlength: "32",
      placeholder,
      value: ui.draft,
      disabled: answered,
      "aria-describedby": "answer-help",
      "data-focus": "answer",
      oninput: (event) => {
        ui.draft = (event.target as HTMLInputElement).value;
      },
      onkeydown: (event) => {
        const key = (event as KeyboardEvent).key;
        if (key === "Enter") {
          event.preventDefault();
          if (answered) this.goTo(this.state.currentIndex + 1, "prompt");
          else this.checkAnswer(derived, ui);
        }
      }
    });
    return h(
      "div",
      { class: "answer-field" },
      h(
        "label",
        { class: "answer-label", for: "answer-input" },
        derived.responseLabel,
        h("span", { class: "answer-precision" }, expected.kind === "quantity" ? precisionNote(derived) : "")
      ),
      h("div", { class: "answer-row" }, input, addon ? h("span", { class: "unit-addon", "aria-hidden": "true" }, addon) : null),
      h("p", { class: "answer-help", id: "answer-help" }, derived.responseHelp)
    );
  }

  private buildCompassResponse(derived: DerivedQuestion, ui: UiState, answered: boolean): HTMLElement {
    const q = derived.question;
    if (q.kind !== "compass") return h("div");
    const labels = q.mode === 4 ? COMPASS4_LABELS : COMPASS8_LABELS;
    const layout = compassLayout(q.mode);
    const grid = h("div", {
      class: `compass-pad compass-pad-${q.mode}`,
      role: "group",
      "aria-label": "Compass directions, north at the top"
    });
    for (const key of layout) {
      if (!key) continue;
      const selected = ui.compass === key;
      grid.appendChild(
        h(
          "button",
          {
            type: "button",
            class: `compass-btn dir-${key}${selected ? " is-selected" : ""}`,
            "aria-pressed": selected,
            disabled: answered,
            "data-focus": `dir-${key}`,
            onclick: () => {
              ui.compass = key;
              if (ui.status === "wrong") {
                ui.status = "idle";
                ui.feedback = "";
              }
              this.refresh(`dir-${key}`);
            }
          },
          h("span", { class: "dir-abbr" }, key),
          h("span", { class: "dir-name" }, COMPASS_NAMES[key])
        )
      );
    }
    // The centre cell carries the compass rose mark.
    const centre = h("span", { class: "compass-centre", "aria-hidden": "true" }, h("span", { html: icon("compass", 22) }));
    const pad = h("div", { class: "compass-wrap" }, grid, centre);
    return h(
      "div",
      { class: "answer-field" },
      h("span", { class: "answer-label" }, derived.responseLabel),
      pad,
      h("p", { class: "answer-help", id: "answer-help" }, derived.responseHelp),
      labels.length > 0 && ui.compass ? null : null
    );
  }

  private buildLocateResponse(derived: DerivedQuestion, ui: UiState): HTMLElement {
    const q = derived.question;
    if (q.kind !== "locate4" && q.kind !== "locate6") return h("div");
    const map = derived.map;
    const format: 4 | 6 = q.kind === "locate4" ? 4 : 6;
    const box = h("div", { class: "answer-field" });

    // Readout of the current selection.
    let readout = "Nothing selected yet.";
    let ready = false;
    if (ui.coarse && format === 4) {
      readout = `Selected square: ${refFromCells(4, ui.coarse.e, ui.coarse.n, map.originE, map.originN) ?? "—"}`;
      ready = true;
    } else if (ui.coarse && ui.tenth) {
      readout = `Selected small square: ${refFromCells(6, ui.tenth.e, ui.tenth.n, map.originE, map.originN) ?? "—"}`;
      ready = true;
    } else if (ui.coarse) {
      readout = `Main square ${refFromCells(4, ui.coarse.e, ui.coarse.n, map.originE, map.originN) ?? "—"} chosen. Now choose a small square.`;
    }
    box.appendChild(h("span", { class: "answer-label" }, derived.responseLabel));
    box.appendChild(
      h(
        "div",
        { class: `selection-readout${ready ? " is-ready" : ""}`, role: "status" },
        h("span", { class: "selection-dot", "aria-hidden": "true" }),
        h("span", null, readout)
      )
    );

    // Structured coordinate builder (support).
    if (ui.supports.includes("preciseCoordinates") && ui.coarse) {
      const eastBase = map.originE + ui.coarse.e;
      const northBase = map.originN + ui.coarse.n;
      const tenthE = ui.tenth ? ui.tenth.e - ui.coarse.e * 10 : null;
      const tenthN = ui.tenth ? ui.tenth.n - ui.coarse.n * 10 : null;
      box.appendChild(
        h(
          "div",
          { class: "coord-builder", "aria-label": "Coordinate builder" },
          h("div", { class: "coord-part" }, h("span", null, "Easting"), h("strong", null, format === 4 ? pad2(eastBase) : `${pad2(eastBase)}.${tenthE ?? "?"}`)),
          h("div", { class: "coord-part" }, h("span", null, "Northing"), h("strong", null, format === 4 ? pad2(northBase) : `${pad2(northBase)}.${tenthN ?? "?"}`)),
          format === 6
            ? h("p", { class: "coord-note" }, "Remove the dots to write the six-figure reference: easting first, then northing.")
            : null
        )
      );
    }

    box.appendChild(h("p", { class: "answer-help", id: "answer-help" }, derived.responseHelp));

    // Keyboard grid controls.
    const padOpen = ui.padOpen;
    const padWrap = h("div", { class: "pad-list" });

    const coarsePad = this.buildPad({
      size: 6,
      selected: ui.coarse,
      prefix: "pad-c",
      label: format === 4 ? "Grid squares: six columns by six rows, north at the top" : "Step 1: choose a main grid square",
      cellLabel: (col, row) => `Column ${col + 1} from the west, row ${row + 1} from the south`,
      onPick: (cell, focusKey) => {
        ui.coarse = cell;
        ui.tenth = null;
        if (format === 6) ui.zoomed = true;
        if (ui.status === "wrong") {
          ui.status = "idle";
          ui.feedback = "";
        }
        this.refresh(focusKey);
      }
    });
    padWrap.appendChild(coarsePad);

    if (format === 6) {
      if (ui.coarse) {
        const c = ui.coarse;
        const tenthPad = this.buildPad({
          size: 10,
          selected: ui.tenth ? { e: ui.tenth.e - c.e * 10, n: ui.tenth.n - c.n * 10 } : null,
          prefix: "pad-t",
          label: `Step 2: choose a small square inside ${refFromCells(4, c.e, c.n, map.originE, map.originN) ?? "the main square"}`,
          cellLabel: (col, row) => `Small column ${col + 1} from the west, small row ${row + 1} from the south of the main square`,
          onPick: (cell, focusKey) => {
            ui.tenth = { e: c.e * 10 + cell.e, n: c.n * 10 + cell.n };
            if (ui.status === "wrong") {
              ui.status = "idle";
              ui.feedback = "";
            }
            this.refresh(focusKey);
          }
        });
        padWrap.appendChild(tenthPad);
      } else {
        padWrap.appendChild(h("p", { class: "pad-note" }, "Choose a main square first; the ten-by-ten small-square pad will appear here."));
      }
    }

    box.appendChild(
      h(
        "details",
        {
          class: "pad-details",
          open: padOpen ? true : null,
          ontoggle: (event) => {
            ui.padOpen = (event.currentTarget as HTMLDetailsElement).open;
          }
        },
        h("summary", null, "Grid controls (keyboard)"),
        padWrap
      )
    );

    return box;
  }

  private buildPad(args: {
    size: number;
    selected: { e: number; n: number } | null;
    prefix: string;
    label: string;
    cellLabel: (col: number, row: number) => string;
    onPick: (cell: { e: number; n: number }, focusKey: string) => void;
  }): HTMLElement {
    const { size, selected, prefix, label, cellLabel, onPick } = args;
    const pad = h("div", {
      class: `grid-pad grid-pad-${size}`,
      role: "group",
      "aria-label": label,
      "data-size": String(size),
      onkeydown: (event) => {
        const e = event as KeyboardEvent;
        const target = (e.target as HTMLElement).closest<HTMLElement>(".pad-cell");
        if (!target) return;
        const col = Number(target.getAttribute("data-col"));
        const row = Number(target.getAttribute("data-row"));
        let dc = 0;
        let dr = 0;
        if (e.key === "ArrowLeft") dc = -1;
        else if (e.key === "ArrowRight") dc = 1;
        else if (e.key === "ArrowUp") dr = 1;
        else if (e.key === "ArrowDown") dr = -1;
        else return;
        e.preventDefault();
        const nc = Math.min(size - 1, Math.max(0, col + dc));
        const nr = Math.min(size - 1, Math.max(0, row + dr));
        const next = pad.querySelector<HTMLElement>(`[data-col="${nc}"][data-row="${nr}"]`);
        next?.focus();
      }
    });
    for (let row = size - 1; row >= 0; row--) {
      const rowEl = h("div", { class: "pad-row" });
      for (let col = 0; col < size; col++) {
        const isSel = !!selected && selected.e === col && selected.n === row;
        rowEl.appendChild(
          h("button", {
            type: "button",
            class: `pad-cell${isSel ? " is-selected" : ""}${(col + row) % 2 === 0 ? " alt" : ""}`,
            "aria-pressed": isSel,
            "aria-label": cellLabel(col, row),
            "data-col": String(col),
            "data-row": String(row),
            "data-focus": `${prefix}-${col}-${row}`,
            onclick: () => onPick({ e: col, n: row }, `${prefix}-${col}-${row}`)
          })
        );
      }
      pad.appendChild(rowEl);
    }
    return pad;
  }

  // ---------------------------------------------------------------- actions

  private goTo(index: number, focusKey?: string): void {
    if (index < 0 || index >= this.core.questions.length) return;
    this.summaryOpen = false;
    this.apply({ type: "move", index }, focusKey ?? "prompt");
  }

  private finishPack(): void {
    this.state = reducePractice(this.state, { type: "finish" }, this.core.questions.length);
    this.queueSave();
    this.summaryOpen = true;
    this.refresh("summary-title");
  }

  private skipQuestion(derived: DerivedQuestion, index: number, total: number): void {
    this.state = reducePractice(this.state, { type: "skip", qid: derived.question.id }, total);
    this.queueSave();
    if (index === total - 1) {
      this.finishPack();
    } else {
      this.apply({ type: "move", index: index + 1 }, "prompt");
    }
  }

  private showSolution(derived: DerivedQuestion, ui: UiState): void {
    const q = derived.question;
    ui.reveal = true;
    ui.status = "revealed";
    ui.feedback = "";
    this.apply({ type: "reveal", qid: q.id }, "primary-next");
  }

  private checkAnswer(derived: DerivedQuestion, ui: UiState): void {
    const q = derived.question;
    const item = this.state.items[q.id]!;
    if (ui.status === "correct" || ui.status === "revealed") return;
    if (!canTakeAnotherValidAttempt(item)) return;

    let answer: Answer | null = null;
    if (q.kind === "locate4" || q.kind === "locate6") {
      if (q.kind === "locate4" && ui.coarse) {
        const value = refFromCells(4, ui.coarse.e, ui.coarse.n, derived.map.originE, derived.map.originN);
        if (value) answer = { kind: "grid", value };
      } else if (q.kind === "locate6" && ui.tenth) {
        const value = refFromCells(6, ui.tenth.e, ui.tenth.n, derived.map.originE, derived.map.originN);
        if (value) answer = { kind: "grid", value };
      }
      if (!answer) {
        ui.feedback =
          q.kind === "locate4"
            ? "Choose a grid square on the map or in the grid controls first."
            : "Choose a main square and then a small square on the map or in the grid controls first.";
        this.refresh("answer");
        return;
      }
    } else if (derived.expected.kind === "compass") {
      if (!ui.compass) {
        ui.feedback = "Choose one of the compass directions first.";
        this.refresh("answer");
        return;
      }
      answer = { kind: "compass", value: ui.compass };
    } else {
      const parsed = parseAnswer(ui.draft, derived.expected, derived.responseType);
      if (parsed.state === "invalid") {
        ui.feedback = parsed.issue.message;
        this.refresh("answer");
        return;
      }
      answer = parsed.answer;
    }

    const outcome = evaluateAnswer(derived.question, derived.map, derived.expected, answer);
    this.state = reducePractice(this.state, { type: "validAnswer", qid: q.id, answer, correct: outcome.correct }, this.core.questions.length);
    this.queueSave();
    if (outcome.correct) {
      ui.status = "correct";
      ui.reveal = true;
      ui.feedback = "";
      this.refresh("primary-next");
    } else {
      ui.status = "wrong";
      ui.feedback = feedbackMessage(derived, outcome);
      this.refresh("answer");
    }
  }

  // ---------------------------------------------------------------- summary

  private buildSummary(): HTMLElement {
    const summary = summarizePractice(this.core, this.state);
    const wrap = h("div", { class: "summary-view" });

    const banner = this.memoryBanner();
    if (banner) wrap.appendChild(banner);

    wrap.appendChild(
      h(
        "div",
        { class: "practice-bar" },
        h(
          "div",
          { class: "practice-bar-id" },
          h("p", { class: "practice-bar-title" }, this.options.barTitle ?? packTitle(this.core.config)),
          h("p", { class: "practice-bar-meta" }, packMeta(this.core.config))
        ),
        h(
          "div",
          { class: "practice-bar-actions" },
          ...(this.options.barActions ?? []).map((a) =>
            h(
              "button",
              { type: "button", class: "btn btn-quiet btn-small", "data-focus": `bar-${a.label}`, onclick: a.onClick },
              a.iconName ? h("span", { html: icon(a.iconName, 16) }) : null,
              a.label
            )
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-small",
              "data-focus": "back-to-questions",
              onclick: () => {
                this.summaryOpen = false;
                this.refresh("prompt");
              }
            },
            h("span", { html: icon("left", 16) }),
            "Back to questions"
          )
        )
      )
    );

    wrap.appendChild(
      h(
        "header",
        { class: "summary-head" },
        h("h1", { class: "summary-title", id: "summary-title", tabindex: "-1", "data-focus": "summary-title" }, "Attempt summary"),
        h(
          "p",
          { class: "summary-lead" },
          "The headline count uses only each question’s first checked answer, made before any hint, tool or solution. Support is shown separately, never guessed."
        )
      )
    );

    wrap.appendChild(this.buildSummaryHero(summary));
    wrap.appendChild(
      h(
        "div",
        { class: "summary-columns" },
        this.buildSummarySkills(summary),
        this.buildSummaryReview(summary)
      )
    );

    wrap.appendChild(
      h(
        "div",
        { class: "summary-actions" },
        h(
          "button",
          {
            type: "button",
            class: "btn btn-primary",
            "data-focus": "try-again",
            onclick: () => this.tryAgain()
          },
          h("span", { html: icon("refresh", 17) }),
          "Start a fresh attempt"
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-secondary",
            "data-focus": "review-questions",
            onclick: () => {
              this.summaryOpen = false;
              this.apply({ type: "move", index: 0 }, "prompt");
            }
          },
          "Go to question 1"
        ),
        h("p", { class: "summary-fine" }, "A fresh attempt clears this pack’s saved answers on this device. Printed worksheets and shared links are not affected.")
      )
    );

    return wrap;
  }

  private buildSummaryHero(summary: PracticeSummary): HTMLElement {
    const a = summary.all;
    const chips: { label: string; value: number; tone: string }[] = [
      { label: "Independent, correct", value: a.independentCorrect, tone: "good" },
      { label: "Independent, not yet correct", value: a.independentWrong, tone: "bad" },
      { label: "Supported, correct", value: a.aidedCorrect, tone: "aided" },
      { label: "Supported, not yet correct", value: a.aidedWrong, tone: "bad-soft" },
      { label: "Solution shown", value: a.revealed, tone: "revealed" },
      { label: "Skipped", value: a.skipped, tone: "muted" },
      { label: "Not attempted", value: a.notAttempted, tone: "muted" }
    ];
    return h(
      "section",
      { class: "summary-hero", "aria-label": "Headline result" },
      h(
        "div",
        { class: "summary-big" },
        h("span", { class: "big-num" }, String(summary.independentCorrect)),
        h("span", { class: "big-den" }, ` / ${summary.independentDenominator}`),
        h("p", { class: "big-caption" }, "correct on first answers, with no support")
      ),
      h(
        "div",
        { class: "summary-side" },
        h(
          "ul",
          { class: "summary-chips" },
          ...chips.map((c) =>
            h("li", { class: `stat-chip chip-${c.tone}` }, h("span", { class: "stat-value" }, String(c.value)), h("span", { class: "stat-label" }, c.label))
          )
        ),
        h(
          "p",
          { class: "summary-note" },
          `After any number of tries, ${summary.flags.eventualCorrect} of ${a.total} questions are currently correct. ${plural(summary.flags.laterCorrected, "question")} were corrected after a first wrong answer; ${plural(summary.flags.anySupport, "question")} involved a hint, tool or shown solution.`
        )
      )
    );
  }

  private buildSummarySkills(summary: PracticeSummary): HTMLElement {
    const rows = SKILLS.map((skill: Skill) => {
      const c = summary.perSkill[skill];
      const indepDen = c.independentCorrect + c.independentWrong;
      return h(
        "tr",
        null,
        h("th", { scope: "row" }, SKILL_LABELS[skill]),
        h("td", null, `${c.independentCorrect} / ${indepDen}`),
        h("td", null, String(c.aidedCorrect + c.aidedWrong)),
        h("td", null, String(c.revealed)),
        h("td", null, String(c.skipped + c.notAttempted))
      );
    });
    return h(
      "section",
      { class: "summary-skills", "aria-label": "Results by skill" },
      h("h2", null, "By skill"),
      h(
        "div",
        { class: "table-scroll" },
        h(
          "table",
          { class: "summary-table" },
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              h("th", { scope: "col" }, "Skill"),
              h("th", { scope: "col" }, "Independent correct"),
              h("th", { scope: "col" }, "Used support"),
              h("th", { scope: "col" }, "Shown"),
              h("th", { scope: "col" }, "Skipped or to do")
            )
          ),
          h("tbody", null, ...rows)
        )
      ),
      h(
        "p",
        { class: "summary-fine" },
        "“Used support” counts questions where a hint, working tool or shown solution was used before the first answer, or any tool after it. “Shown” counts questions where the solution was revealed before a first answer."
      )
    );
  }

  private buildSummaryReview(summary: PracticeSummary): HTMLElement {
    void summary;
    const list = h("ol", { class: "review-list" });
    this.core.questions.forEach((q, i) => {
      const item = this.state.items[q.id]!;
      const derived = deriveQuestion(this.core, q.id);
      const cat: ItemCategory = categoryOfItem(item);
      const first = item.firstValid;
      const firstText = first
        ? describeStored(first.answer, derived)
        : item.everRevealed
          ? "No first answer"
          : "Not answered yet";
      list.appendChild(
        h(
          "li",
          { class: `review-row cat-${cat}` },
          h("span", { class: "review-num" }, String(i + 1)),
          h(
            "div",
            { class: "review-main" },
            h("p", { class: "review-prompt" }, derived.prompt),
            h(
              "p",
              { class: "review-meta" },
              `${SKILL_LABELS[derived.skill]} · first answer: ${firstText}${first ? (first.correct ? " (correct)" : " (not correct)") : ""} · ${CATEGORY_LABELS[cat]}`
            )
          ),
          h(
            "button",
            {
              type: "button",
              class: "btn btn-quiet btn-small",
              "data-focus": `review-${i}`,
              onclick: () => this.goTo(i, "prompt")
            },
            "Open"
          )
        )
      );
    });
    return h("section", { class: "summary-review", "aria-label": "Question by question" }, h("h2", null, "Question by question"), list);
  }

  private tryAgain(): void {
    const ok = window.confirm(
      "Start a fresh attempt? This clears the saved answers for this pack on this device and resets every question."
    );
    if (!ok) return;
    this.state = createPracticeState(this.core, this.digest);
    this.ui = {};
    this.summaryOpen = false;
    this.queueSave();
    this.focusTarget = "prompt";
    this.render();
  }
}

function precisionNote(derived: DerivedQuestion): string {
  const e = derived.expected;
  if (e.kind !== "quantity") return "";
  if (e.places === 0) return "Whole number";
  return `${e.places} decimal place${e.places === 1 ? "" : "s"}`;
}

/** Human-readable stored answer for the review list, using inverse grid lookup when possible. */
function describeStored(answer: Answer, derived: DerivedQuestion): string {
  switch (answer.kind) {
    case "grid": {
      const format = answer.value.length === 6 ? 6 : 4;
      const region = inverseRef(answer.value, derived.map.originE, derived.map.originN, format);
      return region ? `${answer.value} (inside this map)` : answer.value;
    }
    case "compass":
      return `${answer.value} (${COMPASS_NAMES[answer.value]})`;
    case "bearing":
      return `${String(answer.degrees).padStart(3, "0")}°`;
    case "quantity": {
      const value = Number(answer.numerator) / Number(answer.denominator);
      return `${Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))} ${answer.unit}`;
    }
  }
}
