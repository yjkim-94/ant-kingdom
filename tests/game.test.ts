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
  it.each([400, 1503, 3007])("%i틱에 저장하고 이어 한 결과가 중단 없이 한 결과와 같다", (at) => {
    const order = (g: Game) => {
      if (g.tick === 100) for (let k = 3; k < 12; k += 2) g.send({ type: "mark", x: g.world.start.x + 2, y: g.world.start.y + k, on: true });
    };
    const straight = Game.create(9);
    run(straight, 5000, () => order(straight));
    const first = Game.create(9);
    run(first, at, () => order(first));
    const resumed = fromSave(structuredClone(toSave(first, 0)));
    run(resumed, 5000 - at, () => order(resumed));
    expect(toSave(resumed, 0)).toEqual(toSave(straight, 0));
  });

  it("저장본은 이후의 게임 진행에 영향을 받지 않는다", () => {
    const g = Game.create(9);
    run(g, 300);
    const save = toSave(g, 0);
    const copy = structuredClone(save);
    run(g, 300);
    expect(save).toEqual(copy);
  });

  it("개미가 없던 버전 1의 땅을 이어받아 군체를 시작한다", () => {
    const { colony: _, ...land } = toSave(Game.create(3), 0);
    const g = fromSave({ ...land, version: 1 });
    expect(g.world.seed).toBe(3);
    expect(g.colony.ants.count).toBeGreaterThan(0);
    run(g, 3000);
    expect(g.colony.opened).toBe(true);
    expect(violations(g.colony)).toEqual([]);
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
