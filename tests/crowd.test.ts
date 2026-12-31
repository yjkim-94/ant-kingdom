import { expect, it } from "vitest";
import { Job } from "../src/sim/ants/ants";
import { makeBusy, run } from "./helpers";

it("붐벼도 움직이는 개미가 한자리에 갇히지 않는다", () => {
  const g = makeBusy(3, 600);
  const { ants, foods } = g.colony;
  for (const f of foods) f.amount = f.max = 1e6; // 먹이가 떨어지지 않게 한다
  const since = new Int32Array(ants.count);
  const lx = Float32Array.from(ants.x);
  const ly = Float32Array.from(ants.y);
  let worst = 0;
  run(g, 3000, () => {
    for (let i = 0; i < ants.count; i++) {
      const still = !ants.working[i] && ants.job[i] !== Job.Rest && Math.hypot(ants.x[i]! - lx[i]!, ants.y[i]! - ly[i]!) < 1.5;
      if (still) worst = Math.max(worst, ++since[i]!);
      else {
        since[i] = 0;
        lx[i] = ants.x[i]!;
        ly[i] = ants.y[i]!;
      }
    }
  });
  expect(worst).toBeLessThan(200); // 10초
}, 30_000);
