import { ENDLESS, type Goal, type GoalKind, GROWTH, WINTERS } from "../config/goals";
import type { ChamberKind } from "../config/nest";

/** 왕국 기록 한 줄. 글로 바꾸는 일은 화면이 맡는다. */
export type Entry = { tick: number } & (
  | { kind: "founded" }
  | { kind: "hatched"; name: string }
  | { kind: "opened" }
  | { kind: "built"; room: ChamberKind; level: number }
  | { kind: "found"; count: number }
  | { kind: "goal"; goal: GoalKind; need: number }
  | { kind: "winter"; nth: number }
  | { kind: "thaw"; nth: number; eaten: number; lost: number; empty: boolean }
  | { kind: "lost"; name: string; trips: number; starved: boolean }
  | { kind: "famine" }
);

/** 갈래마다 이루고 있는 목표의 번호 */
export interface GoalsState {
  growth: number;
  winter: number;
}
/** 지금 이루고 있는 목표들. 키우기 목표는 다 이루면 없다. */
export function goalsAt({ growth, winter }: GoalsState): { growth: Goal | undefined; winter: Goal } {
  const last = WINTERS.length - 1;
  return {
    growth: GROWTH[growth],
    winter: WINTERS[winter] ?? { kind: "winters", need: WINTERS[last]!.need + (winter - last) * ENDLESS.every, soil: ENDLESS.soil, special: ENDLESS.special },
  };
}
