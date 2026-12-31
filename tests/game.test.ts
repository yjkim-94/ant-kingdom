import { describe, expect, it } from "vitest";
import { fromSave, SAVE_VERSION, toSave } from "../src/save/format";
import { Game } from "../src/sim/game";
import { Terrain } from "../src/sim/world/grid";

/** 시작 방에서 아래로 파 내려간다. */
const digDown = (g: Game, from: number, to: number) => {
  for (let k = from; k < to; k++) {
    g.send({ type: "digNow", x: g.world.start.x, y: g.world.start.y + k });
    g.step();
  }
};

describe("명령", () => {
  it("틱이 실행될 때만 적용되고, 판 곳의 주변이 밝혀진다", () => {
    const g = Game.create(5);
    const { grid, start } = g.world;
    const y = start.y + 3;
    g.send({ type: "digNow", x: start.x, y });
    expect(grid.cell(start.x, y)!.isDug).toBe(false);
    g.step();
    expect(grid.cell(start.x, y)!.isDug).toBe(true);
    expect(g.takeEvents()).toMatchObject([{ type: "dug" }]);
    expect(g.takeEvents()).toEqual([]);
    const before = grid.explored.reduce((a, b) => a + b, 0);
    digDown(g, 5, 12);
    expect(grid.explored.reduce((a, b) => a + b, 0)).toBeGreaterThan(before);
  });

  it("둥지에서 떨어진 흙과 미탐험 지역은 이유와 함께 거절한다", () => {
    const g = Game.create(5);
    const { grid, start } = g.world;
    const reasonAt = (x: number, y: number) => {
      g.send({ type: "digNow", x, y });
      g.step();
      return g.takeEvents()[0];
    };
    // 지표 바로 아래는 걸어갈 수 있는 지표와 닿아 있지만 둥지와는 이어지지 않았다.
    expect(reasonAt(start.x, grid.surfaceY)).toEqual({ type: "refused", reason: "disconnected" });
    expect(reasonAt(2, grid.height - 3)).toEqual({ type: "refused", reason: "unexplored" });
    const rock = grid.terrain.indexOf(Terrain.Rock);
    grid.explored[rock] = 1;
    expect(reasonAt(rock % grid.width, Math.floor(rock / grid.width))).toEqual({ type: "refused", reason: "rock" });
  });
});

describe("저장", () => {
  it("저장 후 이어서 한 결과가 중단 없이 한 결과와 같다", () => {
    const straight = Game.create(9);
    digDown(straight, 0, 14);
    const first = Game.create(9);
    digDown(first, 0, 7);
    const resumed = fromSave(structuredClone(toSave(first, 0)));
    digDown(resumed, 7, 14);
    expect(toSave(resumed, 0)).toEqual(toSave(straight, 0));
  });

  it("저장본은 이후의 게임 진행에 영향을 받지 않는다", () => {
    const g = Game.create(9);
    const save = toSave(g, 0);
    const copy = structuredClone(save);
    digDown(g, 0, 7);
    expect(save).toEqual(copy);
  });

  it("이전 버전은 단계별로 변환하고, 모르는 형식과 미래 버전은 거절한다", () => {
    const save = toSave(Game.create(3), 0);
    const up = { [SAVE_VERSION - 1]: (o: unknown) => ({ ...(o as object), version: SAVE_VERSION }) };
    expect(fromSave({ ...save, version: SAVE_VERSION - 1 }, up).world.seed).toBe(3);
    expect(() => fromSave({ ...save, version: SAVE_VERSION - 1 })).toThrow("불러올 수 없습니다");
    expect(() => fromSave({ ...save, version: SAVE_VERSION + 1 })).toThrow("더 새로운 버전");
    expect(() => fromSave(undefined)).toThrow("형식");
    expect(() => fromSave({ version: SAVE_VERSION })).toThrow("손상");
  });
});
