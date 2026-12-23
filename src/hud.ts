import { PLAYER_CSS } from "../shared/constants";
import type { GameState } from "../shared/types";

const LED_FONT = "LED Counter 7";
const TIMER_TEMPLATE = "00:00:00";
const TIMER_GHOST = "#2c3340";

export class Hud {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("HUD canvas unavailable");
    }
    this.ctx = ctx;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    void document.fonts.load(`64px "${LED_FONT}"`);
    const face = new FontFace(
      LED_FONT,
      `url(${import.meta.env.BASE_URL}font/led_counter-7.ttf)`,
    );
    void face.load().then((loaded) => document.fonts.add(loaded));
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(state: GameState | null, split: boolean, _localPlayer?: number, message = ""): void {
    const ctx = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    if (!state) {
      return;
    }

    const barH = Math.max(54, Math.round(h * 0.08));
    const barY = split ? Math.floor((h - barH) / 2) : 16;
    ctx.fillStyle = split ? "#05070c" : "rgba(5,7,12,0.72)";
    ctx.fillRect(0, barY, w, barH);

    this.drawScore(state, barY, barH, w);

    if (state.overtime && state.phase !== "over") {
      this.banner("SUDDEN DEATH", w, h, split);
    }
    if (message) {
      this.banner(message, w, h, split);
    }
  }

  private drawScore(state: GameState, barY: number, barH: number, w: number): void {
    const ctx = this.ctx;
    const cy = barY + barH / 2;
    let timerSize = Math.max(22, Math.round(barH * 0.6));
    ctx.font = `${timerSize}px "${LED_FONT}", sans-serif`;
    let slot = Math.max(ctx.measureText("0").width, ctx.measureText(":").width);
    const filled: Array<0 | 1 | null> = [];
    for (let i = 0; i < state.scores[0]; i += 1) filled.push(0);
    for (let i = 0; i < state.scores[1]; i += 1) filled.push(1);
    while (filled.length < 10) filled.push(null);

    const radius = (w < 560 ? 6 : 8) * 1.2;
    const gap = Math.min(34, Math.max(w < 560 ? 14 : 16, w / 28));
    const groupWidth = gap * 4;
    const leftStart = w * 0.25 - groupWidth / 2;
    const rightStart = w * 0.75 - groupWidth / 2;
    const maxClock = rightStart - (leftStart + groupWidth) - 28;
    while (slot * TIMER_TEMPLATE.length > maxClock && timerSize > 14) {
      timerSize -= 1;
      ctx.font = `${timerSize}px "${LED_FONT}", sans-serif`;
      slot = Math.max(ctx.measureText("0").width, ctx.measureText(":").width);
    }
    const fill = scoreFill(state);
    for (let i = 0; i < 10; i += 1) {
      const x = i < 5 ? leftStart + i * gap : rightStart + (i - 5) * gap;
      ctx.beginPath();
      ctx.arc(x, cy, radius, 0, Math.PI * 2);
      const owner = filled[i];
      ctx.fillStyle = owner === null ? "#1a2230" : fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffe14a";
      ctx.stroke();
    }

    this.drawTimer(state, w / 2, cy, timerSize, slot);
  }

  private drawTimer(
    state: GameState,
    cx: number,
    cy: number,
    timerSize: number,
    slot: number,
  ): void {
    const ctx = this.ctx;
    const start = cx - (slot * TIMER_TEMPLATE.length) / 2;
    ctx.font = `${timerSize}px "${LED_FONT}", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = TIMER_GHOST;
    this.drawTimerGlyphs(TIMER_TEMPLATE, start, cy, slot);

    const live = formatTime(state);
    ctx.fillStyle = "#ffe14a";
    if (live === "OT") {
      ctx.fillText("OT", cx, cy + 1);
      return;
    }
    this.drawTimerGlyphs(live, start, cy, slot, true);
  }

  private drawTimerGlyphs(
    text: string,
    start: number,
    cy: number,
    slot: number,
    hideLeadingZeros = false,
  ): void {
    const ctx = this.ctx;
    let leading = hideLeadingZeros;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i]!;
      if (leading && ch === "0") {
        continue;
      }
      if (ch !== "0") {
        leading = false;
      }
      ctx.fillText(ch, start + (i + 0.5) * slot, cy + 1);
    }
  }

  private banner(text: string, w: number, h: number, split: boolean): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    const y = split ? h * 0.22 : h * 0.18;
    ctx.fillRect(w / 2 - 140, y, 280, 36);
    ctx.fillStyle = "#ffe14a";
    ctx.font = "700 18px Orbitron, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(text, w / 2, y + 20);
  }
}

function scoreFill(state: GameState): string {
  if (state.scores[0] === state.scores[1]) {
    return "#ffffff";
  }
  return state.scores[0] > state.scores[1] ? PLAYER_CSS[0] : PLAYER_CSS[1];
}

function formatTime(state: GameState): string {
  if (state.overtime) {
    return "OT";
  }
  const t = Math.max(0, state.timeLeft);
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const hundredths = Math.floor((t % 1) * 100);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}:${hundredths
    .toString()
    .padStart(2, "0")}`;
}
