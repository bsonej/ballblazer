import type { GameState, PlayerId } from "../shared/types";

const BASE = import.meta.env.BASE_URL;
const CLIPS = {
  song: `${BASE}sounds/song-of-the-grid.mp3`,
  start: `${BASE}sounds/game-start.mp3`,
  goal1: `${BASE}sounds/goal-jingle-1.mp3`,
  goal2: `${BASE}sounds/goal-jingle-2.mp3`,
  overtime: `${BASE}sounds/overtime.mp3`,
} as const;

const SAMPLES = {
  buzz: `${BASE}sounds/sfx/buzz.wav`,
  bbloop: `${BASE}sounds/bbloop.wav`,
  hat: `${BASE}sounds/sfx/hat.wav`,
  bounce: `${BASE}sounds/sfx/bounce.wav`,
  snap: `${BASE}sounds/sfx/snap.wav`,
  wall: `${BASE}sounds/sfx/wall.wav`,
  faceoff: `${BASE}sounds/sfx/faceoff.wav`,
  capture: `${BASE}sounds/sfx/capture.wav`,
  shot: `${BASE}sounds/sfx/shot.wav`,
  steal: `${BASE}sounds/sfx/steal.wav`,
  tone: `${BASE}sounds/sfx/tone.wav`,
} as const;

type SampleName = keyof typeof SAMPLES;

const SONG_VOLUME = 0.22;
const SONG_FADE_MS = 1400;
const CLIP_VOLUME = 0.4;
const SFX_MASTER = 1;
const SFX_MAKEUP = 1.2;
const HAT_STEP = 0.1;
const LOOP_VOLUME = 1.6;
const LOOP_HELD_VOLUME = 0.92;
const BOUNCE_GAIN = 0.07;
const BOUNCE_RATE = 0.72;
const BOUNCE_LOWPASS_HZ = 2100;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<SampleName, AudioBuffer>();
  private buzzSrc: AudioBufferSourceNode | null = null;
  private buzzGain: GainNode | null = null;
  private loopSrc: AudioBufferSourceNode | null = null;
  private loopGain: GainNode | null = null;
  private song: HTMLAudioElement | null = null;
  private clipBuffers = new Map<string, AudioBuffer>();
  private activeClips = new Set<HTMLAudioElement>();
  private activeClipSources = new Set<AudioBufferSourceNode>();
  private clipTimers = new Set<number>();
  private unlocked = false;
  private holdMusic = false;
  private winningJingle = false;
  private fadeFrame = 0;
  private rhythmOn = false;
  private rhythmHeld = false;
  private nextHatTime = 0;
  private lastTickSecond = -1;
  private muteWallUntilStartEnds = false;
  muted = false;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = SFX_MASTER;
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.18;
      const makeup = this.ctx.createGain();
      makeup.gain.value = SFX_MAKEUP;
      this.master.connect(compressor);
      compressor.connect(makeup);
      makeup.connect(this.ctx.destination);
    }
    await this.resumeContext();
    this.unlocked = true;
    this.ensureSong();
    await this.loadSamples();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) {
      this.master.gain.value = muted ? 0 : SFX_MASTER;
    }
    if (this.song) {
      this.song.muted = muted;
    }
    if (muted) {
      this.setBuzz(0);
    }
    this.updateLoopGain();
  }

  startMusic(force = false): void {
    if (!this.unlocked) {
      return;
    }
    if (this.holdMusic && !force) {
      return;
    }
    this.holdMusic = false;
    this.stopRhythm();
    this.stopPrimaryClips();
    const song = this.ensureSong();
    song.muted = this.muted;
    if (song.paused) {
      song.volume = 0;
      void song.play().then(() => this.fadeSongTo(SONG_VOLUME)).catch(() => undefined);
      return;
    }
    if (song.volume < SONG_VOLUME) {
      this.fadeSongTo(SONG_VOLUME);
    }
  }

  stopMusic(): void {
    this.holdMusic = false;
    this.winningJingle = false;
    this.muteWallUntilStartEnds = false;
    this.cancelFade();
    this.stopMatchAudio();
    this.stopPrimaryClips();
    if (!this.song) {
      return;
    }
    this.song.pause();
    this.song.volume = SONG_VOLUME;
  }

  private stopPrimaryClips(): void {
    for (const timer of this.clipTimers) {
      window.clearTimeout(timer);
    }
    this.clipTimers.clear();
    for (const clip of this.activeClips) {
      clip.pause();
    }
    this.activeClips.clear();
    for (const node of this.activeClipSources) {
      node.onended = null;
      try {
        node.stop();
      } catch {
        // Source may already have ended.
      }
      node.disconnect();
    }
    this.activeClipSources.clear();
  }

  stopMatchAudio(): void {
    this.stopRhythm();
    this.setBuzz(0);
  }

  gameStart(): void {
    this.stopLoop();
    this.muteWallUntilStartEnds = true;
    this.playClip(CLIPS.start, CLIP_VOLUME, () => {
      this.muteWallUntilStartEnds = false;
    });
  }

  updateMatch(state: GameState, localPlayer: PlayerId): void {
    if (!this.unlocked || state.phase === "over") {
      this.stopRhythm();
      this.setBuzz(0);
      return;
    }
    void this.resumeContext();
    this.pruneClips();
    this.startRhythm();
    this.rhythmHeld = state.ball.heldBy !== null;
    if (this.primaryMusicPlaying()) {
      this.stopLoop();
    } else {
      this.startLoop();
      this.scheduleRhythm();
    }
    this.updateLoopGain();
    this.updateCountdown(state);
  }

  snap(): void {
    if (!this.playSample("snap", 0.72)) {
      this.tone(1180, 0.035, "square", 0.26);
    }
  }

  capture(): void {
    if (!this.playSample("capture", 0.82)) {
      this.arp([392, 523, 659, 880], 0.028, 0.38);
    }
  }

  shot(): void {
    if (!this.playSample("shot", 0.9)) {
      this.arp([980, 820, 680, 540, 420, 310, 230], 0.016, 0.58);
    }
  }

  steal(): void {
    if (!this.playSample("steal", 0.86)) {
      this.arp([640, 480, 340, 220, 150], 0.022, 0.42);
    }
  }

  lightning(): void {
    this.arp([1560, 980, 1720, 740, 1280, 420, 880], 0.016, 0.52);
    this.tone(160, 0.14, "square", 0.3);
  }

  bounce(): void {
    if (!this.playSample("bounce", BOUNCE_GAIN, BOUNCE_RATE, undefined, BOUNCE_LOWPASS_HZ)) {
      this.tone(160, 0.05, "square", 0.055);
    }
  }

  wall(): void {
    if (this.muteWallUntilStartEnds) {
      return;
    }
    if (!this.playSample("wall", 0.7)) {
      this.tone(988, 0.045, "square", 0.38);
    }
  }

  faceoff(): void {
    if (!this.playSample("faceoff", 0.78)) {
      this.arp([180, 240, 320, 420, 540], 0.03, 0.34);
    }
  }

  win(): void {
    if (this.winningJingle) {
      return;
    }
    this.tone(784, 0.12, "square", 0.3);
    this.later(0.12, () => this.tone(988, 0.12, "square", 0.3));
    this.later(0.24, () => this.sweep(1175, 1568, 0.28, "square", 0.34));
  }

  goal(winning: boolean): void {
    this.stopLoop();
    if (!winning) {
      this.playClip(CLIPS.goal2, CLIP_VOLUME);
      return;
    }
    this.winningJingle = true;
    this.holdMusic = true;
    this.playClip(CLIPS.goal1, CLIP_VOLUME, () => {
      this.holdMusic = false;
      this.startMusic();
    });
  }

  overtime(): void {
    this.stopLoop();
    this.playClip(CLIPS.overtime, CLIP_VOLUME);
  }

  setBuzz(amount: number): void {
    if (!this.ctx || !this.master) {
      return;
    }
    if (amount <= 0.02 || this.muted) {
      if (this.buzzGain) {
        this.buzzGain.gain.value = 0;
      }
      return;
    }
    const buffer = this.buffers.get("buzz");
    if (!buffer) {
      return;
    }
    if (!this.buzzSrc || !this.buzzGain) {
      this.buzzSrc = this.ctx.createBufferSource();
      this.buzzSrc.buffer = buffer;
      this.buzzSrc.loop = true;
      this.buzzGain = this.ctx.createGain();
      this.buzzSrc.connect(this.buzzGain);
      this.buzzGain.connect(this.master);
      this.buzzSrc.start();
    }
    this.buzzSrc.playbackRate.value = 0.92 + amount * 0.28;
    this.buzzGain.gain.value = 0.16 + amount * 0.5;
  }

  private async loadSamples(): Promise<void> {
    if (!this.ctx) {
      return;
    }
    const sampleLoads =
      this.buffers.size === Object.keys(SAMPLES).length
        ? []
        : (Object.keys(SAMPLES) as SampleName[]).map(async (name) => {
            try {
              const response = await fetch(SAMPLES[name]);
              const data = await response.arrayBuffer();
              const buffer = await this.ctx!.decodeAudioData(data.slice(0));
              this.buffers.set(name, buffer);
            } catch {
              // Keep synthesis fallbacks if a sample cannot be decoded.
            }
          });
    const clipLoads = Object.values(CLIPS)
      .filter((src) => src !== CLIPS.song && !this.clipBuffers.has(src))
      .map(async (src) => {
        try {
          const response = await fetch(src);
          const data = await response.arrayBuffer();
          const buffer = await this.ctx!.decodeAudioData(data.slice(0));
          this.clipBuffers.set(src, buffer);
        } catch {
          // Fall back to HTML audio clips if a jingle cannot be decoded.
        }
      });
    await Promise.all([...sampleLoads, ...clipLoads]);
  }

  private playSample(
    name: SampleName,
    gain: number,
    rate = 1,
    when?: number,
    lowpassHz?: number,
  ): boolean {
    const buffer = this.buffers.get(name);
    if (!buffer || !this.ctx || !this.master || this.muted) {
      return false;
    }
    void this.resumeContext();
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    g.gain.value = gain;
    let filter: BiquadFilterNode | null = null;
    if (lowpassHz) {
      filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowpassHz;
      filter.Q.value = 0.7;
      src.connect(filter);
      filter.connect(g);
    } else {
      src.connect(g);
    }
    g.connect(this.master);
    src.onended = () => {
      src.disconnect();
      filter?.disconnect();
      g.disconnect();
    };
    try {
      src.start(when ?? this.ctx.currentTime);
    } catch {
      return false;
    }
    return true;
  }

  private startRhythm(): void {
    if (!this.ctx || this.rhythmOn) {
      return;
    }
    this.rhythmOn = true;
    this.nextHatTime = this.ctx.currentTime + 0.04;
  }

  private stopRhythm(): void {
    this.rhythmOn = false;
    this.rhythmHeld = false;
    this.lastTickSecond = -1;
    this.stopLoop();
  }

  private startLoop(): void {
    const buffer = this.buffers.get("bbloop");
    if (!buffer || !this.ctx || !this.master || this.loopSrc) {
      return;
    }
    this.loopSrc = this.ctx.createBufferSource();
    this.loopSrc.buffer = buffer;
    this.loopSrc.loop = true;
    this.loopGain = this.ctx.createGain();
    this.loopSrc.connect(this.loopGain);
    this.loopGain.connect(this.master);
    this.updateLoopGain();
    const src = this.loopSrc;
    src.onended = () => {
      if (this.loopSrc === src) {
        this.loopSrc = null;
      }
    };
    try {
      src.start();
    } catch {
      this.loopSrc = null;
      this.loopGain.disconnect();
      this.loopGain = null;
    }
  }

  private stopLoop(): void {
    const src = this.loopSrc;
    const gain = this.loopGain;
    this.loopSrc = null;
    this.loopGain = null;
    if (src) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Source may already have ended.
      }
      src.disconnect();
    }
    if (gain) {
      gain.disconnect();
    }
  }

  private updateLoopGain(): void {
    if (!this.loopGain) {
      return;
    }
    if (this.muted || !this.rhythmOn) {
      this.loopGain.gain.value = 0;
      return;
    }
    this.loopGain.gain.value = this.rhythmHeld ? LOOP_HELD_VOLUME : LOOP_VOLUME;
  }

  private scheduleRhythm(): void {
    if (!this.ctx || !this.rhythmOn || this.muted) {
      return;
    }
    if (!this.loopSrc) {
      this.startLoop();
    }
    if (this.loopSrc) {
      return;
    }
    const now = this.ctx.currentTime;
    if (this.nextHatTime < now) {
      this.nextHatTime = now;
    }
    while (this.nextHatTime < now + 0.18) {
      const gain = this.rhythmHeld ? 0.055 : 0.1;
      if (!this.playSample("hat", gain, 1, this.nextHatTime)) {
        this.pokeyNoise(0.028, gain, 7800, 2600, this.nextHatTime);
      }
      this.nextHatTime += HAT_STEP;
    }
  }

  private updateCountdown(state: GameState): void {
    const running = state.phase === "play" && state.overtimeIntro <= 0;
    if (!running || state.timeLeft > 10) {
      this.lastTickSecond = -1;
      return;
    }
    const second = Math.ceil(state.timeLeft);
    if (second === this.lastTickSecond || second <= 0 || second > 10) {
      return;
    }
    this.lastTickSecond = second;
    const rate = second % 2 === 0 ? 1 : 1.18;
    if (!this.playSample("tone", 0.42, rate)) {
      this.tone(second % 2 === 0 ? 880 : 1175, 0.05, "square", 0.28);
    }
  }

  private ensureSong(): HTMLAudioElement {
    if (!this.song) {
      this.song = new Audio(CLIPS.song);
      this.song.loop = true;
      this.song.preload = "auto";
      this.song.volume = SONG_VOLUME;
    }
    return this.song;
  }

  private playClip(src: string, volume: number, onEnded?: () => void): void {
    if (!this.unlocked || this.muted) {
      onEnded?.();
      return;
    }
    this.stopLoop();
    const buffer = this.clipBuffers.get(src);
    if (buffer && this.ctx && this.master) {
      void this.resumeContext();
      const node = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      node.buffer = buffer;
      gain.gain.value = volume;
      node.connect(gain);
      gain.connect(this.master);
      this.activeClipSources.add(node);
      let finished = false;
      const finish = () => {
        if (finished) {
          return;
        }
        finished = true;
        this.activeClipSources.delete(node);
        try {
          node.disconnect();
          gain.disconnect();
        } catch {
          // Node may already be disconnected.
        }
        onEnded?.();
      };
      node.onended = finish;
      try {
        node.start();
      } catch {
        finish();
        return;
      }
      this.armClipTimer(finish, buffer.duration * 1000 + 400);
      return;
    }
    const clip = new Audio(src);
    clip.volume = volume;
    this.activeClips.add(clip);
    let finished = false;
    const finish = () => {
      if (finished) {
        return;
      }
      finished = true;
      this.activeClips.delete(clip);
      onEnded?.();
    };
    clip.addEventListener("ended", finish, { once: true });
    clip.addEventListener("error", finish, { once: true });
    const armTimeout = () => {
      const durationMs =
        Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration * 1000 + 400 : 8000;
      this.armClipTimer(finish, durationMs);
    };
    if (clip.readyState >= 1) {
      armTimeout();
    } else {
      clip.addEventListener("loadedmetadata", armTimeout, { once: true });
      this.armClipTimer(armTimeout, 1500);
    }
    void clip.play().catch(finish);
  }

  private armClipTimer(fn: () => void, delayMs: number): void {
    const timer = window.setTimeout(() => {
      this.clipTimers.delete(timer);
      fn();
    }, delayMs);
    this.clipTimers.add(timer);
  }

  private pruneClips(): void {
    for (const clip of [...this.activeClips]) {
      if (clip.ended || clip.error || (clip.paused && clip.currentTime > 0)) {
        this.activeClips.delete(clip);
      }
    }
  }

  private primaryMusicPlaying(): boolean {
    if (this.song && !this.song.paused) {
      return true;
    }
    if (this.activeClipSources.size > 0) {
      return true;
    }
    for (const clip of this.activeClips) {
      if (!clip.paused && !clip.ended) {
        return true;
      }
    }
    return false;
  }

  private async resumeContext(): Promise<void> {
    if (this.ctx && this.ctx.state !== "running") {
      try {
        await this.ctx.resume();
      } catch {
        // The next gesture or match tick can try again.
      }
    }
  }

  private fadeSongTo(target: number): void {
    const song = this.ensureSong();
    this.cancelFade();
    const start = song.volume;
    const startedAt = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - startedAt) / SONG_FADE_MS);
      song.volume = start + (target - start) * t;
      if (t < 1) {
        this.fadeFrame = requestAnimationFrame(step);
        return;
      }
      this.fadeFrame = 0;
    };
    this.fadeFrame = requestAnimationFrame(step);
  }

  private cancelFade(): void {
    if (this.fadeFrame) {
      cancelAnimationFrame(this.fadeFrame);
      this.fadeFrame = 0;
    }
  }

  private later(delay: number, fn: () => void): void {
    window.setTimeout(fn, delay * 1000);
  }

  private arp(freqs: number[], step: number, gain: number): void {
    freqs.forEach((freq, index) => {
      this.later(index * step, () => this.tone(freq, step * 1.15, "square", gain));
    });
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    when?: number,
  ): void {
    this.sweep(freq, freq, dur, type, gain, when);
  }

  private sweep(
    from: number,
    to: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    when?: number,
  ): void {
    if (!this.ctx || !this.master || this.muted) {
      return;
    }
    const now = when ?? this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    if (from !== to) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + dur);
    }
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur);
  }

  private pokeyNoise(
    dur: number,
    gain: number,
    clockHz: number,
    cutoff: number,
    when?: number,
  ): void {
    if (!this.ctx || !this.master || this.muted) {
      return;
    }
    const now = when ?? this.ctx.currentTime;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    const hold = Math.max(1, Math.floor(this.ctx.sampleRate / clockHz));
    let lfsr = 0x1ff;
    let sample = 0;
    for (let i = 0; i < length; i += 1) {
      if (i % hold === 0) {
        const bit = ((lfsr >> 0) ^ (lfsr >> 5)) & 1;
        lfsr = (lfsr >> 1) | (bit << 8);
        sample = (lfsr & 1) === 1 ? 1 : -1;
      }
      data[i] = sample;
    }
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.value = cutoff;
    filter.Q.value = 0.9;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
  }
}
