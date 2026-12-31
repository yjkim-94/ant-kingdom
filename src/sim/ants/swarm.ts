import { M0 } from "../../config/m0";
import type { Rng } from "../core/rng";
import { DistanceField, UNREACHABLE } from "../path/distanceField";
import type { DemoWorld } from "../world/demoWorld";

export const Act = { Walk: 0, CarryFood: 1, CarrySoil: 2, Dig: 3, Pause: 4 } as const;

/** M0 측정용 군집. 두 지점을 왕복한다. 상태 머신과 작업 관리는 M2에서 만든다. */
export class Swarm {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly prevX: Float32Array;
  readonly prevY: Float32Array;
  readonly heading: Float32Array;
  readonly act: Uint8Array;
  readonly trips: Uint16Array;
  tick = 0;
  /** 최근 거리장 재계산에 든 횟수 */
  fieldRebuilds = 0;

  private readonly speed: Float32Array;
  private readonly lane: Float32Array;
  private readonly wait: Uint16Array;
  private readonly arriveAt: Uint8Array;
  private readonly source: Uint8Array;
  private readonly sink: Uint8Array;
  private readonly outbound: Uint8Array;
  private readonly digger: Uint8Array;
  private readonly fields: DistanceField[];
  private readonly head: Int32Array;
  private readonly link: Int32Array;

  constructor(
    readonly world: DemoWorld,
    readonly count: number,
    private readonly rng: Rng,
  ) {
    const f32 = () => new Float32Array(count);
    const u8 = () => new Uint8Array(count);
    this.x = f32();
    this.y = f32();
    this.prevX = f32();
    this.prevY = f32();
    this.heading = f32();
    this.speed = f32();
    this.lane = f32();
    this.act = u8();
    this.arriveAt = u8();
    this.source = u8();
    this.sink = u8();
    this.outbound = u8();
    this.digger = u8();
    this.wait = new Uint16Array(count);
    this.trips = new Uint16Array(count);
    this.link = new Int32Array(count);
    const { grid, sites } = world;
    this.head = new Int32Array(grid.width * grid.height);
    this.fields = sites.map((s) => new DistanceField(grid, s.x, s.y));
    this.refreshFields();

    const pick = (kind: string) => {
      const ids = sites.flatMap((s, i) => (s.kind === kind ? [i] : []));
      return ids[rng.int(ids.length)]!;
    };
    const open: number[] = [];
    this.fields[0]!.dist.forEach((d, i) => d !== UNREACHABLE && open.push(i));
    for (let i = 0; i < count; i++) {
      const cell = open[rng.int(open.length)]!;
      this.x[i] = this.prevX[i] = (cell % grid.width) + 0.5;
      this.y[i] = this.prevY[i] = Math.floor(cell / grid.width) + 0.5;
      this.speed[i] = rng.range(M0.ant.speedMin, M0.ant.speedMax) / M0.tickRate;
      this.lane[i] = rng.range(-0.6, 0.6);
      this.digger[i] = rng.next() < M0.ant.diggerRatio ? 1 : 0;
      this.source[i] = pick(this.digger[i] ? "dig" : "food");
      this.sink[i] = pick(this.digger[i] ? "dump" : "storage");
      this.outbound[i] = rng.int(2);
      this.beginLeg(i);
    }
  }

  step(): void {
    this.tick++;
    this.refreshFields();
    this.prevX.set(this.x);
    this.prevY.set(this.y);
    this.indexByCell();
    for (let i = 0; i < this.count; i++) {
      if (this.wait[i]! > 0) {
        if (--this.wait[i]! === 0) {
          this.outbound[i] ^= 1;
          this.beginLeg(i);
        }
      } else this.move(i);
    }
  }

  /** 같은 시드의 실행 결과 비교용 요약값 */
  hash(): number {
    let h = 2166136261;
    for (const arr of [this.x, this.y, this.heading])
      for (const b of new Uint8Array(arr.buffer)) h = Math.imul(h ^ b, 16777619);
    return h >>> 0;
  }

  private beginLeg(i: number): void {
    this.arriveAt[i] = this.rng.int(20);
    this.act[i] = this.outbound[i] ? Act.Walk : this.digger[i] ? Act.CarrySoil : Act.CarryFood;
  }

  private refreshFields(): void {
    for (const f of this.fields) if (f.refresh()) this.fieldRebuilds++;
  }

  private indexByCell(): void {
    this.head.fill(-1);
    for (let i = 0; i < this.count; i++) {
      const c = this.world.grid.index(Math.floor(this.x[i]!), Math.floor(this.y[i]!));
      this.link[i] = this.head[c]!;
      this.head[c] = i;
    }
  }

  private move(i: number): void {
    const { grid } = this.world;
    const px = this.x[i]!;
    const py = this.y[i]!;
    const cx = Math.floor(px);
    const cy = Math.floor(py);
    const field = this.fields[this.outbound[i] ? this.source[i]! : this.sink[i]!]!;
    const next = field.nextCell(cx, cy);
    if (next < 0 || field.dist[grid.index(cx, cy)]! <= this.arriveAt[i]!) {
      this.trips[i]!++;
      const digging = this.outbound[i] && this.digger[i];
      this.act[i] = digging ? Act.Dig : Act.Pause;
      this.wait[i] = digging ? 40 + this.rng.int(80) : 8 + this.rng.int(16);
      return;
    }

    const step = this.speed[i]!;
    let dx = (next % grid.width) + 0.5 - px;
    let dy = Math.floor(next / grid.width) + 0.5 - py;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // 진로에 자기 차선과 이웃 회피를 더한다. 벽에 걸리면 원래 진로로 되돌린다.
    let sx = dx - dy * this.lane[i]!;
    let sy = dy + dx * this.lane[i]!;
    const r = M0.ant.separationRadius;
    let seen = 0;
    for (let ny = cy - 1; ny <= cy + 1; ny++)
      for (let nx = cx - 1; nx <= cx + 1; nx++) {
        if (!grid.inside(nx, ny)) continue;
        for (let j = this.head[grid.index(nx, ny)]!; j >= 0 && seen < 8; j = this.link[j]!) {
          if (j === i) continue;
          const ox = px - this.x[j]!;
          const oy = py - this.y[j]!;
          const d = Math.hypot(ox, oy);
          if (d >= r || d < 1e-4) continue;
          seen++;
          const push = (0.5 * (r - d)) / (r * d);
          sx += ox * push;
          sy += oy * push;
        }
      }
    const sl = Math.hypot(sx, sy) || 1;
    sx /= sl;
    sy /= sl;
    // 회피 때문에 뒤로 가지 않는다. 겹침은 허용하고 정체를 막는다.
    if (sx * dx + sy * dy < 0.25 || !this.clear(px, py, px + sx * step, py + sy * step)) {
      sx = dx;
      sy = dy;
    }
    this.x[i] = px + sx * step;
    this.y[i] = py + sy * step;

    let turn = Math.atan2(sy, sx) - this.heading[i]!;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    this.heading[i] = this.heading[i]! + turn * 0.3;
  }

  /** 한 틱의 이동은 한 셀보다 짧으므로 도착 셀과 대각선 양옆만 확인하면 된다. */
  private clear(ax: number, ay: number, bx: number, by: number): boolean {
    const { grid } = this.world;
    const x0 = Math.floor(ax);
    const y0 = Math.floor(ay);
    const x1 = Math.floor(bx);
    const y1 = Math.floor(by);
    return grid.walkable(x1, y1) && grid.walkable(x1, y0) && grid.walkable(x0, y1);
  }
}
