import { beforeAll, describe, expect, it } from "vitest";
import { BUILD } from "../src/config/build";
import { POLICIES, type PolicyId } from "../src/config/policy";
import { fromSave, toSave } from "../src/save/format";
import { Job } from "../src/sim/ants/ants";
import { Game } from "../src/sim/game";
import { run, violations } from "./helpers";

const MIN = 1200;
/** 방 서너 개까지 자란 왕국의 저장본. 시험마다 새로 불러 쓴다. */
let grown: unknown;
beforeAll(() => {
  const g = Game.create(2);
  run(g, 14 * MIN);
  grown = toSave(g, 0);
}, 30_000);
const load = () => fromSave(structuredClone(grown));

/** 지을 수 있는 자리를 찾는다. */
function findSpot(g: Game, kind: "storage" | "rest" = "storage") {
  const { grid } = g.world;
  for (let y = 14; y < grid.height - 6; y++)
    for (let x = 10; x < grid.width - 10; x++) if (!g.colony.blueprint(kind, x, y).problem) return { x, y };
  throw new Error("지을 자리가 없습니다");
}

describe("건설", () => {
  it("흙을 치르고 짓기 시작해, 개미가 완성하면 용량이 는다", () => {
    const g = load();
    const c = g.colony;
    const spot = findSpot(g);
    const soil = c.soil;
    const storage = c.rooms.storage;
    g.send({ type: "build", kind: "storage", ...spot });
    g.obey();
    expect(c.soil).toBe(soil - BUILD.soil);
    const room = c.rooms.all.at(-1)!;
    expect(room).toMatchObject({ kind: "storage", source: "player", state: "digging" });
    const bad = new Set<string>();
    run(g, 6 * MIN, () => {
      if (g.tick % 5 === 0) for (const v of violations(c)) bad.add(v);
    });
    expect([...bad]).toEqual([]);
    expect(room.state).toBe("done");
    expect(c.rooms.storage).toBeGreaterThan(storage);
  }, 20_000);

  it("방을 계속 지어도 군체의 다음 공사가 막히지 않는다", () => {
    const g = load();
    const c = g.colony;
    let built = 0;
    run(g, 20 * MIN, () => {
      if (g.tick % 600 || built >= 5 || c.soil < 60 || c.rooms.all.some((r) => r.source === "player" && r.state === "digging")) return;
      try {
        g.send({ type: "build", kind: "rest", ...findSpot(g, "rest") });
        built++;
      } catch {
        // 지금 밝혀진 곳에 자리가 없으면 다음에 다시 찾는다
      }
    });
    expect(built).toBeGreaterThan(1);
    const before = c.rooms.done.length;
    run(g, 15 * MIN);
    expect(violations(c)).toEqual([]);
    expect(c.rooms.all.filter((r) => r.source === "player" && r.state !== "done")).toEqual([]);
    const left = c.rooms.all.filter((r) => r.state !== "done").length;
    expect(c.rooms.done.length > before || left === 0).toBe(true);
  }, 60_000);

  it("지을 수 없는 까닭을 알려 주고 아무것도 바꾸지 않는다", () => {
    const young = Game.create(2).colony;
    expect(young.blueprint("rest", 40, 30).problem).toBe("closed");
    const g = load();
    const c = g.colony;
    const room = c.rooms.done[0]!;
    expect(c.blueprint("storage", room.x, room.y - 2).problem).toBe("overlap");
    expect(c.blueprint("storage", 1, 30).problem).toBe("blocked");
    const spot = findSpot(g);
    c.stats.spentSoil += c.soil;
    c.mound.fill(0);
    const before = toSave(g, 0);
    g.send({ type: "build", kind: "storage", ...spot });
    g.obey();
    expect(g.takeEvents().find((e) => e.type === "refused")).toMatchObject({ reason: "soil" });
    expect(toSave(g, 0)).toEqual(before);
  });

  it("여왕방이 들어설 자리에는 지을 수 없고, 그래서 목표가 막히지 않는다", () => {
    const g = Game.create(3);
    const c = g.colony;
    while (!c.opened) g.step();
    const queen = c.rooms.all.find((r) => r.kind === "queen")!;
    expect(queen.state).toBe("planned");
    g.world.grid.explored.fill(1);
    expect(c.blueprint("storage", queen.x, queen.y - 2).problem).toBe("queen");
    expect(c.build("storage", queen.x, queen.y - 2)).toBe("queen");
    expect(c.rooms.all).toContain(queen);
    c.rooms.remove(queen);
    c.goals.growth = 4;
    run(g, 40);
    expect(c.goals.growth).toBeGreaterThan(4);
  });

  it("넓히면 단계가 오르고 용량이 늘며, 비용이 모자라면 거절한다", () => {
    const g = load();
    const c = g.colony;
    const room = c.rooms.done.find((r) => r.kind === "storage" && !c.expansion(r.id).problem)!;
    const storage = c.rooms.storage;
    g.send({ type: "expand", room: room.id });
    run(g, 1);
    expect(room.pending).not.toBeNull();
    expect(c.expand(room.id)).toBe("busy");
    run(g, 5 * MIN);
    expect(room).toMatchObject({ level: 2, pending: null });
    expect(c.rooms.storage).toBeGreaterThan(storage);
    c.stats.spentSpecial += c.stock.special;
    c.stock.special = 0;
    if (c.soil >= 110) expect(["special", "blocked"]).toContain(c.expand(room.id));
    expect(violations(c)).toEqual([]);
  }, 20_000);

  it("쓰임을 바꾸고 공사를 그만둘 수 있다. 여왕방은 바뀌지 않는다", () => {
    const g = load();
    const c = g.colony;
    const queen = c.rooms.done.find((r) => r.kind === "queen")!;
    c.assignRoom(queen.id, "rest");
    expect(queen.kind).toBe("queen");
    const store = c.rooms.done.find((r) => r.kind === "storage")!;
    const before = c.rooms.storage;
    c.assignRoom(store.id, "nursery");
    expect(c.rooms.storage).toBeLessThan(before);
    g.send({ type: "build", kind: "rest", ...findSpot(g, "rest") });
    run(g, 30);
    const site = c.rooms.all.at(-1)!;
    g.send({ type: "cancel", room: site.id });
    run(g, 100);
    expect(c.rooms.get(site.id)).toBeUndefined();
    expect([...c.marks].filter((m) => m === 3)).toEqual([]);
    expect(violations(c)).toEqual([]);
  });
});

describe("정책", () => {
  /** 땅 세 곳에서 정책만 다르게 하고 같은 시점부터 8분 동안 한 일의 합 */
  const results = (policy: PolicyId, saves: unknown[]) => {
    const sum = { exploring: 0, food: 0, laid: 0, dug: 0, seen: 0 };
    for (const save of saves) {
      const g = fromSave(structuredClone(save));
      const { colony, world } = g;
      const before = { food: colony.stock.food, laid: colony.queen.laid, dug: colony.stats.dug };
      g.send({ type: "policy", policy });
      run(g, 8 * MIN, () => {
        if (g.tick % 10) return;
        for (let i = 0; i < colony.ants.count; i++) if (colony.ants.job[i] === Job.Explore) sum.exploring++;
      });
      expect(violations(colony)).toEqual([]);
      sum.food += colony.stock.food - before.food;
      sum.laid += colony.queen.laid - before.laid;
      sum.dug += colony.stats.dug - before.dug;
      sum.seen += world.grid.explored.reduce((a, b) => a + b, 0);
    }
    return sum;
  };
  it("같은 왕국에서 정책만 바꾸면 하는 일과 결과가 달라진다", () => {
    const saves = [5, 9].map((seed) => {
      const g = Game.create(seed);
      run(g, 14 * MIN);
      return toSave(g, 0);
    });
    saves.push(grown as (typeof saves)[0]);
    const base = results("balanced", saves);
    const explore = results("explore", saves);
    const food = results("food", saves);
    expect(results("build", saves).dug).toBeGreaterThan(base.dug * 1.05);
    expect(results("breed", saves).laid).toBeGreaterThan(base.laid * 1.3);
    expect(explore.exploring).toBeGreaterThan(base.exploring);
    expect(explore.seen).toBeGreaterThan(base.seen * 1.05);
    expect(food.dug).toBeLessThan(base.dug * 0.9);
    expect(food.food).toBeGreaterThan(base.food);
  }, 60_000);
  it("모든 정책에 이름과 설명이 있다", () => {
    for (const p of Object.values(POLICIES)) expect(p.name.length * p.about.length).toBeGreaterThan(0);
  });
});
