// 3차 B-스플라인 가중치: 격자의 계단을 곡선 경계로 바꾼다.
export const splineWeights = (T: number) =>
  Array.from({ length: T }, (_, i) => {
  const u = (i + 0.5) / T - 0.5;
  const t = u < 0 ? u + 1 : u;
  const w = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
  const slope = [-((1 - t) ** 2) / 2, (3 * t * t - 4 * t) / 2, (-3 * t * t + 2 * t + 1) / 2, (t * t) / 2];
  return { from: u < 0 ? -2 : -1, w, slope };
});


export const NOISE = 256;
/** 화면 질감용 고정 잡음. 게임 결과에는 쓰지 않는다. */
export const noise = makeNoise();
function makeNoise(): Float32Array {
  const out = new Float32Array(NOISE * NOISE);
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  for (const [period, amp] of [[64, 0.4], [16, 0.3], [4, 0.18], [1, 0.12]] as const) {
    const n = NOISE / period;
    for (let y = 0; y < NOISE; y++)
      for (let x = 0; x < NOISE; x++) {
        const fx = x / period;
        const fy = y / period;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const s = (v: number) => v * v * (3 - 2 * v);
        const u = s(fx - x0);
        const v = s(fy - y0);
        const g = (a: number, b: number) => hash((a % n) + period * 977, b % n);
        out[y * NOISE + x]! +=
          amp *
          ((g(x0, y0) * (1 - u) + g(x0 + 1, y0) * u) * (1 - v) + (g(x0, y0 + 1) * (1 - u) + g(x0 + 1, y0 + 1) * u) * v);
      }
  }
  return out;
}
