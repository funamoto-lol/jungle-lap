// The split table, shared by the trial history and the recording review.
import { decimal, format, hasKey, language, t, translate, type PlainKey } from "./i18n/index.ts";
import { lossSecond, rowSeconds } from "./refvideo.ts";

// Mirrors the Rust `SplitRow` in src-tauri/src/compare.rs.
export type Camp = "blue" | "gromp" | "wolves" | "raptors" | "red" | "krugs" | "scuttle";
export type Status = "in_progress" | "completed" | "aborted";
export type StartSource = "mark" | "hit" | "manual";
export type SplitRow = {
  camp: Camp;
  kill: number | null;
  segment: number | null;
  hit: number | null;
  start_source: StartSource | null;
  travel: number | null;
  fight: number | null;
  leave: number | null;
  overlap: number | null;
  actual_travel: number | null;
  ref_kill: number | null;
  ref_hit: number | null;
  ref_start_source: StartSource | null;
  ref_segment: number | null;
  ref_travel: number | null;
  ref_fight: number | null;
  segment_delta: number | null;
  total_delta: number | null;
  hit_delta: number | null;
  travel_delta: number | null;
  fight_delta: number | null;
};

/**
 * The rows of a route before a trial starts: no own values or deltas, but the
 * selected reference's kills and fight starts, so the target is in view while
 * waiting (inventory #10). Derived values (segments, travel, fight) are left
 * to the backend once a trial exists.
 */
export function routeRows(
  camps: Camp[],
  reference: {
    kills: number[];
    fight_starts: (number | null)[];
    /** Missing for references saved before the source was kept. */
    fight_start_sources?: (StartSource | null)[];
  } | null,
): SplitRow[] {
  return camps.map((camp, i) => ({
    camp,
    kill: null,
    segment: null,
    hit: null,
    start_source: null,
    travel: null,
    fight: null,
    leave: null,
    overlap: null,
    actual_travel: null,
    ref_kill: reference?.kills[i] ?? null,
    ref_hit: reference?.fight_starts[i] ?? null,
    ref_start_source: reference?.fight_start_sources?.[i] ?? null,
    ref_segment: null,
    ref_travel: null,
    ref_fight: null,
    segment_delta: null,
    total_delta: null,
    hit_delta: null,
    travel_delta: null,
    fight_delta: null,
  }));
}

// Mirrors the Rust `Loss` and `Breakdown` in src-tauri/src/compare.rs.
export type LossPart = "travel" | "fight" | "segment";
export type Loss = { index: number; part: LossPart; seconds: number; segment_delta: number };
export type Breakdown = { total: number; travel: number; fight: number; unsplit: number };

/** Deltas this small are noise. Mirrors `NOISE` in src-tauri/src/compare.rs. */
export const NOISE = 0.5;

/** Every camp, in the order the route form lists them. */
export const CAMPS: readonly Camp[] = ["blue", "gromp", "wolves", "raptors", "red", "krugs", "scuttle"];

/** A camp's name in the language shown. */
export function campLabel(camp: Camp): string {
  return t(`camp.${camp}`);
}

export function statusLabel(status: Status): string {
  return t(`trialStatus.${status}`);
}

/** A route's name: a built-in one's in the language shown, else as its user wrote it. */
export function routeName(route: { id: string; name: string }): string {
  const key = `routeName.${route.id}`;
  return hasKey(key) ? translate(key) : route.name;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Local "11:24" of a wall-clock time in ms since the Unix epoch. */
export function hourMinute(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local "11/29 11:24", or "日時不明" for a trial saved before its start was kept. */
export function dateTime(ms: number | null | undefined): string {
  if (ms == null) return t("date.unknown");
  return format("dateTime")(new Date(ms), language().locale);
}

export function clock(seconds: number | null): string {
  if (seconds === null) return "--:--.-";
  // Round first so 119.96 reads 2:00.0, not 1:60.0 (which parses back as an error).
  const tenths = Math.round(seconds * 10);
  const m = Math.floor(tenths / 600);
  const s = ((tenths - m * 600) / 10).toFixed(1).padStart(4, "0"); // toFixed: game clock
  return `${m}:${s}`;
}

/** One finished trial in the review picker. Mirrors `TrialSummary` in src-tauri/src/review.rs. */
export type TrialSummary = {
  id: number;
  route_id: string;
  route_name: string;
  status: Status;
  kills: number;
  camps: number;
  last_kill: number | null;
  started_at_ms: number | null;
};

/**
 * The picker's line for a trial, with the last kill written as in the trial
 * history. `route: false` leaves out the route, for a list of one route.
 */
export function trialSummaryLabel(s: TrialSummary, { route = true }: { route?: boolean } = {}): string {
  return [
    dateTime(s.started_at_ms),
    ...(route ? [routeName({ id: s.route_id, name: s.route_name })] : []),
    statusLabel(s.status),
    `${s.kills}/${s.camps}`,
    t("trial.lastKill", { time: clock(s.last_kill) }),
  ].join(t("sep.item"));
}

/** Seconds in a sentence: "12.3 秒" (DESIGN.md「時刻と数字の書き方」). */
export function duration(seconds: number | null): string {
  return seconds === null ? "" : t("unit.seconds", { seconds: decimal(seconds) });
}

/** Seconds in a table cell: the unit is in the column head. */
export function cellSeconds(seconds: number | null): string {
  return seconds === null ? "" : decimal(seconds);
}

/**
 * A difference to one decimal, always signed: "+1.2", "−0.4" (U+2212), and
 * "0.0" without a sign once it rounds to zero.
 */
export function signed(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const sign = tenths > 0 ? "+" : tenths < 0 ? "−" : "";
  return `${sign}${decimal(Math.abs(tenths) / 10)}`;
}

/**
 * A number tile (DESIGN.md「数字のまとめ（タイル）」): the label above, the
 * number, then what it is compared with, each with its sign.
 */
export function tile(label: string, value: string, subs: string[] = []): string {
  return `<div class="tile"><span class="tile-label">${label}</span><strong>${value}</strong>${subs
    .map((s) => `<span class="tile-sub">${s}</span>`)
    .join("")}</div>`;
}

export function tileRow(tiles: string[]): string {
  return `<div class="tiles">${tiles.join("")}</div>`;
}

export function delta(seconds: number | null): string {
  if (seconds === null) return "";
  const cls = seconds > NOISE ? "slower" : seconds < -NOISE ? "faster" : "even";
  return `<span class="${cls}">${signed(seconds)}</span>`;
}

/**
 * Escapes text for both HTML element content and quoted attributes (DOM-free).
 * This is the only HTML escape in src/: do not define another one
 * (tests/splits.test.ts fails on another function named escape, escapeAttr or escapeHtml).
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Why a cell that could hold a value is empty. */
type Gap = "own_start" | "ref_start" | "leave" | "previous_leave" | "first";

/** `value`, or a dash saying why it is missing; empty when nothing explains it (not reached yet). */
function cell(value: string | null, reasons: (Gap | false)[]): string {
  if (value !== null) return value;
  const why = reasons.filter((r): r is Gap => r !== false);
  return why.length ? `<span class="gap" title="${escapeHtml(why.map((r) => t(`gap.${r}`)).join(t("sep.sentence")))}">—</span>` : "";
}

function sourceTag(source: StartSource | null): string {
  if (source === null) return "";
  return ` <span class="source" title="${escapeHtml(t(`source.${source}.title`))}">${t(`source.${source}`)}</span>`;
}

/** One side's start is the first hit and the other's is not: travel and fight are off by about 0.7 s. */
function sourcesDiffer(row: SplitRow): boolean {
  return row.start_source !== null && row.ref_start_source !== null && (row.start_source === "hit") !== (row.ref_start_source === "hit");
}

const differentSources = () => `<span class="source" title="${escapeHtml(t("source.differ.title"))}">?</span>`;

export type SplitTableOptions<R> = {
  /** HTML after the own fight start, e.g. the detected hit when a mark replaced it. */
  startNote?: (row: R) => string;
  /** Attributes (HTML) for each `<tr>` of the body, e.g. a class and data-*. */
  rowAttrs?: (row: R) => string;
  /** Where the most time was lost; its row is highlighted and named above the table. */
  loss?: Loss | null;
  /** The overall delta split into travel and fight, shown before the loss. */
  breakdown?: Breakdown | null;
  /** HTML after the loss line, e.g. a button to watch that moment. */
  lossAction?: (loss: Loss, row: R) => string;
  /** The reference's video offset: its kill and fight start link to that moment of its video. */
  refVideo?: { offset: number } | null;
  /**
   * Attributes (HTML) that make an own time play the own recording, or null
   * to leave it plain (no recording, or no video second for it).
   */
  ownVideo?: (row: R, index: number, moment: OwnMoment) => string | null;
};

/** The own times that link to the own recording. */
export type OwnMoment = "kill" | "start" | "leave";
/** How far before each moment the own recording plays, as `LEAD_BEFORE_*` in src-tauri/src/review.rs. */
export const OWN_LEAD: Record<OwnMoment, number> = { kill: 5, start: 1, leave: 2 };

/** The video seconds of a review row that its own time `moment` plays from (src/review.ts). */
export type OwnSeeks = { kill_seek: number | null; fight_seek: number | null; leave_seek: number | null };
export function ownSeek(row: OwnSeeks, moment: OwnMoment): number | null {
  return { kill: row.kill_seek, start: row.fight_seek, leave: row.leave_seek }[moment];
}

/** An own time that plays the own recording a little before it; plain text without `attrs`. */
export function ownVideoLink(text: string, attrs: string | null, moment: OwnMoment): string {
  if (attrs === null) return text;
  const title = t("ownVideo.title", { moment: t(`moment.${moment}`), lead: OWN_LEAD[moment] });
  return `<button type="button" class="link own-time" ${attrs} title="${escapeHtml(title)}">${text}</button>`;
}

/** A reference time that plays its video from `seconds` (src/refplayer.ts handles the click). */
function refVideoLink(text: string, seconds: number | null, title: string): string {
  if (seconds === null) return text;
  return `<button type="button" class="link ref-time" data-ref-video="${seconds}" title="${escapeHtml(title)}">${text}</button>`;
}

/** The latest cumulative delta and what it is up to: the route's end ("総合差") or a camp. */
function latestDelta(rows: SplitRow[]): { label: string; seconds: number } | null {
  let i = rows.length - 1;
  while (i >= 0 && rows[i].total_delta === null) i--;
  if (i < 0) return null;
  return {
    label: i === rows.length - 1 ? t("delta.total") : t("delta.upTo", { camp: campLabel(rows[i].camp) }),
    seconds: rows[i].total_delta!,
  };
}

/** The latest cumulative delta; at the route's last camp it is the overall time difference. */
export function deltaSummary(rows: SplitRow[]): string {
  const latest = latestDelta(rows);
  return latest ? t("delta.summary", { label: latest.label, delta: delta(latest.seconds) }) : "";
}

/**
 * "総合差の内訳: 移動 −0.4 / 戦闘 +7.5": where the delta went, before naming one
 * segment. The heading above (the trial's title or summary) already shows the
 * delta itself, so it is not repeated here.
 */
export function breakdownLine(rows: SplitRow[], b: Breakdown | null | undefined): string {
  const latest = latestDelta(rows);
  if (!b || !latest) return "";
  const head = t("breakdown.head", { label: latest.label });
  if (!rows.some((r) => r.travel_delta !== null)) {
    return `<p class="breakdown">${t("breakdown.noStarts", { head })}</p>`;
  }
  const parts = [t("breakdown.travel", { delta: delta(b.travel) }), t("breakdown.fight", { delta: delta(b.fight) })];
  if (Math.abs(b.unsplit) >= 0.05) parts.push(t("breakdown.unsplit", { delta: delta(b.unsplit) }));
  return `<p class="breakdown">${t("breakdown.line", { head, parts: parts.join(t("sep.slash")) })}</p>`;
}

/** Why the worst segment cannot be split, and what would split it. */
function unsplitReason(row: SplitRow): string {
  const why = [];
  if (row.hit === null) why.push(t("unsplit.own"));
  if (row.ref_hit === null) why.push(t("unsplit.ref"));
  return t("unsplit.reason", { why: why.join(t("sep.sentence")) });
}

/** The one thing to check first in the worst segment, from what the table knows about it. */
export function nextCheck(rows: SplitRow[], loss: Loss): string {
  const row = rows[loss.index];
  const here = campLabel(row.camp);
  if (loss.part === "segment") return "";
  // No space between a camp name and its particle (Japanese next to Japanese): the dictionary decides.
  if (row.start_source === "hit" && sourcesDiffer(row)) return t("next.estimatedStart", { camp: here });
  if (loss.part === "fight") return t("next.fight");
  const previous = loss.index > 0 ? rows[loss.index - 1] : null;
  if (!previous) return t("next.firstTravel", { camp: here });
  const from = campLabel(previous.camp);
  if (previous.overlap === null) return t("next.markLeave", { from });
  if (previous.overlap <= NOISE) return t("next.leaveEarlier", { from, camp: here, overlap: duration(previous.overlap) });
  return t("next.leftEarly", { from, overlap: duration(previous.overlap) });
}

/** One line naming the segment that lost the most to the reference, and what to check there. */
function lossLine<R extends SplitRow>(rows: R[], options: SplitTableOptions<R>): string {
  const loss = options.loss;
  if (!loss) {
    return rows.some((r) => r.segment_delta !== null) ? `<p class="loss">${t("loss.none")}</p>` : "";
  }
  const row = rows[loss.index];
  const where = `<strong>${campLabel(row.camp)}</strong>`;
  const refAt = options.refVideo ? lossSecond(loss, row, options.refVideo.offset) : null;
  const refAction = refAt === null ? "" : ` <button type="button" class="link" data-ref-video="${refAt}">${t("loss.watchRef")}</button>`;
  const action = (options.lossAction?.(loss, row) ?? "") + refAction;
  if (loss.part === "segment") {
    // A delta has no unit (DESIGN.md「時刻と数字の書き方」), as in （区間 +1.2）.
    return `<p class="loss">${t("loss.segment", { camp: where, delta: delta(loss.seconds), why: unsplitReason(row) })}${action}</p>`;
  }
  const other = loss.part === "travel" ? row.fight_delta : row.travel_delta;
  const what =
    other !== null && Math.abs(other - loss.seconds) < 0.05
      ? t("loss.both", { delta: delta(loss.seconds) })
      : t("loss.part", { part: t(`part.${loss.part}`), delta: delta(loss.seconds) });
  return `<p class="loss">${t("loss.line", { camp: where, what, segment: delta(loss.segment_delta) })}${action}</p>
    <p class="loss-check">${t("loss.next", { check: nextCheck(rows, loss) })}</p>
    <details class="loss-check"><summary>${t("loss.others")}</summary>${t(`loss.checks.${loss.part}`)}</details>`;
}

/** The own fight start, tagged with where it came from: the A mark or the first hit taken. */
function startCell(row: SplitRow, link: (text: string) => string): string {
  if (row.kill === null) return "";
  return cell(row.hit === null ? null : `${link(clock(row.hit))}${sourceTag(row.start_source)}`, ["own_start"]);
}

/** Show or hide the breakdown columns of every split table; the choice outlives re-renders. */
export function installDetailToggle() {
  const KEY = "split-detail";
  try {
    document.body.classList.toggle("show-detail", localStorage.getItem(KEY) === "1");
  } catch {}
  document.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest("[data-toggle-detail]")) return;
    const shown = document.body.classList.toggle("show-detail");
    try {
      localStorage.setItem(KEY, shown ? "1" : "0");
    } catch {}
  });
}

// Facts on the left (own / reference / delta for each kind of time, in the
// order they happen at a camp), then the derived deltas, then the seconds
// they come from (folded by default).
export function splitTable<R extends SplitRow>(rows: R[], options: SplitTableOptions<R> = {}): string {
  // Without any fight start in the reference, its columns say so once above the table.
  const hasRef = rows.some((r) => r.ref_kill !== null);
  const refStarts = rows.some((r) => r.ref_hit !== null);
  const body = rows
    .map((r, i) => {
      const reached = r.kill !== null;
      const ref = r.ref_kill !== null;
      const ownGap = r.hit === null && "own_start";
      const refGap = r.ref_hit === null && "ref_start";
      // A delta that needs both fight starts: blank until reached, or when the reference has none at all.
      const startDelta = (value: number | null, mark = "") =>
        reached && ref && refStarts ? cell(value === null ? null : `${delta(value)}${mark}`, [ownGap, refGap]) : "";
      const differ = sourcesDiffer(r) ? differentSources() : "";
      const ownPart = (value: number | null) => (reached ? cell(value === null ? null : cellSeconds(value), [ownGap]) : "");
      const refPart = (value: number | null) =>
        ref && refStarts ? cell(value === null ? null : cellSeconds(value), [refGap]) : "";
      const previous = i > 0 ? rows[i - 1] : null;
      const at = options.refVideo ? rowSeconds(r, options.refVideo.offset) : { kill: null, start: null };
      const refKill = ref ? refVideoLink(clock(r.ref_kill), at.kill, t("refVideo.fromKill.title")) : "";
      const refStart =
        r.ref_hit === null
          ? null
          : `${refVideoLink(clock(r.ref_hit), at.start, t("refVideo.fromStart.title"))}${sourceTag(r.ref_start_source)}`;
      const own = (text: string, moment: OwnMoment) => ownVideoLink(text, options.ownVideo?.(r, i, moment) ?? null, moment);
      const actual = !reached
        ? ""
        : previous
          ? cell(r.actual_travel === null ? null : cellSeconds(r.actual_travel), [previous.leave === null && "previous_leave", ownGap])
          : cell(null, ["first"]);
      return `<tr${options.rowAttrs ? ` ${options.rowAttrs(r)}` : ""}${i === options.loss?.index ? " data-worst" : ""}>
        <td class="camp">${campLabel(r.camp)}</td>
        <td class="group-start">${reached ? own(clock(r.kill), "kill") : ""}</td>
        <td class="sub">${refKill}</td>
        <td class="primary">${delta(r.total_delta)}</td>
        <td class="group-start">${startCell(r, (text) => own(text, "start"))}${options.startNote?.(r) ?? ""}</td>
        <td class="sub">${ref && refStarts ? cell(refStart, [refGap]) : ""}</td>
        <td class="sub">${startDelta(r.hit_delta)}</td>
        <td class="group-start sub">${reached ? cell(r.leave === null ? null : own(clock(r.leave), "leave"), ["leave"]) : ""}</td>
        <td class="group-start">${delta(r.segment_delta)}</td>
        <td>${startDelta(r.travel_delta, differ)}</td>
        <td>${startDelta(r.fight_delta, differ)}</td>
        <td class="detail group-start sub">${cellSeconds(r.segment)}</td>
        <td class="detail sub">${ownPart(r.travel)}</td>
        <td class="detail sub">${ownPart(r.fight)}</td>
        <td class="detail sub">${cellSeconds(r.ref_segment)}</td>
        <td class="detail sub">${refPart(r.ref_travel)}</td>
        <td class="detail sub">${refPart(r.ref_fight)}</td>
        <td class="detail sub">${reached ? cell(r.overlap === null ? null : cellSeconds(r.overlap), ["leave"]) : ""}</td>
        <td class="detail sub">${actual}</td>
      </tr>`;
    })
    .join("");
  const noRefStarts = hasRef && !refStarts ? `<p class="hint">${t("splits.noRefStarts")}</p>` : "";
  const title = (key: PlainKey) => ` title="${escapeHtml(t(key))}"`;
  return `${breakdownLine(rows, options.breakdown)}${lossLine(rows, options)}${noRefStarts}<div class="table-scroll"><table>
    <thead><tr>
      <th rowspan="2" class="camp">${t("col.camp")}</th>
      <th colspan="3" class="group group-start">${t("col.kill")}</th>
      <th colspan="3" class="group group-start">${t("col.start")}</th>
      <th class="group group-start">${t("col.leave")}</th>
      <th colspan="3" class="group group-start"${title("col.interpret.title")}>${t("col.interpret")} <button type="button" class="link" data-toggle-detail${title("detail.toggle.title")}><span class="when-folded">${t("detail.show")}</span><span class="when-open">${t("detail.hide")}</span></button></th>
      <th colspan="8" class="detail group group-start"${title("col.detail.title")}>${t("col.detail")}</th>
    </tr><tr>
      <th class="group-start">${t("col.own")}</th>
      <th>${t("col.ref")}</th>
      <th class="primary"${title("col.killDelta.title")}>${t("col.totalDelta")}</th>
      <th class="group-start"${title("col.ownStart.title")}>${t("col.own")}</th>
      <th${title("col.refStart.title")}>${t("col.ref")}</th>
      <th${title("col.startDelta.title")}>${t("col.totalDelta")}</th>
      <th class="group-start"${title("col.ownLeave.title")}>${t("col.own")}</th>
      <th class="group-start"${title("col.segmentDelta.title")}>${t("col.segmentDelta")}</th>
      <th${title("col.travelDelta.title")}>${t("col.travelDelta")}</th>
      <th${title("col.fightDelta.title")}>${t("col.fightDelta")}</th>
      <th class="detail group-start">${t("col.segment")}</th>
      <th class="detail"${title("col.travel.title")}>${t("col.travel")}</th>
      <th class="detail"${title("col.fight.title")}>${t("col.fight")}</th>
      <th class="detail">${t("col.refSegment")}</th>
      <th class="detail">${t("col.refTravel")}</th>
      <th class="detail">${t("col.refFight")}</th>
      <th class="detail"${title("col.overlap.title")}>${t("col.overlap")}</th>
      <th class="detail"${title("col.actualTravel.title")}>${t("col.actualTravel")}</th>
    </tr></thead>
    <tbody>${body}</tbody>
  </table></div>${hasRef ? `<p class="legend">${t("splits.legend")}</p>` : ""}`;
}
