// The page's error band (DESIGN.md「エラー」): what was being done, why it
// failed and what to do, said to the user in the polite form. The backend
// sends a message key with values (`Msg` in src-tauri/src/msg.rs); the words
// are in src/i18n/.
import { hasKey, t, translate, type Params } from "./i18n/index.ts";
import { clock } from "./splits.ts";
import { describeUse, type RouteUse } from "./routeedit.ts";

/**
 * The form field a refused input is in. Mirrors `Field` in
 * src-tauri/src/model.rs; `index` is the camp's place in the form, from 0.
 */
export type Field =
  | { kind: "kill" | "start"; index: number }
  | { kind: "video_url" | "video_anchor" | "route_name" | "route_camps" };

/** A backend message (`Msg`): a key of src/i18n/ and the values for it. */
export type BackendMessage = { key: string; params?: Record<string, unknown> };

function isMessage(value: unknown): value is BackendMessage {
  return value !== null && typeof value === "object" && typeof (value as BackendMessage).key === "string";
}

/** The values of a backend message written for the window. */
function params(raw: Record<string, unknown> = {}): Params {
  const out: Params = {};
  for (const [name, value] of Object.entries(raw)) {
    if (name === "uses") out[name] = describeUse(value as RouteUse);
    else if (name === "time" && typeof value === "number") out[name] = clock(value);
    else if (isMessage(value)) out[name] = messageText(value);
    else if (typeof value === "number" || typeof value === "string") out[name] = value;
    else out[name] = String(value);
  }
  return out;
}

/**
 * A backend message in the language shown. A value `detail` the text has
 * no place for (the OS's words behind a capture error) follows after a colon.
 */
export function messageText(message: BackendMessage): string {
  const values = params(message.params);
  const text = translate(message.key, values);
  // Without values the text keeps its `{detail}`, if it has one.
  if (values.detail !== undefined && hasKey(message.key) && !translate(message.key).includes("{detail}")) {
    return t("error.detail", { text, detail: values.detail });
  }
  return text;
}

/**
 * The backend's reason and, for a form's command (a `FormError`), the field
 * it is about. Other commands fail with a message alone.
 */
export function errorParts(error: unknown): { reason: string; field: Field | null } {
  if (isMessage(error)) return { reason: messageText(error).trim(), field: null };
  if (error !== null && typeof error === "object" && "message" in error) {
    const { message, field } = error as { message: unknown; field?: Field | null };
    const reason = isMessage(message) ? messageText(message) : String(message);
    return { reason: reason.trim(), field: field ?? null };
  }
  return { reason: String(error).replace(/^Error:\s*/, "").trim(), field: null };
}

/**
 * "お手本を保存できませんでした。「1:6x」は時刻として読めません（例: 1:42）".
 * The reason from the backend already says what to do; a reason without its
 * own full stop gets one.
 */
export function errorMessage(command: string, error: unknown): string {
  const actionKey = `action.${command}`;
  const action = hasKey(actionKey) ? translate(actionKey) : t("action.unknown");
  const { reason } = errorParts(error);
  if (!reason) return t("error.band.retry", { action });
  const ended = /[。）).!?]$/.test(reason);
  return t("error.band", { action, reason: ended ? reason : reason + t("punct.end") });
}
