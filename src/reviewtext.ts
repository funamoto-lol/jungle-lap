// Words of 録画で見直す that tests can read without the window.
import { t } from "./i18n/index.ts";

/**
 * The line for a trial whose recording was not found. It names the folder
 * under Videos, never its full path: that has the Windows user name in it,
 * which would show on a stream or a screenshot and be read out letter by
 * letter by a screen reader. `folder` is null without a Videos folder.
 */
export function missingRecordingText(trial: string, folder: string | null): string {
  const place = folder === null ? t("review.noVideoFolder") : t("review.inVideos", { folder });
  return t("review.openNoRecording", { trial, place });
}
