import type { ChamberKind } from "../config/nest";
import { LIFE } from "../config/life";
import { UNREACHABLE } from "./path/distanceField";
import type { Navigator } from "./path/navigator";
import { type NestPlan, type PlannedChamber, reachable } from "./world/nest";
import type { World } from "./world/world";

export interface Room extends PlannedChamber {
  id: number;
  level: number;
  /** own은 군체가 스스로, player는 플레이어가 정한 방 */
  source: "own" | "player";
  state: "planned" | "digging" | "done";
  /** 넓히는 중에 더 팔 칸과, 다 팠을 때의 크기 */
  pending: { cells: number[]; w: number; h: number } | null;
  /** 같은 쓰임의 방 중에서 먼저 쓴다. 짓는 중이면 먼저 판다. */
  focus: boolean;
}
export interface RoomsData {
  entrance: number[];
  /** needs의 방이 모두 지어지면 뚫는 지름길 */
  links: { needs: number[]; cells: number[] }[];
  list: Room[];
  nextId: number;
}

/** 설계도를 방 목록으로 바꾼다. 앞의 built개는 이미 지었고 ordered개까지 짓기로 했다. */
export function roomsFromPlan(plan: NestPlan, built = 0, ordered = built): RoomsData {
  return {
    entrance: plan.entrance,
    links: plan.links.map((l) => ({ needs: plan.chambers.slice(0, l.after).map((_, k) => k + 1), cells: l.cells })),
    list: plan.chambers.map((c, k) => ({
      ...c,
      id: k + 1,
      level: 1,
      source: "own",
      state: k < built ? "done" : k < ordered ? "digging" : "planned",
      pending: null,
      focus: false,
    })),
    nextId: plan.chambers.length + 1,
  };
}

/** 둥지의 모양과 방의 쓰임. 굴이나 방이 바뀌었을 때만 다시 계산한다. */
export class Rooms {
  /** 방이 생기거나 쓰임이 바뀔 때마다 증가한다. */
  revision = 0;
  private opened = -1;
  private inside: number[] = [];
  private floors: number[] = [];
  private gate = -1;
  private readonly lists = new Map<string, number[]>();

  constructor(
    private readonly world: World,
    private readonly nav: Navigator,
    readonly home: number,
    readonly data: RoomsData,
  ) {}

  get all(): readonly Room[] {
    return this.data.list;
  }
  /** 쓸 수 있는 방 */
  get done(): Room[] {
    return this.data.list.filter((r) => r.state === "done");
  }
  get(id: number): Room | undefined {
    return this.data.list.find((r) => r.id === id);
  }
  /** 아직 시작하지 않은 계획은 빼고, 그 칸이 속한 방 */
  at(cell: number): Room | undefined {
    return this.data.list.find((r) => r.state !== "planned" && r.cells.includes(cell));
  }
  has(kind: ChamberKind): boolean {
    return this.data.list.some((r) => r.state === "done" && r.kind === kind);
  }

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

  /** 그 쓰임의 방바닥. 방이 아직 없으면 시작 방의 바닥 */
  floor(kind: ChamberKind): number[] {
    return this.list(`floor:${kind}`, () => {
      const { grid } = this.world;
      const w = grid.width;
      const rooms = this.done.filter((r) => r.kind === kind);
      const first = rooms.filter((r) => r.focus);
      const cells = (first.length ? first : rooms).flatMap((r) => r.cells);
      const floor = cells.filter((i) => grid.dug[i] && !grid.walkable(i % w, Math.floor(i / w) + 1) && this.reachable(i));
      return floor.length ? floor : this.floors.slice(0, 9);
    });
  }
  /** 쉬는 곳. 방 안을 쓰고 통로는 비워 둔다. */
  lounge(size: number): number[] {
    if (this.done.length === 0) return this.cells.slice(0, Math.max(24, size));
    return this.list("lounge", () => {
      const rooms = this.done.filter((r) => r.kind !== "storage" && r.kind !== "waste");
      // 휴게실은 더 자주 고른다.
      const cells = rooms.flatMap((r) => (r.kind === "rest" ? [...r.cells, ...r.cells] : r.cells));
      return [...this.cells.slice(0, 24), ...cells.filter((i) => this.reachable(i))];
    });
  }
  /** 새끼를 두어야 할 칸인지. 육아실이 없으면 어디든 괜찮다. */
  inNursery(cell: number): boolean {
    return !this.has("nursery") || this.done.some((r) => r.kind === "nursery" && r.cells.includes(cell));
  }

  get housing(): number {
    const { base, tunnel } = LIFE.housing;
    return Math.floor(base + this.cells.length * tunnel + this.done.reduce((n, r) => n + this.lodging(r), 0));
  }
  /** 방이 통로보다 더 재우는 수 */
  lodging(r: Room): number {
    const { tunnel, room, rest } = LIFE.housing;
    return r.cells.length * ((r.kind === "rest" ? rest : room) - tunnel);
  }
  get storage(): number {
    return Math.floor(LIFE.storage.base + this.area("storage") * LIFE.storage.perCell);
  }
  get broodRoom(): number {
    return Math.floor(LIFE.brood.base + this.area("nursery") * LIFE.brood.perCell);
  }

  /** 다 판 방과 넓히기를 마무리하고, 그 방들을 돌려준다. */
  finish(): Room[] {
    const out: Room[] = [];
    for (const r of this.data.list) {
      if (r.state === "digging" && this.dugOut([...r.path, ...r.cells])) {
        r.state = "done";
        out.push(r);
      } else if (r.pending && this.dugOut(r.pending.cells)) {
        r.cells = [...new Set([...r.cells, ...r.pending.cells])];
        r.w = r.pending.w;
        r.h = r.pending.h;
        r.level++;
        r.pending = null;
        out.push(r);
      }
    }
    if (out.length) this.touch();
    return out;
  }
  /** 짓는 중인 방의 진행률 */
  progress(r: Room): number {
    const { grid } = this.world;
    const cells = r.pending?.cells ?? [...new Set([...r.path, ...r.cells])];
    return cells.length ? cells.filter((i) => grid.dug[i]).length / cells.length : 1;
  }

  /** 군체가 스스로 짓는 다음 방을 시작한다. 이미 짓고 있거나 남은 계획이 없으면 false */
  startNext(): boolean {
    const own = this.data.list.filter((r) => r.source === "own");
    const next = own.find((r) => r.state === "planned");
    if (!next || own.some((r) => r.state === "digging")) return false;
    next.state = "digging";
    this.touch();
    return true;
  }
  /** 지금 파야 하는 칸 */
  todo(): { cells: number[]; player: boolean; focus: boolean }[] {
    const out: { cells: number[]; player: boolean; focus: boolean }[] = [];
    if (this.mouth < 0) out.push({ cells: this.data.entrance, player: false, focus: true });
    for (const r of this.data.list) {
      if (r.state === "digging") out.push({ cells: [...r.path, ...r.cells], player: r.source === "player", focus: r.focus });
      if (r.pending) out.push({ cells: r.pending.cells, player: true, focus: r.focus });
    }
    for (const l of this.data.links)
      if (l.needs.every((id) => this.get(id)?.state === "done")) out.push({ cells: l.cells, player: false, focus: false });
    return out;
  }

  /** 앞으로 여왕방이 들어설 자리를 건드리는지. 이 계획은 하나뿐이라 지우지 않는다. */
  coversQueenPlan(cells: readonly number[]): boolean {
    const queen = this.data.list.find((r) => r.kind === "queen" && r.state === "planned");
    if (!queen) return false;
    const near = this.around(cells);
    return queen.cells.some((i) => near.has(i));
  }
  private around(cells: readonly number[]): Set<number> {
    const w = this.world.grid.width;
    return new Set(cells.flatMap((i) => [i, i + 1, i - 1, i + w, i - w]));
  }

  add(room: Omit<Room, "id">): Room {
    const r = { ...room, id: this.data.nextId++ };
    this.clearPlans(r.cells);
    this.data.list.push(r);
    this.touch();
    return r;
  }
  expand(r: Room, pending: NonNullable<Room["pending"]>): void {
    this.clearPlans(pending.cells);
    r.pending = pending;
    this.touch();
  }
  remove(r: Room): void {
    this.data.list.splice(this.data.list.indexOf(r), 1);
    this.touch();
  }
  touch(): void {
    this.revision++;
    this.lists.clear();
  }

  /** 새로 정한 자리와 겹치는 앞으로의 계획을 지운다. 그 방으로 가던 통로는 다음 계획이 이어받는다. */
  private clearPlans(cells: number[]): void {
    const { grid } = this.world;
    const near = this.around(cells);
    let path: number[] = [];
    const keep: Room[] = [];
    for (const r of this.data.list) {
      if (r.state !== "planned") {
        keep.push(r);
        continue;
      }
      if (r.cells.some((i) => near.has(i))) {
        path.push(...r.path);
        this.data.links = this.data.links.filter((l) => !l.needs.includes(r.id));
        continue;
      }
      r.path = [...new Set([...path, ...r.path])];
      path = [];
      keep.push(r);
    }
    // 이어받은 뒤에도 끝내 닿을 수 없는 칸은 빼서 공사가 멈추지 않게 한다.
    const groups = [this.data.entrance, ...keep.filter((r) => r.state !== "done").flatMap((r) => [r.path, r.cells]), cells];
    const open = reachable(grid, this.home, groups);
    for (const r of keep) if (r.state === "planned") [r.path, r.cells] = [r.path.filter((i) => open[i]), r.cells.filter((i) => open[i])];
    this.data.list = keep.filter((r) => r.cells.length > 0);
  }

  private dugOut(cells: number[]): boolean {
    const { grid } = this.world;
    return !cells.some((i) => grid.canCarve(i % grid.width, Math.floor(i / grid.width)));
  }
  private area(kind: ChamberKind): number {
    return this.data.list.reduce((n, r) => n + (r.state === "done" && r.kind === kind ? r.cells.length : 0), 0);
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
