import { expect, it } from "vitest";
import { Rng } from "../src/sim/core/rng";
import { height, makeBusy, run, violations, width } from "./helpers";

it("600마리가 굴을 넓히는 동안 벽 통과, 중복 배정, 자원 증발이 없다", () => {
  const g = makeBusy(11, 600);
  const where = new Rng(5);
  const bad = new Set<string>();
  run(g, 1500, () => {
    if (g.tick % 10 === 0) g.send({ type: "mark", x: where.int(width), y: where.int(height), on: where.next() < 0.8 });
    for (const b of violations(g.colony)) bad.add(b);
  });
  expect([...bad]).toEqual([]);
  expect(g.colony.stats.dug).toBeGreaterThan(50);
  expect(g.colony.stats.gathered).toBeGreaterThan(50);
}, 30_000);
