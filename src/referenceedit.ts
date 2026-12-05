// The list of the route's references in the reference section, with 直す and
// 消す for each (they used to sit in the header, DESIGN.md「ヘッダー」), and
// the dialog that asks before one is deleted.
import { t } from "./i18n/index.ts";
import { clock } from "./splits.ts";

/** What the list needs of a reference; mirrors part of `Reference` in src-tauri/src/lib.rs. */
export type ReferenceItem = {
  id: string;
  name: string;
  champion: string | null;
  kills: number[];
  video_url: string | null;
};

// Without the DOM, so the tests can run it.
function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** One line per reference: name, champion, last kill, video; 直す, then 消す on the right. */
export function referenceListHtml(references: ReferenceItem[], selected: string | null): string {
  return references
    .map((r) => {
      const facts = [
        r.champion ? escape(r.champion) : "",
        r.kills.length ? t("trial.lastKill", { time: clock(r.kills[r.kills.length - 1]) }) : "",
        r.video_url ? t("reference.hasVideo") : "",
      ].filter(Boolean);
      const id = escape(r.id);
      return `<li${r.id === selected ? ` class="selected"` : ""}><span class="row-main"><strong>${escape(r.name)}</strong> ${facts.join(t("sep.item"))}</span>` +
        `<span class="row-actions"><button type="button" class="link" data-reference-edit="edit" data-reference="${id}" title="${escape(t("reference.edit.title"))}">${t("reference.edit")}</button>` +
        `<button type="button" class="link danger" data-reference-edit="delete" data-reference="${id}" title="${escape(t("reference.delete.title"))}">${t("common.delete")}</button></span></li>`;
    })
    .join("");
}

/** The delete dialog's text: what is deleted, what stays, and that it cannot be undone. */
export function deleteNote(selected: boolean): string {
  return [t("reference.delete.note"), selected ? t("reference.delete.selected") : "", t("reference.delete.kept")]
    .filter(Boolean)
    .join(t("sep.between"));
}
