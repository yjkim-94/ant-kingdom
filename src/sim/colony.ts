import { COLONY } from "../config/colony";
import { LIFE } from "../config/life";
import { BUILD, type BuildKind } from "../config/build";
import { type ChamberKind, GROWTH } from "../config/nest";
import { type Goal, JOURNAL, NAMES, WATCH } from "../config/goals";
import { POLICIES, type PolicyId } from "../config/policy";
import { SEASON } from "../config/season";
import { WORLD } from "../config/world";
import { Ants, type AntsSave, type AntState, Job, Load, type LoadKind } from "./ants/ants";
import { Mover } from "./ants/mover";
import { type Brood, growBrood, isHungry } from "./brood";
import type { Rng } from "./core/rng";
import { UNREACHABLE } from "./path/distanceField";
import { Navigator } from "./path/navigator";
import { type Room, Rooms, type RoomsData, roomsFromPlan } from "./rooms";
import { type Entry, type GoalsState, goalsAt } from "./story";
import { type Task, TaskManager, type TaskType, type Wanted } from "./tasks/taskManager";
import { createFood, type FoodSource } from "./world/food";
import { designRoom, type NestPlan, planNest } from "./world/nest";
import type { World } from "./world/world";

/** 바닥에 놓인 짐. 나르던 개미가 일을 그만두면 생기고, 다른 개미가 이어 나른다. */
export interface Pile {
  cell: number;
  kind: LoadKind;
  amount: number;
}
export interface Queen {
  x: number;
  y: number;
  heading: number;
  health: number;
  hunger: number;
  /** 몸에 비축한 양분 */
  reserve: number;
  /** 다음 알까지 남은 틱 */
  nextEgg: number;
  laid: number;
}
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export type ColonyEvent =
  | ({ type: "dug"; found: boolean } & Rect)
  | ({ type: "revealed" } & Rect)
  | { type: "hatched"; first: boolean }
  | { type: "died"; starved: boolean; name?: string; trips: number }
  | { type: "goal"; goal: Goal }
  | { type: "hungry" }
  | { type: "season"; phase: "warn" | "winter" | "thaw"; nth: number }
  | { type: "built"; kind: ChamberKind; level: number };

/** 방을 짓거나 넓힐 수 없는 이유 */
export type Obstacle = "closed" | "unexplored" | "blocked" | "overlap" | "soil" | "special" | "busy" | "max" | "watch" | "queen";
export interface Blueprint {
  cells: number[];
  path: number[];
  cost: { soil: number; special: number };
  problem?: Obstacle;
}

/** 칸 표시. Own은 군체가, Build는 플레이어가 지으려는 방이라 지우개로 지울 수 없다. */
export const Mark = { None: 0, Player: 1, Own: 2, Build: 3 } as const;

export interface ColonyData {
  ants: AntsSave;
  tasks: Task[];
  nextTaskId: number;
  queen: Queen;
  brood: Brood[];
  nextBroodId: number;
  /** null이면 불러올 때 지금 땅에 맞춰 새로 설계한다. */
  rooms: RoomsData | null;
  policy: PolicyId;
  goals: GoalsState;
  season: SeasonState;
  journal: Entry[];
  names: Record<number, string>;
  /** 지켜보는 개미의 번호 */
  watched: number[];
  marks: Uint8Array;
  piles: Pile[];
  foods: FoodSource[];
  stock: { food: number; special: number; waste: number };
  /** 지표의 가로 칸마다 쌓인 흙 */
  mound: Uint16Array;
  trail: Float32Array;
  stats: ColonyStats;
}
export interface SeasonState {
  /** 계절의 시계(틱). 자리를 비운 동안에는 멈춘다 */
  clock: number;
  /** 지나온 겨울의 수 */
  passed: number;
  /** 이번 겨울이 시작될 때의 누적값 */
  eaten: number;
  died: number;
  /** 이번 겨울에 먹이가 바닥났는지 */
  empty: boolean;
  /** 겨울을 어떻게 났는지에 따라 달라지는 봄의 남은 틱. 없으면 0 */
  bounty: number;
  lean: number;
}
export interface SeasonInfo {
  winter: boolean;
  /** 겨울이면 끝날 때까지, 아니면 시작할 때까지 남은 틱 */
  left: number;
  /** 몇 번째 겨울인지(지금이거나 다음) */
  nth: number;
  /** 겨울을 나는 데 들 것으로 보이는 먹이 */
  need: number;
}
export interface ColonyStats {
  dug: number;
  gathered: number;
  special: number;
  eaten: number;
  /** 방을 짓는 데 쓴 흙과 특수 자원 */
  spentSoil: number;
  spentSpecial: number;
  /** 목표를 이루고 받은 것 */
  giftSoil: number;
  giftSpecial: number;
  hatched: number;
  died: number;
  starved: number;
  retreats: number;
}
export interface ColonyOptions {
  activeShare: number;
  maxAnts: number;
  /** true면 먹지도 늙지도 늘지도 않는다. 성능 측정용 */
  frozen: boolean;
  /** 미리 지어 둔 굴 */
  plan?: NestPlan;
}
const DEFAULTS: ColonyOptions = { activeShare: COLONY.activeShare, maxAnts: 2000, frozen: false };

/** 개미 한 마리의 상세 정보 */
export interface AntInfo {
  id: number;
  name?: string;
  watched: boolean;
  state: AntState;
  load: LoadKind;
  goal: "rest" | "dig" | "store" | "dump" | "pile" | "explore" | "larva" | "egg" | "nursery" | "waste" | FoodSource["kind"];
  goalX: number;
  goalY: number;
  progress: number;
  trips: number;
  /** 일에 나서는 순서(0~1). 낮을수록 부지런하다. */
  threshold: number;
  /** 수명에서 지나온 비율 */
  age: number;
  hunger: number;
}

/** 방 하나의 상세 정보 */
export interface RoomInfo {
  id: number;
  kind: ChamberKind;
  level: number;
  source: Room["source"];
  /** 짓거나 넓히는 중이면 진행률(0~1), 아니면 null */
  progress: number | null;
  expanding: boolean;
  focus: boolean;
  ants: number;
  brood: number;
  /** 이 방에 쌓인 양과 담을 수 있는 양. 저장실과 육아실만 */
  stored: number;
  capacity: number;
  /** 이 방 덕분에 더 살 수 있는 수 */
  lodging: number;
  expand: { soil: number; special: number; problem?: Obstacle };
}

/** 지켜보기를 켰다 껐다 해도 넘을 수 없는 나이(틱) */
const OLDEST = LIFE.lifespan.max * WATCH.life;

export class Colony {
  readonly ants: Ants;
  readonly tasks: TaskManager;
  readonly rooms: Rooms;
  readonly queen: Queen;
  readonly brood: Brood[];
  readonly marks: Uint8Array;
  readonly mound: Uint16Array;
  readonly trail: Float32Array;
  readonly foods: FoodSource[];
  readonly stock: ColonyData["stock"];
  readonly stats: ColonyStats;
  readonly options: ColonyOptions;
  readonly piles: Pile[];
  policy: PolicyId;
  readonly goals: GoalsState;
  readonly season: SeasonState;
  readonly journal: Entry[];
  readonly names: Map<number, string>;
  readonly watched: Set<number>;
  /** 자리를 비운 동안. 계절이 멈춘다. 저장하지 않는다 */
  away = false;
  /** 먹이가 바닥난 것을 알렸는지. 알림에만 쓰고 저장하지 않는다 */
  private warned = false;
  /** 표시·짐·먹이·흙더미가 바뀔 때마다 증가한다. 화면이 다시 그릴 때를 안다. */
  revision = 0;
  private nextBroodId: number;
  private events: ColonyEvent[] = [];
  private readonly nav: Navigator;
  private readonly mover: Mover;

  constructor(
    readonly world: World,
    private readonly rng: Rng,
    data?: ColonyData,
    options: Partial<ColonyOptions> = {},
  ) {
    const { grid, start, seed } = world;
    this.options = { ...DEFAULTS, ...options };
    this.nav = new Navigator(grid);
    const size = grid.dug.length;
    const rooms =
      structuredClone(data?.rooms) ??
      (options.plan ? roomsFromPlan(structuredClone(options.plan), options.plan.chambers.length) : roomsFromPlan(planNest(world, GROWTH.length)));
    this.rooms = new Rooms(world, this.nav, grid.index(start.x, start.y), rooms);
    this.policy = data?.policy ?? "balanced";
    this.goals = { ...(data?.goals ?? { growth: 0, winter: 0 }) };
    this.season = { ...(data?.season ?? { clock: 0, passed: 0, eaten: 0, died: 0, empty: false, bounty: 0, lean: 0 }) };
    this.journal = structuredClone(data?.journal ?? [{ tick: 0, kind: "founded" }]);
    this.names = new Map(Object.entries(data?.names ?? {}).map(([id, name]) => [Number(id), name]));
    this.watched = new Set(data?.watched);
    this.ants = data ? Ants.load(data.ants, this.options.maxAnts) : new Ants(this.options.maxAnts);
    this.tasks = new TaskManager(data?.tasks, data?.nextTaskId);
    this.queen = {
      ...(data?.queen ?? {
        x: start.x + 0.5,
        y: start.y + 0.5,
        heading: 0,
        health: 1,
        hunger: 0,
        reserve: LIFE.queen.reserve,
        nextEgg: LIFE.queen.firstLayEvery,
        laid: 0,
      }),
    };
    this.brood = structuredClone(data?.brood ?? []);
    this.nextBroodId = data?.nextBroodId ?? 1;
    this.marks = Uint8Array.from(data?.marks ?? new Uint8Array(size));
    this.trail = Float32Array.from(data?.trail ?? new Float32Array(size));
    this.mound = Uint16Array.from(data?.mound ?? new Uint16Array(grid.width));
    this.piles = structuredClone(data?.piles ?? []);
    this.foods = data ? structuredClone(data.foods) : createFood(seed, grid.width, grid.surfaceY, start.x);
    this.stock = { ...(data?.stock ?? { food: 0, special: 0, waste: 0 }) };
    this.stats = {
      ...(data?.stats ?? { dug: 0, gathered: 0, special: 0, eaten: 0, spentSoil: 0, spentSpecial: 0, giftSoil: 0, giftSpecial: 0, hatched: 0, died: 0, starved: 0, retreats: 0 }),
    };
    this.mover = new Mover(grid, this.ants);
  }

  save(): ColonyData {
    const { ants, tasks, rooms, queen, brood, nextBroodId, marks, piles, foods, stock, mound, trail, stats } = this;
    return {
      ants: ants.save(),
      tasks: tasks.all,
      nextTaskId: tasks.nextId,
      queen,
      brood,
      nextBroodId,
      rooms: rooms.data,
      policy: this.policy,
      goals: this.goals,
      season: this.season,
      journal: this.journal,
      names: Object.fromEntries(this.names),
      watched: [...this.watched],
      marks,
      piles,
      foods,
      stock,
      mound,
      trail,
      stats,
    };
  }

  /** 측정과 시험용으로 일꾼을 한꺼번에 넣는다. */
  spawn(count: number): void {
    const { cells } = this.rooms;
    const w = this.world.grid.width;
    for (let k = 0; k < count; k++) {
      const cell = cells[this.rng.int(cells.length)]!;
      this.ants.add((cell % w) + this.rng.range(0.2, 0.8), Math.floor(cell / w) + 0.5, this.rng);
    }
  }

  get soil(): number {
    return this.mound.reduce((a, b) => a + b, 0);
  }
  /** 지표로 나가는 길이 열렸는지 */
  get opened(): boolean {
    return this.rooms.mouth >= 0;
  }
  get foodCapacity(): number {
    return this.options.frozen ? 1e9 : Math.floor(this.rooms.storage * POLICIES[this.policy].packing);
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
    const ok = on ? this.marks[i] !== Mark.Player && grid.canCarve(x, y) && grid.explored[i] === 1 : this.marks[i] === Mark.Player;
    if (!ok) return 0;
    this.marks[i] = on ? Mark.Player : Mark.None;
    this.revision++;
    return 1;
  }

  step(tick: number): void {
    const { ants, options } = this;
    if (!options.frozen) {
      this.live(tick);
      this.turnSeason(tick);
      if (tick % 20 === 0) this.checkGoal(tick);
    }
    if (tick % COLONY.planEvery === 0) this.plan(tick);
    if (tick % 20 === 0) this.fade();
    if (tick % COLONY.food.regrowTicks === 0 && !this.winter)
      for (const f of this.foods)
        if (f.amount < f.max) {
          f.amount++;
          this.revision++;
        }
    this.mover.begin();
    for (let i = 0; i < ants.count; i++) {
      this.act(i, tick);
      if (ants.load[i] === Load.Brood) this.hold(i);
      this.look(i, tick);
    }
  }

  inspect(id: number): AntInfo | undefined {
    const { ants } = this;
    const i = ants.indexOf(id);
    if (i < 0) return undefined;
    const w = this.world.grid.width;
    const task = this.tasks.get(ants.task[i]!);
    const goal = this.goalOf(i, task);
    const cell = goal === "dig" && task ? task.target : ants.goal[i]!;
    return {
      id,
      ...(this.names.has(id) ? { name: this.names.get(id)! } : {}),
      watched: this.watched.has(id),
      state: ants.stateOf(i),
      load: ants.load[i] as LoadKind,
      goal,
      goalX: cell < 0 ? Math.floor(ants.x[i]!) : cell % w,
      goalY: cell < 0 ? Math.floor(ants.y[i]!) : Math.floor(cell / w),
      progress: ants.job[i] === Job.Dig ? (task?.progress ?? 0) : 0,
      trips: ants.trips[i]!,
      threshold: ants.threshold[i]!,
      age: Math.min(1, ants.age[i]! / this.lifeOf(i)),
      hunger: Math.min(1, ants.hunger[i]!),
    };
  }
  inspectRoom(id: number): RoomInfo | undefined {
    const r = this.rooms.get(id);
    if (!r) return undefined;
    const { ants, stock } = this;
    const { grid } = this.world;
    const cells = new Set(r.cells);
    let inside = 0;
    for (let i = 0; i < ants.count; i++) if (cells.has(this.cellOf(i))) inside++;
    const brood = this.brood.filter((b) => cells.has(grid.index(Math.floor(b.x), Math.floor(b.y)))).length;
    const open = r.state === "done";
    const space = (perCell: number) => (open ? Math.floor(r.cells.length * perCell) : 0);
    const capacity = r.kind === "storage" ? space(LIFE.storage.perCell * POLICIES[this.policy].packing) : r.kind === "nursery" ? space(LIFE.brood.perCell) : 0;
    const { cost, problem } = this.expansion(id);
    return {
      id,
      kind: r.kind,
      level: r.level,
      source: r.source,
      progress: open && !r.pending ? null : this.rooms.progress(r),
      expanding: r.pending !== null,
      focus: r.focus,
      ants: inside,
      brood,
      stored: r.kind === "storage" ? Math.min(capacity, Math.round((stock.food * capacity) / Math.max(1, this.foodCapacity))) : brood,
      capacity,
      lodging: open ? Math.floor(this.rooms.lodging(r)) : 0,
      expand: { ...cost, ...(problem ? { problem } : {}) },
    };
  }
  private goalOf(i: number, task: Task | undefined): AntInfo["goal"] {
    const load = this.ants.load[i];
    switch (this.ants.job[i]) {
      case Job.Dig:
        return "dig";
      case Job.Haul:
        return "pile";
      case Job.Explore:
        return "explore";
      case Job.Move:
        return "egg";
      case Job.Feed:
        return load ? "larva" : "store";
      case Job.Forage:
        return this.foods.find((f) => f.id === task?.target)?.kind ?? "rest";
      case Job.Deliver:
        if (load === Load.Brood) return "nursery";
        if (load === Load.Waste) return "waste";
        return load === Load.Soil && this.opened ? "dump" : "store";
      default:
        return "rest";
    }
  }

  // ---- 생애: 산란, 성장, 허기, 죽음, 굴의 성장 ----

  private live(tick: number): void {
    const { ants, brood, queen } = this;
    for (let k = brood.length - 1; k >= 0; k--) {
      const b = brood[k]!;
      if (!growBrood(b)) continue;
      brood.splice(k, 1);
      const i = b.holder ? ants.indexOf(b.holder) : -1;
      if (i >= 0) {
        // 나르는 도중에 깨어나면 짐이 사라진 것이므로 하던 일을 끝낸다.
        this.empty(i);
        this.rest(i);
      }
      if (ants.count >= ants.capacity) continue;
      const id = ants.id[ants.add(b.x, b.y, this.rng, b.first ? LIFE.first.size : 1)]!;
      const name = NAMES[this.stats.hatched++];
      if (name) {
        this.names.set(id, name);
        if (this.watched.size < WATCH.first) this.watched.add(id);
        if (this.stats.hatched === 1) this.write(tick, { kind: "hatched", name });
      }
      this.events.push({ type: "hatched", first: this.stats.hatched === 1 });
    }

    const perTick = 1 / LIFE.hunger.perFood;
    for (let i = ants.count - 1; i >= 0; i--) {
      ants.age[i]!++;
      ants.hunger[i]! += perTick;
      const starved = ants.hunger[i]! > LIFE.hunger.starveAt;
      if (starved || ants.age[i]! >= this.lifeOf(i)) this.die(i, starved, tick);
    }

    this.liveQueen(tick);
    for (const c of this.rooms.finish()) {
      this.revision++;
      this.write(tick, { kind: "built", room: c.kind, level: c.level });
      this.events.push({ type: "built", kind: c.kind, level: c.level });
    }
    if (tick % 100 === 0) this.grow();
    if (tick % 3 === 0 && this.rooms.has("queen")) this.moveQueen(queen);
  }

  private liveQueen(tick: number): void {
    const { queen, stock, brood, ants } = this;
    const alone = ants.count === 0;
    queen.hunger += 1 / LIFE.queen.perFood;
    if (queen.hunger >= 1) {
      if (stock.food > 0) {
        stock.food--;
        this.stats.eaten++;
        queen.health = Math.min(1, queen.health + 0.1);
        queen.hunger = 0;
      } else if (alone) queen.hunger = 0; // 창설기에는 먹지 않고 버틴다
      else {
        queen.health = Math.max(0.1, queen.health - 0.04);
        queen.hunger = 0.7;
      }
    }
    if (alone) {
      if (tick % LIFE.queen.recover === 0 && queen.reserve < LIFE.larvaFood) queen.reserve++;
      const larva = tick % 20 === 0 ? brood.find(isHungry) : undefined;
      if (larva && queen.reserve > 0) {
        queen.reserve--;
        larva.fed++;
      } else if (larva && stock.food > 0) {
        stock.food--;
        this.stats.eaten++;
        larva.fed++;
      }
    }

    const { season } = this;
    if (season.lean > 0) return; // 배고픈 봄에는 기운을 차릴 때까지 낳지 않는다
    queen.nextEgg -= season.bounty > 0 ? SEASON.bounty.laying : 1;
    if (queen.nextEgg > 0) return;
    const wanted = alone
      ? brood.length < (queen.laid < LIFE.first.count ? LIFE.first.count : 1)
      : !this.winter && // 겨울에는 알을 낳지 않는다
        brood.length < this.rooms.broodRoom &&
        ants.count + brood.length < this.rooms.housing * POLICIES[this.policy].density &&
        // 새로 태어날 유충이 먹을 몫까지 남아 있을 때만 낳는다.
        stock.food > brood.length * POLICIES[this.policy].reserve + 3;
    if (!wanted) {
      queen.nextEgg = 20;
      return;
    }
    const first = alone;
    const spread = ((queen.laid * 0.37) % 1) * 2.4 - 1.2;
    const cell = this.world.grid.walkable(Math.floor(queen.x + spread), Math.floor(queen.y)) ? queen.x + spread : queen.x;
    brood.push({ id: this.nextBroodId++, stage: 0, age: 0, fed: 0, x: cell, y: queen.y, holder: 0, first });
    queen.laid++;
    queen.nextEgg = first ? LIFE.queen.firstLayEvery : Math.round((LIFE.queen.layEvery * POLICIES[this.policy].laying * (this.dirty ? LIFE.dirty.laying : 1)) / (0.3 + 0.7 * queen.health));
  }

  /** 여왕방이 생기면 천천히 옮겨 간다. */
  private moveQueen(queen: Queen): void {
    const { grid } = this.world;
    const room = this.rooms.done.find((c) => c.kind === "queen")!;
    const field = this.nav.to(grid.index(room.x, room.y - 1));
    const next = field.nextCell(Math.floor(queen.x), Math.floor(queen.y));
    if (next < 0) return;
    const dx = (next % grid.width) + 0.5 - queen.x;
    const dy = Math.floor(next / grid.width) + 0.5 - queen.y;
    const d = Math.hypot(dx, dy) || 1;
    const step = Math.min(d, LIFE.queen.speed * 3);
    queen.x += (dx / d) * step;
    queen.y += (dy / d) * step;
    queen.heading = dx < -0.05 ? Math.PI : dx > 0.05 ? 0 : queen.heading;
  }

  /** 좁아지거나 저장실이 차면 다음 방을 짓기로 한다. */
  private grow(): void {
    const { rooms, ants, brood, stock } = this;
    if (!this.opened || ants.count < LIFE.grow.workers) return;
    const crowded = ants.count + brood.length >= rooms.housing * LIFE.grow.crowd * POLICIES[this.policy].crowd;
    if (crowded || stock.food >= this.foodCapacity * LIFE.grow.food) rooms.startNext();
  }

  // ---- 계절과 목표, 기록 ----

  get winter(): boolean {
    return SEASON.on && this.season.clock >= SEASON.every;
  }
  private winterLength(nth: number): number {
    return SEASON.length[Math.min(nth, SEASON.length.length) - 1]!;
  }
  seasonInfo(): SeasonInfo {
    const nth = this.season.passed + 1;
    const length = this.winterLength(nth);
    const { winter } = this;
    const left = (winter ? SEASON.every + length : SEASON.every) - this.season.clock;
    const minutes = (winter ? left : length) / 1200;
    // 반쯤 배고플 때 먹고 다시 배가 부르므로, 먹이 하나로 버티는 시간은 perFood × eatAt이다.
    const perMinute = (this.ants.count * 1200) / (LIFE.hunger.perFood * LIFE.hunger.eatAt) + 1200 / LIFE.queen.perFood;
    // 겨울에는 새로 낳지 않으므로 이미 있는 새끼의 몫만 더한다.
    const young = this.brood.reduce((n, b) => n + (b.stage === 2 ? 0 : LIFE.larvaFood - b.fed), 0);
    return { winter, left, nth, need: Math.ceil(minutes * perMinute + young) };
  }
  private turnSeason(tick: number): void {
    const { season, stats } = this;
    if (season.bounty > 0) season.bounty--;
    if (season.lean > 0) season.lean--;
    // 자리를 비운 동안 새 겨울은 오지 않지만, 이미 온 겨울은 제때 끝난다.
    if (!SEASON.on || (this.away && !this.winter)) return;
    season.clock++;
    const nth = season.passed + 1;
    if (season.clock === SEASON.every - SEASON.warn) this.events.push({ type: "season", phase: "warn", nth });
    if (season.clock === SEASON.every) {
      Object.assign(season, { eaten: stats.eaten, died: stats.died, empty: false });
      this.write(tick, { kind: "winter", nth });
      this.events.push({ type: "season", phase: "winter", nth });
      this.revision++;
    }
    if (this.winter && this.stock.food === 0) season.empty = true;
    if (season.clock >= SEASON.every + this.winterLength(nth)) {
      season.clock = 0;
      season.passed++;
      if (season.empty) season.lean = SEASON.lean.ticks;
      else season.bounty = SEASON.bounty.ticks;
      this.write(tick, { kind: "thaw", nth, eaten: stats.eaten - season.eaten, lost: stats.died - season.died, empty: season.empty });
      this.events.push({ type: "season", phase: "thaw", nth });
      this.revision++;
    }
  }

  /** 목표에서 이룬 양. 탐험은 퍼센트 */
  goalProgress(goal: Goal): number {
    const { rooms, stats, ants, world } = this;
    switch (goal.kind) {
      case "hatch":
        return Math.min(1, stats.hatched);
      case "open":
        return this.opened ? 1 : 0;
      case "rooms":
        return rooms.done.length;
      case "ants":
        return ants.count;
      case "queen":
        // 땅이 좁아 여왕방을 짓지 못하는 왕국은 이 목표에서 막히지 않게 넘어간다.
        return rooms.has("queen") || !rooms.all.some((r) => r.kind === "queen") ? 1 : 0;
      case "winters":
        return this.season.passed;
      case "explore":
        return Math.floor((world.grid.explored.reduce((a, b) => a + b, 0) / world.grid.explored.length) * 100);
    }
  }
  private checkGoal(tick: number): void {
    const { growth, winter } = goalsAt(this.goals);
    if (growth && this.goalProgress(growth) >= growth.need) {
      this.goals.growth++;
      this.reward(growth, tick);
    }
    if (this.goalProgress(winter) >= winter.need) {
      this.goals.winter++;
      this.reward(winter, tick);
    }
  }
  private reward(goal: Goal, tick: number): void {
    const { grid, start } = this.world;
    // 받은 흙은 입구 옆 흙더미에 얹는다.
    const gate = this.rooms.mouth < 0 ? start.x : this.rooms.mouth % grid.width;
    for (let k = 0; k < goal.soil; k++) this.mound[Math.min(grid.width - 2, Math.max(1, gate + (k % 2 ? 1 : -1) * (3 + (k % 5))))]!++;
    this.stock.special += goal.special;
    this.stats.giftSoil += goal.soil;
    this.stats.giftSpecial += goal.special;
    this.write(tick, { kind: "goal", goal: goal.kind, need: goal.need });
    this.events.push({ type: "goal", goal });
    this.revision++;
  }
  private write(tick: number, entry: Entry extends infer E ? (E extends Entry ? Omit<E, "tick"> : never) : never): void {
    this.journal.push({ tick, ...entry } as Entry);
    if (this.journal.length > JOURNAL) this.journal.shift();
  }

  rename(id: number, name: string): void {
    if (this.ants.indexOf(id) < 0) return;
    const typed = [...name.trim()].slice(0, WATCH.nameLength).join("");
    // 지켜보는 개미는 늘 부를 이름이 있어야 한다.
    const clean = typed || (this.watched.has(id) ? `${id}번` : "");
    if (clean) this.names.set(id, clean);
    else this.names.delete(id);
  }
  /** 지켜보기를 켜거나 끈다. 이름이 없으면 번호로 부른다. 자리가 없으면 false */
  watch(id: number, on: boolean): boolean {
    const i = this.ants.indexOf(id);
    if (!on) {
      // 본래 수명을 넘긴 개미가 놓아주자마자 죽지 않게 작별할 시간을 준다.
      if (i >= 0) this.ants.life[i] = Math.max(this.ants.life[i]!, Math.min(this.ants.age[i]! + WATCH.farewell, OLDEST));
      return this.watched.delete(id);
    }
    if (i < 0 || this.watched.size >= WATCH.max) return false;
    this.watched.add(id);
    if (!this.names.has(id)) this.names.set(id, `${id}번`);
    return true;
  }

  // ---- 플레이어의 건설 ----

  /** (x, y)를 가운데로 하는 방을 지으면 어떻게 되는지. 아무것도 바꾸지 않는다. */
  blueprint(kind: BuildKind, x: number, y: number): Blueprint {
    const { grid } = this.world;
    const { rooms } = this;
    const { w, h } = BUILD.sizes[kind];
    const cost = { soil: BUILD.soil, special: 0 };
    const spot = { x, y: Math.round(y + h / 2), w, h };
    const inside = x - w / 2 > 1 && x + w / 2 < grid.width - 2 && spot.y - h > grid.surfaceY + 1 && spot.y < grid.height - 2;
    if (!inside) return { cells: [], path: [], cost, problem: "blocked" };
    const { cells, path, blocked, overlap } = designRoom(this.world, rooms.home, rooms.cells, this.occupied(), spot);
    const problem: Obstacle | undefined =
      rooms.mouth < 0
        ? "closed"
        : overlap > cells.length * 0.15
          ? "overlap"
          : rooms.coversQueenPlan([...cells])
            ? "queen"
            : cells.some((i) => !grid.explored[i])
            ? "unexplored"
            : blocked > 6 || cells.length < 12
              ? "blocked"
              : this.soil < cost.soil
                ? "soil"
                : undefined;
    return { cells, path, cost, ...(problem ? { problem } : {}) };
  }
  build(kind: BuildKind, x: number, y: number): Obstacle | undefined {
    const plan = this.blueprint(kind, x, y);
    if (plan.problem) return plan.problem;
    const { w, h } = BUILD.sizes[kind];
    this.pay(plan.cost);
    const { cells, path } = plan;
    this.rooms.add({ kind, x, y: Math.round(y + h / 2), w, h, cells, path, level: 1, source: "player", state: "digging", pending: null, focus: false });
    this.revision++;
    return undefined;
  }

  /** 한 단계 넓히면 더 파게 될 칸과 비용 */
  expansion(id: number): Blueprint & { w: number; h: number } {
    const { grid } = this.world;
    const r = this.rooms.get(id);
    const cost = BUILD.expandCost[(r?.level ?? 1) - 1] ?? { soil: 0, special: 0 };
    const none = { cells: [], path: [], cost, w: 0, h: 0 };
    if (!r || r.state !== "done" || r.pending) return { ...none, problem: "busy" };
    if (r.level >= BUILD.maxLevel) return { ...none, problem: "max" };
    const w = r.w * BUILD.expand.w;
    const h = r.h * BUILD.expand.h;
    const own = new Set(r.cells);
    const plan = designRoom(this.world, this.rooms.home, this.rooms.cells, this.occupied(r), { x: r.x, y: r.y, w, h });
    const cells = plan.cells.filter((i) => !own.has(i) && grid.canCarve(i % grid.width, Math.floor(i / grid.width)));
    const problem: Obstacle | undefined =
      cells.length < 5 ? "blocked" : this.rooms.coversQueenPlan(cells) ? "queen" : this.soil < cost.soil ? "soil" : this.stock.special < cost.special ? "special" : undefined;
    return { cells, path: [], cost, w, h, ...(problem ? { problem } : {}) };
  }
  expand(id: number): Obstacle | undefined {
    const { cells, cost, w, h, problem } = this.expansion(id);
    if (problem) return problem;
    this.pay(cost);
    this.rooms.expand(this.rooms.get(id)!, { cells, w, h });
    this.revision++;
    return undefined;
  }
  /** 방의 쓰임을 바꾼다. 여왕방은 바꿀 수 없다. */
  assignRoom(id: number, kind: BuildKind): void {
    const r = this.rooms.get(id);
    if (!r || r.kind === "queen") return;
    r.kind = kind;
    r.focus = false;
    this.rooms.touch();
    this.revision++;
  }
  focusRoom(id: number, focus: boolean): void {
    const r = this.rooms.get(id);
    if (!r) return;
    r.focus = focus;
    this.rooms.touch();
    this.revision++;
  }
  /** 짓는 중인 방을 그만둔다. 파 놓은 곳은 통로로 남고, 쓴 흙은 돌려받지 못한다. */
  cancelRoom(id: number): void {
    const r = this.rooms.get(id);
    if (!r || r.state !== "digging" || r.source !== "player") return;
    this.rooms.remove(r);
    for (const i of [...r.path, ...r.cells]) if (this.marks[i] === Mark.Build) this.marks[i] = Mark.None;
    this.revision++;
  }

  private occupied(except?: Room): Uint8Array {
    const out = new Uint8Array(this.marks.length);
    for (const r of this.rooms.all) {
      if (r === except || r.state === "planned") continue;
      for (const i of [...r.cells, ...(r.pending?.cells ?? [])]) out[i] = 1;
    }
    return out;
  }
  /** 흙더미의 높은 곳부터 덜어 쓴다. */
  private pay({ soil, special }: { soil: number; special: number }): void {
    for (let n = 0; n < soil; n++) this.mound[this.mound.indexOf(Math.max(...this.mound))]!--;
    this.stock.special -= special;
    this.stats.spentSoil += soil;
    this.stats.spentSpecial += special;
  }

  /** 먹이가 바닥나 쉬던 개미까지 채집에 나설 때. 겨울에는 나가지 못한다 */
  get hungry(): boolean {
    return this.opened && !this.winter && this.stock.food < this.ants.count * COLONY.hungry.food;
  }
  /** 폐기물방이 없는 큰 군체 */
  get dirty(): boolean {
    return this.ants.count > LIFE.dirty.workers && !this.rooms.has("waste");
  }
  /** 지켜보는 개미는 오래 산다. */
  private lifeOf(i: number): number {
    const life = this.ants.life[i]!;
    return this.watched.has(this.ants.id[i]!) ? Math.min(life * WATCH.life, OLDEST) : life;
  }

  private die(i: number, starved: boolean, tick: number): void {
    const { ants } = this;
    const id = ants.id[i]!;
    const name = this.names.get(id);
    const trips = ants.trips[i]!;
    if (name !== undefined) this.write(tick, { kind: "lost", name, trips, starved });
    this.names.delete(id);
    this.watched.delete(id);
    if (ants.task[i]) this.tasks.release(ants.task[i]!, ants.id[i]!);
    if (ants.load[i]) this.drop(i);
    this.lay(this.cellOf(i), Load.Waste, 1);
    this.stats.died++;
    if (starved) this.stats.starved++;
    this.events.push({ type: "died", starved, trips, ...(name === undefined ? {} : { name }) });
    if (starved && !this.journal.some((e) => e.kind === "famine" && tick - e.tick < 3600)) this.write(tick, { kind: "famine" });
    ants.remove(i);
  }

  // ---- 계획: 필요한 일을 늘어놓고, 알맞은 개미에게 맡긴다 ----

  private plan(tick: number): void {
    for (const id of this.tasks.sync(this.wanted())) this.quit(this.ants.indexOf(id));

    const { ants } = this;
    const { grid } = this.world;
    let active = 0;
    const idle: number[] = [];
    const digging: number[] = [];
    for (let i = 0; i < ants.count; i++) {
      if (ants.job[i] !== Job.Rest) active++;
      else if (ants.hunger[i]! < LIFE.hunger.quitAt || this.stock.food === 0) idle.push(i);
      if (ants.job[i] === Job.Dig) digging.push(this.tasks.get(ants.task[i]!)!.target);
    }
    // 작은 군체는 쉴 여유가 없다.
    const limit = Math.max(Math.min(ants.count, 5), Math.ceil(ants.count * (this.hungry ? COLONY.hungry.activeShare : this.options.activeShare)));
    if (!this.hungry) this.warned = false;
    else if (this.stock.food === 0 && !this.warned && ants.count > 20) {
      this.warned = true;
      this.events.push({ type: "hungry" });
    }
    const crew = Math.max(1, COLONY.dig.crew + POLICIES[this.policy].crew);
    const crowded = (cell: number) => {
      const x = cell % grid.width;
      const y = Math.floor(cell / grid.width);
      const r = COLONY.dig.crewRadius;
      return digging.filter((c) => Math.hypot((c % grid.width) - x, Math.floor(c / grid.width) - y) <= r).length >= crew;
    };
    for (let round = 0; round < COLONY.forage.perSource + 4 && active < limit; round++) {
      let any = false;
      for (const t of this.tasks.open(tick)) {
        if (active >= limit || idle.length === 0) break;
        if (t.type === "dig" && crowded(t.target)) continue;
        // 가깝고 부지런하며 나이가 맞는 개미가 먼저 나선다.
        const tx = (t.stand % grid.width) + 0.5;
        const ty = Math.floor(t.stand / grid.width) + 0.5;
        const suits = LIFE.prefer[t.type];
        let best = 0;
        let cost = Number.POSITIVE_INFINITY;
        for (let k = 0; k < idle.length; k++) {
          const i = idle[k]!;
          const c =
            Math.hypot(ants.x[i]! - tx, ants.y[i]! - ty) +
            ants.threshold[i]! * 25 +
            Math.abs(ants.age[i]! / this.lifeOf(i) - suits) * LIFE.preferWeight;
          if (c < cost) {
            cost = c;
            best = k;
          }
        }
        const i = idle.splice(best, 1)[0]!;
        this.take(i, t);
        if (t.type === "dig") digging.push(t.target);
        active++;
        any = true;
      }
      if (!any) break;
    }
  }

  private take(i: number, t: Task): void {
    const { ants } = this;
    this.tasks.assign(t, ants.id[i]!);
    ants.task[i] = t.id;
    ants.job[i] = JOBS[t.type];
    ants.goal[i] = t.stand;
    ants.working[i] = 0;
    ants.timer[i] = 0;
  }

  private wanted(): Wanted[] {
    const { grid } = this.world;
    const { rooms, stock, ants } = this;
    const w = grid.width;
    const { priority } = COLONY;
    const home = this.nav.to(rooms.home);
    const { mouth } = rooms;
    const out: Wanted[] = [];

    const policy = POLICIES[this.policy];
    const weigh = (type: TaskType, level: number) => level * (policy.weight[type] ?? 1);
    const urgent = new Set<number>();
    if (!this.options.frozen)
      for (const { cells, player, focus } of rooms.todo())
        for (const i of cells) {
          if (focus) urgent.add(i);
          const mark = player ? Mark.Build : Mark.Own;
          if (this.marks[i] === Mark.Player || this.marks[i]! >= mark || !grid.canCarve(i % w, Math.floor(i / w))) continue;
          this.marks[i] = mark;
          this.revision++;
        }
    this.marks.forEach((mark, i) => {
      if (!mark) return;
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
      const level = mouth < 0 && urgent.has(i) ? priority.entrance : weigh("dig", mark === Mark.Own ? priority.grow : priority.dig) + (urgent.has(i) ? 1 : 0);
      if (stand >= 0) out.push({ type: "dig", target: i, stand, priority: level, maxAssignees: 1 });
    });

    // 새끼 돌보기
    const larder = rooms.floor("storage")[0]!;
    for (const b of this.brood) {
      if (b.holder) continue;
      const cell = grid.index(Math.floor(b.x), Math.floor(b.y));
      const feeding = this.assignedTo("feed", b.id) > 0 && b.fed < LIFE.larvaFood;
      if (feeding || (isHungry(b) && stock.food > 0))
        out.push({ type: "feed", target: b.id, stand: larder, priority: weigh("feed", priority.feed), maxAssignees: 1 });
      else if (!rooms.inNursery(cell)) out.push({ type: "move", target: b.id, stand: cell, priority: weigh("move", priority.move), maxAssignees: 1 });
    }

    for (const p of this.piles) {
      const outside = p.kind === Load.Soil || (p.kind === Load.Waste && !rooms.has("waste"));
      if (home.dist[p.cell] === UNREACHABLE || (outside && mouth < 0)) continue;
      if (p.kind === Load.Food && stock.food >= this.foodCapacity) continue;
      out.push({ type: "haul", target: p.cell * 8 + p.kind, stand: p.cell, priority: weigh("haul", priority.haul), maxAssignees: 1 });
    }
    for (const i of this.lookouts(policy.scouts))
      out.push({ type: "explore", target: i, stand: i, priority: weigh("explore", priority.explore), maxAssignees: 1 });
    if (mouth < 0 || this.winter) return out;

    // 저장실에 자리가 있는 만큼만 채집을 보낸다. 오는 중인 먹이도 자리를 차지한다.
    let coming = this.piles.reduce((n, p) => n + (p.kind === Load.Food ? p.amount : 0), 0);
    for (let i = 0; i < ants.count; i++) if (ants.job[i] === Job.Forage || ants.load[i] === Load.Food) coming++;
    let room = this.foodCapacity - stock.food - coming;
    const low = stock.food < Math.max(this.foodCapacity * COLONY.lowFood, ants.count * 0.8);
    const sources = this.foods
      .map((f) => ({ f, cell: grid.index(f.x, f.y) }))
      .filter(({ cell }) => grid.explored[cell] && home.dist[cell] !== UNREACHABLE)
      .sort((a, b) => this.trail[b.cell]! - this.trail[a.cell]! || a.f.id - b.f.id);
    for (const { f, cell } of sources) {
      const now = this.assignedTo("forage", f.id);
      const more = Math.max(0, Math.min(COLONY.forage.perSource + policy.foragers, Math.floor(f.amount)) - now);
      const extra = Math.max(0, Math.min(room, more));
      room -= extra;
      // 페로몬이 진한 먹이터일수록 개미가 더 모인다.
      const pull = 0.7 + 0.3 * f.quality + Math.min(1, this.trail[cell]! / COLONY.trail.max);
      out.push({ type: "forage", target: f.id, stand: cell, priority: weigh("forage", low ? priority.forageLow : priority.forage) * pull, maxAssignees: now + extra });
    }

    const y = grid.surfaceY - 1;
    for (let x = 1; x < w - 1; x++) {
      const i = grid.index(x, y);
      if (grid.explored[i] && home.dist[i] !== UNREACHABLE && !(grid.explored[i - 1] && grid.explored[i + 1]))
        out.push({ type: "explore", target: i, stand: i, priority: weigh("explore", priority.explore), maxAssignees: 1 });
    }
    return out;
  }

  /** 안개와 가까운 굴 끝. 정찰하는 개미가 여기서 주변 땅을 살핀다. */
  private lookouts(count: number): number[] {
    if (!count) return [];
    const { grid } = this.world;
    const w = grid.width;
    const { cells } = this.rooms;
    const out: number[] = [];
    for (let k = cells.length - 1; k >= 0 && out.length < count; k--) {
      const i = cells[k]!;
      const x = i % w;
      const y = Math.floor(i / w);
      if (out.some((j) => Math.hypot((j % w) - x, Math.floor(j / w) - y) < 8)) continue;
      const r = COLONY.scoutSight - 1;
      let dark = 0;
      for (const [dx, dy] of RING) {
        const nx = Math.round(x + dx * r);
        const ny = Math.round(y + dy * r);
        if (grid.inside(nx, ny) && !grid.explored[grid.index(nx, ny)]) dark++;
      }
      if (dark >= 2) out.push(i);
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
    // 많이 배고프면 빈손일 때 일을 멈추고 먹으러 간다.
    if (ants.task[i] && !ants.load[i] && ants.hunger[i]! > LIFE.hunger.quitAt && this.stock.food > 0) return this.quit(i);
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
        return this.idle(i);
      case Job.Dig:
        return this.dig(i, tick);
      case Job.Forage:
        if (ants.timer[i]!-- > 0) return;
        return this.gather(i, tick);
      case Job.Haul:
        if (ants.timer[i]!-- > 0) return;
        return this.pickUp(i, tick);
      case Job.Explore:
        if (ants.timer[i]!-- > 0) return;
        this.survey(i);
        this.tasks.complete(ants.task[i]!);
        return this.rest(i);
      case Job.Feed:
        if (ants.timer[i]!-- > 0) return;
        return this.feed(i, tick);
      case Job.Move:
        if (ants.timer[i]!-- > 0) return;
        return this.lift(i, tick);
      case Job.Deliver:
        return this.deliver(i);
    }
  }

  private arrive(i: number): void {
    const { ants, rng } = this;
    const { grid } = this.world;
    const job = ants.job[i]!;
    ants.timer[i] = job === Job.Rest ? rng.int(400) + 100 : (WAIT[job] ?? 0);
    if (job === Job.Dig) {
      const target = this.tasks.get(ants.task[i]!)!.target;
      const y = Math.floor(target / grid.width) + 0.5;
      ants.heading[i] = Math.atan2(y - ants.y[i]!, (target % grid.width) + 0.5 - ants.x[i]!);
    } else ants.heading[i] = Math.cos(ants.heading[i]!) < 0 ? Math.PI : 0;
  }

  /** 둥지에서 쉬며 저장한 먹이를 나눠 먹는다. 배정은 plan이 한다. */
  private idle(i: number): void {
    const { ants, stock } = this;
    if (ants.hunger[i]! > LIFE.hunger.eatAt && stock.food > 0) {
      stock.food--;
      this.stats.eaten++;
      this.revision++;
      ants.hunger[i] = Math.max(0, ants.hunger[i]! - 1);
    }
    if (ants.timer[i]!-- === 0) {
      ants.goal[i] = -1;
      ants.working[i] = 0;
    } else this.mover.settle(i);
  }

  private dig(i: number, tick: number): void {
    const { ants } = this;
    const { grid } = this.world;
    const task = this.tasks.get(ants.task[i]!)!;
    const x = task.target % grid.width;
    const y = Math.floor(task.target / grid.width);
    task.progress += POLICIES[this.policy].digging / (COLONY.dig.ticks * (0.4 + (0.6 * grid.hardness[task.target]!) / 128));
    if (task.progress < 1) return;
    this.tasks.complete(task.id);
    this.marks[task.target] = Mark.None;
    this.revision++;
    const closed = !this.opened;
    if (!grid.carve(x, y)) return ants.load[i] ? this.carry(i) : this.rest(i);
    if (closed && this.opened) this.write(tick, { kind: "opened" });
    const found = grid.resource[task.target]! > 0;
    this.stats.dug++;
    if (found) {
      this.stats.special++;
      const last = this.journal.at(-1);
      if (last?.kind === "found") last.count++;
      else this.write(tick, { kind: "found", count: 1 });
    }
    const r = WORLD.digRevealRadius;
    grid.reveal(x, y, r);
    this.events.push({ type: "dug", found, x0: x - r, y0: y - r, x1: x + r, y1: y + r });
    if (found) {
      // 귀한 것을 찾으면 물고 있던 흙은 내려놓고 먼저 나른다.
      if (ants.load[i]) this.empty(i, true);
      ants.load[i] = Load.Special;
      ants.amount[i] = 1;
      return this.carry(i);
    }
    ants.load[i] = Load.Soil;
    ants.amount[i]!++;
    const next = ants.amount[i]! < COLONY.dig.carry ? this.nextDig(i) : undefined;
    if (!next) return this.carry(i);
    this.take(i, next);
  }
  /** 흙을 더 물 수 있으면 바로 옆 칸을 이어서 판다. 아직 오는 중인 개미가 맡은 칸이면 넘겨받는다. */
  private nextDig(i: number): Task | undefined {
    const { grid } = this.world;
    const { ants } = this;
    const cell = this.cellOf(i);
    const x = cell % grid.width;
    const y = Math.floor(cell / grid.width);
    let best: Task | undefined;
    let near = 2.9;
    let holder = -1;
    for (const t of this.tasks.all) {
      if (t.type !== "dig") continue;
      const sx = t.stand % grid.width;
      const sy = Math.floor(t.stand / grid.width);
      // 빈 칸을 먼저 고른다.
      const d = Math.hypot(sx - x, sy - y) + (t.assigned.length ? 1 : 0);
      if (d >= near) continue;
      const other = t.assigned.length ? ants.indexOf(t.assigned[0]!) : -1;
      if (other >= 0 && (ants.working[other] || Math.hypot(ants.x[other]! - sx, ants.y[other]! - sy) < 4)) continue;
      near = d;
      best = t;
      holder = other;
    }
    if (best && holder >= 0) this.quit(holder);
    return best;
  }

  /** 붐비는 굴착지에는 밀고 들어가지 않고 되돌아가 다른 일을 기다린다. */
  private retreats(i: number, distance: number, tick: number): boolean {
    const { ants } = this;
    if (ants.load[i] || distance > 30 || (tick + ants.id[i]!) % 10 !== 0) return false;
    if (this.mover.crowd(i, 1.2) < COLONY.dig.crowd + Math.max(0, POLICIES[this.policy].crew) || this.rng.next() >= COLONY.dig.retreat) return false;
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
    ants.load[i] = Load.Food;
    ants.amount[i] = 1;
    ants.from[i] = food.id;
    this.carry(i);
  }

  private pickUp(i: number, tick: number): void {
    const { ants } = this;
    const task = this.tasks.get(ants.task[i]!)!;
    const pile = this.piles.find((p) => p.cell * 8 + p.kind === task.target);
    if (!pile) return this.fail(i, tick);
    const n = Math.min(pile.amount, pile.kind === Load.Soil ? COLONY.dig.carry : 1);
    pile.amount -= n;
    this.revision++;
    this.tasks.release(task.id, ants.id[i]!);
    if (pile.amount === 0) this.piles.splice(this.piles.indexOf(pile), 1);
    ants.load[i] = pile.kind;
    ants.amount[i] = n;
    ants.from[i] = 0;
    this.carry(i);
  }

  /** 저장실에서 먹이를 꺼내 유충에게 가져다준다. */
  private feed(i: number, tick: number): void {
    const { ants, stock } = this;
    const { grid } = this.world;
    const task = this.tasks.get(ants.task[i]!)!;
    const larva = this.brood.find((b) => b.id === task.target);
    if (!larva) return this.fail(i, tick);
    if (!ants.load[i]) {
      if (stock.food < 1) return this.fail(i, tick);
      stock.food--;
      this.revision++;
      ants.load[i] = Load.Food;
      ants.amount[i] = 1;
      ants.from[i] = 0;
      ants.goal[i] = grid.index(Math.floor(larva.x), Math.floor(larva.y));
      ants.working[i] = 0;
      return;
    }
    larva.fed++;
    this.stats.eaten++;
    ants.trips[i]!++;
    this.tasks.complete(task.id);
    this.empty(i);
    this.rest(i);
  }

  /** 알이나 유충을 물어 육아실로 옮긴다. */
  private lift(i: number, tick: number): void {
    const { ants } = this;
    const task = this.tasks.get(ants.task[i]!)!;
    const b = this.brood.find((o) => o.id === task.target);
    if (!b || b.holder) return this.fail(i, tick);
    b.holder = ants.id[i]!;
    this.tasks.complete(task.id);
    ants.load[i] = Load.Brood;
    ants.amount[i] = 1;
    ants.from[i] = b.id;
    this.carry(i);
  }
  private hold(i: number): void {
    const b = this.brood.find((o) => o.id === this.ants.from[i]);
    if (!b) return;
    b.x = this.ants.x[i]!;
    b.y = this.ants.y[i]!;
  }

  /** 문 짐을 어디로 가져갈지 정한다. */
  private carry(i: number): void {
    const { ants, rng, rooms } = this;
    const { grid } = this.world;
    const kind = ants.load[i];
    const { mouth } = rooms;
    ants.job[i] = Job.Deliver;
    ants.task[i] = 0;
    ants.working[i] = 0;
    const outside = kind === Load.Soil || (kind === Load.Waste && !rooms.has("waste"));
    if (outside && mouth >= 0) {
      // 죽은 개미는 흙보다 멀리 버린다.
      const far = kind === Load.Waste ? 11 : 3;
      const x = (mouth % grid.width) + (rng.next() < 0.5 ? -1 : 1) * (far + rng.int(5));
      ants.goal[i] = grid.index(Math.min(grid.width - 2, Math.max(1, x)), grid.surfaceY - 1);
      return;
    }
    const spots = rooms.floor(kind === Load.Brood ? "nursery" : kind === Load.Waste ? "waste" : "storage");
    // 길 정보를 함께 쓰도록 몇 군데로 모은다.
    const hubs = Math.min(8, spots.length);
    ants.goal[i] = spots[Math.floor((rng.int(hubs) * spots.length) / hubs)]!;
  }

  private deliver(i: number): void {
    const { ants, stock } = this;
    const { grid } = this.world;
    const kind = ants.load[i] as LoadKind;
    const cell = this.cellOf(i);
    const outside = Math.floor(cell / grid.width) < grid.surfaceY;
    if (kind === Load.Soil && outside) this.mound[cell % grid.width]! += ants.amount[i]!;
    else if (kind === Load.Food && stock.food < this.foodCapacity) stock.food++;
    else if (kind === Load.Special) stock.special++;
    else if (kind === Load.Waste && (outside || this.rooms.has("waste"))) stock.waste++;
    else if (kind !== Load.Brood) {
      this.drop(i);
      return this.rest(i);
    }
    ants.trips[i]!++;
    this.revision++;
    this.empty(i);
    this.rest(i);
  }

  /** 짐을 그 자리에 내려놓는다. 사라지지 않고 다른 개미가 이어 나른다. */
  private drop(i: number): void {
    this.empty(i, true);
  }
  /** 입을 비운다. keep이면 바닥에 남긴다. 새끼는 늘 그 자리에 남는다. */
  private empty(i: number, keep = false): void {
    const { ants } = this;
    const kind = ants.load[i] as LoadKind;
    if (kind === Load.Brood) {
      const b = this.brood.find((o) => o.id === ants.from[i]);
      if (b) b.holder = 0;
    } else if (keep) this.lay(this.cellOf(i), kind, ants.amount[i]!);
    ants.load[i] = Load.None;
    ants.amount[i] = 0;
  }
  private lay(cell: number, kind: LoadKind, amount: number): void {
    const pile = this.piles.find((p) => p.cell === cell && p.kind === kind);
    if (pile) pile.amount += amount;
    else this.piles.push({ cell, kind, amount });
    this.revision++;
  }

  /** 목표를 잃었다. 짐은 내려놓고, 작업은 잠시 뒤 다시 배정되게 한다. */
  private fail(i: number, tick: number): void {
    const { ants } = this;
    if (ants.task[i]) this.tasks.release(ants.task[i]!, ants.id[i]!, tick + COLONY.retryAfter);
    if (ants.load[i]) this.drop(i);
    this.rest(i);
  }
  /** 맡은 일을 놓는다. 파던 흙은 마저 내다 버린다. */
  private quit(i: number): void {
    const { ants } = this;
    if (ants.task[i]) this.tasks.release(ants.task[i]!, ants.id[i]!);
    if (ants.load[i] === Load.Soil) this.carry(i);
    else {
      if (ants.load[i]) this.drop(i);
      this.rest(i);
    }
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
    const { ants } = this;
    const job = ants.job[i];
    if (job === Job.Rest) return (ants.id[i]! * 7) % 24;
    if (job === Job.Feed) return ants.load[i] ? 0 : (ants.id[i]! % 3) * 5;
    const spread = job === Job.Forage || (job === Job.Deliver && (ants.load[i] === Load.Food || ants.load[i] === Load.Special));
    return spread ? (ants.id[i]! % 3) * 5 : 0;
  }

  /** 굴 안에서는 벽 너머를 살펴 주변을 밝힌다. */
  private survey(i: number): void {
    const { grid } = this.world;
    const x = Math.floor(this.ants.x[i]!);
    const y = Math.floor(this.ants.y[i]!);
    const r = COLONY.scoutSight;
    if (y >= grid.surfaceY && grid.reveal(x, y, r)) this.events.push({ type: "revealed", x0: x - r, y0: y - r, x1: x + r, y1: y + r });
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

  private cellOf(i: number): number {
    return this.world.grid.index(Math.floor(this.ants.x[i]!), Math.floor(this.ants.y[i]!));
  }
  /** 길 정보를 함께 쓰도록 쉬는 곳을 몇 군데로 모은다. 실제로 멈추는 자리는 reach가 흩어 놓는다. */
  private restSpot(): number {
    const cells = this.rooms.lounge(Math.ceil(this.ants.count * 1.5));
    const hubs = Math.min(cells.length, COLONY.restHubs);
    return cells[Math.floor((this.rng.int(hubs) * cells.length) / hubs)]!;
  }
}

const JOBS: Record<TaskType, number> = {
  dig: Job.Dig,
  forage: Job.Forage,
  haul: Job.Haul,
  explore: Job.Explore,
  feed: Job.Feed,
  move: Job.Move,
};
/** 도착해서 손을 쓰는 시간(틱) */
const WAIT: Partial<Record<number, number>> = {
  [Job.Forage]: COLONY.forage.ticks,
  [Job.Haul]: COLONY.haul.ticks,
  [Job.Feed]: 12,
  [Job.Move]: 8,
  [Job.Explore]: 40,
};
const RING = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)] as const);
