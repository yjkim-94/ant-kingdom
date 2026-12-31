import { expect, it } from "vitest";
import { Rng } from "../src/sim/core/rng";
import { DistanceField } from "../src/sim/path/distanceField";
import { TaskManager, type Wanted } from "../src/sim/tasks/taskManager";
import { createDemoWorld } from "../src/sim/world/demoWorld";
import { height, width } from "./helpers";

const want = (target: number, priority = 1, maxAssignees = 1): Wanted => ({ type: "dig", target, stand: 0, priority, maxAssignees });

it("같은 대상의 작업은 하나뿐이고, 급한 것부터 배정된다", () => {
  const m = new TaskManager();
  m.sync([want(1), want(2, 5), want(2, 5)]);
  m.sync([want(1), want(2, 5)]);
  expect(m.all).toHaveLength(2);
  const first = m.open(0)[0]!;
  expect(first.target).toBe(2);
  m.assign(first, 7);
  expect(() => m.assign(first, 8)).toThrow("중복");
  expect(m.open(0).map((t) => t.target)).toEqual([1]);
});
it("실패한 작업은 기다렸다가 다시 열리고, 사라진 작업은 개미를 놓아준다", () => {
  const m = new TaskManager();
  m.sync([want(1)]);
  const t = m.all[0]!;
  m.assign(t, 7);
  m.release(t.id, 7, 100);
  expect(m.statusOf(t, 50)).toBe("WAITING");
  expect(m.open(99)).toEqual([]);
  expect(m.open(100)).toHaveLength(1);
  m.assign(t, 8);
  expect(m.sync([])).toEqual([8]);
  expect(m.all).toEqual([]);
});
it("굴착 뒤 고쳐 나간 거리장이 처음부터 계산한 것과 같다", () => {
  const { grid, start } = createDemoWorld(9, 6);
  const kept = new DistanceField(grid, start.x, start.y);
  kept.refresh();
  const rng = new Rng(1);
  for (let k = 0; k < 40; k++) {
    for (let n = 0; n < 60; n++) grid.dig(rng.int(width), rng.int(height));
    kept.refresh();
    const fresh = new DistanceField(grid, start.x, start.y);
    fresh.refresh();
    expect(kept.dist).toEqual(fresh.dist);
  }
});
