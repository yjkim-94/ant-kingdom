import { COLONY } from "../config/colony";
import { WORLD } from "../config/world";
import { Ants, type AntsSave, type AntState, Job, Load, type LoadKind } from "./ants/ants";
import { Mover } from "./ants/mover";
import type { Rng } from "./core/rng";
import { UNREACHABLE } from "./path/distanceField";
import { Navigator } from "./path/navigator";
import { type Task, TaskManager, type TaskType, type Wanted } from "./tasks/taskManager";
import { createFood, type FoodSource } from "./world/food";
import { planEntrance } from "./world/nest";
import type { World } from "./world/world";

/** 바닥에 놓인 짐. 나르던 개미가 일을 그만두면 생기고, 다른 개미가 이어 나른다. */
export interface Pile {
  cell: number;
  kind: LoadKind;
  amount: number;
}
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export type ColonyEvent = ({ type: "dug"; found: boolean } & Rect) | ({ type: "revealed" } & Rect);

export interface ColonyData {
  ants: AntsSave;
  tasks: Task[];
  nextTaskId: number;
  /** 플레이어나 군체가 파기로 한 칸 */
  marks: Uint8Array;
  /** 처음 뚫을 입구 */
  entrance: number[];
  piles: Pile[];
  foods: FoodSource[];
  stock: { food: number; special: number };
  /** 지표의 가로 칸마다 쌓인 흙 */
  mound: Uint16Array;
  trail: Float32Array;
  stats: { dug: number; gathered: number; special: number; retreats: number };
}
export interface ColonyOptions {
  activeShare: number;
  foodCapacity: number;
  maxAnts: number;
}
const DEFAULTS: ColonyOptions = { activeShare: COLONY.activeShare, foodCapacity: COLONY.foodCapacity, maxAnts: 2000 };

/** 개미 한 마리의 상세 정보 */
export interface AntInfo {
  id: number;
  state: AntState;
  load: LoadKind;
  goal: "rest" | "dig" | "store" | "dump" | "pile" | "explore" | FoodSource["kind"];
  goalX: number;
  goalY: number;
  progress: number;
  trips: number;
  speed: number;
  /** 일에 나서는 순서(0~1). 낮을수록 부지런하다. */
  threshold: number;
}

export class Colony {
  readonly ants: Ants;
  readonly tasks: TaskManager;
  readonly marks: Uint8Array;
  readonly mound: Uint16Array;
  readonly trail: Float32Array;
  readonly foods: FoodSource[];
  readonly stock: ColonyData["stock"];
  readonly stats: ColonyData["stats"];
  readonly options: ColonyOptions;
  piles: Pile[];
  /** 표시·짐·먹이·흙더미가 바뀔 때마다 증가한다. 화면이 다시 그릴 때를 안다. */
  revision = 0;
  private entrance: number[];
  private events: ColonyEvent[] = [];
  private readonly nav: Navigator;
  private readonly mover: Mover;
  private readonly home: number;
  private nest = { opened: -1, spots: [] as number[], inside: [] as number[], mouth: -1 };

  constructor(
    readonly world: World,
    private readonly rng: Rng,
    data?: ColonyData,
    options: Partial<ColonyOptions> = {},
  ) {
    const { grid, start, seed } = world;
    this.options = { ...DEFAULTS, ...options };
    this.nav = new Navigator(grid);
    this.home = grid.index(start.x, start.y);
    const size = grid.dug.length;
    this.ants = data ? Ants.load(data.ants, this.options.maxAnts) : new Ants(this.options.maxAnts);
    this.tasks = new TaskManager(data?.tasks, data?.nextTaskId);
    this.marks = Uint8Array.from(data?.marks ?? new Uint8Array(size));
    this.trail = Float32Array.from(data?.trail ?? new Float32Array(size));
    this.mound = Uint16Array.from(data?.mound ?? new Uint16Array(grid.width));
    this.entrance = [...(data?.entrance ?? [])];
    this.piles = structuredClone(data?.piles ?? []);
    this.foods = data ? structuredClone(data.foods) : createFood(seed, grid.width, grid.surfaceY, start.x);
    this.stock = { ...(data?.stock ?? { food: 0, special: 0 }) };
    this.stats = { ...(data?.stats ?? { dug: 0, gathered: 0, special: 0, retreats: 0 }) };
    this.mover = new Mover(grid, this.ants);
  }

  save(): ColonyData {
    const { ants, tasks, marks, entrance, piles, foods, stock, mound, trail, stats } = this;
    return { ants: ants.save(), tasks: tasks.all, nextTaskId: tasks.nextId, marks, entrance, piles, foods, stock, mound, trail, stats };
  }

  spawn(count: number): void {
    const { spots } = this.layout();
    const w = this.world.grid.width;
    for (let k = 0; k < count; k++) {
      const cell = spots[this.rng.int(spots.length)]!;
      this.ants.add((cell % w) + this.rng.range(0.2, 0.8), Math.floor(cell / w) + 0.5, this.rng);
    }
  }

  get soil(): number {
    return this.mound.reduce((a, b) => a + b, 0);
  }
  /** 지표로 나가는 길이 열렸는지 */
  get opened(): boolean {
    return this.layout().mouth >= 0;
  }
  takeEvents(): ColonyEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** 파낼 칸을 표시하거나 지운다. 바뀐 칸 수를 돌려준다. */
  mark(x: number, y: number, on: boolean): number {
    const { grid } = this.world;
    if (!grid.inside(x, y)) return 0;
    const i = grid.index(x, y);
    const ok = on
      ? !this.marks[i] && grid.canCarve(x, y) && grid.explored[i] === 1
      : this.marks[i] === 1 && (this.opened || !this.entrance.includes(i));
    if (!ok) return 0;
    this.marks[i] = on ? 1 : 0;
    this.revision++;
    return 1;
  }

  step(tick: number): void {
    if (tick % COLONY.planEvery === 0) this.plan(tick);
    if (tick % 20 === 0) this.fade();
    if (tick % COLONY.food.regrowTicks === 0)
      for (const f of this.foods)
        if (f.amount < f.max) {
          f.amount++;
          this.revision++;
        }
    this.mover.begin();
    for (let i = 0; i < this.ants.count; i++) {
      this.act(i, tick);
      this.look(i, tick);
    }
  }

  inspect(id: number): AntInfo | undefined {
    const { ants } = this;
    const i = ants.indexOf(id);
    if (i < 0) return undefined;
    const w = this.world.grid.width;
    const task = this.tasks.get(ants.task[i]!);
    const job = ants.job[i];
    const goal: AntInfo["goal"] =
      job === Job.Dig
        ? "dig"
        : job === Job.Haul
          ? "pile"
          : job === Job.Explore
            ? "explore"
            : job === Job.Forage
              ? (this.foods.find((f) => f.id === task?.target)?.kind ?? "rest")
              : job === Job.Deliver
                ? ants.load[i] === Load.Soil && this.opened
                  ? "dump"
                  : "store"
                : "rest";
    const cell = goal === "dig" && task ? task.target : ants.goal[i]!;
    return {
      id,
      state: ants.stateOf(i),
      load: ants.load[i] as LoadKind,
      goal,
      goalX: cell < 0 ? Math.floor(ants.x[i]!) : cell % w,
      goalY: cell < 0 ? Math.floor(ants.y[i]!) : Math.floor(cell / w),
      progress: job === Job.Dig ? (task?.progress ?? 0) : 0,
      trips: ants.trips[i]!,
      speed: ants.speed[i]!,
      threshold: ants.threshold[i]!,
    };
  }

  // ---- 계획: 필요한 일을 늘어놓고, 알맞은 개미에게 맡긴다 ----

  private plan(tick: number): void {
    for (const id of this.tasks.sync(this.wanted())) this.rest(this.ants.indexOf(id));

    const { ants } = this;
    const { grid } = this.world;
    let active = 0;
    const idle: number[] = [];
    const digging: number[] = [];
    for (let i = 0; i < ants.count; i++) {
      if (ants.job[i] === Job.Rest) idle.push(i);
      else active++;
      if (ants.job[i] === Job.Dig) digging.push(this.tasks.get(ants.task[i]!)!.target);
    }
    const limit = Math.ceil(ants.count * this.options.activeShare);
    const crowded = (cell: number) => {
      const x = cell % grid.width;
      const y = Math.floor(cell / grid.width);
      const r = COLONY.dig.crewRadius;
      return digging.filter((c) => Math.hypot((c % grid.width) - x, Math.floor(c / grid.width) - y) <= r).length >= COLONY.dig.crew;
    };
    for (let round = 0; round < COLONY.forage.perSource && active < limit; round++) {
      let any = false;
      for (const t of this.tasks.open(tick)) {
        if (active >= limit || idle.length === 0) break;
        if (t.type === "dig" && crowded(t.target)) continue;
        // 가까운 개미 중에서 부지런한 개미가 먼저 나선다.
        const tx = (t.stand % grid.width) + 0.5;
        const ty = Math.floor(t.stand / grid.width) + 0.5;
        let best = 0;
        let cost = Number.POSITIVE_INFINITY;
        idle.forEach((i, k) => {
          const c = Math.hypot(ants.x[i]! - tx, ants.y[i]! - ty) + ants.threshold[i]! * 25;
          if (c < cost) {
            cost = c;
            best = k;
          }
        });
        const i = idle.splice(best, 1)[0]!;
        this.tasks.assign(t, ants.id[i]!);
        ants.task[i] = t.id;
        ants.job[i] = JOBS[t.type];
        ants.goal[i] = t.stand;
        ants.working[i] = 0;
        ants.timer[i] = 0;
        if (t.type === "dig") digging.push(t.target);
        active++;
        any = true;
      }
      if (!any) break;
    }
  }

  private wanted(): Wanted[] {
    const { grid } = this.world;
    const w = grid.width;
    const { priority } = COLONY;
    const home = this.nav.to(this.home);
    const { mouth } = this.layout();
    const out: Wanted[] = [];

    if (mouth < 0) {
      if (this.entrance.length === 0) this.entrance = planEntrance(this.world);
      for (const i of this.entrance) this.mark(i % w, Math.floor(i / w), true);
    }
    const first = new Set(mouth < 0 ? this.entrance : []);
    this.marks.forEach((on, i) => {
      if (!on) return;
      const x = i % w;
      const y = Math.floor(i / w);
      let stand = -1;
      let near = UNREACHABLE;
      for (const [nx, ny] of [[x, y - 1], [x - 1, y], [x + 1, y], [x, y + 1]] as const) {
        const d = home.at(nx, ny);
        if (d < near) {
          near = d;
          stand = grid.index(nx, ny);
        }
      }
      if (stand >= 0) out.push({ type: "dig", target: i, stand, priority: first.has(i) ? priority.entrance : priority.dig, maxAssignees: 1 });
    });

    for (const p of this.piles) {
      if (home.dist[p.cell] === UNREACHABLE || (p.kind === Load.Soil && mouth < 0)) continue;
      if (p.kind === Load.Food && this.stock.food >= this.options.foodCapacity) continue;
      out.push({ type: "haul", target: p.cell, stand: p.cell, priority: priority.haul, maxAssignees: 1 });
    }
    if (mouth < 0) return out;

    // 저장실에 자리가 있는 만큼만 채집을 보낸다. 오는 중인 먹이도 자리를 차지한다.
    let coming = this.piles.reduce((n, p) => n + (p.kind === Load.Food ? p.amount : 0), 0);
    for (let i = 0; i < this.ants.count; i++) if (this.ants.job[i] === Job.Forage || this.ants.load[i] === Load.Food) coming++;
    let room = this.options.foodCapacity - this.stock.food - coming;
    const low = this.stock.food < this.options.foodCapacity * COLONY.lowFood;
    const sources = this.foods
      .map((f) => ({ f, cell: grid.index(f.x, f.y) }))
      .filter(({ cell }) => grid.explored[cell] && home.dist[cell] !== UNREACHABLE)
      .sort((a, b) => this.trail[b.cell]! - this.trail[a.cell]! || a.f.id - b.f.id);
    for (const { f, cell } of sources) {
      const now = this.assignedTo("forage", f.id);
      const more = Math.max(0, Math.min(COLONY.forage.perSource, Math.floor(f.amount)) - now);
      const extra = Math.max(0, Math.min(room, more));
      room -= extra;
      // 페로몬이 진한 먹이터일수록 개미가 더 모인다.
      const pull = 0.7 + 0.3 * f.quality + Math.min(1, this.trail[cell]! / COLONY.trail.max);
      out.push({ type: "forage", target: f.id, stand: cell, priority: (low ? priority.forageLow : priority.forage) * pull, maxAssignees: now + extra });
    }

    const y = grid.surfaceY - 1;
    for (let x = 1; x < w - 1; x++) {
      const i = grid.index(x, y);
      if (grid.explored[i] && home.dist[i] !== UNREACHABLE && !(grid.explored[i - 1] && grid.explored[i + 1]))
        out.push({ type: "explore", target: i, stand: i, priority: priority.explore, maxAssignees: 1 });
    }
    return out;
  }

  private assignedTo(type: TaskType, target: number): number {
    return this.tasks.find(type, target)?.assigned.length ?? 0;
  }

  // ---- 행동: 개미 한 마리의 상태 머신 ----

  private act(i: number, tick: number): void {
    const { ants } = this;
    if (ants.job[i] === Job.Rest && ants.goal[i]! < 0) ants.goal[i] = this.restSpot();
    if (!ants.working[i]) {
      const field = this.nav.to(ants.goal[i]!);
      const cell = this.cellOf(i);
      if (field.dist[cell] === UNREACHABLE) return this.fail(i, tick);
      if (field.dist[cell]! > this.reach(i)) {
        if (ants.job[i] === Job.Dig && this.retreats(i, field.dist[cell]!, tick)) return;
        this.mover.step(i, field);
        if (ants.job[i] === Job.Deliver && ants.load[i] === Load.Food) this.scent(i);
        return;
      }
      ants.working[i] = 1;
      this.arrive(i);
    }
    switch (ants.job[i]) {
      case Job.Rest:
        // 배정은 plan이 한다. 오래 쉬면 가끔 자리를 옮긴다.
        if (ants.timer[i]!-- === 0) {
          ants.goal[i] = -1;
          ants.working[i] = 0;
        } else this.mover.settle(i);
        return;
      case Job.Dig:
        return this.dig(i);
      case Job.Forage:
        if (ants.timer[i]!-- > 0) return;
        return this.gather(i, tick);
      case Job.Haul:
        if (ants.timer[i]!-- > 0) return;
        return this.pickUp(i, tick);
      case Job.Explore:
        this.tasks.complete(ants.task[i]!);
        return this.rest(i);
      case Job.Deliver:
        return this.deliver(i);
    }
  }

  private arrive(i: number): void {
    const { ants, rng } = this;
    const { grid } = this.world;
    ants.timer[i] =
      ants.job[i] === Job.Rest ? rng.int(400) + 100 : ants.job[i] === Job.Forage ? COLONY.forage.ticks : ants.job[i] === Job.Haul ? COLONY.haul.ticks : 0;
    if (ants.job[i] === Job.Dig) {
      const target = this.tasks.get(ants.task[i]!)!.target;
      const y = Math.floor(target / grid.width) + 0.5;
      ants.heading[i] = Math.atan2(y - ants.y[i]!, (target % grid.width) + 0.5 - ants.x[i]!);
    } else ants.heading[i] = Math.cos(ants.heading[i]!) < 0 ? Math.PI : 0;
  }

  private dig(i: number): void {
    const { ants } = this;
    const { grid } = this.world;
    const task = this.tasks.get(ants.task[i]!)!;
    const x = task.target % grid.width;
    const y = Math.floor(task.target / grid.width);
    task.progress += 1 / (COLONY.dig.ticks * (0.4 + (0.6 * grid.hardness[task.target]!) / 128));
    if (task.progress < 1) return;
    this.tasks.complete(task.id);
    this.marks[task.target] = 0;
    this.revision++;
    if (!grid.carve(x, y)) return this.rest(i);
    const found = grid.resource[task.target]! > 0;
    this.stats.dug++;
    if (found) this.stats.special++;
    const r = WORLD.digRevealRadius;
    grid.reveal(x, y, r);
    this.events.push({ type: "dug", found, x0: x - r, y0: y - r, x1: x + r, y1: y + r });
    this.carry(i, found ? Load.Special : Load.Soil);
  }

  /** 붐비는 굴착지에는 밀고 들어가지 않고 되돌아가 다른 일을 기다린다. */
  private retreats(i: number, distance: number, tick: number): boolean {
    const { ants } = this;
    if (distance > 30 || (tick + ants.id[i]!) % 10 !== 0) return false;
    if (this.mover.crowd(i, 1.2) < COLONY.dig.crowd || this.rng.next() >= COLONY.dig.retreat) return false;
    this.stats.retreats++;
    this.tasks.release(ants.task[i]!, ants.id[i]!, tick + 20);
    this.rest(i);
    return true;
  }

  private gather(i: number, tick: number): void {
    const { ants } = this;
    const task = this.tasks.get(ants.task[i]!)!;
    const food = this.foods.find((f) => f.id === task.target);
    if (!food || food.amount < 1) return this.fail(i, tick);
    food.amount--;
    this.stats.gathered++;
    this.revision++;
    this.tasks.release(task.id, ants.id[i]!);
    ants.from[i] = food.id;
    this.carry(i, Load.Food);
  }

  private pickUp(i: number, tick: number): void {
    const { ants } = this;
    const pile = this.piles.find((p) => p.cell === ants.goal[i]);
    if (!pile) return this.fail(i, tick);
    const { kind } = pile;
    pile.amount--;
    this.revision++;
    this.tasks.release(ants.task[i]!, ants.id[i]!);
    if (pile.amount === 0) this.piles.splice(this.piles.indexOf(pile), 1);
    ants.from[i] = 0;
    this.carry(i, kind);
  }

  private carry(i: number, kind: LoadKind): void {
    const { ants, rng } = this;
    const { grid } = this.world;
    ants.load[i] = kind;
    ants.job[i] = Job.Deliver;
    ants.task[i] = 0;
    ants.working[i] = 0;
    const { mouth } = this.layout();
    if (kind === Load.Soil && mouth >= 0) {
      const x = (mouth % grid.width) + (rng.next() < 0.5 ? -1 : 1) * (3 + rng.int(5));
      ants.goal[i] = grid.index(Math.min(grid.width - 2, Math.max(1, x)), grid.surfaceY - 1);
    } else ants.goal[i] = this.spot(10);
  }

  private deliver(i: number): void {
    const { ants } = this;
    const { grid } = this.world;
    const kind = ants.load[i] as LoadKind;
    const cell = this.cellOf(i);
    const outside = Math.floor(cell / grid.width) < grid.surfaceY;
    if (kind === Load.Soil && outside) this.mound[cell % grid.width]!++;
    else if (kind === Load.Food && this.stock.food < this.options.foodCapacity) this.stock.food++;
    else if (kind === Load.Special) this.stock.special++;
    else return this.drop(i);
    ants.load[i] = Load.None;
    ants.trips[i]!++;
    this.revision++;
    this.rest(i);
  }

  /** 짐을 그 자리에 내려놓는다. 사라지지 않고 다른 개미가 이어 나른다. */
  private drop(i: number): void {
    const { ants } = this;
    const kind = ants.load[i] as LoadKind;
    let cell = this.cellOf(i);
    // 한 칸에는 한 종류만 둔다. 다른 짐이 있으면 가까운 빈 바닥을 쓴다.
    const taken = (c: number) => this.piles.some((p) => p.cell === c && p.kind !== kind);
    if (taken(cell)) cell = this.layout().spots.find((c) => !taken(c)) ?? cell;
    const pile = this.piles.find((p) => p.cell === cell && p.kind === kind);
    if (pile) pile.amount++;
    else this.piles.push({ cell, kind, amount: 1 });
    ants.load[i] = Load.None;
    this.revision++;
    this.rest(i);
  }

  /** 목표를 잃었다. 짐은 내려놓고, 작업은 잠시 뒤 다시 배정되게 한다. */
  private fail(i: number, tick: number): void {
    const { ants } = this;
    if (ants.task[i]) this.tasks.release(ants.task[i]!, ants.id[i]!, tick + COLONY.retryAfter);
    if (ants.load[i]) this.drop(i);
    else this.rest(i);
  }

  private rest(i: number): void {
    const { ants } = this;
    ants.job[i] = Job.Rest;
    ants.task[i] = 0;
    ants.goal[i] = -1;
    ants.working[i] = 0;
  }

  /** 도착으로 볼 거리. 한 점에 몰리지 않도록 개미마다 조금 다르게 멈춘다. */
  private reach(i: number): number {
    const job = this.ants.job[i];
    if (job === Job.Rest) return ((this.ants.id[i]! * 7) % 24);
    const spread = job === Job.Forage || (job === Job.Deliver && this.ants.load[i] !== Load.Soil);
    return spread ? (this.ants.id[i]! % 3) * 5 : 0;
  }

  /** 밖에 나간 개미는 주변을 밝힌다. */
  private look(i: number, tick: number): void {
    const { grid } = this.world;
    const { ants } = this;
    const y = Math.floor(ants.y[i]!);
    if (y >= grid.surfaceY || (tick + ants.id[i]!) % 8 !== 0) return;
    const x = Math.floor(ants.x[i]!);
    const r = COLONY.sight;
    if (grid.reveal(x, y, r)) this.events.push({ type: "revealed", x0: x - r, y0: y - r, x1: x + r, y1: y + r });
  }

  /** 좋은 먹이를 나를수록 진한 길을 남긴다. */
  private scent(i: number): void {
    const food = this.foods.find((f) => f.id === this.ants.from[i]);
    if (!food) return;
    const { deposit, max } = COLONY.trail;
    const cell = this.cellOf(i);
    this.trail[cell] = Math.min(max, this.trail[cell]! + deposit * food.quality * this.ants.speed[i]!);
  }
  private fade(): void {
    const keep = 0.5 ** (20 / COLONY.trail.halfLifeTicks);
    for (let i = 0; i < this.trail.length; i++) this.trail[i] = this.trail[i]! < 0.01 ? 0 : this.trail[i]! * keep;
  }

  // ---- 둥지의 모양에서 얻는 값 ----

  private cellOf(i: number): number {
    return this.world.grid.index(Math.floor(this.ants.x[i]!), Math.floor(this.ants.y[i]!));
  }
  /** 길 정보를 함께 쓰도록 쉬는 곳을 몇 군데로 모은다. 실제로 멈추는 자리는 reach가 흩어 놓는다. */
  private restSpot(): number {
    const { inside } = this.layout();
    const range = Math.min(inside.length, Math.max(24, Math.ceil(this.ants.count * 1.5)));
    const hubs = Math.min(range, COLONY.restHubs);
    return inside[Math.floor((this.rng.int(hubs) * range) / hubs)]!;
  }
  private spot(among: number): number {
    const { spots } = this.layout();
    return spots[this.rng.int(Math.min(among, spots.length))]!;
  }
  /** 둥지 안의 칸과 그중 바닥(가까운 순), 굴 입구. 굴이 바뀌었을 때만 다시 구한다. */
  private layout(): { spots: number[]; inside: number[]; mouth: number } {
    const { grid } = this.world;
    if (this.nest.opened === grid.opened.length) return this.nest;
    const home = this.nav.to(this.home);
    const w = grid.width;
    const inside: number[] = [];
    for (let y = grid.surfaceY; y < grid.height - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = grid.index(x, y);
        if (home.dist[i] !== UNREACHABLE) inside.push(i);
      }
    inside.sort((a, b) => home.dist[a]! - home.dist[b]! || a - b);
    const spots = inside.filter((i) => !grid.walkable(i % w, Math.floor(i / w) + 1));
    let mouth = -1;
    for (let x = 0; x < w; x++) {
      const i = grid.index(x, grid.surfaceY - 1);
      if (home.dist[i] !== UNREACHABLE && (mouth < 0 || home.dist[i]! < home.dist[mouth]!)) mouth = i;
    }
    this.nest = { opened: grid.opened.length, spots, inside, mouth };
    return this.nest;
  }
}

const JOBS: Record<TaskType, number> = { dig: Job.Dig, forage: Job.Forage, haul: Job.Haul, explore: Job.Explore };
