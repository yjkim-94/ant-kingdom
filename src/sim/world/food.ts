import { COLONY } from "../../config/colony";
import { Rng } from "../core/rng";

export const FOOD_KINDS = ["seed", "leaf", "sap"] as const;
export interface FoodSource {
  id: number;
  kind: (typeof FOOD_KINDS)[number];
  x: number;
  y: number;
  amount: number;
  max: number;
  /** 0.5~1.5. 좋을수록 페로몬을 진하게 남긴다. */
  quality: number;
}

/** 지표의 먹이. 하나는 처음 보이는 범위 안에 둔다. */
export function createFood(seed: number, width: number, surfaceY: number, startX: number): FoodSource[] {
  const rng = new Rng(seed ^ 0x2545f491);
  const { sources, min, max, spacing } = COLONY.food;
  const out: FoodSource[] = [];
  const side = startX > width / 2 ? -1 : 1;
  const add = (x: number) => {
    if (x < 3 || x > width - 4 || Math.abs(x - startX) < 6 || out.some((f) => Math.abs(f.x - x) < spacing)) return;
    const full = Math.round(rng.range(min, max));
    const kind = FOOD_KINDS[rng.int(FOOD_KINDS.length)]!;
    out.push({ id: out.length + 1, kind, x, y: surfaceY - 1, amount: full, max: full, quality: rng.range(0.5, 1.5) });
  };
  add(Math.round(startX + side * rng.range(9, 14)));
  for (let k = 0; k < 200 && out.length < sources; k++) add(rng.int(width));
  return out;
}
