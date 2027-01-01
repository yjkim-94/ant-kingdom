import { describe, expect, it } from "vitest";
import { fromSave, SAVE_VERSION, toSave } from "../src/save/format";
import { Game } from "../src/sim/game";
import { Terrain } from "../src/sim/world/grid";
import { run, violations } from "./helpers";

describe("명령", () => {
  it("틱이 실행될 때 표시만 하고, 바로 파지는 않는다", () => {
    const g = Game.create(5);
    const { grid, start } = g.world;
    const i = grid.index(start.x, start.y + 4);
    g.send({ type: "mark", x: start.x, y: start.y + 4, on: true });
    expect(g.colony.marks[i]).toBe(0);
    g.step();
    expect(g.colony.marks[i]).toBe(1);
    expect(grid.dug[i]).toBe(0);
  });
  it("팔 수 없는 곳은 이유와 함께 거절한다", () => {
    const g = Game.create(5);
    const { grid } = g.world;
    const reasonAt = (x: number, y: number) => {
      g.send({ type: "mark", x, y, on: true });
      g.step();
      return g.takeEvents().find((e) => e.type === "refused");
    };
    expect(reasonAt(2, grid.height - 3)).toEqual({ type: "refused", reason: "unexplored" });
    const rock = g.world.rocks.reduce((a, b) => (a.r > b.r ? a : b));
    grid.reveal(rock.x, rock.y, 1);
    const [x, y] = [Math.floor(rock.x), Math.floor(rock.y)];
    for (let cy = y - 1; cy <= y + 1; cy++) for (let cx = x - 1; cx <= x + 1; cx++) grid.terrain[grid.index(cx, cy)] = Terrain.Rock;
    expect(reasonAt(x, y)).toEqual({ type: "refused", reason: "rock" });
  });
});

describe("저장", () => {
  it.each([400, 3003, 9007])("%i틱에 저장하고 이어 한 결과가 중단 없이 한 결과와 같다", (at) => {
    const order = (g: Game) => {
      if (g.tick === 2000) for (let k = 3; k < 12; k += 2) g.send({ type: "mark", x: g.world.start.x + 2, y: g.world.start.y + k, on: true });
    };
    const straight = Game.create(9);
    run(straight, 14000, () => order(straight));
    const first = Game.create(9);
    run(first, at, () => order(first));
    const resumed = fromSave(structuredClone(toSave(first, 0)));
    run(resumed, 14000 - at, () => order(resumed));
    expect(toSave(resumed, 0)).toEqual(toSave(straight, 0));
    expect(straight.colony.rooms.done.length).toBeGreaterThan(0);
  }, 20_000);

  it("저장본은 이후의 게임 진행에 영향을 받지 않는다", () => {
    const g = Game.create(9);
    run(g, 1500);
    const save = toSave(g, 0);
    const copy = structuredClone(save);
    run(g, 1500);
    expect(save).toEqual(copy);
  });

  it("땅만 있던 버전 1을 이어받아 여왕부터 시작한다", () => {
    const { colony: _, ...land } = toSave(Game.create(3), 0);
    const g = fromSave({ ...land, version: 1 });
    expect(g.world.seed).toBe(3);
    run(g, 3000);
    expect(g.colony.opened).toBe(true);
    expect(violations(g.colony)).toEqual([]);
  });

  it("버전 2의 일꾼과 자원을 이어받는다", () => {
    const before = Game.create(3);
    run(before, 4000);
    const save = toSave(before, 0);
    const { queen, brood, nextBroodId, rooms, policy, goals, season, journal, names, watched, ...colony } = save.colony!;
    const { amount, age, life, hunger, size, ...ants } = colony.ants;
    // 버전 2의 개미는 한 번에 한 칸만 날랐고 새끼를 나르지 않았다.
    const load = ants.load.map((k) => (k === 4 || k === 5 ? 0 : k));
    const g = fromSave(structuredClone({ ...save, version: 2, colony: { ...colony, ants: { ...ants, load }, entrance: [] } }));
    expect(g.colony.ants.count).toBe(before.colony.ants.count);
    expect(g.colony.stock.food).toBe(before.colony.stock.food);
    run(g, 6000);
    expect(g.colony.stats.starved).toBe(0);
    expect(g.colony.rooms.all.length).toBeGreaterThan(8);
    expect(g.colony.ants.count).toBeGreaterThan(before.colony.ants.count - 3);
  });

  it("버전 3의 왕국은 지은 방과 공사를 그대로 이어받는다", () => {
    const before = Game.create(3);
    run(before, 9000);
    const save = toSave(before, 0);
    const { rooms, policy, goals, season, journal, names, watched, stats, ...rest } = save.colony!;
    // 목표 보상이 없던 때이므로 받은 만큼 흙더미와 자원에서 뺀다.
    const { spentSoil, spentSpecial, giftSoil, giftSpecial, ...oldStats } = stats;
    oldStats.dug += giftSoil;
    rest.stock = { ...rest.stock, special: rest.stock.special - giftSpecial };
    const list = rooms!.list;
    const plan = { entrance: rooms!.entrance, chambers: list, links: [] };
    const count = (...states: string[]) => list.filter((r) => states.includes(r.state)).length;
    const colony = { ...rest, stats: oldStats, plan, built: count("done"), ordered: count("done", "digging") };
    const { species, ...world } = save.world;
    const g = fromSave(structuredClone({ ...save, version: 3, world, colony }));
    expect(g.world.species).toBe("brown");
    expect(g.colony.rooms.all.map((r) => r.state)).toEqual(list.map((r) => r.state));
    run(g, 6000);
    expect(violations(g.colony)).toEqual([]);
    expect(g.colony.rooms.done.length).toBeGreaterThan(count("done"));
  });

  it("버전 4의 왕국은 이미 이룬 목표를 건너뛰고 첫 겨울까지 온전한 시간을 받는다", () => {
    const before = Game.create(3);
    run(before, 9000);
    const save = toSave(before, 0);
    const { goals, season, journal, names, watched, stats, ...rest } = save.colony!;
    const { giftSoil, giftSpecial, ...oldStats } = stats;
    const g = fromSave(structuredClone({ ...save, version: 4, colony: { ...rest, stats: oldStats } }));
    expect(g.colony.goals).toEqual(goals);
    expect(g.colony.season).toMatchObject({ clock: 0, passed: 0 });
    run(g, 200);
    expect(g.colony.stats.giftSoil).toBe(0);
  });

  it("버전 5의 한 줄 목표는 두 갈래로 나뉘고, 받은 보상을 다시 주지 않는다", () => {
    const before = Game.create(3);
    run(before, 9000);
    const save = toSave(before, 0);
    const { goals: _, season, ...rest } = save.colony!;
    const { bounty, lean, ...oldSeason } = season;
    const old = (goal: number) =>
      fromSave(structuredClone({ ...save, version: 5, colony: { ...rest, goal, season: oldSeason, journal: [{ tick: 9, kind: "goal", index: 7 }, { tick: 10, kind: "goal", index: 12 }] } })).colony;
    expect([0, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((k) => Object.values(old(k).goals))).toEqual([
      [0, 0], [3, 0], [5, 0], [5, 1], [6, 1], [7, 1], [7, 3], [10, 3], [10, 5], [10, 7], [10, 8],
    ]);
    expect(old(13).journal).toEqual([{ tick: 9, kind: "goal", goal: "explore", need: 70 }, { tick: 10, kind: "goal", goal: "winters", need: 15 }]);
    expect(old(6).season).toMatchObject({ bounty: 0, lean: 0 });
  });

  it("모르는 형식, 미래 버전, 손상된 파일은 거절한다", () => {
    const save = toSave(Game.create(3), 0);
    expect(() => fromSave({ ...save, version: 0 })).toThrow("불러올 수 없습니다");
    expect(() => fromSave({ ...save, version: SAVE_VERSION + 1 })).toThrow("더 새로운 버전");
    expect(() => fromSave(undefined)).toThrow("형식");
    expect(() => fromSave({ version: SAVE_VERSION })).toThrow("손상");
    const ants = { ...save.colony!.ants, x: new Float32Array(1) };
    expect(() => fromSave({ ...save, colony: { ...save.colony!, ants } })).toThrow("손상");
  });
});
