import { Rng } from "../sim/core/rng";
import type { ColonyData } from "../sim/colony";
import { Game } from "../sim/game";
import { Grid } from "../sim/world/grid";
import type { Features } from "../sim/world/world";

export const SAVE_VERSION = 2;
const LAYERS = ["terrain", "dug", "explored", "hardness", "moisture", "resource"] as const;
type Layer = (typeof LAYERS)[number];

/**
 * 시드만이 아니라 생성된 지형 전체를 담는다.
 * 나중에 생성 규칙이 바뀌어도 기존 왕국의 땅이 달라지지 않는다.
 */
export interface SaveV2 {
  version: 2;
  savedAt: number;
  tick: number;
  rng: number;
  world: Features & {
    seed: number;
    width: number;
    height: number;
    surfaceY: number;
    start: { x: number; y: number };
    layers: Record<Layer, Uint8Array | Uint16Array>;
  };
  /** null이면 불러올 때 새 군체를 만든다(개미가 없던 버전 1에서 온 경우). */
  colony: ColonyData | null;
}

/** 이전 버전 → 다음 버전 변환. 형식을 바꿀 때 여기에 한 단계씩 추가한다. */
const MIGRATIONS: Record<number, (old: unknown) => unknown> = {
  // 버전 1에는 땅만 있었다.
  1: (old) => ({ ...(old as object), version: 2, colony: null }),
};

export function toSave(game: Game, savedAt: number): SaveV2 {
  const { grid, seed, start, rocks, waters, roots, deposits } = game.world;
  const layers = Object.fromEntries(LAYERS.map((k) => [k, grid[k]])) as SaveV2["world"]["layers"];
  const { width, height, surfaceY } = grid;
  return structuredClone({
    version: SAVE_VERSION,
    savedAt,
    tick: game.tick,
    rng: game.rng.state,
    world: { seed, start, rocks, waters, roots, deposits, width, height, surfaceY, layers },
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
  const { world: w, rng, tick, colony } = data as SaveV2;
  if (!w?.layers || !w.start) throw new Error("저장 파일이 손상되었습니다.");
  const grid = new Grid(w.width, w.height, w.surfaceY);
  for (const k of LAYERS) {
    if (w.layers[k]?.length !== grid[k].length) throw new Error("저장 파일이 손상되었습니다.");
    grid[k].set(w.layers[k]);
  }
  const { seed, start, rocks, waters, roots, deposits } = structuredClone(w);
  return new Game({ seed, start, rocks, waters, roots, deposits, grid }, new Rng(rng), tick, colony ?? undefined);
}
