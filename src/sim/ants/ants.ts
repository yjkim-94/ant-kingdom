import { MOVE } from "../../config/colony";
import { LIFE } from "../../config/life";
import { M0 } from "../../config/m0";
import type { Rng } from "../core/rng";

/** 지금 맡은 일 */
export const Job = { Rest: 0, Dig: 1, Forage: 2, Haul: 3, Explore: 4, Deliver: 5, Feed: 6, Move: 7 } as const;
export const Load = { None: 0, Food: 1, Soil: 2, Special: 3, Brood: 4, Waste: 5 } as const;
export type LoadKind = (typeof Load)[keyof typeof Load];

/** 겉으로 드러나는 상태. 명세의 상태 이름을 따른다. */
export type AntState = "IDLE" | "MOVING" | "FORAGING" | "CARRYING" | "DIGGING" | "RESTING" | "EXPLORING" | "NURSING";

const LAYERS = {
  id: Uint32Array,
  x: Float32Array,
  y: Float32Array,
  prevX: Float32Array,
  prevY: Float32Array,
  heading: Float32Array,
  speed: Float32Array,
  lane: Float32Array,
  /** 일에 나서는 문턱. 낮을수록 먼저 나선다. 일이 소수에게 몰리는 원인이 된다. */
  threshold: Float32Array,
  job: Uint8Array,
  /** 0이면 이동 중, 1이면 도착해서 작업 중 */
  working: Uint8Array,
  load: Uint8Array,
  timer: Uint16Array,
  task: Uint32Array,
  /** 가고 있는 칸 */
  goal: Int32Array,
  /** 짐의 개수 */
  amount: Uint8Array,
  /** 먹이를 가져온 먹이터 번호, 또는 나르는 새끼의 번호 */
  from: Uint32Array,
  age: Uint32Array,
  life: Uint32Array,
  /** 0은 배부름. 1을 넘으면 굶는 중 */
  hunger: Float32Array,
  size: Float32Array,
  trips: Uint32Array,
} as const;
type Layers = { [K in keyof typeof LAYERS]: InstanceType<(typeof LAYERS)[K]> };
export type AntsSave = { count: number; nextId: number } & Layers;
// 배열 필드는 LAYERS에서 만들므로 형만 합친다.
export interface Ants extends Layers {}

/** 개미 전체의 속성별 배열. i번째 값들이 한 마리를 이룬다. */
export class Ants {
  count = 0;
  nextId = 1;
  constructor(readonly capacity: number) {
    for (const [k, Type] of Object.entries(LAYERS)) (this as unknown as Record<string, unknown>)[k] = new Type(capacity);
  }

  add(x: number, y: number, rng: Rng, size = 1): number {
    if (this.count >= this.capacity) throw new Error("개미 수가 한도를 넘었습니다.");
    const i = this.count++;
    this.id[i] = this.nextId++;
    this.x[i] = this.prevX[i] = x;
    this.y[i] = this.prevY[i] = y;
    this.heading[i] = rng.next() < 0.5 ? 0 : Math.PI;
    this.speed[i] = rng.range(MOVE.speedMin, MOVE.speedMax) / M0.tickRate;
    this.lane[i] = rng.range(MOVE.laneMin, MOVE.laneMax);
    this.threshold[i] = rng.next();
    this.goal[i] = -1;
    this.age[i] = 0;
    this.life[i] = Math.round(rng.range(LIFE.lifespan.min, LIFE.lifespan.max));
    this.hunger[i] = 0;
    this.size[i] = size;
    for (const k of ["job", "working", "load", "timer", "task", "amount", "from", "trips"] as const) this[k][i] = 0;
    return i;
  }
  /** 마지막 개미를 빈자리로 옮겨 채운다. */
  remove(i: number): void {
    const last = --this.count;
    for (const k of Object.keys(LAYERS) as (keyof Layers)[]) this[k][i] = this[k][last]!;
  }
  indexOf(id: number): number {
    for (let i = 0; i < this.count; i++) if (this.id[i] === id) return i;
    return -1;
  }
  stateOf(i: number): AntState {
    const job = this.job[i];
    const working = this.working[i] === 1;
    if (job === Job.Feed || job === Job.Move || this.load[i] === Load.Brood) return "NURSING";
    if (this.load[i] && job !== Job.Dig) return "CARRYING";
    switch (job) {
      case Job.Dig:
        return working ? "DIGGING" : "MOVING";
      case Job.Forage:
        return working ? "FORAGING" : "MOVING";
      case Job.Explore:
        return "EXPLORING";
      case Job.Rest:
        return working ? "RESTING" : "IDLE";
      default:
        return "MOVING";
    }
  }

  save(): AntsSave {
    const layers = Object.fromEntries(Object.keys(LAYERS).map((k) => [k, this[k as keyof Layers].slice(0, this.count)]));
    return { count: this.count, nextId: this.nextId, ...(layers as Layers) };
  }
  static load(data: AntsSave, capacity: number): Ants {
    const ants = new Ants(Math.max(capacity, data.count));
    ants.count = data.count;
    ants.nextId = data.nextId;
    for (const k of Object.keys(LAYERS) as (keyof Layers)[]) {
      if (data[k]?.length !== data.count) throw new Error("저장 파일이 손상되었습니다.");
      ants[k].set(data[k]);
    }
    return ants;
  }
}
