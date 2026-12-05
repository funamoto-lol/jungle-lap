import { t } from "./i18n/index.ts";

/**
 * Trials the history shows at first, and how many more "あと 10 件見る"
 * adds. Mirrors `HISTORY_PAGE` in src-tauri/src/lib.rs, which keeps the
 * length asked for (`set_history_len`).
 */
export const HISTORY_PAGE = 10;

/** What the line under the history says and offers. */
export type HistoryPager = {
  /** The line, or null when every trial fits the first page. */
  text: string | null;
  /** The length "あと N 件見る" asks for, or null when every trial is shown. */
  more: number | null;
  /** The words of the second button: show all, or back to the first page. */
  toggle: { label: string; len: number | null };
};

/** `shown` of `total` trials (the newest first) are in the history. */
export function historyPager(shown: number, total: number): HistoryPager {
  const all = shown >= total;
  if (total <= HISTORY_PAGE) return { text: null, more: null, toggle: { label: "", len: null } };
  return {
    text: all ? t("history.shownAll", { count: total }) : t("history.shown", { shown, count: total }),
    more: all ? null : shown + HISTORY_PAGE,
    toggle: all
      ? { label: t("history.less", { count: HISTORY_PAGE }), len: HISTORY_PAGE }
      : { label: t("history.all"), len: null },
  };
}

/** The label of "あと N 件見る": the next page, or what is left of it. */
export function moreLabel(shown: number, total: number): string {
  return t("history.more", { count: Math.min(HISTORY_PAGE, total - shown) });
}

/** The length, in whole pages, that shows the trial at `index` (0 the newest). */
export function lengthToShow(index: number): number {
  return Math.ceil((index + 1) / HISTORY_PAGE) * HISTORY_PAGE;
}
