import { expect, it } from "vitest";
import { makeSwarm } from "./helpers";

it("과밀해도 모든 개미가 왕복을 계속한다", () => {
  const s = makeSwarm(3, 1000);
  for (let t = 0; t < 20 * 240; t++) s.step();
  expect(Math.min(...s.trips)).toBeGreaterThanOrEqual(4);
}, 30_000);
