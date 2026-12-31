import { describe, expect, it } from "vitest";
import { COLONY } from "../src/config/colony";
import { Job, Load } from "../src/sim/ants/ants";
import { Game } from "../src/sim/game";
import { makeBusy, run, violations } from "./helpers";

describe("새 군체", () => {
  it.each([1, 2, 3, 4, 5, 6])("시드 %i: 조작 없이 입구를 뚫고 먹이를 모은다", (seed) => {
    const g = Game.create(seed);
    const bad = new Set<string>();
    let openedAt = 0;
    run(g, 20 * 300, () => {
      if (!openedAt && g.colony.opened) openedAt = g.tick;
      for (const b of violations(g.colony)) bad.add(b);
    });
    expect([...bad]).toEqual([]);
    expect(openedAt).toBeGreaterThan(0);
    expect(g.colony.stock.food).toBeGreaterThan(20);
    // 입구를 뚫기 전에 굴 안에 쌓인 흙도 결국 밖으로 나간다.
    expect(g.colony.piles.filter((p) => p.kind === Load.Soil)).toEqual([]);
  });

  it("지정한 곳까지 이어 파고, 지우면 파지 않는다", () => {
    const g = Game.create(2);
    const { grid, start } = g.world;
    for (let k = 3; k < 10; k += 2) g.send({ type: "mark", x: start.x, y: start.y + k, on: true });
    for (let k = 3; k < 10; k += 2) g.send({ type: "mark", x: start.x + k + 3, y: start.y, on: true });
    for (let k = 3; k < 10; k += 2) g.send({ type: "mark", x: start.x + k + 3, y: start.y, on: false });
    run(g, 20 * 180);
    expect(grid.cell(start.x, start.y + 8)!.isDug).toBe(true);
    expect(grid.cell(start.x + 11, start.y)!.isDug).toBe(false);
    expect(violations(g.colony)).toEqual([]);
  });

  it("저장실이 차면 채집을 멈춘다", () => {
    const g = Game.create(4);
    run(g, 20 * 60 * 12);
    expect(g.colony.stock.food).toBe(COLONY.foodCapacity);
    let foraging = 0;
    run(g, 200, () => {
      for (let i = 0; i < g.colony.ants.count; i++) if (g.colony.ants.job[i] === Job.Forage) foraging++;
    });
    expect(foraging).toBe(0);
  }, 30_000);
});

describe("작업의 복구와 교대", () => {
  it("이동 중 목표가 사라지면 다른 일로 돌아간다", () => {
    const g = makeBusy(7, 40);
    const { ants, foods } = g.colony;
    const going = () => Array.from(ants.job.subarray(0, ants.count)).flatMap((j, i) => (j === Job.Forage && !ants.working[i] ? [i] : []));
    run(g, 200);
    const lost = going();
    expect(lost.length).toBeGreaterThan(0);
    const full = foods.map((f) => f.max);
    for (const f of foods) f.amount = f.max = 0;
    run(g, 20 * 40);
    expect(violations(g.colony)).toEqual([]);
    for (const i of lost) expect(ants.job[i] === Job.Forage && !ants.working[i]).toBe(false);
    foods.forEach((f, k) => {
      f.amount = f.max = full[k]!;
    });
    run(g, 200);
    expect(going().length).toBeGreaterThan(0);
  });

  it("절반쯤은 쉬고, 일하던 개미가 빠지면 쉬던 개미가 대신한다", () => {
    const g = Game.create(2);
    const { ants } = g.colony;
    const busy = () => Array.from(ants.job.subarray(0, ants.count)).filter((j) => j !== Job.Rest).length;
    let most = 0;
    run(g, 1200, () => {
      most = Math.max(most, busy());
    });
    expect(most).toBe(Math.ceil(COLONY.startWorkers * COLONY.activeShare));
    const before = ants.trips.slice(0, ants.count);
    // 가장 부지런한 개미들을 게으르게 만들면 다른 개미가 나선다.
    const keen = [...ants.threshold.subarray(0, ants.count).keys()].sort((a, b) => ants.threshold[a]! - ants.threshold[b]!).slice(0, 5);
    for (const i of keen) ants.threshold[i] = 50;
    run(g, 2400);
    const others = [...before.keys()].filter((i) => !keen.includes(i) && ants.trips[i]! > before[i]!);
    expect(others.length).toBeGreaterThan(3);
  });

  it("같은 시드는 같은 결과를, 다른 시드는 다른 결과를 낸다", () => {
    const result = (seed: number) => {
      const g = Game.create(seed);
      run(g, 1500);
      return g.colony.save();
    };
    expect(result(42)).toEqual(result(42));
    expect(result(42)).not.toEqual(result(43));
  });
});
