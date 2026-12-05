// The band that says the earlier version's data was not carried over on this
// start (`carry_over_error` in the snapshot, `App::carried` in
// src-tauri/src/lib.rs). It has an element of its own, not the page's error
// band: every command that succeeds hides that one after rendering, which
// hid this message on the very first snapshot.
import { type BackendMessage, messageText } from "./errors.ts";

/** What the notice needs of its band (an `.error-band` element). */
export type Band = {
  // HTMLElement's `hidden` also takes "until-found"; this sets only booleans.
  hidden: boolean | string;
  querySelector(selector: ".error-text"): { textContent: string | null } | null;
};

/**
 * Shows the band the first time a snapshot carries the error, and writes it
 * again in the language shown while the band is open. Once closed, it stays
 * closed for the run.
 */
export function carryOverNotice(band: Band) {
  let shown = false;
  return (error: BackendMessage | null) => {
    if (!error) return;
    if (!shown) {
      shown = true;
      band.hidden = false;
    }
    if (!band.hidden) band.querySelector(".error-text")!.textContent = messageText(error);
  };
}
