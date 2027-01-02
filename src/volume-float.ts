/**
 * volume-float.ts
 *
 * Entry script for the floating quick-record window.
 * Listens to Tauri events from the main window and drives the UI.
 * Emits events back to the main window for user interactions.
 * The event contract lives in services/floatWindowService.ts.
 */

import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { BAR_PITCH_PX, createLevelHistory } from "./lib/levelHistory";
import type {
  FloatConfig,
  FloatEvents,
  FloatNotice,
  FloatRequest,
  FloatStatus,
} from "./services/floatWindowService";

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

const root = document.documentElement;
const pill = byId("pill");
const waveEl = byId("wave");
const strip = byId("strip");
const timerEl = byId("timer");
const keysEl = byId("keys");
const hintVerb = byId("hint-verb");
const hintText = byId("hint-text");
const stopButton = byId("stop-btn");
const waitingMark = byId("waiting");
const noticeEl = byId("notice");
const noticeText = byId("notice-text");

let status: FloatStatus = "idle";
let alwaysShow = false;

// ─── Level history ───────────────────────────────────────────────────────────

const bars = Array.from({ length: 28 }, () => {
  const bar = document.createElement("div");
  bar.className = "bar";
  strip.appendChild(bar);
  return bar;
});

const wave = createLevelHistory({
  strip,
  bars,
  countVisible: () => Math.floor(waveEl.clientWidth / BAR_PITCH_PX),
});

// ─── States ──────────────────────────────────────────────────────────────────

let shownElapsed = 0;

function showElapsed(elapsed: number) {
  if (elapsed === shownElapsed) return;
  shownElapsed = elapsed;
  timerEl.textContent = `${Math.floor(elapsed / 60)}:${(elapsed % 60).toString().padStart(2, "0")}`;
}

/** The mark lets the mouse through to the pill, so the pill has its tooltip. */
function showWaiting(isWaiting: boolean) {
  waitingMark.hidden = !isWaiting;
  pill.title = isWaiting ? (waitingMark.getAttribute("aria-label") ?? "") : "";
}

function setStatus(next: FloatStatus) {
  if (next !== "recording" && next !== "paused") showWaiting(false);
  if (next === "recording" && status !== "paused") {
    wave.reset();
    showElapsed(0);
  } else if (next !== "recording") {
    wave.stop();
  }
  status = next;
  pill.dataset.state = next;
}

// ─── Notice ──────────────────────────────────────────────────────────────────

/** Matches .notice.is-measuring. */
const NOTICE_WIDTH = 340;

let noticeOpen = false;
let noticeTimer = 0;
/** Outdates a notice still waiting for the window to grow. */
let noticeId = 0;

/** Long enough to notice it and read it slowly. */
function readingTimeMs(text: string): number {
  return Math.min(20_000, Math.max(6_000, 2_500 + text.length * 70));
}

async function showNotice({ kind, message }: FloatNotice) {
  const id = ++noticeId;
  clearTimeout(noticeTimer);
  noticeOpen = true;
  setStatus("idle");

  pill.classList.add("is-covered");
  noticeEl.dataset.kind = kind;
  noticeEl.classList.add("is-measuring");
  noticeEl.hidden = false;
  noticeText.textContent = message;

  try {
    await invoke("expand_float_window", { width: NOTICE_WIDTH, height: noticeEl.offsetHeight });
  } catch {
    // Still shown at the normal size, where the text scrolls
  }
  if (id !== noticeId) return;

  noticeEl.classList.remove("is-measuring");
  noticeTimer = window.setTimeout(dismissNotice, readingTimeMs(message));
}

/** Remove the notice from the page. The window keeps its size. */
function closeNotice() {
  noticeId++;
  clearTimeout(noticeTimer);
  noticeOpen = false;
  noticeEl.hidden = true;
}

async function returnToPill() {
  closeNotice();
  const id = noticeId;
  await invoke("collapse_float_window").catch(() => {});
  if (id === noticeId) pill.classList.remove("is-covered");
}

async function dismissNotice() {
  if (alwaysShow) return returnToPill();
  closeNotice();
  // Also restores the normal size and answers with "float-hidden"
  await invoke("hide_float_window").catch(returnToPill);
}

// ─── Appearance settings ─────────────────────────────────────────────────────

type Rgb = [number, number, number];

const DEFAULT_SURFACE: Rgb = [20, 20, 26];
const LIGHT_TEXT: Rgb = [244, 244, 246];
const DARK_TEXT: Rgb = [23, 23, 28];
/** Below this opacity the desktop shows through too much to rely on the surface. */
const BARE_BELOW_OPACITY = 60;

function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) return null;
  return [
    Number.parseInt(match[1], 16),
    Number.parseInt(match[2], 16),
    Number.parseInt(match[3], 16),
  ];
}

/** WCAG relative luminance, 0 to 1. */
function luminance(color: Rgb): number {
  const [r, g, b] = color.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Light or dark text, whichever is easier to read on `surface`. */
function textOn(surface: Rgb): Rgb {
  return contrast(LIGHT_TEXT, surface) >= contrast(DARK_TEXT, surface) ? LIGHT_TEXT : DARK_TEXT;
}

function applyConfig(config: FloatConfig) {
  alwaysShow = config.alwaysShow;

  const stopLabel = config.pastes ? "Stop and paste" : "Stop and copy";
  stopButton.title = stopLabel;
  stopButton.setAttribute("aria-label", stopLabel);

  const transparent = config.bg === "transparent";
  const opacity = transparent ? 0 : Math.max(0, Math.min(100, config.opacity));
  const surface = parseHex(config.bg) ?? DEFAULT_SURFACE;
  const text = parseHex(config.textColor) ?? textOn(surface);
  const scrim = textOn(text) === DARK_TEXT ? "0, 0, 0" : "255, 255, 255";

  const css = (color: Rgb) => `rgb(${color.join(", ")})`;
  const vars = {
    "--surface": `rgba(${surface.join(", ")}, ${opacity / 100})`,
    "--notice-surface": css(surface),
    "--fg": css(text),
    "--on-fg": css(textOn(text)),
    "--notice-fg": css(contrast(text, surface) >= 4.5 ? text : textOn(surface)),
    "--scrim": `rgba(${scrim}, 0.66)`,
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  root.dataset.tone = textOn(surface) === DARK_TEXT ? "light" : "dark";
  root.toggleAttribute("data-bare", opacity < BARE_BELOW_OPACITY);

  keysEl.replaceChildren(
    ...config.shortcut.map((key) => {
      const el = document.createElement("span");
      el.className = "key";
      el.textContent = key;
      return el;
    })
  );
  // Four keys fill the pill by themselves
  const keyCount = config.shortcut.length;
  hintVerb.textContent = config.holds && keyCount > 0 && keyCount < 3 ? "Hold" : "";
  hintVerb.hidden = hintVerb.textContent === "";
  hintText.textContent = keyCount === 0 ? "Click to dictate" : keyCount < 4 ? "to dictate" : "";
}

// ─── Main window → float ─────────────────────────────────────────────────────

function on<K extends keyof FloatEvents>(event: K, handler: (payload: FloatEvents[K]) => void) {
  return listen<FloatEvents[K]>(event, ({ payload }) => handler(payload));
}

wave.reset();

await Promise.all([
  on("volume-level", ({ level, elapsed }) => {
    if (status !== "recording") return;
    wave.push(level);
    showElapsed(elapsed);
  }),
  on("recording-status", (payload) => {
    setStatus(payload.status);
    if (noticeOpen) void returnToPill();
  }),
  on("text-waiting", ({ isWaiting }) => showWaiting(isWaiting)),
  on("float-config", applyConfig),
  on("float-notice", (notice) => void showNotice(notice)),
  // From Rust, once the window is hidden and back at its normal size
  listen("float-hidden", () => {
    closeNotice();
    pill.classList.remove("is-covered");
    setStatus("idle");
  }),
]);

// ─── Float → main window ─────────────────────────────────────────────────────

const request = (name: FloatRequest) => void emit(name, {});

byId("start-btn").addEventListener("click", () => request("start-recording"));
byId("pause-btn").addEventListener("click", () => request("pause-recording"));
byId("resume-btn").addEventListener("click", () => request("resume-recording"));
stopButton.addEventListener("click", () => request("stop-recording"));
byId("cancel-btn").addEventListener("click", () => request("cancel-recording"));
// Covers the dismiss button too, which is there for keyboards and screen readers
noticeEl.addEventListener("click", () => void dismissNotice());

request("float-ready");
