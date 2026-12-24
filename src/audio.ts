const BASE = import.meta.env.BASE_URL;
const CLIPS = {
  song: `${BASE}sounds/song-of-the-grid.mp3`,
  start: `${BASE}sounds/game-start.mp3`,
  goal1: `${BASE}sounds/goal-jingle-1.mp3`,
  goal2: `${BASE}sounds/goal-jingle-2.mp3`,
  overtime: `${BASE}sounds/overtime.mp3`,
} as const;

const SONG_VOLUME = 0.55;
const SONG_FADE_MS = 1400;

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buzz: OscillatorNode | null = null;
  private buzzGain: GainNode | null = null;
  private buzzFilter: BiquadFilterNode | null = null;
  private song: HTMLAudioElement | null = null;
  private unlocked = false;
  private holdMusic = false;
  private winningJingle = false;
  private fadeFrame = 0;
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

  startMusic(force = false): void {
    if (!this.unlocked) {
      return;
    }
    if (this.holdMusic && !force) {
      return;
    }
    this.holdMusic = false;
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
    this.cancelFade();
    if (!this.song) {
      return;
    }
    this.song.pause();
    this.song.volume = SONG_VOLUME;
  }

  gameStart(): void {
    this.playClip(CLIPS.start, 0.9);
  }

  snap(): void {
    this.sweep(980, 420, 0.045, "square", 0.09);
    this.sweep(240, 160, 0.06, "square", 0.05);
  }

  capture(): void {
    this.sweep(280, 640, 0.09, "square", 0.1);
    this.sweep(640, 880, 0.08, "triangle", 0.07);
  }

  shot(): void {
    this.noise(0.09, 0.14, 1800);
    this.sweep(220, 70, 0.16, "sawtooth", 0.12);
  }

  steal(): void {
    this.noise(0.12, 0.16, 900);
    this.sweep(160, 90, 0.14, "square", 0.11);
    this.sweep(520, 180, 0.1, "sawtooth", 0.08);
  }

  bounce(): void {
    this.sweep(260, 140, 0.07, "square", 0.07);
    this.noise(0.04, 0.05, 700);
  }

  wall(): void {
    this.sweep(180, 90, 0.1, "triangle", 0.08);
    this.noise(0.06, 0.06, 500);
  }

  faceoff(): void {
    this.noise(0.18, 0.1, 1400);
    this.sweep(140, 420, 0.2, "sawtooth", 0.08);
  }

  win(): void {
    if (this.winningJingle) {
      return;
    }
    this.sweep(392, 392, 0.12, "square", 0.08);
    this.later(0.12, () => this.sweep(523, 523, 0.12, "square", 0.08));
    this.later(0.24, () => this.sweep(659, 784, 0.22, "square", 0.09));
  }

  goal(winning: boolean): void {
    if (!winning) {
      this.playClip(CLIPS.goal1, 0.95);
      return;
    }
    this.winningJingle = true;
    this.holdMusic = true;
    this.playClip(CLIPS.goal2, 0.95, () => {
      this.holdMusic = false;
      this.startMusic();
    });
  }

  overtime(): void {
    this.playClip(CLIPS.overtime, 0.95);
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
    if (!this.buzz || !this.buzzGain || !this.buzzFilter) {
      this.buzz = this.ctx.createOscillator();
      this.buzz.type = "square";
      this.buzzFilter = this.ctx.createBiquadFilter();
      this.buzzFilter.type = "bandpass";
      this.buzzFilter.frequency.value = 180;
      this.buzzFilter.Q.value = 4;
      this.buzzGain = this.ctx.createGain();
      this.buzz.connect(this.buzzFilter);
      this.buzzFilter.connect(this.buzzGain);
      this.buzzGain.connect(this.master);
      this.buzz.start();
    }
    this.buzz.frequency.value = 62 + amount * 48;
    this.buzzFilter.frequency.value = 140 + amount * 160;
    this.buzzGain.gain.value = 0.012 + amount * 0.055;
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
    const clip = new Audio(src);
    clip.volume = volume;
    if (onEnded) {
      let finished = false;
      const finish = () => {
        if (finished) {
          return;
        }
        finished = true;
        onEnded();
      };
      clip.addEventListener("ended", finish, { once: true });
      clip.addEventListener("error", finish, { once: true });
      void clip.play().catch(finish);
      return;
    }
    void clip.play().catch(() => undefined);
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

  private sweep(
    from: number,
    to: number,
    dur: number,
    type: OscillatorType,
    gain: number,
  ): void {
    if (!this.ctx || !this.master || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur);
  }

  private noise(dur: number, gain: number, cutoff: number): void {
    if (!this.ctx || !this.master || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(now);
  }
}
