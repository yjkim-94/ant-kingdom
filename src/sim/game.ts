import { WORLD } from "../config/world";
import { Rng } from "./core/rng";
import { DistanceField, UNREACHABLE } from "./path/distanceField";
import { generateWorld } from "./world/generate";
import { Terrain } from "./world/grid";
import type { World } from "./world/world";

/** 화면은 상태를 직접 바꾸지 않고 명령만 보낸다. */
export type Command = {
  /** M1 임시 명령: 누른 곳을 바로 판다. M2에서 개미가 수행하는 굴착 지정으로 바꾼다. */
  type: "digNow";
  x: number;
  y: number;
};
export type Refusal = "unexplored" | "rock" | "root" | "water" | "edge" | "disconnected";
export type GameEvent =
  | { type: "dug"; x0: number; y0: number; x1: number; y1: number; found: boolean }
  | { type: "refused"; reason: Refusal };

export class Game {
  private readonly queue: Command[] = [];
  private events: GameEvent[] = [];
  private readonly fromStart: DistanceField;

  constructor(
    readonly world: World,
    readonly rng: Rng,
    public tick = 0,
  ) {
    this.fromStart = new DistanceField(world.grid, world.start.x, world.start.y);
  }
  static create(seed: number): Game {
    return new Game(generateWorld(seed), new Rng(seed ^ 0x5bd1e995));
  }

  send(command: Command): void {
    this.queue.push(command);
  }
  step(): void {
    this.tick++;
    for (const c of this.queue.splice(0)) this.dig(c.x, c.y);
  }
  /** 지난번 호출 뒤에 생긴 일. 렌더러와 UI가 읽어 간다. */
  takeEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** 손가락 굵기를 고려해 3x3을 판다. 둥지와 이어진 칸부터 번져 나간다. */
  private dig(x: number, y: number): void {
    const { grid } = this.world;
    let count = 0;
    let found = false;
    for (let pass = 0; pass < 3; pass++) {
      this.fromStart.refresh();
      for (let cy = y - 1; cy <= y + 1; cy++)
        for (let cx = x - 1; cx <= x + 1; cx++) {
          if (!grid.canCarve(cx, cy) || !grid.explored[grid.index(cx, cy)] || !this.touchesNest(cx, cy)) continue;
          grid.carve(cx, cy);
          count++;
          if (grid.resource[grid.index(cx, cy)]) found = true;
        }
    }
    if (count) {
      const r = WORLD.digRevealRadius;
      grid.reveal(x, y, r);
      this.events.push({ type: "dug", x0: x - r, y0: y - r, x1: x + r, y1: y + r, found });
    } else {
      const reason = this.whyNot(x, y);
      if (reason) this.events.push({ type: "refused", reason });
    }
  }

  private touchesNest(x: number, y: number): boolean {
    const { grid } = this.world;
    const { dist } = this.fromStart;
    const near = (nx: number, ny: number) => grid.inside(nx, ny) && dist[grid.index(nx, ny)] !== UNREACHABLE;
    return near(x - 1, y) || near(x + 1, y) || near(x, y - 1) || near(x, y + 1);
  }

  private whyNot(x: number, y: number): Refusal | undefined {
    const cell = this.world.grid.cell(x, y);
    if (!cell || cell.isDug) return undefined;
    if (!cell.isExplored) return "unexplored";
    if (cell.terrainType === Terrain.Sky || cell.terrainType === Terrain.Surface) return undefined;
    if (cell.terrainType === Terrain.Rock) return "rock";
    if (cell.terrainType === Terrain.Root) return "root";
    if (cell.terrainType === Terrain.Water) return "water";
    return this.world.grid.canCarve(x, y) ? "disconnected" : "edge";
  }
}
