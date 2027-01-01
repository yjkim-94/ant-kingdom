import type { Grid } from "../sim/world/grid";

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

/** 0~1로 자른 뒤 부드럽게 잇는다. */
export const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** 네 점을 이어 읽는 잡음. 확대해도 네모난 조각이 보이지 않는다. */
export function smoothNoise(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const u = x - x0;
  const v = y - y0;
  const M = NOISE - 1;
  const row0 = (y0 & M) * NOISE;
  const row1 = ((y0 + 1) & M) * NOISE;
  const c0 = x0 & M;
  const c1 = (x0 + 1) & M;
  return (noise[row0 + c0]! * (1 - u) + noise[row0 + c1]! * u) * (1 - v) + (noise[row1 + c0]! * (1 - u) + noise[row1 + c1]! * u) * v;
}

/** 그 자리에서 아래로 내려가 만나는 바닥의 높이. 통로처럼 깊으면 제자리 */
export function floorUnder(grid: Grid, at: { x: number; y: number }): number {
  const x = Math.floor(at.x);
  let y = Math.floor(at.y);
  for (let k = 0; k < 4 && grid.walkable(x, y + 1); k++) y++;
  return (grid.walkable(x, y + 1) ? Math.floor(at.y) : y) + 0.88;
}

/** 그림 속 여왕이 설 자리. 가까운 곳에서 좌우로 평평한 바닥을 찾고, 없으면 제자리(firm: false) */
export function queenStand(grid: Grid, at: { x: number; y: number }): { x: number; y: number; firm: boolean; left: number; right: number } {
  const cx = Math.floor(at.x);
  const cy = Math.floor(at.y);
  const floor = (x: number) => {
    if (!grid.walkable(x, cy)) return undefined;
    for (let y = cy; y < cy + 5; y++) if (!grid.walkable(x, y + 1)) return y;
    return undefined;
  };
  for (let k = 0; k <= 12; k++) {
    const dx = k % 2 ? (k + 1) / 2 : -k / 2;
    const here = floor(cx + dx);
    if (here === undefined) continue;
    let flat = true;
    for (let j = -2; flat && j <= 2; j++) {
      const y = floor(cx + dx + j);
      flat = y !== undefined && Math.abs(y - here) <= 1;
    }
    if (flat) return { x: dx ? cx + dx + 0.5 : at.x, y: here + 0.88, firm: true, left: 0, right: 0 };
  }
  // 받칠 바닥이 없으면 양쪽 벽을 잇는 흙 선반 위에 세운다.
  let left = cx;
  let right = cx + 1;
  for (let k = 0; k < 9 && grid.walkable(left - 1, cy + 1); k++) left--;
  for (let k = 0; k < 9 && grid.walkable(right, cy + 1); k++) right++;
  return { x: (left + right) / 2, y: cy + 1.1, firm: false, left, right };
}
