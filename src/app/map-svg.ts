import { KEY_TO_LANDMARK } from "../content/content";
import { formatScaled, exactTickRoot, squaredTickDistance } from "../domain/distance";
import { pad2, modelToSvg } from "../domain/grid";
import type { CompassAnswer, MapModel, Point, SymbolId } from "../domain/types";

export const MAP_VB = { w: 760, h: 790, plotX: 80, plotY: 70, plot: 600 } as const;

export type MapSelection = {
  format: 4 | 6;
  coarse?: { e: number; n: number } | undefined;
  tenth?: { e: number; n: number } | undefined;
};

export type MapSolution = {
  region?: { e: number; n: number; size: number } | undefined;
  point?: Point | undefined;
  from?: Point | undefined;
  to?: Point | undefined;
  bearing?: number | undefined;
  compass?: CompassAnswer | undefined;
  line?: boolean | undefined;
  showTenthCell?: { e: number; n: number } | undefined;
};

export type MapRenderOptions = {
  selection?: MapSelection | undefined;
  solution?: MapSolution | null | undefined;
  showTenthOverlay?: boolean | undefined;
  tenthCell?: { e: number; n: number } | undefined;
  aidCompassAt?: Point | undefined;
  aidBearingAt?: Point | undefined;
  rulerLine?: { from: Point; to: Point; ticks: number } | undefined;
  zoomViewBox?: string | undefined;
  interactive?: boolean | undefined;
  compact?: boolean | undefined;
  idSuffix?: string | undefined;
};

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function plotDisplay(px: number, py: number): { x: number; y: number } {
  return { x: MAP_VB.plotX + px, y: MAP_VB.plotY + py };
}

export function modelToDisplay(point: Point): { x: number; y: number } {
  const plot = modelToSvg(point);
  return plotDisplay(plot.x, plot.y);
}

export function zoomToCoarseCell(cellE: number, cellN: number): string {
  const plotX = MAP_VB.plotX + cellE * 100;
  const plotY = MAP_VB.plotY + (5 - cellN) * 100;
  const cx = plotX + 50;
  const cy = plotY + 50;
  const size = 180;
  const x = Math.max(0, Math.min(MAP_VB.w - size, cx - size / 2));
  const y = Math.max(0, Math.min(MAP_VB.h - size, cy - size / 2));
  return `${x} ${y} ${size} ${size}`;
}

function symbolMarkup(symbol: SymbolId): string {
  switch (symbol) {
    case "school":
      return `<path d="M${-5} ${4} V${-2} L0 ${-6} L5 ${-2} V4 Z M${-1.5} ${4} V0 H1.5 V4" class="sym-line"/>`;
    case "library":
      return `<path d="M${-5.5} ${-4} Q${-2.5} ${-5.5} 0 ${-3.5} Q2.5 ${-5.5} 5.5 ${-4} V4 Q2.5 ${2.5} 0 4 Q${-2.5} ${2.5} ${-5.5} 4 Z M0 ${-3.5} V4" class="sym-line"/>`;
    case "park":
      return `<path d="M0 ${-5.5} C4 ${-2} 5.5 1 2.5 4 H${-2.5} C${-5.5} 1 ${-4} ${-2} 0 ${-5.5} Z M0 4 V6" class="sym-line"/>`;
    case "hall":
      return `<path d="M${-5.5} ${4} V${-1} H${-4} V${-4} H4 V${-1} H5.5 V4 Z M${-2} ${4} V0 H2 V4 M0 ${-6} V${-4}" class="sym-line"/>`;
    case "garden":
      return `<circle cx="${-3}" cy="${-2.5}" r="1.8" class="sym-line"/><circle cx="3" cy="${-2.5}" r="1.8" class="sym-line"/><circle cx="${-3}" cy="2.5" r="1.8" class="sym-line"/><circle cx="3" cy="2.5" r="1.8" class="sym-line"/><path d="M0 ${-5} V5" class="sym-line"/>`;
    case "tower":
      return `<path d="M${-3.5} ${5} L${-2} ${-2} H${-3} V${-5} H${-1} V${-3.5} H1 V${-5} H3 V${-2} H2 L3.5 5 Z M${-1} 5 V1.5 H1 V5" class="sym-line"/>`;
    case "market":
      return `<path d="M${-5} ${-3} H5 L6 0 H${-6} Z M${-4} 0 V5 H4 V0 M${-2} ${-3} V0 M2 ${-3} V0" class="sym-line"/>`;
  }
}

function tenthGridMarkup(selectedCell?: { e: number; n: number }): string {
  const paths: string[] = [];
  if (selectedCell) {
    const x0 = selectedCell.e * 100;
    const y0 = (5 - selectedCell.n) * 100;
    for (let i = 1; i < 10; i++) {
      const x = x0 + i * 10;
      const y = y0 + i * 10;
      paths.push(`M${x} ${y0} V${y0 + 100}`);
      paths.push(`M${x0} ${y} H${x0 + 100}`);
    }
  } else {
    for (let i = 1; i < 60; i++) {
      if (i % 10 === 0) continue;
      paths.push(`M${i * 10} 0 V600`);
      paths.push(`M0 ${i * 10} H600`);
    }
  }
  return `<path d="${paths.join(" ")}" class="tenth-grid"/>`;
}

function regionRect(region: { e: number; n: number; size: number }, className: string, extra = ""): string {
  const x = region.e;
  const y = 600 - region.n - region.size;
  return `<rect x="${x}" y="${y}" width="${region.size}" height="${region.size}" class="${className}" ${extra}/>`;
}

function pointOverlay(point: Point, className: string, size: number): string {
  const x = point.e;
  const y = 600 - point.n;
  return `<circle cx="${x}" cy="${y}" r="${size}" class="${className}"/>`;
}

function compassRingMarkup(origin: Point, bearing: boolean): string {
  const x = origin.e;
  const y = 600 - origin.n;
  const r = 46;
  const ticks: string[] = [];
  const labelEvery = bearing ? 3 : 6; // bearing: every 45°? 24 ticks at 15°; labels at 0,3,6...
  for (let i = 0; i < 24; i++) {
    const deg = i * 15;
    const rad = (deg * Math.PI) / 180;
    const len = i % 3 === 0 ? 6 : 3;
    const x1 = x + Math.sin(rad) * (r - len);
    const y1 = y - Math.cos(rad) * (r - len);
    const x2 = x + Math.sin(rad) * r;
    const y2 = y - Math.cos(rad) * r;
    ticks.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="aid-tick"/>`);
    if (i % labelEvery === 0) {
      const lx = x + Math.sin(rad) * (r + 12);
      const ly = y - Math.cos(rad) * (r + 12);
      const label = bearing ? `${deg}` : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][i / 3] ?? "";
      ticks.push(`<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" class="aid-label">${label}</text>`);
    }
  }
  const ray = bearing
    ? `<line x1="${x}" y1="${y}" x2="${x}" y2="${y - 72}" class="aid-north-ray"/><path d="M${x} ${y} L${x + r} ${y} A${r} ${r} 0 0 1 ${(x + Math.sin(Math.PI / 4) * r).toFixed(1)} ${(y - Math.cos(Math.PI / 4) * r).toFixed(1)}" class="aid-clockwise"/>`
    : "";
  return `<g class="aid-guide" aria-hidden="true"><circle cx="${x}" cy="${y}" r="${r}" class="aid-ring"/>${ticks.join("")}${ray}</g>`;
}

function bearingArcMarkup(from: Point, to: Point, bearing: number): string {
  const x = from.e;
  const y = 600 - from.n;
  const r = 42;
  const rad = (bearing * Math.PI) / 180;
  const ex = x + Math.sin(rad) * r;
  const ey = y - Math.cos(rad) * r;
  const large = bearing > 180 ? 1 : 0;
  const arc =
    bearing === 0
      ? ""
      : `<path d="M${x} ${y - r} A${r} ${r} 0 ${large} 1 ${ex.toFixed(2)} ${ey.toFixed(2)}" class="solution-arc"/>`;
  return `<g class="solution-bearing" aria-hidden="true">
    <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 82}" class="solution-north"/>
    <line x1="${x}" y1="${y}" x2="${to.e}" y2="${600 - to.n}" class="solution-line"/>
    <line x1="${x}" y1="${y}" x2="${ex.toFixed(2)}" y2="${ey.toFixed(2)}" class="solution-bear-ray"/>
    ${arc}
  </g>`;
}

export function renderMapSvg(map: MapModel, options: MapRenderOptions = {}): string {
  const suffix = options.idSuffix ?? "main";
  const viewBox = options.zoomViewBox ?? `0 0 ${MAP_VB.w} ${MAP_VB.h}`;
  const titleId = `map-title-${suffix}`;
  const themeClass = `theme-${map.themeId}`;

  const decor = `<g class="map-decor" aria-hidden="true">
    <ellipse cx="150" cy="430" rx="120" ry="70" class="decor-blob"/>
    <ellipse cx="470" cy="150" rx="95" ry="55" class="decor-blob"/>
    <circle cx="430" cy="470" r="44" class="decor-ring"/>
  </g>`;

  const gridLines: string[] = [];
  for (let i = 0; i <= 6; i++) {
    const p = i * 100;
    gridLines.push(`M${p} 0 V600`);
    gridLines.push(`M0 ${p} H600`);
  }

  const labels: string[] = [];
  for (let col = 0; col < 6; col++) {
    const label = pad2(map.originE + col);
    const x = MAP_VB.plotX + col * 100 + 50;
    const yBottom = MAP_VB.plotY + 600 + 24;
    labels.push(`<text x="${x}" y="${yBottom}" text-anchor="middle" class="border-label easting-label">${label}</text>`);
    labels.push(`<text x="${x}" y="${MAP_VB.plotY - 12}" text-anchor="middle" class="border-label top-label">${label}</text>`);
  }
  for (let north = 0; north < 6; north++) {
    const label = pad2(map.originN + north);
    const y = MAP_VB.plotY + (5 - north) * 100 + 50;
    labels.push(`<text x="${MAP_VB.plotX - 14}" y="${y + 4}" text-anchor="end" class="border-label northing-label">${label}</text>`);
    labels.push(`<text x="${MAP_VB.plotX + 600 + 14}" y="${y + 4}" text-anchor="start" class="border-label right-label">${label}</text>`);
  }

  let minor = "";
  if (options.showTenthOverlay) minor += tenthGridMarkup(options.tenthCell);
  else if (options.solution?.showTenthCell) minor += tenthGridMarkup(options.solution.showTenthCell);

  let selection = "";
  const sel = options.selection;
  if (sel?.coarse) {
    const region = { e: sel.coarse.e * 100, n: sel.coarse.n * 100, size: 100 };
    selection += regionRect(region, "selected-region", `data-role="coarse-selection"`);
  }
  if (sel?.tenth) {
    const region = { e: sel.tenth.e * 10, n: sel.tenth.n * 10, size: 10 };
    selection += regionRect(region, "selected-region selected-tenth", `data-role="tenth-selection"`);
  }

  let aids = "";
  if (options.aidCompassAt) aids += compassRingMarkup(options.aidCompassAt, false);
  if (options.aidBearingAt) aids += compassRingMarkup(options.aidBearingAt, true);

  let solution = "";
  const sol = options.solution;
  if (sol) {
    if (sol.region) solution += regionRect(sol.region, "solution-region");
    if (sol.from && sol.to) {
      if (typeof sol.bearing === "number") {
        solution += bearingArcMarkup(sol.from, sol.to, sol.bearing);
      } else {
        const a = modelToSvg(sol.from);
        const b = modelToSvg(sol.to);
        solution += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="solution-line ${sol.line ? "solution-distance-line" : ""}"/>`;
      }
    }
    if (sol.point) solution += pointOverlay(sol.point, "solution-point", 17);
  }

  let ruler = "";
  if (options.rulerLine) {
    const a = modelToSvg(options.rulerLine.from);
    const b = modelToSvg(options.rulerLine.to);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    ruler = `<g class="ruler-overlay" aria-hidden="true">
      <line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="ruler-line"/>
      <rect x="${mx - 52}" y="${my - 28}" width="104" height="20" rx="3" class="ruler-label-bg"/>
      <text x="${mx}" y="${my - 14}" text-anchor="middle" class="ruler-label">≈ ${formatScaled(options.rulerLine.ticks, 2)} squares</text>
    </g>`;
  }

  const landmarks = map.landmarks
    .map((lm) => {
      const x = lm.point.e;
      const y = 600 - lm.point.n;
      const def = KEY_TO_LANDMARK[lm.nameKey];
      return `<g class="landmark" data-landmark="${lm.id}" transform="translate(${x} ${y})">
        <circle r="9.5" class="landmark-disc"/>
        ${symbolMarkup(lm.symbol)}
        <circle r="2.3" class="landmark-anchor"/>
        <text x="11" y="-8" class="landmark-id">${lm.id}</text>
        <title>${esc(`${def?.name ?? "Landmark"} (${lm.id}) anchor point`)}</title>
      </g>`;
    })
    .join("");

  const scaleX = MAP_VB.plotX;
  const scaleY = MAP_VB.plotY + 600 + 58;
  const bar = `<g class="scale-bar" aria-label="Scale bar: one grid square equals ${map.metresPerCell} metres">
    <line x1="${scaleX}" y1="${scaleY}" x2="${scaleX + 100}" y2="${scaleY}" class="scale-line"/>
    <line x1="${scaleX}" y1="${scaleY - 6}" x2="${scaleX}" y2="${scaleY + 6}" class="scale-tick"/>
    <line x1="${scaleX + 100}" y1="${scaleY - 6}" x2="${scaleX + 100}" y2="${scaleY + 6}" class="scale-tick"/>
    <line x1="${scaleX + 50}" y1="${scaleY - 4}" x2="${scaleX + 50}" y2="${scaleY + 4}" class="scale-tick"/>
    <text x="${scaleX + 50}" y="${scaleY + 21}" text-anchor="middle" class="scale-text">1 grid square = ${map.metresPerCell} m</text>
  </g>`;

  const north = `<g class="north-arrow" transform="translate(736 74)" aria-label="North is up">
    <path d="M0 -34 L11 8 L0 0 L-11 8 Z" class="north-fill"/>
    <text x="0" y="26" text-anchor="middle" class="north-label">N</text>
  </g>`;

  const title = `<text x="${MAP_VB.plotX}" y="38" class="map-title">${esc(map.themeId === "field" ? "Alder Vale" : map.themeId === "town" ? "Heather Cross" : "Lark Meadow")}</text>
    <text x="${MAP_VB.plotX + 600}" y="38" text-anchor="end" class="map-kicker">Fictional practice map · ${map.id}</text>`;

  const interactiveAttrs = options.interactive ? `data-plot-interactive="true" tabindex="0"` : "";
  const desc = options.interactive
    ? "Interactive fictional map. Click a square to select it, or use the grid controls beside the question."
    : "Fictional local grid map with six named landmarks, north arrow and scale bar.";

  return `<svg class="map-svg ${themeClass}" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet" role="img" aria-labelledby="${titleId}" data-map-id="${map.id}" data-zoom="${options.zoomViewBox ? "true" : "false"}">
    <title id="${titleId}">${esc(`${options.interactive ? "Interactive" : ""} fictional practice map ${map.id}, north up, 6 by 6 grid`)}</title>
    <desc>${esc(desc)}</desc>
    <rect x="0" y="0" width="${MAP_VB.w}" height="${MAP_VB.h}" class="map-paper"/>
    <g class="map-furniture">${title}${north}${bar}</g>
    <g id="plot-group-${suffix}" class="plot-group" transform="translate(${MAP_VB.plotX} ${MAP_VB.plotY})" data-plot-group="true" ${interactiveAttrs} aria-label="${esc(desc)}">
      <rect x="0" y="0" width="600" height="600" class="plot-bg"/>
      ${decor}
      <path d="${gridLines.join(" ")}" class="grid-lines"/>
      ${minor}
      ${selection}
      ${aids}
      ${solution}
      ${ruler}
      <g class="landmarks">${landmarks}</g>
    </g>
    <g class="labels-outside">${labels.join("")}</g>
  </svg>`;
}

/**
 * Ruler reading: straight-line length in grid squares, scaled by 100 and rounded
 * half-up to two decimals. One grid square is 100 ticks, so this is the exact
 * integer tick root when the length is rational, otherwise √S rounded to a tick.
 */
export function rulerSquaresScaled(from: Point, to: Point): number {
  const S = squaredTickDistance(to.e - from.e, to.n - from.n);
  if (S === 0) return 0;
  const root = exactTickRoot(S);
  if (root !== null) return root;
  return Math.round(Math.sqrt(S));
}

export function rulerDisplayCells(from: Point, to: Point): string {
  return formatScaled(rulerSquaresScaled(from, to), 2);
}
