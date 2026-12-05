import { errorMessage } from "./errors.ts";
import { decimal, t } from "./i18n/index.ts";

// Exporting diagnostics for a bug report (src-tauri/src/diag.rs). The dialog
// says what goes into the zip before the user picks where to save it;
// nothing is sent anywhere.

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Tauri's `invoke`, passed in so this module loads without Tauri in the tests. */
type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
let invoke: Invoke;

/** What an export would take now (the Rust `DiagnosticsSummary`). */
type Summary = { days: number; bytes: number };

/**
 * The OS as the window sees it. On Windows, the UA-CH platform version tells
 * 11 (13 or more) from 10, which the user agent does not.
 */
async function windowInfo(): Promise<{ userAgent: string; platformVersion: string | null }> {
  const data = (navigator as Navigator & {
    userAgentData?: { getHighEntropyValues(hints: string[]): Promise<{ platformVersion?: string }> };
  }).userAgentData;
  const platformVersion = await data
    ?.getHighEntropyValues(["platformVersion"])
    .then((v) => v.platformVersion ?? null)
    .catch(() => null);
  return { userAgent: navigator.userAgent, platformVersion: platformVersion ?? null };
}

/** The dialog's first line: how much of the log goes in. */
export function whatText(summary: Summary | null): string {
  if (!summary || summary.days === 0) return t("diagnostics.empty");
  // At least 0.1 MB, so a small log does not read as nothing.
  const size = decimal(Math.max(summary.bytes / 1_000_000, 0.1));
  return t("diagnostics.what", { count: summary.days, size });
}

async function open() {
  const summary = await invoke<Summary>("diagnostics_summary").catch(() => null);
  $("diagnostics-what").textContent = whatText(summary);
  $("diagnostics-error").hidden = true;
  const dialog = $<HTMLDialogElement>("diagnostics-dialog");
  dialog.showModal();
  $("diagnostics-cancel").focus();
}

async function save() {
  const button = $<HTMLButtonElement>("diagnostics-save");
  const band = $("diagnostics-error");
  button.disabled = true;
  try {
    const path = await invoke<string | null>("export_diagnostics", { window: await windowInfo() });
    if (path === null) return; // Cancelled in the save dialog: this one stays open.
    $<HTMLDialogElement>("diagnostics-dialog").close();
    $("diagnostics-saved").textContent = t("diagnostics.saved", { path });
  } catch (err) {
    band.querySelector(".error-text")!.textContent = errorMessage("export_diagnostics", err);
    band.hidden = false;
  } finally {
    button.disabled = false;
  }
}

export function installDiagnostics(call: Invoke) {
  invoke = call;
  $("diagnostics-open").addEventListener("click", () => void open());
  $("diagnostics-cancel").addEventListener("click", () => $<HTMLDialogElement>("diagnostics-dialog").close());
  $("diagnostics-save").addEventListener("click", () => void save());
}
