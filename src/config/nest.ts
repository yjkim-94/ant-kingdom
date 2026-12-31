// 임시값. 근거와 의도는 docs/개미-생태-조사.md 6장을 본다.
export type ChamberKind = "queen" | "nursery" | "storage" | "rest" | "waste";

export interface ChamberSpec {
  kind: ChamberKind;
  /** 0은 본통로, 1과 -1은 오른쪽·왼쪽 곁통로 */
  shaft: 0 | 1 | -1;
  /** 지표 0, 바닥 1 */
  depth: number;
  /** 폭과 높이(셀). 실제 개미굴처럼 폭이 높이보다 훨씬 넓다. */
  w: number;
  h: number;
}

/**
 * 군체가 커지며 방이 생기는 순서. 앞의 n개만 쓰면 그 단계의 굴이 된다.
 * 얕은 곳은 넓고 촘촘하게, 깊은 곳은 작고 드물게 둔다.
 */
export const GROWTH: readonly ChamberSpec[] = [
  { kind: "storage", shaft: 0, depth: 0.31, w: 13, h: 4.6 },
  { kind: "nursery", shaft: 0, depth: 0.43, w: 12, h: 4.4 },
  { kind: "queen", shaft: 0, depth: 0.58, w: 16, h: 6.6 },
  { kind: "rest", shaft: 1, depth: 0.17, w: 15, h: 4 },
  { kind: "storage", shaft: 1, depth: 0.34, w: 13, h: 4.4 },
  { kind: "nursery", shaft: 0, depth: 0.76, w: 10, h: 4 },
  { kind: "waste", shaft: -1, depth: 0.18, w: 11, h: 3.8 },
  { kind: "storage", shaft: -1, depth: 0.36, w: 12, h: 4.2 },
  { kind: "rest", shaft: 1, depth: 0.53, w: 10, h: 3.8 },
  { kind: "nursery", shaft: -1, depth: 0.58, w: 9, h: 3.6 },
  { kind: "rest", shaft: 0, depth: 0.92, w: 7, h: 3.2 },
  { kind: "storage", shaft: 1, depth: 0.74, w: 8, h: 3.4 },
];

export const NEST = {
  /** 곁통로와 본통로 사이의 가로 거리. 가로 화면에 한눈에 들어오게 한다. */
  shaftGap: 27,
  /** 통로가 좌우로 휘는 폭 */
  sway: 6,
  /** 방 중심과 통로 사이의 거리(방 반폭에 더한다) */
  neck: 2.5,
  /** 통로 반지름. 개미 두 마리가 비켜 갈 수 있어야 한다. */
  tunnel: { min: 1.05, max: 1.6 },
  /** 곁통로가 갈라져 나오는 깊이 */
  galleryDepth: 0.09,
} as const;
