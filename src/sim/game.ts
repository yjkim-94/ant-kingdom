import type { BuildKind } from "../config/build";
import type { PolicyId } from "../config/policy";
import { Colony, type ColonyData, type ColonyEvent, type ColonyOptions, type Obstacle } from "./colony";
import { Rng } from "./core/rng";
import { generateWorld } from "./world/generate";
import { Terrain } from "./world/grid";
import type { World } from "./world/world";

/** 화면은 상태를 직접 바꾸지 않고 명령만 보낸다. */
export type Command =
  /** 누른 곳 둘레 3x3을 파기로 표시하거나 지운다. 실제로 파는 것은 개미다. */
  | { type: "mark"; x: number; y: number; on: boolean }
  | { type: "build"; kind: BuildKind; x: number; y: number }
  | { type: "expand"; room: number }
  | { type: "assign"; room: number; kind: BuildKind }
  | { type: "focus"; room: number; on: boolean }
  | { type: "cancel"; room: number }
  | { type: "policy"; policy: PolicyId }
  | { type: "name"; ant: number; name: string }
  | { type: "watch"; ant: number; on: boolean };
export type Refusal = "unexplored" | "rock" | "root" | "water" | "edge";
export type GameEvent = ColonyEvent | { type: "refused"; reason: Refusal | Obstacle };

export class Game {
  readonly colony: Colony;
  private readonly queue: Command[] = [];
  private refusals: GameEvent[] = [];

  /** colony가 없으면 새 군체를 만든다. */
  constructor(
    readonly world: World,
    readonly rng: Rng,
    public tick = 0,
    colony?: ColonyData,
    options?: Partial<ColonyOptions> & { workers?: number },
  ) {
    this.colony = new Colony(world, rng, colony, options);
    if (!colony && options?.workers) this.colony.spawn(options.workers);
  }
  static create(seed: number, species?: string): Game {
    const world = generateWorld(seed);
    if (species) world.species = species;
    return new Game(world, new Rng(seed ^ 0x5bd1e995));
  }

  send(command: Command): void {
    this.queue.push(command);
  }
  step(): void {
    this.tick++;
    this.obey();
    this.colony.step(this.tick);
  }
  /** 쌓인 명령을 적용한다. 일시정지 중에도 표시는 바로 보여야 하므로 따로 부를 수 있다. */
  obey(): void {
    for (const c of this.queue.splice(0)) this.apply(c);
  }
  /** 지난번 호출 뒤에 생긴 일. 렌더러와 UI가 읽어 간다. */
  takeEvents(): GameEvent[] {
    const out = [...this.refusals, ...this.colony.takeEvents()];
    this.refusals = [];
    return out;
  }

  private apply(c: Command): void {
    const { colony } = this;
    let problem: Obstacle | undefined;
    switch (c.type) {
      case "mark":
        return this.mark(c.x, c.y, c.on);
      case "build":
        problem = colony.build(c.kind, c.x, c.y);
        break;
      case "expand":
        problem = colony.expand(c.room);
        break;
      case "assign":
        return colony.assignRoom(c.room, c.kind);
      case "focus":
        return colony.focusRoom(c.room, c.on);
      case "cancel":
        return colony.cancelRoom(c.room);
      case "name":
        return colony.rename(c.ant, c.name);
      case "watch":
        if (!colony.watch(c.ant, c.on) && c.on) problem = "watch";
        break;
      case "policy":
        colony.policy = c.policy;
        colony.revision++;
        return;
    }
    if (problem) this.refusals.push({ type: "refused", reason: problem });
  }

  private mark(x: number, y: number, on: boolean): void {
    let changed = 0;
    for (let cy = y - 1; cy <= y + 1; cy++) for (let cx = x - 1; cx <= x + 1; cx++) changed += this.colony.mark(cx, cy, on);
    if (changed || !on) return;
    const reason = this.whyNot(x, y);
    if (reason) this.refusals.push({ type: "refused", reason });
  }

  private whyNot(x: number, y: number): Refusal | undefined {
    const { grid } = this.world;
    const cell = grid.cell(x, y);
    if (!cell || cell.isDug || this.colony.marks[grid.index(x, y)]) return undefined;
    if (!cell.isExplored) return "unexplored";
    if (cell.terrainType === Terrain.Rock) return "rock";
    if (cell.terrainType === Terrain.Root) return "root";
    if (cell.terrainType === Terrain.Water) return "water";
    return y >= grid.surfaceY && !grid.canCarve(x, y) ? "edge" : undefined;
  }
}
