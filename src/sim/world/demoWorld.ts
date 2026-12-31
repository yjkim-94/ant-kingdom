import type { ChamberKind } from "../../config/nest";
import { generateWorld } from "./generate";
import { carvePlan, type PlannedChamber, planNest } from "./nest";
import type { World } from "./world";

export interface Site {
  name: string;
  kind: ChamberKind | "dig" | "food" | "dump";
  x: number;
  y: number;
}
export interface DemoWorld extends World {
  sites: Site[];
  chambers: PlannedChamber[];
}

const NAMES: Record<ChamberKind, string> = {
  queen: "여왕방",
  nursery: "육아실",
  storage: "식량 저장실",
  rest: "휴게실",
  waste: "폐기물방",
};

/** 방 count개까지 자란 굴을 미리 파 둔 실험용 월드 */
export function createDemoWorld(seed: number, count: number): DemoWorld {
  const world = generateWorld(seed);
  const { grid, start } = world;
  const plan = planNest(world, count);
  carvePlan(grid, plan);
  const sites: Site[] = plan.chambers.map((c) => ({ kind: c.kind, name: NAMES[c.kind], x: c.x, y: c.y - 1 }));
  const has = (kind: Site["kind"]) => sites.some((s) => s.kind === kind);
  const founding = { name: "창설방", x: start.x, y: start.y };
  if (!has("queen")) sites.push({ kind: "queen", ...founding });
  if (!has("storage")) sites.push({ kind: "storage", ...founding });
  const last = plan.chambers.at(-1);
  sites.push({ kind: "dig", name: "굴착지", ...(last ? { x: last.x, y: last.y - 1 } : { x: start.x, y: start.y }) });
  const ground = grid.surfaceY - 1;
  sites.push(
    { kind: "food", name: "왼쪽 풀밭", x: 6, y: ground },
    { kind: "food", name: "오른쪽 풀밭", x: grid.width - 7, y: ground },
    { kind: "dump", name: "흙 더미", x: Math.min(grid.width - 4, start.x + 9), y: ground },
  );
  return { ...world, sites, chambers: plan.chambers };
}
