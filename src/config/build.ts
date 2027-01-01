import type { ChamberKind } from "./nest";

export type BuildKind = Exclude<ChamberKind, "queen">;
// 임시값
export const BUILD = {
  sizes: {
    storage: { w: 11, h: 4.2 },
    nursery: { w: 10, h: 4 },
    rest: { w: 12, h: 3.8 },
    waste: { w: 9, h: 3.6 },
  } satisfies Record<BuildKind, { w: number; h: number }>,
  /** 방을 다지는 데 드는 흙 */
  soil: 50,
  maxLevel: 3,
  /** 넓힐 때 폭과 높이에 곱하는 값 */
  expand: { w: 1.35, h: 1.12 },
  /** 다음 단계로 넓히는 비용. [2단계, 3단계] */
  expandCost: [
    { soil: 60, special: 0 },
    { soil: 110, special: 2 },
  ],
} as const;

export const TIME = {
  /** 하루의 길이(틱). 1배속으로 6분 */
  day: 7200,
  /** 시작 시각(하루 중 비율) */
  dawn: 0.25,
  offline: {
    /** 자리를 비운 시간 중 왕국에 흐르는 비율 */
    rate: 0.1,
    /** 인정하는 최대 시간 */
    maxHours: 6,
    /** 이보다 짧으면 따로 계산하지 않는다 */
    minMinutes: 2,
  },
} as const;
