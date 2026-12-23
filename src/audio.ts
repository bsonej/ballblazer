const BASE = import.meta.env.BASE_URL;
const CLIPS = {
  song: `${BASE}sounds/song-of-the-grid.mp3`,
  start: `${BASE}sounds/game-start.mp3`,
  goal1: `${BASE}sounds/goal-jingle-1.mp3`,
  goal2: `${BASE}sounds/goal-jingle-2.mp3`,
} as const;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buzz: OscillatorNode | null = null;
  private buzzGain: GainNode | null = null;
  private song: HTMLAudioElement | null = null;
  private unlocked = false;
  muted = false;

  async unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state !== "running") {
      await this.ctx.resume();
    }
    this.unlocked = true;
    this.ensureSong();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) {
      this.master.gain.value = muted ? 0 : 0.22;
    }
    if (this.song) {
      this.song.muted = muted;
    }
  }

  startMusic(): void {
    if (!this.unlocked) {
      return;
    }
    const song = this.ensureSong();
    song.muted = this.muted;
    if (song.paused) {
      void song.play().catch(() => undefined);
    }
  }

  stopMusic(): void {
    if (!this.song) {
      return;
    }
    this.song.pause();
  }

  gameStart(): void {
    this.playClip(CLIPS.start, 0.9);
  }

  snap(): void {
    this.blip(420, 0.05, "square", 0.08);
    this.blip(180, 0.07, "sawtooth", 0.05);
  }

  capture(): void {
    this.blip(260, 0.12, "triangle", 0.1);
    this.blip(520, 0.16, "sine", 0.08);
  }

  shot(): void {
    this.noise(0.12, 0.16);
    this.blip(140, 0.18, "sawtooth", 0.12);
  }

  bounce(): void {
    this.blip(190, 0.06, "square", 0.06);
  }

  wall(): void {
    this.blip(110, 0.08, "triangle", 0.07);
  }

  goal(player: 0 | 1): void {
    this.playClip(player === 0 ? CLIPS.goal1 : CLIPS.goal2, 0.95);
  }

  setBuzz(amount: number): void {
    if (!this.ctx || !this.master) {
      return;
    }
    if (amount <= 0.02) {
      if (this.buzzGain) {
        this.buzzGain.gain.value = 0;
      }
      return;
    }
    if (!this.buzz || !this.buzzGain) {
      this.buzz = this.ctx.createOscillator();
      this.buzz.type = "sawtooth";
      this.buzzGain = this.ctx.createGain();
      this.buzz.connect(this.buzzGain);
      this.buzzGain.connect(this.master);
      this.buzz.start();
    }
    this.buzz.frequency.value = 70 + amount * 90;
    this.buzzGain.gain.value = 0.015 + amount * 0.05;
  }

  private ensureSong(): HTMLAudioElement {
    if (!this.song) {
      this.song = new Audio(CLIPS.song);
      this.song.loop = true;
      this.song.preload = "auto";
      this.song.volume = 0.55;
    }
    return this.song;
  }

  private playClip(src: string, volume: number): void {
    if (!this.unlocked || this.muted) {
      return;
    }
    const clip = new Audio(src);
    clip.volume = volume;
    void clip.play().catch(() => undefined);
  }

  private blip(freq: number, dur: number, type: OscillatorType, gain: number): void {
    if (!this.ctx || !this.master) {
      return;
    }
    this.tone(freq, dur, type, gain, this.master);
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number,
    dest: AudioNode,
  ): void {
    if (!this.ctx) {
      return;
    }
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = gain;
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  }

  private noise(dur: number, gain: number): void {
    if (!this.ctx || !this.master) {
      return;
    }
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    g.gain.value = gain;
    g.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
    src.connect(g);
    g.connect(this.master);
    src.start();
  }
}
