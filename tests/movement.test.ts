import { describe, expect, it } from "vitest";
import { Rng } from "../src/sim/core/rng";
import { height, makeSwarm, width } from "./helpers";

describe("개미 이동", () => {
  it("1,000마리가 굴착이 진행되는 동안에도 벽을 통과하지 않는다", () => {
    const s = makeSwarm(11, 1000);
    const { grid } = s.world;
    const dig = new Rng(5);
    let violations = 0;
    let dug = 0;
    for (let t = 0; t < 1200; t++) {
      if (t % 5 === 0) for (let k = 0; k < 30; k++) if (grid.dig(dig.int(width), dig.int(height))) dug++;
      s.step();
      for (let i = 0; i < s.count; i++) {
        const x0 = Math.floor(s.prevX[i]!);
        const y0 = Math.floor(s.prevY[i]!);
        const x1 = Math.floor(s.x[i]!);
        const y1 = Math.floor(s.y[i]!);
        const ok =
          grid.walkable(x1, y1) &&
          Math.abs(x1 - x0) <= 1 &&
          Math.abs(y1 - y0) <= 1 &&
          grid.walkable(x0, y1) &&
          grid.walkable(x1, y0);
        if (!ok) violations++;
      }
    }
    expect(dug).toBeGreaterThan(50);
    expect(violations).toBe(0);
  }, 30_000);
  it("같은 시드는 같은 결과를, 다른 시드는 다른 결과를 낸다", () => {
    const run = (seed: number) => {
      const s = makeSwarm(seed, 300);
      for (let t = 0; t < 500; t++) s.step();
      return s.hash();
    };
    expect(run(42)).toBe(run(42));
    expect(run(42)).not.toBe(run(43));
  });
});
