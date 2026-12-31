import { expect, it } from "vitest";
import { summarize } from "../src/app/stats";

it("평균 fps와 느린 5% 경계를 계산한다", () => {
  const frames = [...Array(95).fill(10), ...Array(5).fill(50)];
  const s = summarize(frames, [1, 3], [2], 4);
  expect(s.fps).toBeCloseTo(1000 / 12);
  expect(s.p95Ms).toBe(10);
  expect(summarize([...frames, 50], [], [], 0).p95Ms).toBe(50);
  expect(s).toMatchObject({ tickMs: 2, drawMs: 2, dropped: 4 });
});
it("기록이 없으면 0을 낸다", () => {
  expect(summarize([], [], [], 0)).toEqual({ fps: 0, p95Ms: 0, tickMs: 0, drawMs: 0, dropped: 0 });
});
