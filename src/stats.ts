// The stats section: per-camp personal best, mean and spread of the route's trials.
import { decimal, t, type PlainKey } from "./i18n/index.ts";
import { type Camp, campLabel, cellSeconds, clock, delta, duration, escapeAttr, tile, tileRow } from "./splits.ts";

// Mirrors the Rust types in src-tauri/src/stats.rs.
export type ChampionFilter = "all" | "unknown" | { is: string };
export type Period = "all" | "today" | { last: number };
export type StatsFilter = { champion: ChampionFilter; period: Period; include_aborted: boolean };
export type Summary = { count: number; best: number; mean: number; sd: number | null };
export type CampStats = {
  camp: Camp;
  kill: Summary | null;
  segment: Summary | null;
  travel: Summary | null;
  fight: Summary | null;
  ref_kill: number | null;
  ref_segment: number | null;
  kill_mean_delta: number | null;
  kill_best_delta: number | null;
  segment_mean_delta: number | null;
};
export type Stats = {
  trials: number;
  aborted: number;
  early_kills: number;
  /** Trials left out by hand ("集計から外す"). */
  excluded: number;
  rows: CampStats[];
  most_variable: number | null;
  champions: string[];
  has_unknown_champion: boolean;
};

/** The choices of the period filter, as select values. */
export function periods(): [string, string][] {
  return [
    ["all", t("common.all")],
    ["today", t("period.today")],
    ["last:10", t("period.last", { count: 10 })],
    ["last:30", t("period.last", { count: 30 })],
  ];
}

export function periodValue(period: Period): string {
  return typeof period === "string" ? period : `last:${period.last}`;
}

export function parsePeriod(value: string): Period {
  if (value === "today") return "today";
  const last = /^last:(\d+)$/.exec(value);
  return last ? { last: Number(last[1]) } : "all";
}

export function championValue(champion: ChampionFilter): string {
  return typeof champion === "string" ? champion : `is:${champion.is}`;
}

export function parseChampion(value: string): ChampionFilter {
  if (value === "unknown") return "unknown";
  return value.startsWith("is:") ? { is: value.slice(3) } : "all";
}

/** The champion filter's choices: all, each champion seen, and unknown when some trial has none. */
export function championOptions(
  stats: Pick<Stats, "champions" | "has_unknown_champion">,
  selected: ChampionFilter,
): [string, string][] {
  const names = [...stats.champions];
  if (typeof selected !== "string" && !names.includes(selected.is)) names.push(selected.is);
  const options: [string, string][] = [["all", t("common.all")], ...names.map((n): [string, string] => [`is:${n}`, n])];
  if (stats.has_unknown_champion || selected === "unknown") options.push(["unknown", t("common.unknown")]);
  return options;
}

/**
 * "±1.4" in a table cell (the unit is in the head), "±1.4 秒" in a sentence,
 * or a dash when one value has no spread.
 */
export function spread(s: Summary | null, unit = false): string {
  if (!s) return "";
  if (s.sd === null) return `<span class="gap" title="${escapeAttr(t("stats.spread.one"))}">—</span>`;
  return t(unit ? "stats.spreadSeconds" : "stats.spread", { sd: decimal(s.sd) });
}

/** Mean ± spread of a part that only some trials have, with how many: "2.1 ±0.4（3 件）". */
function partCell(s: Summary | null, of: number): string {
  if (!s) return of ? `<span class="gap" title="${escapeAttr(t("stats.part.none"))}">—</span>` : "";
  const sd = s.sd === null ? "" : ` ±${decimal(s.sd)}`;
  return `${cellSeconds(s.mean)}${sd}<span class="count">${t("stats.count", { count: s.count })}</span>`;
}

/**
 * Whose trials are counted, in one or two sentences (DESIGN.md 原則 6): the
 * period and the counts, then what is left out. How "last N" counts and what
 * a camp's count means are in the guide.
 */
export function countLine(stats: Stats, filter: StatsFilter): string {
  const completed = stats.trials - stats.aborted;
  const period =
    typeof filter.period !== "string"
      ? t("stats.line.last", { count: filter.period.last })
      : filter.period === "today"
        ? t("stats.line.today")
        : "";
  const aborted = filter.include_aborted ? t("stats.line.aborted", { count: stats.aborted }) : "";
  // Named as on the trial's badge. Counting completed trials only, such a
  // trial is never completed, so it is left out whole.
  const { excluded, early_kills: early } = stats;
  const left =
    excluded && early
      ? t(filter.include_aborted ? "stats.line.excludedEarlyAborted" : "stats.line.excludedEarly", { excluded, early })
      : excluded
        ? t("stats.line.excluded", { count: excluded })
        : early
          ? t(filter.include_aborted ? "stats.line.earlyAborted" : "stats.line.early", { count: early })
          : "";
  return `<p class="hint">${t("stats.line", { period, completed, aborted, left })}</p>`;
}

/**
 * Overall time (the last camp's kill) as tiles, the same as the trend's: the
 * mean against the reference first, then the best, then the reference.
 */
function totalTiles(rows: CampStats[], hasRef: boolean): string {
  const last = rows[rows.length - 1];
  const total = last?.kill;
  // Only aborted trials are counted here (a completed one reaches the last
  // camp): why it is empty, then what to do (DESIGN.md「空の状態」).
  if (!total) return `<p class="hint">${t("stats.total.none")}</p>`;
  const vsRef = (d: number | null) => (hasRef ? [t("tile.vsRef", { delta: delta(d) })] : []);
  const tiles = [
    tile(t("stats.tile.mean", { count: total.count }), clock(total.mean), [
      ...vsRef(last.kill_mean_delta),
      t("stats.tile.spread", { spread: spread(total, true) }),
    ]),
    tile(t("tile.best"), clock(total.best), vsRef(last.kill_best_delta)),
  ];
  if (hasRef && last.ref_kill !== null) tiles.push(tile(t("header.reference"), clock(last.ref_kill)));
  return `<p class="tiles-caption">${t("stats.total.caption", { camp: campLabel(last.camp) })}</p>${tileRow(tiles)}`;
}

/** Names the camp whose segment varies the most. */
function variableLine(stats: Stats): string {
  if (stats.most_variable === null) {
    return stats.trials ? `<p class="hint">${t("stats.variable.few")}</p>` : "";
  }
  const row = stats.rows[stats.most_variable];
  const segment = row.segment!;
  return `<p class="loss">${t("stats.variable", {
    camp: `<strong>${campLabel(row.camp)}</strong>`,
    spread: spread(segment, true),
    mean: duration(segment.mean),
    best: duration(segment.best),
  })}</p>`;
}

export function statsBody(stats: Stats, filter: StatsFilter): string {
  if (stats.trials === 0) {
    // Why it is empty, then what to do, a sentence each (DESIGN.md「空の状態」).
    return `<p class="hint">${t(filter.include_aborted ? "stats.empty" : "stats.emptyCompleted")}</p>`;
  }
  const hasRef = stats.rows.some((r) => r.ref_kill !== null);
  const body = stats.rows
    .map((r, i) => {
      const kill = r.kill;
      const segment = r.segment;
      const count = kill?.count ?? 0;
      const most = i === stats.most_variable;
      // The camp is named in the line above the table; the row only gets a bar.
      return `<tr${most ? ` data-most-variable title="${escapeAttr(t("stats.mostVariable"))}"` : ""}>
        <td class="camp">${campLabel(r.camp)}</td>
        <td>${count}</td>
        <td class="group-start">${kill ? clock(kill.best) : ""}</td>
        <td>${kill ? clock(kill.mean) : ""}</td>
        <td>${spread(kill)}</td>
        ${hasRef ? `<td class="primary">${delta(r.kill_mean_delta)}</td><td>${delta(r.kill_best_delta)}</td>` : ""}
        <td class="group-start">${segment ? cellSeconds(segment.best) : ""}</td>
        <td>${segment ? cellSeconds(segment.mean) : ""}</td>
        <td${most ? ` class="worst"` : ""}>${spread(segment)}</td>
        ${hasRef ? `<td>${delta(r.segment_mean_delta)}</td>` : ""}
        <td class="group-start">${partCell(r.travel, count)}</td>
        <td>${partCell(r.fight, count)}</td>
      </tr>`;
    })
    .join("");
  const title = (key: PlainKey) => ` title="${escapeAttr(t(key))}"`;
  const refHead = (titleKey: PlainKey, label: PlainKey) => (hasRef ? `<th${title(titleKey)}>${t(label)}</th>` : "");
  return `${totalTiles(stats.rows, hasRef)}${variableLine(stats)}${countLine(stats, filter)}<div class="table-scroll"><table class="stats">
    <thead><tr>
      <th rowspan="2" class="camp">${t("col.camp")}</th>
      <th rowspan="2"${title("stats.col.count.title")}>${t("stats.col.count")}</th>
      <th colspan="${hasRef ? 5 : 3}" class="group group-start"${title("stats.col.kill.title")}>${t("stats.col.kill")}</th>
      <th colspan="${hasRef ? 4 : 3}" class="group group-start"${title("stats.col.segment.title")}>${t("col.segment")}</th>
      <th colspan="2" class="group group-start"${title("stats.col.parts.title")}>${t("stats.col.parts")}</th>
    </tr><tr>
      <th class="group-start">${t("stats.col.best")}</th><th>${t("stats.col.mean")}</th><th${title("stats.col.killSpread.title")}>${t("stats.col.spread")}</th>
      ${refHead("stats.col.killVsRefMean.title", "stats.col.vsRefMean")}
      ${refHead("stats.col.killVsRefBest.title", "stats.col.vsRefBest")}
      <th class="group-start">${t("stats.col.bestSeconds")}</th><th>${t("stats.col.meanSeconds")}</th><th${title("stats.col.segmentSpread.title")}>${t("stats.col.spread")}</th>
      ${refHead("stats.col.segmentVsRef.title", "stats.col.vsRefMean")}
      <th class="group-start"${title("stats.col.travel.title")}>${t("stats.col.travel")}</th><th${title("stats.col.fight.title")}>${t("stats.col.fight")}</th>
    </tr></thead>
    <tbody>${body}</tbody>
  </table></div>
  <p class="legend">${t("stats.legend")}</p>`;
}
