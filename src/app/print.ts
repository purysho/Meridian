import { SKILL_LABELS, THEMES } from "../content/content";
import { deriveQuestion } from "../domain/question";
import type { ActivityEnvelope, DerivedQuestion } from "../domain/types";
import { APP_VERSION } from "../domain/version";
import { h } from "./dom";
import { icon } from "./icons";
import { packMeta, packTitle, plural } from "./labels";
import { renderMapSvg } from "./map-svg";

export type PrintActions = {
  onBack: () => void;
  onPrint: () => void;
};

function answerLineHint(derived: DerivedQuestion): string {
  const q = derived.question;
  const e = derived.expected;
  switch (q.kind) {
    case "read4":
      return "Four-figure reference";
    case "read6":
      return "Six-figure reference";
    case "locate4":
      return "Name the main grid square by its south-west corner";
    case "locate6":
      return "Name the small square by its south-west corner";
    case "compass":
      return q.mode === 4 ? "N, E, S or W" : "Choose one of the eight compass points";
    case "bearing":
      return "Three-figure bearing, in degrees";
    case "ratio_ground":
    case "ratio_map":
    case "distance":
    case "scale_bar":
      return `Answer in ${e.kind === "quantity" ? e.unit : ""}${e.kind === "quantity" && e.places > 0 ? `, to ${e.places} decimal place${e.places === 1 ? "" : "s"}` : ""}`;
  }
}

/**
 * Print layouts are deliberately plain: A4 pages, dark text on white, one map
 * per page, and a separate answer key document so the key never rides along
 * with the student worksheet.
 */
export function buildPrintPages(envelope: ActivityEnvelope, kind: "worksheet" | "key", actions: PrintActions): HTMLElement {
  const core = envelope.core;
  const config = core.config;
  const title = packTitle(config);
  const pageCount = core.maps.length;
  const root = h("div", { class: "print-root" });

  root.appendChild(
    h(
      "div",
      { class: "print-toolbar no-print" },
      h(
        "button",
        { type: "button", class: "btn btn-quiet", "data-focus": "print-back", onclick: actions.onBack },
        h("span", { html: icon("left", 17) }),
        "Back to pack"
      ),
      h(
        "p",
        { class: "print-toolbar-title" },
        kind === "worksheet" ? `Student worksheet · ${title}` : `Answer key · ${title}`
      ),
      h(
        "button",
        { type: "button", class: "btn btn-primary", "data-focus": "print-now", onclick: actions.onPrint },
        h("span", { html: icon("print", 17) }),
        "Print"
      )
    )
  );
  root.appendChild(
    h(
      "p",
      { class: "print-tip no-print" },
      kind === "worksheet"
        ? "A4 portrait. Each map and its questions print on one page. Print the answer key separately — it is a different view and is never linked from a standalone copy."
        : "A4 portrait. The key shows each answer with the key working step. Keep it away from the student worksheet."
    )
  );

  const pages = h("div", { class: "print-pages" });
  core.maps.forEach((map, mapIndex) => {
    const questions = core.questions.filter((q) => q.mapId === map.id);
    const pageNo = mapIndex + 1;
    const frame = h("div", { class: `print-map print-map-${kind}`, html: renderMapSvg(map, { idSuffix: `print-${kind}-${map.id}` }) });

    const head = h(
      "header",
      { class: "print-head" },
      h(
        "div",
        { class: "print-head-left" },
        h("p", { class: "print-kicker" }, kind === "worksheet" ? "Meridian · map skills worksheet" : "Meridian · answer key — teacher copy"),
        h("h1", null, title),
        h("p", { class: "print-sub" }, `${packMeta(config)} · Map ${map.id} of ${core.maps.length} · ${THEMES[map.themeId].title} · Fictional map`)
      ),
      kind === "worksheet"
        ? h(
            "div",
            { class: "print-fields" },
            h("p", null, "Name ", h("span", { class: "write-line write-line-long" })),
            h("p", null, "Date ", h("span", { class: "write-line write-line-mid" }))
          )
        : h("div", { class: "print-key-badge" }, "Key")
    );

    const body =
      kind === "worksheet"
        ? h(
            "ol",
            { class: "print-questions" },
            questions.map((q, qi) =>
              h(
                "li",
                null,
                h(
                  "div",
                  { class: "print-q-text" },
                  h("span", { class: "print-q-num" }, `${qi + 1 + mapIndex * 5}.`),
                  h("div", null, h("p", { class: "print-prompt" }, deriveQuestion(core, q.id).prompt), h("p", { class: "print-q-hint" }, `${SKILL_LABELS[deriveQuestion(core, q.id).skill]} · ${answerLineHint(deriveQuestion(core, q.id))}`))
                ),
                h("div", { class: "print-answer-line" }, h("span", { class: "print-answer-label" }, "Answer"), h("span", { class: "write-line write-line-answer" }))
              )
            )
          )
        : h(
            "ol",
            { class: "print-key-list" },
            questions.map((q, qi) => {
              const d = deriveQuestion(core, q.id);
              const steps = d.explanation.slice(0, 3);
              return h(
                "li",
                null,
                h(
                  "div",
                  { class: "print-key-num" },
                  h("span", null, `${qi + 1 + mapIndex * 5}.`),
                  h("span", { class: "print-key-qid" }, q.id)
                ),
                h(
                  "div",
                  { class: "print-key-body" },
                  h("p", { class: "print-key-answer" }, h("strong", null, "Answer: "), d.answerLine),
                  h("p", { class: "print-key-prompt" }, d.prompt),
                  h("ol", { class: "print-key-steps" }, steps.map((s) => h("li", null, s)))
                )
              );
            })
          );

    pages.appendChild(
      h(
        "article",
        { class: `print-page print-page-${kind}`, "aria-label": `${kind === "worksheet" ? "Worksheet" : "Answer key"} page ${pageNo} of ${pageCount}` },
        head,
        frame,
        body,
        h(
          "footer",
          { class: "print-foot" },
          h("span", null, `Meridian ${APP_VERSION} · ${plural(core.questions.length, "question")} · seed ${config.seed}`),
          h("span", null, `digest ${envelope.digest.slice(0, 16)}… · page ${pageNo} of ${pageCount}`)
        )
      )
    );
  });

  root.appendChild(pages);
  return root;
}
