import type { Colony } from "../src/sim/colony";
import { WORLD } from "../src/config/world";
import { Load } from "../src/sim/ants/ants";
import { Rng } from "../src/sim/core/rng";
import { Game } from "../src/sim/game";
import { createDemoWorld } from "../src/sim/world/demoWorld";

export const { width, height } = WORLD;

/** 다 자란 굴에서 거의 모두가 일하는 붐비는 군체 */
export const makeBusy = (seed: number, workers: number) => {
  const world = createDemoWorld(seed, 12);
  return new Game(world, new Rng(seed), 0, undefined, { workers, activeShare: 1, frozen: true, plan: world.plan });
};

export const run = (g: Game, ticks: number, each?: () => void) => {
  for (let t = 0; t < ticks; t++) {
    g.step();
    each?.();
  }
};

/** 지켜져야 할 규칙이 깨진 곳. 비어 있어야 한다. */
export function violations(c: Colony): string[] {
  const { ants, tasks, piles, stock, stats, brood } = c;
  const { grid } = c.world;
  const bad: string[] = [];
  const loads = [0, 0, 0, 0, 0, 0];
  const busy = new Map<number, number>();
  for (let i = 0; i < ants.count; i++) {
    loads[ants.load[i]!]! += ants.amount[i]!;
    if ((ants.load[i] === 0) !== (ants.amount[i] === 0)) bad.push("짐과 개수 불일치");
    const x0 = Math.floor(ants.prevX[i]!);
    const y0 = Math.floor(ants.prevY[i]!);
    const x1 = Math.floor(ants.x[i]!);
    const y1 = Math.floor(ants.y[i]!);
    const far = Math.abs(x1 - x0) > 1 || Math.abs(y1 - y0) > 1;
    if (far || !grid.walkable(x1, y1) || !grid.walkable(x0, y1) || !grid.walkable(x1, y0)) bad.push(`벽 통과 ${ants.id[i]}`);
    if (ants.task[i]) {
      busy.set(ants.id[i]!, ants.task[i]!);
      if (!tasks.get(ants.task[i]!)?.assigned.includes(ants.id[i]!)) bad.push(`없는 작업 ${ants.id[i]}`);
    }
  }
  let assigned = 0;
  for (const t of tasks.all) {
    assigned += t.assigned.length;
    if (new Set(t.assigned).size !== t.assigned.length || t.assigned.length > t.maxAssignees) bad.push(`중복 배정 ${t.id}`);
    for (const a of t.assigned) if (busy.get(a) !== t.id) bad.push(`어긋난 배정 ${t.id}`);
  }
  if (assigned !== busy.size) bad.push("배정 수 불일치");
  const lying = (kind: number) => piles.reduce((n, p) => n + (p.kind === kind ? p.amount : 0), 0);
  if (stats.dug - stats.special + stats.giftSoil !== c.soil + stats.spentSoil + loads[Load.Soil]! + lying(Load.Soil)) bad.push("흙이 사라지거나 늘어남");
  if (stats.gathered !== stats.eaten + stock.food + loads[Load.Food]! + lying(Load.Food)) bad.push("먹이가 사라지거나 늘어남");
  if (stats.special + stats.giftSpecial !== stock.special + stats.spentSpecial + loads[Load.Special]! + lying(Load.Special)) bad.push("특수 자원이 사라지거나 늘어남");
  if (stats.died !== stock.waste + loads[Load.Waste]! + lying(Load.Waste)) bad.push("죽은 개미가 사라지거나 늘어남");
  const held = brood.filter((b) => b.holder);
  if (held.length !== loads[Load.Brood]) bad.push("나르는 새끼 수 불일치");
  for (const b of held) {
    const i = ants.indexOf(b.holder);
    if (i < 0 || ants.load[i] !== Load.Brood || ants.from[i] !== b.id) bad.push(`주인 없는 새끼 ${b.id}`);
  }
  for (const b of brood) if (!grid.walkable(Math.floor(b.x), Math.floor(b.y))) bad.push(`흙 속의 새끼 ${b.id}`);
  if (stock.food < 0) bad.push("먹이가 음수");
  return bad;
}
