/**
 * volume-float.ts
 *
 * Entry script for the floating volume visualizer window.
 * Listens to Tauri events from the main window and drives the UI.
 * Emits events back to the main window for user interactions.
 */

import { emit, listen } from "@tauri-apps/api/event";

const BAR_COUNT = 10;

// Create volume bars programmatically
const barsContainer = document.getElementById("bars");
const bars: HTMLElement[] = [];

if (barsContainer) {
  for (let i = 0; i < BAR_COUNT; i++) {
    const bar = document.createElement("div");
    bar.className = "bar";
    barsContainer.appendChild(bar);
    bars.push(bar);
  }
}

const timerEl = document.getElementById("timer");
const micWrap = document.getElementById("mic-wrap");
const pauseBtn = document.getElementById("pause-btn");
const stopBtn = document.getElementById("stop-btn");
const cancelBtn = document.getElementById("cancel-btn");

// ─── State helpers ───────────────────────────────────────────────────────────

type FloatState = "idle" | "recording" | "paused" | "processing";

const MIC_STYLES: Record<FloatState, { bg: string; anim: string; fill: string }> = {
  idle: { bg: "", anim: "", fill: "" },
  recording: {
    bg: "rgba(239, 68, 68, 0.12)",
    anim: "mic-glow 2s ease-in-out infinite",
    fill: "#f87171",
  },
  paused: { bg: "rgba(250, 204, 21, 0.12)", anim: "none", fill: "#facc15" },
  processing: {
    bg: "rgba(129, 140, 248, 0.12)",
    anim: "mic-glow-processing 1s ease-in-out infinite",
    fill: "#818cf8",
  },
};

function applyMicStyle(state: FloatState) {
  if (!micWrap) return;
  const { bg, anim, fill } = MIC_STYLES[state];
  if (state === "idle") {
    micWrap.classList.add("mic-wrap--idle");
    micWrap.style.removeProperty("background");
    micWrap.style.removeProperty("animation");
    const svg = micWrap.querySelector(".mic-icon");
    if (svg instanceof SVGElement) svg.style.removeProperty("fill");
  } else {
    micWrap.classList.remove("mic-wrap--idle");
    micWrap.style.background = bg;
    micWrap.style.animation = anim;
    const svg = micWrap.querySelector(".mic-icon");
    if (svg instanceof SVGElement) svg.style.fill = fill;
  }
}

function applyBars(state: FloatState) {
  if (state === "idle" || state === "paused") {
    bars.forEach((b) => {
      b.style.height = "20%";
      b.style.opacity = "0.25";
    });
  } else if (state === "processing") {
    bars.forEach((b) => {
      b.style.height = "20%";
      b.style.opacity = "0.15";
    });
  }
}

let baseTimerColor = "rgba(255, 255, 255, 0.7)";

function applyTimer(state: FloatState) {
  if (!timerEl) return;
  if (state === "idle") {
    timerEl.textContent = "00:00";
    timerEl.style.color = baseTimerColor;
  } else if (state === "processing") {
    timerEl.textContent = "Processing";
    timerEl.style.color = "rgba(129, 140, 248, 0.8)";
  } else {
    timerEl.style.color = baseTimerColor;
  }
}

function applyButtons(state: FloatState) {
  const isActive = state === "recording" || state === "paused";
  const isPaused = state === "paused";

  if (pauseBtn) {
    pauseBtn.classList.toggle("ctrl-btn--visible", isActive);
    pauseBtn.textContent = isPaused ? "▶" : "⏸";
    pauseBtn.title = isPaused ? "Resume recording" : "Pause recording";
  }
  stopBtn?.classList.toggle("ctrl-btn--visible", isActive);
  cancelBtn?.classList.toggle("cancel--visible", isActive);
}

function setFloatState(state: FloatState) {
  applyMicStyle(state);
  applyBars(state);
  applyTimer(state);
  applyButtons(state);
}

// ─── Background config ────────────────────────────────────────────────────────

const pillEl = document.querySelector<HTMLElement>(".pill");

function setWebkitBackdropFilter(el: HTMLElement, value: string) {
  (el.style as unknown as Record<string, string>)["webkitBackdropFilter"] = value;
}

function applyPillBg(bg: string, opacity: number) {
  if (!pillEl) return;
  const alpha = (Math.max(0, Math.min(100, opacity)) / 100).toFixed(2);
  if (bg === "transparent") {
    pillEl.style.background = "transparent";
    pillEl.style.backdropFilter = "none";
    setWebkitBackdropFilter(pillEl, "none");
  } else {
    let r = 20,
      g = 20,
      b = 26; // dark default #14141a
    if (bg !== "") {
      r = Number.parseInt(bg.slice(1, 3), 16);
      g = Number.parseInt(bg.slice(3, 5), 16);
      b = Number.parseInt(bg.slice(5, 7), 16);
    }
    pillEl.style.background = `rgba(${r}, ${g}, ${b}, ${alpha})`;
    pillEl.style.backdropFilter = "blur(40px) saturate(1.6)";
    setWebkitBackdropFilter(pillEl, "blur(40px) saturate(1.6)");
  }
}

function applyTextColor(color: string) {
  baseTimerColor = color || "rgba(255, 255, 255, 0.7)";
  if (timerEl && timerEl.textContent !== "Processing") {
    timerEl.style.color = baseTimerColor;
  }
  const barBg = color || "linear-gradient(to top, #818cf8, #c4b5fd)";
  bars.forEach((b) => {
    b.style.background = barBg;
  });
}

// ─── Event listeners (Tauri → float) ─────────────────────────────────────────

// Volume level — only update bars when recording (not paused/idle/processing)
await listen<{ level: number; elapsed: number }>("volume-level", ({ payload }) => {
  const { level, elapsed } = payload;

  bars.forEach((bar, i) => {
    const threshold = (i / BAR_COUNT) * 0.9;
    const active = level > threshold;
    const heightPct = active
      ? Math.round(20 + Math.min(80, level * 100 * (1 - threshold * 0.4)))
      : 20;
    bar.style.height = `${heightPct}%`;
    bar.style.opacity = active ? "1" : "0.25";
  });

  if (timerEl) {
    const mins = Math.floor(elapsed / 60)
      .toString()
      .padStart(2, "0");
    const secs = (elapsed % 60).toString().padStart(2, "0");
    timerEl.textContent = `${mins}:${secs}`;
  }
});

// Recording status changes
await listen<{ status: string }>("recording-status", ({ payload }) => {
  const s = payload.status as FloatState;
  if (s === "idle" || s === "recording" || s === "paused" || s === "processing") {
    setFloatState(s);
  }
});

// Background + text config from main window
await listen<{ bg: string; opacity: number; textColor: string }>("float-config", ({ payload }) => {
  applyPillBg(payload.bg, payload.opacity);
  applyTextColor(payload.textColor);
});

// ─── Button interactions (float → Tauri) ─────────────────────────────────────

micWrap?.addEventListener("click", async () => {
  if (micWrap.classList.contains("mic-wrap--idle")) {
    await emit("start-recording", {});
  }
});

pauseBtn?.addEventListener("click", async () => {
  const isPaused = pauseBtn.textContent === "▶";
  await emit(isPaused ? "resume-recording" : "pause-recording", {});
});

stopBtn?.addEventListener("click", async () => {
  await emit("stop-recording", {});
});

cancelBtn?.addEventListener("click", async () => {
  await emit("cancel-recording", {});
});

// ─── Inject animation keyframes ───────────────────────────────────────────────

const style = document.createElement("style");
style.textContent = `
  @keyframes mic-glow-processing {
    0%, 100% { box-shadow: 0 0 0 0 rgba(129, 140, 248, 0); }
    50% { box-shadow: 0 0 0 6px rgba(129, 140, 248, 0.15); }
  }
`;
document.head.appendChild(style);

// Initialize in idle state
setFloatState("idle");
