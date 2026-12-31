export interface Summary {
  fps: number;
  /** 느린 쪽 5% 경계의 프레임 간격 */
  p95Ms: number;
  tickMs: number;
  drawMs: number;
  dropped: number;
}
const mean = (a: readonly number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

export function summarize(
  frames: readonly number[],
  ticks: readonly number[],
  draws: readonly number[],
  dropped: number,
): Summary {
  const sorted = [...frames].sort((a, b) => a - b);
  const avg = mean(frames);
  return {
    fps: avg ? 1000 / avg : 0,
    p95Ms: sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? 0,
    tickMs: mean(ticks),
    drawMs: mean(draws),
    dropped,
  };
}
