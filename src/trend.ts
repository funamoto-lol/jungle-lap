// The trend section: a route's clear time over its completed trials, the
// first trials against the latest, and the same per segment.
import { decimal, t } from "./i18n/index.ts";
import { type Camp, NOISE, campLabel, cellSeconds, clock, dateTime, delta, signed, tile, tileRow } from "./splits.ts";
import type { ChampionFilter } from "./stats.ts";

// Mirrors the Rust types in src-tauri/src/trend.rs and `TrendView` in src-tauri/src/lib.rs.
export type TrendFilter = { route: string | null; champion: ChampionFilter; n: number; reference: string | null };
export type TrendTrial = {
  id: number;
  number: number;
  started_at_ms: number | null;
  champion: string | null;
  clear: number;
  segments: number[];
  excluded: boolean;
};
export type SegmentTrend = {
  camp: Camp;
  first: number | null;
  recent: number | null;
  change: number | null;
  best: number | null;
  reference: number | null;
  recent_vs_reference: number | null;
};
export type Trend = {
  route_id: string;
  references: { id: string; name: string; champion: string | null }[];
  reference_id: string | null;
  trials: TrendTrial[];
  counted: number;
  early_kills: number;
  n: number;
  first: number | null;
  recent: number | null;
  change: number | null;
  best_id: number | null;
  best: number | null;
  latest_id: number | null;
  reference: number | null;
  best_vs_reference: number | null;
  segments: SegmentTrend[];
  champions: string[];
  has_unknown_champion: boolean;
};

/** The choices of how many trials the first and recent averages take. */
export function countOptions(n: number): [string, string][] {
  const counts = [...new Set([1, 2, 3, 5, 10, n])].sort((a, b) => a - b);
  return counts.map((c) => [String(c), t("trend.n.option", { count: c })]);
}

// Without the DOM, so the tests can run it.
function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Seconds in a table cell: the unit is in the column head. */
const secs = cellSeconds;

/**
 * A signed change against one's own earlier runs: no faster / slower colour,
 * which means "against the reference" (DESIGN.md「色」). Noise is grey as in
 * `delta`.
 */
export function change(seconds: number | null): string {
  if (seconds === null) return "";
  const text = signed(seconds);
  return Math.abs(seconds) <= NOISE ? `<span class="even">${text}</span>` : text;
}

/** A trial's date, blank for trials saved before the date was kept. */
export function trialDate(ms: number | null): string {
  return ms === null ? "" : dateTime(ms);
}

/** Round, readable steps for an axis spanning `span` seconds. */
function step(span: number): number {
  for (const s of [1, 2, 5, 10, 15, 30, 60]) if (span / s <= 5) return s;
  return 120;
}

/** What a point on the chart is called, for its tooltip and screen readers. */
function pointLabel(trend: Trend, p: TrendTrial): string {
  const marks = [p.id === trend.best_id ? t("trend.best") : "", p.id === trend.latest_id ? t("trend.latest") : ""].filter(Boolean);
  const head = [`#${p.number}`, trialDate(p.started_at_ms), p.champion ?? "", clock(p.clear)].filter(Boolean).join(" ");
  return marks.length ? t("trend.pointMarks", { head, marks: marks.join(t("sep.list")) }) : head;
}

/**
 * The clear time of each counted trial in the order played, as an SVG
 * `width` px wide: a line through the points, the reference as a dashed
 * line. The best is a double circle and the latest a thick ring, each with
 * its name beside it; an excluded trial leaves a small × on the axis. Each
 * point carries `data-trial`.
 */
export function trendChart(trend: Trend, width: number): string {
  const points = trend.trials.filter((trial) => !trial.excluded);
  if (points.length === 0) return "";
  const height = 230;
  // The right pad holds the reference's name, outside the plot, so it never
  // sits on the points or the y ticks.
  const pad = { left: 52, right: trend.reference === null ? 16 : 64, top: 24, bottom: 32 };
  // Points keep this far from the plot's sides, clear of the tick numbers.
  const inset = 14;
  const plotW = Math.max(width - pad.left - pad.right, 40);
  const plotH = height - pad.top - pad.bottom;
  const values = points.map((p) => p.clear);
  if (trend.reference !== null) values.push(trend.reference);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const margin = Math.max((hi - lo) * 0.1, 1);
  lo -= margin;
  hi += margin;
  const yStep = step(hi - lo);
  lo = Math.floor(lo / yStep) * yStep;
  hi = Math.ceil(hi / yStep) * yStep;
  const first = trend.trials[0].number;
  const last = trend.trials[trend.trials.length - 1].number;
  const spanW = Math.max(plotW - 2 * inset, 0);
  const x = (n: number) => pad.left + inset + (last === first ? spanW / 2 : ((n - first) / (last - first)) * spanW);
  const y = (v: number) => pad.top + ((hi - v) / (hi - lo)) * plotH;
  const f = (v: number) => decimal(v);
  const bottom = pad.top + plotH;

  const yTicks: string[] = [];
  for (let v = lo; v <= hi + 1e-9; v += yStep) {
    yTicks.push(
      `<line class="grid" x1="${pad.left}" x2="${pad.left + plotW}" y1="${f(y(v))}" y2="${f(y(v))}"/>` +
        `<text class="tick" x="${pad.left - 6}" y="${f(y(v) + 4)}" text-anchor="end">${clock(v).replace(/\.0$/, "")}</text>`,
    );
  }
  const xEvery = Math.max(1, Math.ceil((last - first + 1) / Math.max(2, Math.floor(plotW / 48))));
  const xTicks: string[] = [];
  for (let n = first; n <= last; n += xEvery) {
    xTicks.push(`<text class="tick" x="${f(x(n))}" y="${height - 8}" text-anchor="middle">${n}</text>`);
  }
  const reference =
    trend.reference === null
      ? ""
      : `<line class="reference" x1="${pad.left}" x2="${pad.left + plotW}" y1="${f(y(trend.reference))}" y2="${f(y(trend.reference))}"/>` +
        `<text class="reference-label" x="${pad.left + plotW + 6}" y="${f(y(trend.reference) - 3)}" text-anchor="start"><tspan>${escape(t("header.reference"))}</tspan><tspan x="${pad.left + plotW + 6}" dy="1.2em">${clock(trend.reference)}</tspan></text>`;
  const line =
    points.length > 1
      ? `<polyline class="line" points="${points.map((p) => `${f(x(p.number))},${f(y(p.clear))}`).join(" ")}"/>`
      : "";
  // Excluded trials keep their place on the axis, so the gap they leave is explained.
  const gaps = trend.trials
    .filter((trial) => trial.excluded)
    .map(
      (trial) =>
        `<text class="excluded-mark" x="${f(x(trial.number))}" y="${f(bottom - 4)}" text-anchor="middle"><title>${escape(t("trend.excludedMark", { number: trial.number }))}</title>×</text>`,
    )
    .join("");
  const dots = points
    .map((p) => {
      const cx = f(x(p.number));
      const cy = f(y(p.clear));
      const best = p.id === trend.best_id;
      const latest = p.id === trend.latest_id;
      const shape = best
        ? `<circle class="mark-ring" cx="${cx}" cy="${cy}" r="8"/><circle class="mark-fill" cx="${cx}" cy="${cy}" r="4"/>`
        : latest
          ? `<circle class="mark-thick" cx="${cx}" cy="${cy}" r="6"/>`
          : `<circle class="mark" cx="${cx}" cy="${cy}" r="4"/>`;
      const label = pointLabel(trend, p);
      return `<g class="point" data-trial="${p.id}" tabindex="0" role="button" aria-label="${escape(label)}"><title>${escape(t("trend.point.title", { label }))}</title><circle class="hit" cx="${cx}" cy="${cy}" r="12"/><circle class="focus-ring" cx="${cx}" cy="${cy}" r="${best ? 12 : 10}"/>${shape}</g>`;
    })
    .join("");
  // Names of the special points. The best is the lowest point, so the line
  // only rises from it: its name goes below (right of it when that would
  // reach the x axis). The latest's name goes above unless that leaves the plot.
  const names: string[] = [];
  const bestP = points.find((p) => p.id === trend.best_id);
  const latestP = points.find((p) => p.id === trend.latest_id);
  const refY = trend.reference === null ? null : y(trend.reference);
  const name = (p: TrendTrial, text: string, place: "above" | "below") => {
    const px = x(p.number);
    const py = y(p.clear);
    // Below the point; when the reference line runs between the point and the
    // name, the name goes far enough below it that 8px separate the dashes
    // from the glyphs (about 11px above the baseline).
    let below = py + 24;
    if (refY !== null && refY > py && refY < below + 2) below = Math.max(below, refY + 19);
    if (place === "below" && below > bottom - 4) {
      // Beside the point instead; left of it near the right edge, where the reference's name is.
      const left = px > pad.left + plotW - 60;
      names.push(
        `<text class="point-name" x="${f(left ? px - 12 : px + 12)}" y="${f(py + 4)}" text-anchor="${left ? "end" : "start"}">${text}</text>`,
      );
      return;
    }
    const anchor = px > pad.left + plotW - 30 ? "end" : px < pad.left + 30 ? "start" : "middle";
    // A name at the left edge starts at the point's left side, not its centre.
    const nx = anchor === "start" ? px - 8 : anchor === "end" ? px + 8 : px;
    names.push(
      `<text class="point-name" x="${f(nx)}" y="${f(place === "below" ? below : py - 13)}" text-anchor="${anchor}">${text}</text>`,
    );
  };
  if (bestP && latestP && bestP === latestP) name(bestP, escape(t("trend.bestAndLatest")), "below");
  else {
    if (bestP) name(bestP, escape(t("trend.best")), "below");
    if (latestP) name(latestP, escape(t("trend.latest")), y(latestP.clear) - 13 < pad.top - 8 ? "below" : "above");
  }
  return `<svg class="trend-chart" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(t("trend.chart.label"))}">
    ${yTicks.join("")}${xTicks.join("")}
    ${reference}${line}${gaps}${dots}${names.join("")}
  </svg>`;
}

const diff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

/** The numbers above the chart: the recent average and the best against the reference first. */
export function trendTiles(trend: Trend): string {
  if (trend.counted === 0) return "";
  const vsRef = (v: number | null) =>
    trend.reference === null || v === null ? [] : [t("tile.vsRef", { delta: delta(diff(v, trend.reference)) })];
  const tiles: string[] = [];
  if (trend.n > 0) {
    tiles.push(
      tile(t("trend.tile.recent", { count: trend.n }), clock(trend.recent), [
        ...vsRef(trend.recent),
        t("trend.tile.change", { change: change(trend.change) }),
      ]),
    );
  }
  tiles.push(tile(t("tile.best"), clock(trend.best), vsRef(trend.best)));
  if (trend.n > 0) tiles.push(tile(t("trend.tile.first", { count: trend.n }), clock(trend.first)));
  if (trend.reference !== null) tiles.push(tile(t("header.reference"), clock(trend.reference)));
  return tileRow(tiles);
}

/** How many trials are counted, in one or two sentences; the definitions are in the guide. */
export function trendNote(trend: Trend, asked: number): string {
  const excluded = trend.trials.length - trend.counted;
  const items = [
    excluded ? t("trend.note.excluded", { count: excluded }) : "",
    trend.early_kills ? t("trend.note.early", { count: trend.early_kills }) : "",
  ].filter(Boolean);
  const left = items.length ? t("trend.note.left", { items: items.join(t("trend.note.join")) }) : "";
  const parts = [t("trend.note.counted", { count: trend.counted, left })];
  if (trend.counted === 1) parts.push(t("trend.note.one"));
  else if (trend.counted > 1 && trend.n < asked) parts.push(t("trend.note.fewer", { count: trend.counted, n: trend.n }));
  return `<p class="hint">${parts.join(t("sep.between"))}</p>`;
}

/** The segment furthest behind the reference on the recent average, as the next thing to check. */
export function nextSegment(trend: Trend, routeCamps: Camp[]): string {
  if (trend.n === 0) return "";
  let worst = -1;
  trend.segments.forEach((s, i) => {
    const d = s.recent_vs_reference;
    if (d !== null && d > NOISE && (worst < 0 || d > trend.segments[worst].recent_vs_reference!)) worst = i;
  });
  if (worst < 0) {
    return trend.segments.some((s) => s.recent_vs_reference !== null) ? `<p class="loss">${t("trend.next.none")}</p>` : "";
  }
  const s = trend.segments[worst];
  return `<p class="loss">${t("trend.next", {
    segment: `<strong>${segmentName(s.camp, worst, routeCamps)}</strong>`,
    delta: delta(s.recent_vs_reference),
  })}</p>`;
}

function segmentName(camp: Camp, i: number, routeCamps: Camp[]): string {
  return i === 0
    ? t("trend.fromSpawn", { camp: campLabel(camp) })
    : `${campLabel(routeCamps[i - 1] ?? camp)}${t("sep.arrow")}${campLabel(camp)}`;
}

/**
 * Per segment: own averages and best, the reference, then the deltas —
 * against the reference (the main one) and against one's first runs.
 */
export function segmentTable(trend: Trend, routeCamps: Camp[]): string {
  if (trend.counted === 0) return "";
  const hasRef = trend.segments.some((s) => s.reference !== null);
  const n = trend.n;
  const body = trend.segments
    .map(
      (s, i) => `<tr>
        <td class="camp">${i === 0 ? `${campLabel(s.camp)}<span class="count">${t("trend.fromSpawn.suffix")}</span>` : segmentName(s.camp, i, routeCamps)}</td>
        ${n > 0 ? `<td class="group-start">${secs(s.first)}</td><td>${secs(s.recent)}</td>` : ""}
        <td${n > 0 ? "" : ` class="group-start"`}>${secs(s.best)}</td>
        ${hasRef ? `<td class="group-start">${secs(s.reference)}</td>` : ""}
        ${n > 0 && hasRef ? `<td class="group-start primary">${delta(s.recent_vs_reference)}</td>` : ""}
        ${n > 0 ? `<td${hasRef ? "" : ` class="group-start"`}>${change(s.change)}</td>` : ""}
      </tr>`,
    )
    .join("");
  const head = [
    `<th class="camp">${t("col.segment")}</th>`,
    n > 0 ? `<th class="group-start">${t("trend.col.first", { count: n })}</th><th>${t("trend.col.recent", { count: n })}</th>` : "",
    `<th${n > 0 ? "" : ` class="group-start"`} title="${escape(t("trend.col.best.title"))}">${t("trend.col.best")}</th>`,
    hasRef ? `<th class="group-start">${t("trend.col.ref")}</th>` : "",
    n > 0 && hasRef ? `<th class="group-start primary" title="${escape(t("trend.col.vsRef.title"))}">${t("trend.col.vsRef")}</th>` : "",
    n > 0 ? `<th${hasRef ? "" : ` class="group-start"`} title="${escape(t("trend.col.change.title"))}">${t("trend.col.change")}</th>` : "",
  ].join("");
  // Both deltas grey out by the same rule; only the one against the reference
  // is coloured (DESIGN.md「色」), so the legend says why 最初から is black.
  const legend = n === 0 ? "" : `<p class="legend">${t(hasRef ? "trend.legend.ref" : "trend.legend.plain")}</p>`;
  return `<h4>${t("trend.segments.title")}</h4>${nextSegment(trend, routeCamps)}<div class="table-scroll"><table class="trend-segments">
    <thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${legend}`;
}

/** The "集計に入れる" switch of a finished trial; unchecked leaves it out of the stats and the trend. */
export function includeSwitch(id: number, excluded: boolean, label: { text?: string; aria?: string } = {}): string {
  const aria = label.aria ? ` aria-label="${escape(label.aria)}"` : "";
  return `<label class="include" title="${escape(t("include.title"))}"><input type="checkbox" data-include="${id}"${excluded ? "" : " checked"}${aria} />${label.text ? ` ${label.text}` : ""}</label>`;
}

/**
 * Where picking a trial on the trend opens it (src/main.ts `gotoTrial`): a
 * trial of the header's route in the trial history, any other in the
 * recording review. One in the history without a recording is also named in
 * the review, which says it has none (0.3.0's promise, Kiba's check of
 * 62e5c80), but only when the review has no recording open: one being
 * watched is not closed out of sight (review of #27).
 */
export type TrendOpen = "history" | "review" | "both";

export function trendOpen(inHistory: boolean, lacksRecording: boolean, reviewingRecording: boolean): TrendOpen {
  if (!inHistory) return "review";
  return lacksRecording && !reviewingRecording ? "both" : "history";
}

/**
 * Every trial on the trend, newest first, with its clear and segments. The
 * number opens the trial in the section `where` says (whether the review also
 * names one without a recording depends on what it shows, so the title does
 * not promise it); the switch next to it leaves it out of the trend and the stats.
 */
export function trialTable(
  trend: Trend,
  routeCamps: Camp[],
  where: (id: number) => "history" | "review",
  open: boolean,
): string {
  if (trend.trials.length === 0) return "";
  const rows = [...trend.trials]
    .reverse()
    .map((trial) => {
      const marks = [
        trial.excluded ? `<span class="excluded-badge" title="${escape(t("excluded.title"))}">${t("excluded.badge")}</span>` : "",
        trial.id === trend.best_id ? `<span class="trend-badge">${t("trend.best")}</span>` : "",
        trial.id === trend.latest_id ? `<span class="trend-badge">${t("trend.latest")}</span>` : "",
      ].join("");
      const title = t("trend.open.title", { where: t(`trend.where.${where(trial.id)}`) });
      return `<tr data-trend-row="${trial.id}"${trial.excluded ? ` class="excluded"` : ""}>
        <td class="camp"><button type="button" class="link trial-no" data-goto="${trial.id}" title="${escape(title)}">#${trial.number}</button>${marks}</td>
        <td class="include-cell">${includeSwitch(trial.id, trial.excluded, { aria: t("trend.include.aria", { number: trial.number }) })}</td>
        <td class="text">${trialDate(trial.started_at_ms)}</td>
        <td class="text">${escape(trial.champion ?? "")}</td>
        <td class="clear group-start">${clock(trial.clear)}</td>
        ${trial.segments.map((s) => `<td>${decimal(s)}</td>`).join("")}
      </tr>`;
    })
    .join("");
  return `<details class="trend-trials"${open ? " open" : ""}>
    <summary>${t("trend.trials.summary", { count: trend.trials.length })}</summary>
    <div class="table-scroll"><table class="trend-table">
      <thead><tr>
        <th class="camp">${t("trend.col.number")}</th><th class="text" title="${escape(t("trend.col.include.title"))}">${t("include.label")}</th><th class="text">${t("trend.col.date")}</th><th class="text">${t("trend.col.champion")}</th><th class="group-start">${t("trend.col.clear")}</th>
        ${routeCamps
          .map((c) => `<th title="${escape(t("trend.col.campSegment.title", { camp: campLabel(c) }))}">${t("trend.col.campSeconds", { camp: campLabel(c) })}</th>`)
          .join("")}
      </tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </details>`;
}
