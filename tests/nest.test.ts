import { describe, expect, it } from "vitest";
import { GROWTH } from "../src/config/nest";
import { DistanceField, UNREACHABLE } from "../src/sim/path/distanceField";
import { generateWorld } from "../src/sim/world/generate";
import { carvePlan, planNest } from "../src/sim/world/nest";

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 101 + 1);

describe("굴 설계", () => {
  it("60개 땅에서 모든 방과 지표가 걸어서 이어진다", () => {
    const broken: string[] = [];
    let missing = 0;
    for (const seed of SEEDS) {
      const w = generateWorld(seed);
      const plan = planNest(w, GROWTH.length);
      carvePlan(w.grid, plan);
      const f = new DistanceField(w.grid, w.start.x, w.start.y);
      f.refresh();
      for (const c of plan.chambers) if (f.dist[w.grid.index(c.x, c.y - 1)] === UNREACHABLE) broken.push(`${seed}:${c.kind}`);
      if (f.dist[w.grid.index(w.start.x, w.grid.surfaceY - 1)] === UNREACHABLE) broken.push(`${seed}:지표`);
      if (!plan.chambers.some((c) => c.kind === "queen")) broken.push(`${seed}:여왕방 없음`);
      missing += GROWTH.length - plan.chambers.length;
    }
    expect(broken).toEqual([]);
    expect(missing / (SEEDS.length * GROWTH.length)).toBeLessThan(0.05);
  }, 30_000);

  it("150개 땅에서 순서대로 파면 모든 방이 끝까지 완성된다", () => {
    const stuck: string[] = [];
    for (let seed = 1; seed <= 150; seed++) {
      const { grid, start, ...w } = generateWorld(seed);
      const plan = planNest({ grid, start, ...w }, GROWTH.length);
      const W = grid.width;
      const f = new DistanceField(grid, start.x, start.y);
      for (const [k, cells] of [plan.entrance, ...plan.chambers.map((c) => [...c.path, ...c.cells]), ...plan.links.map((l) => l.cells)].entries()) {
        let left = [...new Set(cells)].filter((i) => grid.canCarve(i % W, Math.floor(i / W)));
        for (let before = -1; left.length && left.length !== before; ) {
          before = left.length;
          f.refresh();
          left = left.filter((i) => {
            const x = i % W;
            const y = Math.floor(i / W);
            const near = [f.at(x, y - 1), f.at(x - 1, y), f.at(x + 1, y), f.at(x, y + 1)];
            return near.every((d) => d === UNREACHABLE) || !grid.carve(x, y);
          });
        }
        if (left.length) stuck.push(`${seed}:${k}`);
      }
    }
    expect(stuck).toEqual([]);
  }, 60_000);

  it("군체가 커져도 먼저 만든 방은 그대로 남는다", () => {
    const w = generateWorld(7);
    const big = planNest(w, 10).chambers;
    const small = planNest(w, 5).chambers;
    expect(big.slice(0, small.length)).toEqual(small);
  });

  it("방은 납작하고, 얕은 방이 깊은 방보다 넓다", () => {
    let shallow = 0;
    let deep = 0;
    for (const seed of SEEDS.slice(0, 20)) {
      const { chambers } = planNest(generateWorld(seed), GROWTH.length);
      const others = chambers.filter((c) => c.kind !== "queen").sort((a, b) => a.y - b.y);
      const third = Math.floor(others.length / 3);
      const area = (list: typeof others) => list.reduce((s, c) => s + c.cells.length, 0);
      shallow += area(others.slice(0, third));
      deep += area(others.slice(-third));
      for (const c of chambers) expect(c.w / c.h).toBeGreaterThan(2);
    }
    expect(shallow).toBeGreaterThan(deep * 1.3);
  });
});
