import type { ChamberKind } from "../config/nest";
import { LIFE } from "../config/life";
import { UNREACHABLE } from "./path/distanceField";
import type { Navigator } from "./path/navigator";
import type { NestPlan, PlannedChamber } from "./world/nest";
import type { World } from "./world/world";

/** 둥지의 모양과 방의 쓰임. 굴이 바뀌었을 때만 다시 계산한다. */
export class Rooms {
  private opened = -1;
  private inside: number[] = [];
  private floors: number[] = [];
  private gate = -1;
  private readonly lists = new Map<string, number[]>();

  constructor(
    private readonly world: World,
    private readonly nav: Navigator,
    readonly home: number,
    readonly plan: NestPlan,
    /** 다 지은 방의 수 */
    public built: number,
    /** 짓기로 한 방의 수 */
    public ordered: number,
  ) {}

  /** 지표로 나가는 가장 가까운 칸. 막혀 있으면 -1 */
  get mouth(): number {
    this.refresh();
    return this.gate;
  }
  /** 둥지 안의 칸(시작 방에서 가까운 순) */
  get cells(): number[] {
    this.refresh();
    return this.inside;
  }
  get chambers(): PlannedChamber[] {
    return this.plan.chambers.slice(0, this.built);
  }
  has(kind: ChamberKind): boolean {
    return this.chambers.some((c) => c.kind === kind);
  }

  /** 그 쓰임의 방바닥. 방이 아직 없으면 시작 방의 바닥 */
  floor(kind: ChamberKind): number[] {
    return this.list(`floor:${kind}`, () => {
      const { grid } = this.world;
      const w = grid.width;
      const cells = this.chambers.filter((c) => c.kind === kind).flatMap((c) => c.cells);
      const floor = cells.filter((i) => grid.dug[i] && !grid.walkable(i % w, Math.floor(i / w) + 1) && this.reachable(i));
      return floor.length ? floor : this.floors.slice(0, 9);
    });
  }
  /** 쉬는 곳. 방 안을 쓰고 통로는 비워 둔다. */
  lounge(size: number): number[] {
    const rooms = this.list("lounge", () => {
      const cells = this.chambers.filter((c) => c.kind !== "storage" && c.kind !== "waste").flatMap((c) => c.cells);
      return [...this.inside.slice(0, 24), ...cells.filter((i) => this.reachable(i))];
    });
    return this.built ? rooms : this.inside.slice(0, Math.max(24, size));
  }
  /** 새끼를 두어야 할 칸인지. 육아실이 없으면 어디든 괜찮다. */
  inNursery(cell: number): boolean {
    return !this.has("nursery") || this.chambers.some((c) => c.kind === "nursery" && c.cells.includes(cell));
  }

  get housing(): number {
    return Math.floor(LIFE.housing.base + this.cells.length * LIFE.housing.perCell);
  }
  get storage(): number {
    return Math.floor(LIFE.storage.base + this.area("storage") * LIFE.storage.perCell);
  }
  get broodRoom(): number {
    return Math.floor(LIFE.brood.base + this.area("nursery") * LIFE.brood.perCell);
  }

  /** 다 판 방을 완성으로 바꾸고, 새로 완성된 방을 돌려준다. */
  finish(): PlannedChamber[] {
    const { grid } = this.world;
    const done: PlannedChamber[] = [];
    while (this.built < this.ordered) {
      const c = this.plan.chambers[this.built]!;
      if ([...c.path, ...c.cells].some((i) => grid.canCarve(i % grid.width, Math.floor(i / grid.width)))) break;
      this.built++;
      this.lists.clear();
      done.push(c);
    }
    return done;
  }
  /** 군체가 스스로 파려는 칸 */
  todo(): number[] {
    const out = this.gate < 0 ? [...this.plan.entrance] : [];
    if (this.ordered > this.built) {
      const c = this.plan.chambers[this.built]!;
      out.push(...c.path, ...c.cells);
    }
    for (const l of this.plan.links) if (l.after <= this.built) out.push(...l.cells);
    return out;
  }

  private area(kind: ChamberKind): number {
    return this.chambers.reduce((n, c) => n + (c.kind === kind ? c.cells.length : 0), 0);
  }
  private reachable(cell: number): boolean {
    return this.nav.to(this.home).dist[cell] !== UNREACHABLE;
  }
  private list(key: string, make: () => number[]): number[] {
    this.refresh();
    let v = this.lists.get(key);
    if (!v) this.lists.set(key, (v = make()));
    return v;
  }
  private refresh(): void {
    const { grid } = this.world;
    if (this.opened === grid.opened.length) return;
    this.opened = grid.opened.length;
    this.lists.clear();
    const { dist } = this.nav.to(this.home);
    const w = grid.width;
    this.inside = [];
    for (let i = grid.surfaceY * w; i < dist.length; i++) if (dist[i] !== UNREACHABLE) this.inside.push(i);
    this.inside.sort((a, b) => dist[a]! - dist[b]! || a - b);
    this.floors = this.inside.filter((i) => !grid.walkable(i % w, Math.floor(i / w) + 1));
    this.gate = -1;
    for (let x = 0; x < w; x++) {
      const i = grid.index(x, grid.surfaceY - 1);
      if (dist[i] !== UNREACHABLE && (this.gate < 0 || dist[i]! < dist[this.gate]!)) this.gate = i;
    }
  }
}
