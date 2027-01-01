import { Rng } from "../sim/core/rng";
import type { GoalKind } from "../config/goals";
import { LIFE } from "../config/life";
import { Job } from "../sim/ants/ants";
import { SPECIES } from "../config/species";
import type { ColonyData } from "../sim/colony";
import { Game } from "../sim/game";
import { roomsFromPlan } from "../sim/rooms";
import type { Entry } from "../sim/story";
import { Grid } from "../sim/world/grid";
import type { NestPlan } from "../sim/world/nest";
import type { Features } from "../sim/world/world";

export const SAVE_VERSION = 6;
const LAYERS = ["terrain", "dug", "explored", "hardness", "moisture", "resource"] as const;
type Layer = (typeof LAYERS)[number];

/**
 * 시드만이 아니라 생성된 지형 전체를 담는다.
 * 나중에 생성 규칙이 바뀌어도 기존 왕국의 땅이 달라지지 않는다.
 */
export interface SaveV6 {
  version: 6;
  savedAt: number;
  tick: number;
  rng: number;
  world: Features & {
    seed: number;
    species: string;
    width: number;
    height: number;
    surfaceY: number;
    start: { x: number; y: number };
    layers: Record<Layer, Uint8Array | Uint16Array>;
  };
  /** null이면 불러올 때 새 군체를 만든다(땅만 있던 버전 1에서 온 경우). */
  colony: ColonyData | null;
}

/** 이전 버전 → 다음 버전 변환. 형식을 바꿀 때 여기에 한 단계씩 추가한다. */
const MIGRATIONS: Record<number, (old: unknown) => unknown> = {
  // 버전 1에는 땅만 있었다.
  1: (old) => ({ ...(old as object), version: 2, colony: null }),
  // 버전 2의 일꾼은 먹지도 늙지도 않았고, 여왕과 새끼가 없었다.
  2: (old) => {
    const save = old as { colony: OldColony | null; world: SaveV6["world"] };
    if (!save.colony) return { ...save, version: 3 };
    const { entrance: _, ...c } = save.colony;
    const n = c.ants.count;
    const { start } = save.world;
    const colony: ColonyV3 = {
      ...c,
      ants: {
        ...c.ants,
        amount: Uint8Array.from(c.ants.load, (kind) => (kind ? 1 : 0)),
        age: new Uint32Array(n),
        life: Uint32Array.from({ length: n }, (_, i) => LIFE.lifespan.min + ((i * 977) % (LIFE.lifespan.max - LIFE.lifespan.min))),
        hunger: new Float32Array(n),
        size: new Float32Array(n).fill(1),
      },
      // 짐 작업을 가리키는 번호가 바뀌었으므로 작업은 새로 만든다.
      tasks: [],
      queen: { x: start.x + 0.5, y: start.y + 0.5, heading: 0, health: 1, hunger: 0, reserve: LIFE.queen.reserve, nextEgg: 20, laid: LIFE.first.count },
      brood: [],
      nextBroodId: 1,
      plan: null,
      built: 0,
      ordered: 0,
      stock: { ...c.stock, waste: 0 },
      stats: { ...c.stats, eaten: 0, hatched: n, died: 0, starved: 0 },
    };
    for (let i = 0; i < n; i++)
      if (colony.ants.task[i]) {
        colony.ants.task[i] = 0;
        colony.ants.job[i] = Job.Rest;
        colony.ants.goal[i] = -1;
        colony.ants.working[i] = 0;
      }
    return { ...save, version: 3, colony };
  },
  // 버전 3은 방을 정해진 순서로만 지었고, 정책과 종족이 없었다.
  3: (old) => {
    const save = old as { colony: ColonyV3 | null; world: object };
    const world = { ...save.world, species: SPECIES[0]!.id };
    if (!save.colony) return { ...save, version: 4, world };
    const { plan, built, ordered, stats, ...rest } = save.colony;
    const colony: ColonyV4 = {
      ...rest,
      rooms: plan && roomsFromPlan(plan, built, ordered),
      policy: "balanced",
      stats: { ...stats, spentSoil: 0, spentSpecial: 0 },
    };
    return { ...save, version: 4, world, colony };
  },
  // 버전 4에는 목표, 계절, 기록, 이름이 없었다. 이미 이룬 목표는 보상 없이 건너뛴다.
  4: (old) => {
    const save = old as { colony: ColonyV4 | null; world: SaveV6["world"]; tick: number };
    if (!save.colony) return { ...save, version: 5 };
    const { stats, ...rest } = save.colony;
    const done = (rest.rooms?.list ?? []).filter((r) => r.state === "done");
    const met = [stats.hatched > 0, stats.dug > 0 && stats.gathered > 0, done.length > 0, rest.ants.count >= 50, done.some((r) => r.kind === "queen")];
    const first = met.indexOf(false);
    const colony: ColonyV5 = {
      ...rest,
      goal: first < 0 ? met.length : first,
      season: { clock: 0, passed: 0, eaten: 0, died: 0, empty: false },
      journal: [{ tick: 0, kind: "founded" }],
      names: {},
      watched: [],
      stats: { ...stats, giftSoil: 0, giftSpecial: 0 },
    };
    return { ...save, version: 5, colony };
  },
  // 버전 5의 목표는 한 줄로 이어져 있었다. 키우기와 겨울로 나누고, 이미 받은 보상은 다시 주지 않는다.
  5: (old) => {
    const save = old as { colony: ColonyV5 | null };
    if (!save.colony) return { ...save, version: 6 };
    const { goal, season, journal, ...rest } = save.colony;
    const count = (...ends: number[]) => ends.filter((end) => goal > end).length;
    const colony: ColonyData = {
      ...rest,
      goals: {
        // 개미 150마리 → 100마리, 땅 70% → 50%, 개미 350마리 → 250마리 목표로 이어진다.
        growth: goal > 9 ? 10 : count(0, 1, 2, 3, 4, 6, 7),
        winter: goal > 11 ? 7 + goal - 12 : goal > 10 ? 5 : goal > 8 ? 3 : goal > 5 ? 1 : 0,
      },
      season: { ...season, bounty: 0, lean: 0 },
      journal: journal.map((e) => {
        if (e.kind !== "goal") return e;
        const [kind, need] = GOALS_V5[e.index] ?? (["winters", 10 + (e.index - 11) * 5] as const);
        return { tick: e.tick, kind: "goal", goal: kind, need };
      }),
    };
    return { ...save, version: 6, colony };
  },
};
const GOALS_V5: readonly (readonly [GoalKind, number])[] = [
  ["hatch", 1],
  ["open", 1],
  ["rooms", 1],
  ["ants", 50],
  ["queen", 1],
  ["winters", 1],
  ["ants", 150],
  ["explore", 70],
  ["winters", 3],
  ["ants", 350],
  ["winters", 5],
  ["winters", 10],
];
type ColonyV5 = Omit<ColonyData, "goals" | "season" | "journal"> & {
  goal: number;
  season: Omit<ColonyData["season"], "bounty" | "lean">;
  journal: (Exclude<Entry, { kind: "goal" }> | { tick: number; kind: "goal"; index: number })[];
};
type ColonyV4 = Omit<ColonyV5, "goal" | "season" | "journal" | "names" | "watched" | "stats"> & {
  stats: Omit<ColonyV5["stats"], "giftSoil" | "giftSpecial">;
};
type ColonyV3 = Omit<ColonyV4, "rooms" | "policy" | "stats"> & {
  plan: NestPlan | null;
  built: number;
  ordered: number;
  stats: Omit<ColonyV4["stats"], "spentSoil" | "spentSpecial">;
};
type OldColony = Omit<ColonyV3, "queen" | "brood" | "nextBroodId" | "plan" | "built" | "ordered"> & { entrance: number[] };

export function toSave(game: Game, savedAt: number): SaveV6 {
  const { grid, seed, species, start, rocks, waters, roots, deposits } = game.world;
  const layers = Object.fromEntries(LAYERS.map((k) => [k, grid[k]])) as SaveV6["world"]["layers"];
  const { width, height, surfaceY } = grid;
  return structuredClone({
    version: SAVE_VERSION,
    savedAt,
    tick: game.tick,
    rng: game.rng.state,
    world: { seed, species, start, rocks, waters, roots, deposits, width, height, surfaceY, layers },
    colony: game.colony.save(),
  });
}

export function fromSave(raw: unknown, migrations = MIGRATIONS): Game {
  let data = raw as { version: number };
  if (typeof data?.version !== "number") throw new Error("저장 파일의 형식을 알 수 없습니다.");
  if (data.version > SAVE_VERSION) throw new Error("더 새로운 버전의 게임에서 저장한 파일입니다.");
  while (data.version < SAVE_VERSION) {
    const up = migrations[data.version];
    if (!up) throw new Error(`버전 ${data.version} 저장 파일은 불러올 수 없습니다.`);
    data = up(data) as { version: number };
  }
  const { world: w, rng, tick, colony } = data as SaveV6;
  if (!w?.layers || !w.start) throw new Error("저장 파일이 손상되었습니다.");
  const grid = new Grid(w.width, w.height, w.surfaceY);
  for (const k of LAYERS) {
    if (w.layers[k]?.length !== grid[k].length) throw new Error("저장 파일이 손상되었습니다.");
    grid[k].set(w.layers[k]);
  }
  const { seed, species, start, rocks, waters, roots, deposits } = structuredClone(w);
  return new Game({ seed, species, start, rocks, waters, roots, deposits, grid }, new Rng(rng), tick, colony ?? undefined);
}
