import { PLAYER_CSS } from "../shared/constants";
import type { GameState, PlayerId } from "../shared/types";
import { playHint } from "./hints";

const LED_FONT = "LED Counter 7";
const TIMER_TEMPLATE = "00:00:00";
const TIMER_GHOST = "#2c3340";
const HINT_BAND = 16;

export function hudBarHeight(h: number, players: number): number {
  const base = Math.max(54, Math.round(h * 0.08));
  const bar = players > 2 ? Math.max(92, Math.round(base * 1.75)) : base;
  return bar + HINT_BAND;
}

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

  draw(
    state: GameState | null,
    split: boolean,
    localPlayer: PlayerId = 0,
    message = "",
    viewArrows = split,
    showHints = true,
  ): void {
    const ctx = this.ctx;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);
    if (!state) {
      return;
    }

    const barH = hudBarHeight(h, state.playerCount);
    const barY = split ? Math.floor((h - barH) / 2) : 16;
    ctx.fillStyle = split ? "#05070c" : "rgba(5,7,12,0.72)";
    ctx.fillRect(0, barY, w, barH);

    this.drawScore(state, barY, barH, w, localPlayer, split, showHints);
    if (viewArrows) {
      this.drawViewArrows(state, barY, barH, w);
    }
    if (split && state.playerCount === 4) {
      this.drawLocalFourBorders(w, h, barH);
    }

    if (message) {
      this.banner(message, w, h, split);
    }
  }

  private drawViewArrows(state: GameState, barY: number, barH: number, w: number): void {
    const cy = barY + barH / 2;
    const inset = Math.max(18, Math.round(w * 0.018));
    const size = Math.max(16, Math.round(barH * (state.playerCount > 2 ? 0.24 : 0.46)));
    if (state.playerCount === 4) {
      const lift = Math.max(16, Math.round(barH * 0.24));
      this.drawArrow(inset, cy - lift, "up", PLAYER_CSS[0]!, size);
      this.drawArrow(inset, cy + lift, "down", PLAYER_CSS[2]!, size);
      this.drawArrow(w - inset, cy - lift, "up", PLAYER_CSS[1]!, size);
      this.drawArrow(w - inset, cy + lift, "down", PLAYER_CSS[3]!, size);
      return;
    }
    this.drawArrow(inset, cy, "up", PLAYER_CSS[0]!, size);
    this.drawArrow(w - inset, cy, "down", PLAYER_CSS[1]!, size);
  }

  private drawArrow(
    cx: number,
    cy: number,
    dir: "up" | "down",
    color: string,
    size: number,
  ): void {
    const ctx = this.ctx;
    const head = size * 0.62;
    const shaft = size * 0.22;
    const tip = dir === "up" ? cy - size * 0.52 : cy + size * 0.52;
    const base = dir === "up" ? tip + head : tip - head;
    const tail = dir === "up" ? cy + size * 0.48 : cy - size * 0.48;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, tip);
    ctx.lineTo(cx + head * 0.72, base);
    ctx.lineTo(cx + shaft, base);
    ctx.lineTo(cx + shaft, tail);
    ctx.lineTo(cx - shaft, tail);
    ctx.lineTo(cx - shaft, base);
    ctx.lineTo(cx - head * 0.72, base);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffe14a";
    ctx.stroke();
    ctx.restore();
  }

  private drawLocalFourBorders(w: number, h: number, barH: number): void {
    const ctx = this.ctx;
    const viewW = Math.floor(w / 2);
    const viewH = Math.floor((h - barH) / 2);
    const bottom = viewH + barH;
    const slots: Array<{ player: 0 | 1 | 2 | 3; x: number; y: number; width: number; height: number }> = [
      { player: 0, x: 0, y: 0, width: viewW, height: viewH },
      { player: 1, x: viewW, y: 0, width: w - viewW, height: viewH },
      { player: 2, x: 0, y: bottom, width: viewW, height: h - bottom },
      { player: 3, x: viewW, y: bottom, width: w - viewW, height: h - bottom },
    ];
    ctx.lineWidth = 2;
    for (const slot of slots) {
      ctx.strokeStyle = PLAYER_CSS[slot.player]!;
      ctx.strokeRect(slot.x + 1, slot.y + 1, slot.width - 2, slot.height - 2);
    }
  }

  private drawScore(
    state: GameState,
    barY: number,
    barH: number,
    w: number,
    localPlayer: PlayerId,
    split: boolean,
    showHints: boolean,
  ): void {
    const ctx = this.ctx;
    const rows = state.playerCount > 2 ? 2 : 1;
    const radius = (w < 560 ? 6 : 8) * 1.2;
    const rowGap = radius * 2 + 8;
    const blockH = rows === 1 ? 0 : rowGap;
    const hint = showHints ? playHint(state, localPlayer, split) : "";
    const contentH = hint ? barH - HINT_BAND : barH;
    const cy = barY + contentH / 2;
    const topY = cy - blockH / 2;
    let timerSize = Math.max(22, Math.round((rows === 1 ? contentH : contentH * 0.42) * 0.6));
    ctx.font = `${timerSize}px "${LED_FONT}", sans-serif`;
    let slot = Math.max(ctx.measureText("0").width, ctx.measureText(":").width);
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

    this.drawScoreRow(state, 0, 1, topY, leftStart, rightStart, gap, radius);
    if (rows === 2) {
      this.drawScoreRow(state, 2, 3, topY + rowGap, leftStart, rightStart, gap, radius);
    }

    this.drawTimer(state, w / 2, cy, timerSize, slot);
    if (hint) {
      this.drawHint(hint, w, cy, timerSize, state.overtimeIntro > 0);
    }
  }

  private drawHint(
    text: string,
    w: number,
    timerCy: number,
    timerSize: number,
    overtimeIntro: boolean,
  ): void {
    const ctx = this.ctx;
    const size = w < 560 ? 10 : 11;
    const timerBottom = overtimeIntro
      ? timerCy + Math.max(12, Math.round(timerSize * 0.72))
      : timerCy + timerSize / 2;
    ctx.font = `600 ${size}px Orbitron, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255, 225, 74, 0.92)";
    ctx.fillText(text, w / 2, timerBottom + 2);
  }

  private drawScoreRow(
    state: GameState,
    leftPlayer: 0 | 1 | 2 | 3,
    rightPlayer: 0 | 1 | 2 | 3,
    cy: number,
    leftStart: number,
    rightStart: number,
    gap: number,
    radius: number,
  ): void {
    const ctx = this.ctx;
    const filled: Array<0 | 1 | 2 | 3 | null> = [];
    const leftScore = state.scores[leftPlayer] ?? 0;
    const rightScore = state.scores[rightPlayer] ?? 0;
    for (let i = 0; i < leftScore; i += 1) filled.push(leftPlayer);
    for (let i = 0; i < rightScore; i += 1) filled.push(rightPlayer);
    while (filled.length < 10) filled.push(null);
    const fill = scoreFill(leftScore, rightScore, leftPlayer, rightPlayer);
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

    ctx.fillStyle = "#ffe14a";
    if (state.overtimeIntro > 0) {
      const line = Math.max(12, Math.round(timerSize * 0.72));
      ctx.font = `${line}px "${LED_FONT}", sans-serif`;
      ctx.fillText("OVER", cx, cy - line * 0.48);
      ctx.fillText("TIME", cx, cy + line * 0.52);
      return;
    }

    ctx.fillStyle = TIMER_GHOST;
    ctx.font = `${timerSize}px "${LED_FONT}", sans-serif`;
    this.drawTimerGlyphs(TIMER_TEMPLATE, start, cy, slot);

    const live = formatTime(state);
    ctx.fillStyle = "#ffe14a";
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

function scoreFill(
  leftScore: number,
  rightScore: number,
  leftPlayer: 0 | 1 | 2 | 3,
  rightPlayer: 0 | 1 | 2 | 3,
): string {
  if (leftScore === rightScore) {
    return "#ffffff";
  }
  return leftScore > rightScore ? PLAYER_CSS[leftPlayer]! : PLAYER_CSS[rightPlayer]!;
}

function formatTime(state: GameState): string {
  const t = Math.max(0, state.timeLeft);
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const hundredths = Math.floor((t % 1) * 100);
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}:${hundredths
    .toString()
    .padStart(2, "0")}`;
}
