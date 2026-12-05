// The reference form's video player for entering times by key (src/capture.ts):
// plays the typed YouTube URL and turns key presses into form entries.
import { t } from "./i18n/index.ts";
import { type Camp, campLabel, clock, escapeHtml } from "./splits.ts";
import { anchorTime, embedUrl, parseClock, videoClock, videoId } from "./refvideo.ts";
import {
  type Draft,
  type Edit,
  type Playback,
  type Press,
  apply,
  clearTimes,
  gameAt,
  nextKill,
  nextStart,
  onInfo,
  parseVideoClock,
  playbackAt,
  press,
  stepRate,
} from "./capture.ts";
import { connect } from "./ytframe.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const PRESSES: Record<string, Press> = { s: "sync", k: "kill", a: "start" };
/** `,` and `.` step this far while paused; arrows skip like the recording review. */
const FINE_STEP = 0.1;
const SKIP = 2;

let route: () => Camp[] = () => [];
/** Called after the form's fields change, to refresh what depends on them. */
let changed = () => {};
let command: (func: string, args?: unknown[]) => void = () => {};
let playback: Playback = { time: 0, at: 0, rate: 1, playing: false };
/** The edits that undo each key press, latest last. */
let undoStack: Edit[][] = [];
/**
 * The player's error code while it cannot play the video; key press messages
 * never hide it. Kept as the code, so it is said in the language shown.
 */
let playerError: string | null = null;

const inputs = (name: "time" | "start") => [
  ...$("reference-fields").querySelectorAll<HTMLInputElement>(`input[name="${name}"]`),
];

function readDraft(): Draft {
  return {
    kills: inputs("time").map((i) => i.value),
    starts: inputs("start").map((i) => i.value),
    anchor: $<HTMLInputElement>("reference-video-anchor").value,
  };
}

function writeDraft(d: Draft) {
  inputs("time").forEach((input, i) => (input.value = d.kills[i] ?? ""));
  inputs("start").forEach((input, i) => (input.value = d.starts[i] ?? ""));
  $<HTMLInputElement>("reference-video-anchor").value = d.anchor;
  changed();
}

function note(text: string) {
  $("capture-note").textContent = text || (playerError === null ? "" : t("capture.playerError", { code: playerError }));
}

function isOpen(): boolean {
  return !$("capture").hidden;
}

function now(): number {
  return playbackAt(playback, performance.now());
}

/** Forgets the key presses to undo: the form now holds another reference or route. */
export function resetCapture() {
  undoStack = [];
  note("");
  $("capture-last").textContent = "";
}

/**
 * Says the notes again in the language just chosen. The last press's line
 * goes (it was written in the old one); its undo stays.
 */
export function relabelCapture() {
  note("");
  $("capture-last").textContent = "";
}

/** Names what `edits` wrote, so a press shows without scrolling to the fields. */
function describe(edits: Edit[]): string {
  const camps = route();
  return edits
    .filter((e) => e.value !== "")
    .map(({ slot, value }) =>
      slot.field === "anchor"
        ? t("capture.wrote.anchor", { value })
        : t("capture.wrote.time", {
            camp: camps[slot.index] ? campLabel(camps[slot.index]) : "",
            field: t(slot.field === "kill" ? "moment.kill" : "moment.start"),
            value,
          }),
    )
    .join(t("sep.list"));
}

function edit(edits: Edit[] | string) {
  if (typeof edits === "string") return note(edits);
  const { draft, undo } = apply(readDraft(), edits);
  undoStack.push(undo);
  writeDraft(draft);
  note("");
  const wrote = describe(edits);
  $("capture-last").textContent = wrote ? t("capture.last", { what: wrote }) : t("capture.cleared");
}

function undo() {
  const edits = undoStack.pop();
  if (!edits) return note(t("capture.nothingToUndo"));
  writeDraft(apply(readDraft(), edits).draft);
  note("");
  $("capture-last").textContent = t("capture.undone");
}

function seek(seconds: number) {
  const time = Math.max(0, seconds);
  command("seekTo", [time, true]);
  playback = { ...playback, time, at: performance.now() };
}

function setRate(rate: number) {
  command("setPlaybackRate", [rate]);
  playback = { ...playback, time: now(), at: performance.now(), rate };
}

function open() {
  const id = videoId($<HTMLInputElement>("reference-video-url").value);
  if (!id) return note(t("capture.badUrl"));
  const anchor = parseVideoClock($<HTMLInputElement>("reference-video-anchor").value);
  const from = anchor === null ? 0 : Math.max(0, anchor - 5);
  const wasOpen = isOpen();
  $("capture").hidden = false;
  $<HTMLIFrameElement>("capture-frame").src = embedUrl(id, from, false);
  playback = { time: from, at: performance.now(), rate: 1, playing: false };
  playerError = null;
  note("");
  $("capture").focus({ preventScroll: true });
  $("capture").scrollIntoView({ behavior: "smooth", block: "nearest" });
  if (!wasOpen) requestAnimationFrame(tick);
}

function close() {
  $("capture").hidden = true;
  $<HTMLIFrameElement>("capture-frame").removeAttribute("src");
}

/** The key strip last written, so an unchanged frame leaves the DOM alone. */
let shownKeys = "";

/** Shows the playback position, in game time once anchored, and where each key writes. */
function tick() {
  if (!isOpen()) return;
  const d = readDraft();
  const camps = route();
  const video = now();
  const game = camps[0] ? gameAt(d, video, camps[0]) : null;
  const at = [
    t("capture.at.video", { time: videoClock(video) }),
    game === null ? "" : t("capture.at.game", { time: clock(game) }),
    t("capture.at.rate", { rate: playback.rate }),
  ]
    .filter(Boolean)
    .join(t("sep.item"));
  if ($("capture-at").textContent !== at) $("capture-at").textContent = at;

  const camp = (i: number | null) =>
    i === null || !camps[i] ? t("capture.noCamp") : `<strong>${escapeHtml(campLabel(camps[i]))}</strong>`;
  const keys = [
    t("captureKeys.sync", { camp: camp(0), time: clock(anchorTime(parseClock(d.starts[0] ?? ""), camps[0])) }),
    t("captureKeys.kill", { camp: camp(nextKill(d)) }),
    t("captureKeys.start", { camp: camp(nextStart(d)) }),
    t("keys.undo"),
    t("keys.playPause"),
    t("captureKeys.fine"),
    t("keys.skip2"),
    t("captureKeys.rate"),
  ].join(t("sep.item"));
  if (shownKeys !== keys) $("capture-keys").innerHTML = shownKeys = keys;
  requestAnimationFrame(tick);
}

function onKey(e: KeyboardEvent) {
  if (!isOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  // Typing in a field, or reading the guide over the form, is not entering times.
  if (e.target instanceof Element && e.target.closest("input, select, textarea, dialog")) return;
  const camps = route();
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (PRESSES[key] && camps[0]) edit(press(readDraft(), PRESSES[key], now(), camps[0]));
  else if (key === "z") undo();
  else if (key === " ") command(playback.playing ? "pauseVideo" : "playVideo");
  else if (key === "," || key === ".") {
    const from = now();
    command("pauseVideo");
    playback = { ...playback, playing: false };
    seek(from + (key === "," ? -FINE_STEP : FINE_STEP));
  } else if (key === "ArrowLeft" || key === "ArrowRight") seek(now() + (key === "ArrowLeft" ? -SKIP : SKIP));
  else if (key === "<" || key === ">") setRate(stepRate(playback.rate, key === "<" ? -1 : 1));
  else return;
  e.preventDefault();
  // The recording review listens on the document for A, Z and the arrows too.
  e.stopPropagation();
}

export function installCapture(options: { route: () => Camp[]; changed: () => void }) {
  route = options.route;
  changed = options.changed;
  const frame = $<HTMLIFrameElement>("capture-frame");
  command = connect(frame, (event, info) => {
    if (event === "onError") {
      playerError = String(info);
      note("");
    }
    if (event === "onPlaybackRateChange" && typeof info === "number") {
      playback = onInfo(playback, { playbackRate: info }, performance.now());
    }
    if (event === "onStateChange" && typeof info === "number") {
      playback = onInfo(playback, { playerState: info }, performance.now());
    }
    if ((event === "infoDelivery" || event === "initialDelivery") && info && typeof info === "object") {
      playback = onInfo(playback, info, performance.now());
    }
  });
  $("capture-open").addEventListener("click", open);
  $("capture-close").addEventListener("click", close);
  $("capture-clear").addEventListener("click", () => edit(clearTimes(readDraft())));
  for (const button of $("capture-rates").querySelectorAll<HTMLButtonElement>("button[data-rate]")) {
    button.addEventListener("click", () => setRate(Number(button.dataset.rate)));
  }
  window.addEventListener("keydown", onKey, true);
  // Keys typed while the player has focus go to YouTube, not here: take focus
  // back after a click in the player (its controls still get the click).
  window.addEventListener("blur", () => {
    setTimeout(() => {
      if (isOpen() && document.activeElement === frame) $("capture").focus({ preventScroll: true });
    });
  });
}
