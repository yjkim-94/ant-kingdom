import { beforeAll, describe, expect, it } from "vitest";
import { GROWTH, NAMES, WATCH, WINTERS } from "../src/config/goals";
import { LIFE } from "../src/config/life";
import { SEASON } from "../src/config/season";
import { fromSave, toSave } from "../src/save/format";
import { Job } from "../src/sim/ants/ants";
import { Game } from "../src/sim/game";
import { goalsAt } from "../src/sim/story";
import { run, violations } from "./helpers";

/** 첫 겨울 직전의 왕국들 */
let eve: unknown[];
beforeAll(() => {
  eve = [2, 3, 27].map((seed) => {
    const g = Game.create(seed);
    run(g, SEASON.every - 1);
    return toSave(g, 0);
  });
}, 60_000);
const load = (k = 0) => fromSave(structuredClone(eve[k]));

describe("겨울", () => {
  it("예상 소비가 실제와 비슷하다", () => {
    for (let k = 0; k < eve.length; k++) {
      const g = load(k);
      const c = g.colony;
      c.stock.food = 2000; // 모자라지 않게 해 실제 소비를 잰다
      c.stats.gathered += 2000;
      run(g, 1);
      expect(c.winter).toBe(true);
      const { need } = c.seasonInfo();
      const before = c.stats.eaten;
      while (c.winter) g.step();
      const used = c.stats.eaten - before;
      expect(used / need).toBeGreaterThan(0.8);
      expect(used / need).toBeLessThan(1.2);
    }
  });

  it("채집과 산란을 쉬고, 끝나면 다시 시작하며 기록에 남는다", () => {
    const g = load();
    const c = g.colony;
    run(g, 200);
    const laid = c.queen.laid;
    let foraging = 0;
    const bad = new Set<string>();
    while (c.winter) {
      g.step();
      if (c.winter) for (let i = 0; i < c.ants.count; i++) if (c.ants.job[i] === Job.Forage) foraging++;
      for (const v of violations(c)) bad.add(v);
    }
    expect([...bad]).toEqual([]);
    expect(foraging).toBe(0);
    expect(c.queen.laid).toBe(laid);
    expect(c.journal.findLast((e) => e.kind === "thaw")).toMatchObject({ nth: 1 });
    run(g, SEASON.lean.ticks + 2400);
    expect(c.queen.laid).toBeGreaterThan(laid);
  });

  it("비축이 바닥나도 왕국은 망하지 않는다", () => {
    for (let k = 0; k < eve.length; k++) {
      const g = load(k);
      const c = g.colony;
      c.stats.eaten += c.stock.food;
      c.stock.food = 0;
      const before = c.ants.count;
      run(g, SEASON.length[0] + 1200);
      expect(c.season.passed).toBe(1);
      expect(c.journal.findLast((e) => e.kind === "thaw")).toMatchObject({ empty: true });
      expect(c.ants.count).toBeGreaterThan(before * 0.4);
    }
  });
});

describe("봄", () => {
  const spring = (food: number) => {
    const g = load();
    const c = g.colony;
    c.stats.gathered += food - c.stock.food;
    c.stock.food = food;
    while (c.season.passed < 1) g.step();
    const laid = c.queen.laid;
    return { g, c, laid };
  };
  it("비축이 충분했으면 알을 빨리 낳고, 바닥났으면 한동안 낳지 않는다", () => {
    const good = spring(2000);
    expect(good.c.season).toMatchObject({ bounty: SEASON.bounty.ticks, lean: 0 });
    const lean = spring(0);
    expect(lean.c.season).toMatchObject({ bounty: 0, lean: SEASON.lean.ticks });
    run(good.g, SEASON.lean.ticks - 1);
    run(lean.g, SEASON.lean.ticks - 1);
    expect(good.c.queen.laid).toBeGreaterThan(good.laid + 5);
    expect(lean.c.queen.laid).toBe(lean.laid);
    run(lean.g, 2400);
    expect(lean.c.queen.laid).toBeGreaterThan(lean.laid);
  });
  it("먹이가 바닥나면 쉬던 개미까지 나서고 한 번만 알린다", () => {
    const { g, c } = spring(0);
    let most = 0;
    let told = 0;
    for (let k = 0; k < 600; k++) {
      g.step();
      told += g.takeEvents().filter((e) => e.type === "hungry").length;
      let busy = 0;
      for (let i = 0; i < c.ants.count; i++) if (c.ants.job[i] !== Job.Rest) busy++;
      most = Math.max(most, busy / c.ants.count);
    }
    expect(most).toBeGreaterThan(0.6);
    expect(told).toBe(1);
  });
});

describe("목표", () => {
  it("차례로 이루고 보상을 받으며, 목록이 끝나도 다음 목표가 있다", () => {
    const g = load();
    const c = g.colony;
    expect(c.goals.growth).toBeGreaterThanOrEqual(4);
    expect(c.stats.giftSoil).toBe(GROWTH.slice(0, c.goals.growth).reduce((n, x) => n + x.soil, 0));
    expect(c.journal.filter((e) => e.kind === "goal").map((e) => e.kind === "goal" && e.goal)).toEqual(GROWTH.slice(0, c.goals.growth).map((x) => x.kind));
    const far = (k: number) => goalsAt({ growth: GROWTH.length, winter: WINTERS.length + k });
    expect(far(0).growth).toBeUndefined();
    expect([far(0).winter.need, far(1).winter.need]).toEqual([15, 20]);
  });
});

describe("이름과 지켜보기", () => {
  it("처음 태어난 다섯은 이름을 얻고, 셋은 지켜본다", () => {
    const g = Game.create(4);
    while (g.colony.stats.hatched < 6) g.step();
    expect([...g.colony.names.values()].sort()).toEqual([...NAMES].sort());
    expect(g.colony.watched.size).toBe(WATCH.first);
  });

  it("지켜보는 개미는 오래 살고, 죽으면 기록에 남는다", () => {
    const g = Game.create(4);
    const c = g.colony;
    while (c.stats.hatched < 6) g.step();
    const [watched] = c.watched;
    const plain = [...c.names.keys()].find((id) => !c.watched.has(id))!;
    for (const id of [watched!, plain]) c.ants.age[c.ants.indexOf(id)] = c.ants.life[c.ants.indexOf(id)]!;
    run(g, 2);
    expect(c.ants.indexOf(plain)).toBe(-1);
    const i = c.ants.indexOf(watched!);
    expect(i).toBeGreaterThanOrEqual(0);
    c.ants.age[i] = c.ants.life[i]! * WATCH.life;
    const name = c.names.get(watched!);
    run(g, 2);
    expect(c.journal.at(-1)).toMatchObject({ kind: "lost", name });
    expect(c.watched.has(watched!)).toBe(false);
  });

  it("놓아준 개미는 바로 죽지 않고, 지켜보는 개미의 이름은 비지 않는다", () => {
    const g = Game.create(4);
    const c = g.colony;
    while (c.stats.hatched < 6) g.step();
    const [id] = c.watched;
    const i = () => c.ants.indexOf(id!);
    c.ants.age[i()] = c.ants.life[i()]! * 2;
    c.rename(id!, "  ");
    expect(c.names.get(id!)).toBe(`${id}번`);
    c.watch(id!, false);
    run(g, 200);
    expect(i()).toBeGreaterThanOrEqual(0);
  });

  it("지켜보기를 거듭 켰다 꺼도 수명이 끝없이 늘지 않는다", () => {
    const g = Game.create(4);
    const c = g.colony;
    while (c.stats.hatched < 6) g.step();
    const [id] = c.watched;
    const i = c.ants.indexOf(id!);
    c.ants.age[i] = LIFE.lifespan.max * WATCH.life - 100;
    for (let k = 0; k < 20; k++) {
      c.watch(id!, false);
      c.watch(id!, true);
    }
    run(g, 101);
    expect(c.ants.indexOf(id!)).toBe(-1);
  });

  it("이름은 다듬고, 지켜보기는 다섯까지다", () => {
    const g = load();
    const c = g.colony;
    const id = c.ants.id[20]!;
    g.send({ type: "name", ant: id, name: "  아주아주 긴 이름을 가진 개미  " });
    run(g, 1);
    expect(c.names.get(id)).toBe("아주아주 긴 이");
    for (let k = 30; k < 40; k++) g.send({ type: "watch", ant: c.ants.id[k]!, on: true });
    run(g, 1);
    expect(c.watched.size).toBe(WATCH.max);
    expect(g.takeEvents().some((e) => e.type === "refused" && e.reason === "watch")).toBe(true);
  });
});

it("휴게실은 다른 방보다, 방은 통로보다 많이 재운다", () => {
  const c = load().colony;
  const room = c.rooms.done.find((r) => r.kind === "storage")!;
  const before = c.rooms.housing;
  c.assignRoom(room.id, "rest");
  expect(c.rooms.housing).toBeGreaterThan(before + 5);
  expect(LIFE.housing.tunnel).toBeLessThan(LIFE.housing.room);
});
