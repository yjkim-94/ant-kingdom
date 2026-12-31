import { generateWorld } from "./generate";
import { carvePlan, type PlannedChamber, planNest } from "./nest";
import type { World } from "./world";

export interface DemoWorld extends World {
  chambers: PlannedChamber[];
}

/** 방 count개까지 자란 굴을 미리 파 둔 실험용 월드 */
export function createDemoWorld(seed: number, count: number): DemoWorld {
  const world = generateWorld(seed);
  const { grid } = world;
  const plan = planNest(world, count);
  carvePlan(grid, plan);
  grid.explored.fill(1);
  return { ...world, chambers: plan.chambers };
}
