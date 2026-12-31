import { describe, expect, it } from "vitest";
import { WORLD } from "../src/config/world";
import { DistanceField, UNREACHABLE } from "../src/sim/path/distanceField";
import { findProblems, generateWorld } from "../src/sim/world/generate";
import { Terrain } from "../src/sim/world/grid";

describe("월드 생성", () => {
  it("같은 시드는 같은 월드를, 다른 시드는 다른 월드를 만든다", () => {
    expect(generateWorld(77)).toEqual(generateWorld(77));
    expect(generateWorld(77).grid.terrain).not.toEqual(generateWorld(78).grid.terrain);
  });

  it("시드 1,000개 모두 지표와 자원에 닿을 수 있고 요소가 갖춰진다", () => {
    const thin: string[] = [];
    for (let seed = 0; seed < 1000; seed++) {
      const w = generateWorld(seed * 7919);
      if (findProblems(w).length || !w.rocks.length || !w.waters.length || !w.roots.length) thin.push(`${seed}`);
      const kinds = new Set(w.grid.terrain);
      for (const t of [Terrain.Soil, Terrain.SoftSoil, Terrain.HardSoil, Terrain.Deposit])
        if (!kinds.has(t)) thin.push(`${seed}:지형${t}`);
    }
    expect(thin).toEqual([]);
  }, 30_000);

  it("첫 자원은 시작 방 가까이에 있다", () => {
    for (let seed = 0; seed < 100; seed++) {
      const { start, deposits } = generateWorld(seed);
      const d = Math.hypot(deposits[0]!.x - start.x, deposits[0]!.y - start.y);
      expect(d).toBeLessThanOrEqual(WORLD.deposits.nearMax + 1);
    }
  });

  it("시작 방은 하나로 이어지고 지표와는 아직 막혀 있다", () => {
    const { grid, start } = generateWorld(5);
    const f = new DistanceField(grid, start.x, start.y);
    f.refresh();
    grid.dug.forEach((d, i) => d && expect(f.dist[i]).not.toBe(UNREACHABLE));
    expect(f.dist[grid.index(start.x, grid.surfaceY - 1)]).toBe(UNREACHABLE);
  });

  it("막힌 월드를 문제로 찾아낸다", () => {
    const w = generateWorld(5);
    w.grid.terrain.fill(Terrain.Rock, w.grid.index(0, 10), w.grid.index(0, 12));
    expect(findProblems(w)).toContain("지표에 닿을 수 없음");
  });
});
