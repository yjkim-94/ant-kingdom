/**
 * 화면 없이 여러 땅을 빠르게 돌려 군체의 성장을 본다.
 * npm run balance -- --seeds 12 --minutes 40 --from 1 --policy food
 */
import { POLICIES, type PolicyId } from "../src/config/policy";
import { M0 } from "../src/config/m0";
import { Game } from "../src/sim/game";

const arg = (name: string, fallback: number) => {
  const k = process.argv.indexOf(`--${name}`);
  return k > 0 ? Number(process.argv[k + 1]) : fallback;
};
const seeds = arg("seeds", 12);
const minutes = arg("minutes", 40);
const from = arg("from", 1);
const policy = (process.argv[process.argv.indexOf("--policy") + 1] ?? "") as PolicyId;
const MIN = 60 * M0.tickRate;

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? Number.NaN;
const marks = [5, 10, 20, 30, 40, 60, 90, 120].filter((m) => m <= minutes);
const rows: Record<string, number>[][] = marks.map(() => []);
const first: Record<string, number[]> = { "첫 일꾼": [], 입구: [], "첫 방": [], 여왕방: [], "모든 방": [] };
const failed: string[] = [];
const t0 = performance.now();

for (let seed = from; seed < from + seeds; seed++) {
  const g = Game.create(seed);
  const c = g.colony;
  if (policy in POLICIES) c.policy = policy;
  const seen: Record<string, number> = {};
  const once = (key: string, ok: boolean) => {
    if (ok) seen[key] ??= g.tick / MIN;
  };
  let peak = 0;
  for (let m = 1; m <= minutes; m++) {
    for (let t = 0; t < MIN; t++) {
      g.step();
      if (t % 20) continue;
      once("첫 일꾼", c.ants.count > 0);
      once("입구", c.opened);
      once("첫 방", c.rooms.done.length > 0);
      once("여왕방", c.rooms.has("queen"));
      once("모든 방", c.rooms.all.every((r) => r.state === "done"));
      peak = Math.max(peak, c.ants.count);
    }
    c.takeEvents();
    const k = marks.indexOf(m);
    if (k >= 0)
      rows[k]!.push({
        일꾼: c.ants.count,
        자리: c.rooms.housing,
        새끼: c.brood.length,
        먹이: c.stock.food,
        저장: c.rooms.storage,
        방: c.rooms.done.length,
        굶음: c.stats.starved,
        죽음: c.stats.died,
        여왕: Math.round(c.queen.health * 100),
        쉼: Math.round((100 * [...c.ants.job.subarray(0, c.ants.count)].filter((j) => j === 0).length) / Math.max(1, c.ants.count)),
      });
  }
  for (const [key, list] of Object.entries(first)) if (seen[key] !== undefined) list.push(seen[key]);
  if (c.ants.count < Math.max(5, peak * 0.3)) failed.push(`${seed}: 일꾼 ${c.ants.count} (최대 ${peak})`);
  else if (c.rooms.done.length === 0) failed.push(`${seed}: 방을 못 지음`);
}

console.log(`땅 ${seeds}개, ${minutes}분, 계산 ${((performance.now() - t0) / 1000).toFixed(0)}초`);
console.log("\n처음 이룬 시각(분): 중앙값 / 가장 늦음 / 이룬 땅");
for (const [key, list] of Object.entries(first))
  console.log(`  ${key}: ${median(list).toFixed(1)} / ${Math.max(...list).toFixed(1)} / ${list.length}`);
console.log("\n시점별 중앙값(최소)");
marks.forEach((m, k) => {
  const list = rows[k]!;
  const text = Object.keys(list[0]!).map((key) => `${key} ${median(list.map((r) => r[key]!))}(${Math.min(...list.map((r) => r[key]!))})`);
  console.log(`  ${m}분  ${text.join("  ")}`);
});
console.log(failed.length ? `\n문제 ${failed.length}건\n  ${failed.join("\n  ")}` : "\n문제 없음");
