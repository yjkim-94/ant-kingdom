import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { M0 } from "../src/config/m0";
import { FixedClock } from "../src/sim/core/clock";
import { Rng } from "../src/sim/core/rng";
import { DistanceField, UNREACHABLE } from "../src/sim/path/distanceField";
import { createDemoWorld } from "../src/sim/world/demoWorld";
import { Terrain } from "../src/sim/world/grid";

const { width, height, surfaceY } = M0.world;

describe("난수와 시간", () => {
  it("저장한 state에서 이어서 재현된다", () => {
    const a = new Rng(7);
    a.next();
    const b = new Rng(a.state);
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  });
  it("프레임 간격이 달라도 같은 시간에 같은 수의 틱이 나온다", () => {
    const run = (frame: number, frames: number) => {
      const c = new FixedClock(50, 100);
      let n = 0;
      for (let i = 0; i < frames; i++) n += c.advance(frame);
      return n;
    };
    expect(run(10, 1000)).toBe(200);
    expect(run(100, 100)).toBe(200);
  });
  it("배속은 틱 횟수를 늘리고, 상한을 넘으면 버린 수를 기록한다", () => {
    const c = new FixedClock(50, 8);
    c.speed = 4;
    expect(c.advance(100)).toBe(8);
    expect(c.advance(1000)).toBe(8);
    expect(c.dropped).toBe(72);
  });
});

describe("월드와 길찾기", () => {
  it.each([1, 2, 3, 4, 5])("시드 %i: 모든 지점이 서로 도달 가능하다", (seed) => {
    const { grid, sites } = createDemoWorld(width, height, surfaceY, new Rng(seed));
    for (const s of sites) {
      const f = new DistanceField(grid, s.x, s.y);
      f.refresh();
      for (const o of sites) expect(f.dist[grid.index(o.x, o.y)], `${o.name}→${s.name}`).not.toBe(UNREACHABLE);
    }
  });
  it("암석과 통로에서 떨어진 흙은 팔 수 없다", () => {
    const { grid } = createDemoWorld(width, height, surfaceY, new Rng(1));
    const rock = grid.terrain.indexOf(Terrain.Rock);
    expect(grid.carve(rock % width, Math.floor(rock / width))).toBe(false);
    expect(grid.dig(3, 60)).toBe(false);
  });
});

it("sim은 화면 라이브러리와 DOM에 의존하지 않는다", () => {
  const files = readdirSync("src/sim", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts"));
  expect(files.length).toBeGreaterThan(4);
  for (const f of files) {
    const src = readFileSync(join("src/sim", f), "utf8");
    expect(src, f).not.toMatch(/from "(pixi|react)|\/render\/|\/ui\/|\/app\/|\b(document|window)\.|Math\.random|Date\.now/);
  }
});
