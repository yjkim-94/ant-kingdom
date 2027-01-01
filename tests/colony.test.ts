import { describe, expect, it } from "vitest";
import { COLONY } from "../src/config/colony";
import { LIFE } from "../src/config/life";
import { Job, Load } from "../src/sim/ants/ants";
import type { Colony } from "../src/sim/colony";
import { Mark } from "../src/sim/colony";
import { Game } from "../src/sim/game";
import { makeBusy, run, violations } from "./helpers";

const MIN = 20 * 60;
const jobs = (c: Colony) => Array.from(c.ants.job.subarray(0, c.ants.count));

describe("자율 순환", () => {
  it.each([1, 2, 3])("시드 %i: 여왕 혼자 시작해 조작 없이 방을 짓고 100마리 가까이 자란다", (seed) => {
    const g = Game.create(seed);
    const c = g.colony;
    const bad = new Set<string>();
    expect(c.ants.count).toBe(0);
    run(g, 17 * MIN, () => {
      if (g.tick % 3 === 0) for (const b of violations(c)) bad.add(b);
    });
    expect([...bad]).toEqual([]);
    expect(c.opened).toBe(true);
    expect(c.rooms.has("storage") && c.rooms.has("nursery") && c.rooms.has("queen")).toBe(true);
    expect(c.ants.count).toBeGreaterThan(60);
    expect(c.stats.starved).toBe(0);
    // 여왕은 새 방으로, 새끼는 육아실로 옮겨 간다.
    const room = c.rooms.done.find((r) => r.kind === "queen")!;
    expect(Math.hypot(c.queen.x - room.x, c.queen.y - room.y)).toBeLessThan(room.w);
  }, 60_000);

  it("첫 일꾼은 여왕의 비축 양분만으로, 작게 태어난다", () => {
    const g = Game.create(4);
    const c = g.colony;
    while (c.ants.count < LIFE.first.count && g.tick < 3 * MIN) g.step();
    expect(c.ants.count).toBeGreaterThanOrEqual(LIFE.first.count);
    expect(c.ants.size[0]).toBeCloseTo(LIFE.first.size);
    expect(c.queen.reserve).toBeLessThan(LIFE.queen.reserve);
  });

  it("일꾼이 모두 사라져도 여왕이 다시 시작한다", () => {
    const g = Game.create(4);
    const { ants, brood, queen } = g.colony;
    run(g, 2 * MIN);
    ants.life.fill(1);
    brood.length = 0;
    g.step();
    expect(ants.count).toBe(0);
    queen.reserve = 0;
    g.colony.stock.food = 0;
    ants.life.fill(0);
    let back = 0;
    run(g, 8 * MIN, () => {
      back = Math.max(back, ants.count);
    });
    expect(back).toBeGreaterThan(0);
  });

  it("젊은 개미는 육아를, 늙은 개미는 채집을 더 맡는다", () => {
    const g = Game.create(2);
    const c = g.colony;
    const ages: Record<number, number[]> = { [Job.Feed]: [], [Job.Forage]: [] };
    run(g, 26 * MIN, () => {
      if (g.tick < 14 * MIN || g.tick % 20) return;
      for (let i = 0; i < c.ants.count; i++) ages[c.ants.job[i]!]?.push(c.ants.age[i]! / c.ants.life[i]!);
    });
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(ages[Job.Feed]!)).toBeLessThan(mean(ages[Job.Forage]!) - 0.1);
  }, 60_000);
});

describe("허기", () => {
  it("먹이가 없으면 굶어 죽고 산란을 멈추며, 유충은 자라지 못한다", () => {
    const g = Game.create(2);
    const c = g.colony;
    run(g, 6 * MIN);
    const before = c.queen.laid;
    const alive = c.ants.count;
    for (const f of c.foods) f.amount = f.max = 0;
    c.stats.eaten += c.stock.food;
    c.stock.food = 0;
    run(g, 6 * MIN);
    expect(c.stats.starved).toBeGreaterThan(0);
    expect(c.ants.count).toBeLessThan(alive);
    expect(c.queen.laid - before).toBeLessThan(12);
    expect(c.queen.health).toBeLessThan(1);
    expect(violations(c)).toEqual([]);
  });
});

describe("굴착 지정", () => {
  it("지정한 곳까지 이어 파고, 지우면 파지 않는다. 군체가 정한 곳은 지울 수 없다", () => {
    const g = Game.create(2);
    const { grid, start } = g.world;
    const c = g.colony;
    const own = c.rooms.data.entrance[0]!;
    run(g, 5);
    expect(c.marks[own]).toBe(Mark.Own);
    expect(c.mark(own % grid.width, Math.floor(own / grid.width), false)).toBe(0);
    const row = start.y;
    for (let k = 4; k < 9; k += 2) g.send({ type: "mark", x: start.x - k, y: row, on: true });
    for (let k = 4; k < 9; k += 2) g.send({ type: "mark", x: start.x + k + 2, y: row, on: true });
    for (let k = 4; k < 9; k += 2) g.send({ type: "mark", x: start.x + k + 2, y: row, on: false });
    run(g, 4 * MIN);
    expect(grid.cell(start.x - 8, row)!.isDug).toBe(true);
    expect(grid.cell(start.x + 10, row)!.isDug).toBe(false);
    expect(violations(c)).toEqual([]);
  });
});

describe("작업의 복구와 교대", () => {
  it("이동 중 목표가 사라지면 다른 일로 돌아간다", () => {
    const g = makeBusy(7, 40);
    const { ants, foods } = g.colony;
    const going = () => jobs(g.colony).flatMap((j, i) => (j === Job.Forage && !ants.working[i] ? [i] : []));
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
    run(g, 9 * MIN);
    let most = 0;
    run(g, 400, () => {
      most = Math.max(most, jobs(g.colony).filter((j) => j !== Job.Rest).length / ants.count);
    });
    expect(most).toBeLessThan(COLONY.activeShare + 0.06);
    const n = ants.count;
    const ids = ants.id.slice(0, n);
    const before = ants.trips.slice(0, n);
    const keen = [...ids.keys()].sort((a, b) => ants.threshold[a]! - ants.threshold[b]!).slice(0, n / 2);
    for (const i of keen) ants.threshold[i] = 50;
    run(g, 2 * MIN);
    const others = [...ids.keys()].filter((k) => {
      const i = ants.indexOf(ids[k]!);
      return !keen.includes(k) && i >= 0 && ants.trips[i]! > before[k]!;
    });
    expect(others.length).toBeGreaterThan(5);
  });

  it("죽은 개미는 치워진다", () => {
    const g = Game.create(2);
    const c = g.colony;
    run(g, 6 * MIN);
    c.watched.clear(); // 지켜보는 개미는 오래 산다
    for (let i = 0; i < 5; i++) c.ants.life[i] = c.ants.age[i]! + 1;
    run(g, 2 * MIN);
    expect(c.stats.died).toBeGreaterThanOrEqual(5);
    expect(c.stock.waste).toBeGreaterThanOrEqual(4);
    expect(c.piles.filter((p) => p.kind === Load.Waste).length).toBeLessThan(2);
  });

  it("같은 시드는 같은 결과를, 다른 시드는 다른 결과를 낸다", () => {
    const result = (seed: number) => {
      const g = Game.create(seed);
      run(g, 4 * MIN);
      return g.colony.save();
    };
    expect(result(42)).toEqual(result(42));
    expect(result(42)).not.toEqual(result(43));
  });
});
