import { t } from "./i18n/index.ts";

/**
 * Trials the history shows at first, and how many more "あと N 件出す"
 * adds. Mirrors `HISTORY_PAGE` in src-tauri/src/lib.rs, which keeps the
 * length asked for (`set_history_len`).
 */
export const HISTORY_PAGE = 10;

/** What the line under the history says and offers; null for a button not shown. */
export type HistoryPager = {
  /** The line, or null when every trial fits the first page. */
  text: string | null;
  /** The next page: its label and the length it asks for. */
  more: { label: string; len: number } | null;
  /** Every trial, while more than a page is left. */
  all: string | null;
  /** Back to the first page, while more than it is shown. */
  less: string | null;
};

/** `shown` of `total` trials (the newest first) are in the history. */
export function historyPager(shown: number, total: number): HistoryPager {
  if (total <= HISTORY_PAGE) return { text: null, more: null, all: null, less: null };
  const left = total - shown;
  return {
    text: left > 0 ? t("history.shown", { shown, count: total }) : t("history.shownAll", { count: total }),
    more: left > 0 ? { label: t("history.more", { count: Math.min(HISTORY_PAGE, left) }), len: shown + HISTORY_PAGE } : null,
    // On the last page "あと N 件出す" already shows them all.
    all: left > HISTORY_PAGE ? t("history.all") : null,
    less: shown > HISTORY_PAGE ? t("history.less", { count: HISTORY_PAGE }) : null,
  };
}

/** The length, in whole pages, that shows the trial at `index` (0 the newest). */
export function lengthToShow(index: number): number {
  return Math.ceil((index + 1) / HISTORY_PAGE) * HISTORY_PAGE;
}

/**
 * What the window last asked "which trials have a recording" about
 * (`refreshRecorded` in src/ownvideo.ts): the finished trials on screen and
 * the recording being made. A recording that starts or finishes changes
 * which recordings can be read, so that asks again too.
 */
export function recordedAskKey(trials: { id: number; status: string }[], recording: string | null): string {
  return JSON.stringify([trials.filter((trial) => trial.status !== "in_progress").map((trial) => trial.id), recording]);
}
