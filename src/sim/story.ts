import { ENDLESS, type Goal, GOALS } from "../config/goals";
import type { ChamberKind } from "../config/nest";

/** 왕국 기록 한 줄. 글로 바꾸는 일은 화면이 맡는다. */
export type Entry = { tick: number } & (
  | { kind: "founded" }
  | { kind: "hatched"; name: string }
  | { kind: "opened" }
  | { kind: "built"; room: ChamberKind; level: number }
  | { kind: "found"; count: number }
  | { kind: "goal"; index: number }
  | { kind: "winter"; nth: number }
  | { kind: "thaw"; nth: number; eaten: number; lost: number; empty: boolean }
  | { kind: "lost"; name: string; trips: number; starved: boolean }
  | { kind: "famine" }
);

export function goalAt(index: number): Goal {
  const last = GOALS.length - 1;
  return GOALS[index] ?? { kind: "winters", need: GOALS[last]!.need + (index - last) * ENDLESS.every, soil: ENDLESS.soil, special: ENDLESS.special };
}
