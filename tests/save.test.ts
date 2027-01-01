import { describe, expect, it } from "vitest";
import { TIME } from "../src/config/build";
import { SEASON } from "../src/config/season";
import { decodeSave, encodeSave } from "../src/save/file";
import { fromSave, toSave } from "../src/save/format";
import { catchUp, offlineTicks } from "../src/save/offline";
import { Game } from "../src/sim/game";
import { FixedClock } from "../src/sim/core/clock";
import { run } from "./helpers";

describe("자리를 비운 동안", () => {
  const HOUR = 3_600_000;
  it("정한 비율로 흐르고, 상한과 하한이 있다", () => {
    expect(offlineTicks(HOUR)).toBe(3600 * TIME.offline.rate * 20);
    expect(offlineTicks(100 * HOUR)).toBe(offlineTicks(TIME.offline.maxHours * HOUR));
    expect(offlineTicks(60_000)).toBe(0);
    expect(offlineTicks(-HOUR)).toBe(0);
    expect(offlineTicks(Number.NaN)).toBe(0);
  });
  it("따라잡은 결과가 직접 지켜본 것과 같고, 도중에 멈출 수 있다", async () => {
    const watched = Game.create(6);
    run(watched, 4000);
    const away = Game.create(6);
    run(away, 1000);
    const report = await catchUp(away, 3000, () => {}, () => false);
    // 계절만은 자리를 비운 동안 멈춘다.
    expect(away.colony.season.clock).toBe(1000);
    expect(watched.colony.season.clock).toBe(4000);
    away.colony.season.clock = 4000;
    expect(toSave(away, 0)).toEqual(toSave(watched, 0));
    expect(report.born).toBe(away.colony.stats.hatched);
    expect(report.ants).toBe(away.colony.ants.count);
    let calls = 0;
    await catchUp(away, 1e9, () => {}, () => ++calls > 2);
    expect(away.tick).toBeGreaterThan(4000);
  });
});

it("겨울에 끄고 나가도 그 겨울은 제때 끝나 군체가 살아남는다", async () => {
  const g = Game.create(2);
  run(g, SEASON.every + 1200);
  const { colony } = g;
  expect(colony.winter).toBe(true);
  const before = colony.ants.count;
  await catchUp(g, offlineTicks(6 * 3_600_000), () => {}, () => false);
  expect(colony.winter).toBe(false);
  expect(colony.season.passed).toBe(1);
  expect(colony.ants.count).toBeGreaterThan(before);
}, 30_000);

it("배속이 달라도 같은 게임 시간의 결과가 같다", () => {
  const play = (speed: number) => {
    const g = Game.create(8);
    const clock = new FixedClock(50, 8);
    clock.speed = speed;
    while (g.tick < 3000) for (let n = clock.advance(16); n > 0 && g.tick < 3000; n--) g.step();
    return toSave(g, 0);
  };
  expect(play(4)).toEqual(play(1));
  expect(play(2)).toEqual(play(1));
});

describe("저장 파일", () => {
  it("내보냈다가 들여온 왕국이 같다", () => {
    const g = Game.create(6);
    run(g, 3000);
    const save = toSave(g, 5);
    const back = decodeSave(encodeSave(save));
    expect(back).toEqual(save);
    expect(toSave(fromSave(back), 5)).toEqual(save);
  });
  it("다른 파일은 거절한다", () => {
    for (const text of ["", "안녕", "{}", "null", '{"kind":"x"}', '{"kind":"ant-kingdom-save","save":{"$type":"constructor","data":""}}'])
      expect(() => decodeSave(text), text).toThrow("저장 파일이 아닙니다");
  });
});
