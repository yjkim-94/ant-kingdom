import { LIFE } from "../config/life";

export const Stage = { Egg: 0, Larva: 1, Pupa: 2 } as const;

export interface Brood {
  id: number;
  stage: 0 | 1 | 2;
  /** 지금 단계에서 자란 정도(틱) */
  age: number;
  fed: number;
  x: number;
  y: number;
  /** 물고 나르는 개미. 0이면 바닥에 있다. */
  holder: number;
  /** 여왕이 혼자 키운 첫 세대 */
  first: boolean;
}

/** 먹이를 받은 만큼만 자란다. 돌봄이 모자라면 죽지 않고 느려진다. */
const larvaLimit = (b: Brood) => (LIFE.stages[1] * (b.fed + 1)) / (LIFE.larvaFood + 1);

export function isHungry(b: Brood): boolean {
  return b.stage === Stage.Larva && b.fed < LIFE.larvaFood && b.age >= larvaLimit(b) * 0.5;
}

/** 한 틱 자란다. 성체가 되면 true */
export function growBrood(b: Brood): boolean {
  const speed = b.first ? LIFE.first.speed : 1;
  b.age += speed;
  if (b.stage === Stage.Larva && b.fed < LIFE.larvaFood) {
    b.age = Math.min(b.age, larvaLimit(b));
    return false;
  }
  if (b.age < LIFE.stages[b.stage]) return false;
  if (b.stage === Stage.Pupa) return true;
  b.stage++;
  b.age = 0;
  return false;
}
