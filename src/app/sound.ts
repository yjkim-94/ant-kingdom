/** 효과음. 파일 없이 그때그때 만들어 낸다. */
export type Cue = "tap" | "done" | "found" | "hatch" | "warn" | "winter" | "thaw" | "sad";
const KEY = "ant-kingdom-sound";
/** 같은 소리는 이만큼 지나야 다시 낸다(ms) */
const GAP: Record<Cue, number> = { tap: 60, done: 500, found: 500, hatch: 1500, warn: 500, winter: 500, thaw: 500, sad: 800 };
/** [시작(초), 높이(Hz), 길이(초), 크기] */
const NOTES: Record<Exclude<Cue, "tap">, [number, number, number, number][]> = {
  done: [[0, 392, 0.16, 0.5], [0.11, 523, 0.16, 0.5], [0.22, 659, 0.34, 0.55]],
  found: [[0, 880, 0.12, 0.35], [0.08, 1175, 0.3, 0.4]],
  hatch: [[0, 660, 0.07, 0.16], [0.06, 990, 0.09, 0.14]],
  warn: [[0, 330, 0.2, 0.5], [0.24, 294, 0.34, 0.5]],
  winter: [[0, 523, 0.5, 0.32], [0.2, 392, 0.6, 0.32], [0.45, 330, 0.9, 0.35]],
  thaw: [[0, 392, 0.2, 0.4], [0.14, 494, 0.2, 0.4], [0.28, 587, 0.2, 0.4], [0.42, 784, 0.5, 0.45]],
  sad: [[0, 349, 0.35, 0.35], [0.28, 277, 0.6, 0.35]],
};
const read = () => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};

class Sound {
  private on = read();
  private ctx?: AudioContext;
  private readonly last = new Map<Cue, number>();

  get enabled(): boolean {
    return this.on;
  }
  set enabled(on: boolean) {
    this.on = on;
    try {
      localStorage.setItem(KEY, on ? "on" : "off");
    } catch {
      // 저장할 수 없으면 이번에만 적용된다
    }
  }

  /** 브라우저는 손을 댄 뒤에만 소리를 허락한다. 누를 때마다 부른다. */
  wake(): void {
    if (!this.on) return;
    try {
      this.ctx ??= new AudioContext();
      // iOS는 전화 등으로 끊기면 "interrupted"가 된다.
      if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
    } catch {
      // 소리를 낼 수 없는 기기
    }
  }

  play(cue: Cue): void {
    const now = performance.now();
    if (now - (this.last.get(cue) ?? Number.NEGATIVE_INFINITY) < GAP[cue]) return;
    this.last.set(cue, now);
    if (this.on && (cue === "done" || cue === "found")) navigator.vibrate?.(15);
    const { ctx } = this;
    if (!this.on || ctx?.state !== "running") return;
    if (cue === "tap") return this.knock(ctx);
    for (const [at, pitch, length, volume] of NOTES[cue]) this.tone(ctx, ctx.currentTime + at, pitch, length, volume * 0.16);
  }

  /** 나무를 두드리는 듯한 짧은 소리 */
  private knock(ctx: AudioContext): void {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(240, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.06);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.1);
  }
  /** 나무 실로폰 같은 음 */
  private tone(ctx: AudioContext, t: number, pitch: number, length: number, volume: number): void {
    for (const [times, share] of [[1, 1], [3.9, 0.18]] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = pitch * times;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(volume * share, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + length);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + length + 0.02);
    }
  }
}
export const sound = new Sound();
