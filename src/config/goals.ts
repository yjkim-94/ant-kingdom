// 임시값. 키우기 목표와 겨울 목표는 따로 나아가서, 한쪽이 막혀도 다른 쪽은 이룰 수 있다.
export type GoalKind = "hatch" | "open" | "rooms" | "ants" | "queen" | "winters" | "explore";
export interface Goal {
  kind: GoalKind;
  need: number;
  soil: number;
  special: number;
}
export const GROWTH: readonly Goal[] = [
  { kind: "hatch", need: 1, soil: 50, special: 0 },
  { kind: "open", need: 1, soil: 20, special: 0 },
  { kind: "rooms", need: 1, soil: 30, special: 0 },
  { kind: "ants", need: 50, soil: 60, special: 0 },
  { kind: "queen", need: 1, soil: 0, special: 2 },
  { kind: "ants", need: 100, soil: 60, special: 0 },
  { kind: "explore", need: 50, soil: 0, special: 2 },
  { kind: "ants", need: 180, soil: 0, special: 2 },
  { kind: "rooms", need: 15, soil: 0, special: 3 },
  { kind: "ants", need: 250, soil: 0, special: 4 },
];
export const WINTERS: readonly Goal[] = [
  { kind: "winters", need: 1, soil: 80, special: 1 },
  { kind: "winters", need: 2, soil: 50, special: 1 },
  { kind: "winters", need: 3, soil: 50, special: 2 },
  { kind: "winters", need: 4, soil: 0, special: 2 },
  { kind: "winters", need: 5, soil: 0, special: 3 },
  { kind: "winters", need: 7, soil: 0, special: 3 },
  { kind: "winters", need: 10, soil: 0, special: 5 },
];
/** 겨울 목록을 다 이룬 뒤에는 겨울 다섯 번마다 새 목표가 나온다. */
export const ENDLESS = { every: 5, soil: 0, special: 5 } as const;

/** 처음 태어나는 일꾼들의 이름. 플레이어가 바꿀 수 있다. */
export const NAMES = ["보리", "콩이", "단비", "솔이", "밤톨"] as const;
export const WATCH = {
  /** 지켜볼 수 있는 개미 수 */
  max: 5,
  /** 처음부터 지켜보는 수 */
  first: 3,
  /** 지켜보는 개미의 수명에 곱하는 값 */
  life: 3,
  nameLength: 8,
  /** 놓아준 뒤 적어도 이만큼은 더 산다(틱) */
  farewell: 2400,
} as const;
/** 왕국 기록에 남기는 수 */
export const JOURNAL = 100;
