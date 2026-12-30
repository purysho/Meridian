import { SKILL_LABELS, THEMES } from "../content/content";
import { deriveQuestion } from "../domain/question";
import type { ActivityEnvelope } from "../domain/types";
import { h, replaceChildren } from "./dom";
import { icon } from "./icons";
import { packMeta, packTitle } from "./labels";
import { renderMapSvg } from "./map-svg";
import { solutionFor } from "./student";

export type BoardView = {
  el: HTMLElement;
  destroy(): void;
};

/** Full-screen classroom projection: one map and one question at a time, answers hidden until asked for. */
export function buildBoardView(envelope: ActivityEnvelope, opts: { onExit: () => void }): BoardView {
  const core = envelope.core;
  const total = core.questions.length;
  let index = 0;
  let revealed = false;

  const el = h("div", { class: "board" });

  const render = (): void => {
    const q = core.questions[index]!;
    const derived = deriveQuestion(core, q.id);
    const map = derived.map;
    const svg = renderMapSvg(map, {
      idSuffix: "board",
      interactive: false,
      solution: revealed ? solutionFor(derived) : undefined
    });

    const top = h(
      "header",
      { class: "board-bar" },
      h(
        "div",
        { class: "board-id" },
        h("span", { class: "board-brand", html: icon("compass", 22) }),
        h("div", null, h("strong", null, packTitle(core.config)), h("span", null, `${packMeta(core.config)} · ${THEMES[map.themeId].title}`))
      ),
      h(
        "div",
        { class: "board-controls" },
        h(
          "button",
          {
            type: "button",
            class: "btn btn-board btn-small",
            disabled: index === 0,
            "data-focus": "board-prev",
            onclick: () => {
              if (index > 0) {
                index -= 1;
                revealed = false;
                render();
                focus("board-prev");
              }
            }
          },
          h("span", { html: icon("left", 17) }),
          "Previous"
        ),
        h(
          "button",
          {
            type: "button",
            class: `btn btn-board-light btn-small${revealed ? " is-on" : ""}`,
            "aria-pressed": revealed,
            "data-focus": "board-reveal",
            onclick: () => {
              revealed = !revealed;
              render();
              focus("board-reveal");
            }
          },
          h("span", { html: icon("eye", 17) }),
          revealed ? "Hide answer" : "Show answer"
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-board btn-small",
            disabled: index === total - 1,
            "data-focus": "board-next",
            onclick: () => {
              if (index < total - 1) {
                index += 1;
                revealed = false;
                render();
                focus("board-next");
              }
            }
          },
          "Next",
          h("span", { html: icon("right", 17) })
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn btn-board-ghost btn-small",
            "data-focus": "board-exit",
            onclick: () => opts.onExit()
          },
          "Exit board"
        )
      )
    );

    const answer = revealed
      ? h(
          "div",
          { class: "board-answer", role: "status" },
          h("p", { class: "board-answer-label" }, "Answer"),
          h("p", { class: "board-answer-value" }, derived.answerLine),
          h("p", { class: "board-answer-step" }, derived.explanation[1] ?? derived.explanation[0] ?? "")
        )
      : h("p", { class: "board-waiting" }, "Work it out first. The answer and one working step appear here when you choose Show answer.");

    replaceChildren(
      el,
      top,
      h(
        "main",
        { class: "board-stage" },
        h("div", { class: "board-map" }, h("div", { class: "board-sheet", html: svg })),
        h(
          "section",
          { class: "board-q", "aria-label": "Current question" },
          h(
            "p",
            { class: "board-meta" },
            h("span", { class: `skill-tag skill-${derived.skill}` }, SKILL_LABELS[derived.skill]),
            h("span", { class: "board-count" }, `Question ${index + 1} of ${total}`),
            h("span", { class: "board-qid" }, `${map.id} · ${q.id}`)
          ),
          h("h1", { class: "board-prompt", tabindex: "-1", "data-focus": "board-prompt" }, derived.prompt),
          answer,
          h("p", { class: "board-keys" }, "Keys: ← and → move between questions, R shows or hides the answer, Esc leaves the board.")
        )
      )
    );
  };

  const focus = (key: string): void => {
    const target = el.querySelector<HTMLElement>(`[data-focus="${key}"]`);
    target?.focus();
  };

  const onKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!document.body.contains(el)) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    if (event.key === "ArrowRight") {
      if (index < total - 1) {
        index += 1;
        revealed = false;
        render();
      }
    } else if (event.key === "ArrowLeft") {
      if (index > 0) {
        index -= 1;
        revealed = false;
        render();
      }
    } else if (event.key === "r" || event.key === "R") {
      revealed = !revealed;
      render();
    } else if (event.key === "Escape") {
      opts.onExit();
    }
  };
  window.addEventListener("keydown", onKey);

  render();
  return {
    el,
    destroy: () => window.removeEventListener("keydown", onKey)
  };
}
