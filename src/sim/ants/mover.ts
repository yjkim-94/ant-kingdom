import { MOVE } from "../../config/colony";
import type { DistanceField } from "../path/distanceField";
import type { Grid } from "../world/grid";
import type { Ants } from "./ants";

/** 벽은 절대 통과하지 않는다. 개미끼리는 오른쪽으로 비키고 속도를 줄이되, 겹침을 허용해 정체를 막는다. */
export class Mover {
  private readonly head: Int32Array;
  private readonly link: Int32Array;
  constructor(
    private readonly grid: Grid,
    private readonly ants: Ants,
  ) {
    this.head = new Int32Array(grid.width * grid.height);
    this.link = new Int32Array(ants.capacity);
  }

  /** 틱마다 한 번, 움직이기 전에 부른다. */
  begin(): void {
    const { ants, grid, head, link } = this;
    ants.prevX.set(ants.x);
    ants.prevY.set(ants.y);
    head.fill(-1);
    for (let i = 0; i < ants.count; i++) {
      const c = grid.index(Math.floor(ants.x[i]!), Math.floor(ants.y[i]!));
      link[i] = head[c]!;
      head[c] = i;
    }
  }

  /** 반경 안의 개미 수(자신 제외) */
  crowd(i: number, radius: number): number {
    const { ants, grid } = this;
    const px = ants.x[i]!;
    const py = ants.y[i]!;
    let n = 0;
    for (let y = Math.floor(py - radius); y <= py + radius; y++)
      for (let x = Math.floor(px - radius); x <= px + radius; x++) {
        if (!grid.inside(x, y)) continue;
        for (let j = this.head[grid.index(x, y)]!; j >= 0; j = this.link[j]!)
          if (j !== i && Math.hypot(ants.x[j]! - px, ants.y[j]! - py) <= radius) n++;
      }
    return n;
  }

  /** 목적지 쪽으로 한 틱 움직인다. 더 갈 곳이 없으면 false */
  step(i: number, field: DistanceField): boolean {
    const { grid, ants } = this;
    const px = ants.x[i]!;
    const py = ants.y[i]!;
    const cx = Math.floor(px);
    const cy = Math.floor(py);
    const next = field.nextCell(cx, cy);
    if (next < 0) return false;

    let dx = (next % grid.width) + 0.5 - px;
    let dy = Math.floor(next / grid.width) + 0.5 - py;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;

    // 진행 방향의 오른쪽(화면 좌표에서 (-dy, dx))으로 치우쳐 걷는다.
    const lane = ants.lane[i]!;
    let sx = dx - dy * lane;
    let sy = dy + dx * lane;
    let pace = 1;
    let seen = 0;
    const r = MOVE.separation;
    for (let ny = cy - 1; ny <= cy + 1; ny++)
      for (let nx = cx - 1; nx <= cx + 1; nx++) {
        if (!grid.inside(nx, ny)) continue;
        for (let j = this.head[grid.index(nx, ny)]!; j >= 0 && seen < 8; j = this.link[j]!) {
          if (j === i) continue;
          const ox = px - ants.prevX[j]!;
          const oy = py - ants.prevY[j]!;
          const d = Math.hypot(ox, oy);
          if (d >= r || d < 1e-4) continue;
          seen++;
          const push = (0.55 * (r - d)) / (r * d);
          sx += ox * push;
          sy += oy * push;
          // 바로 앞에서 같은 쪽으로 가는 개미가 있으면 바짝 붙지 않는다.
          const ahead = -(ox * dx + oy * dy) / d;
          if (ahead > 0.6 && Math.cos(ants.heading[j]!) * dx + Math.sin(ants.heading[j]!) * dy > 0.3)
            pace = Math.min(pace, Math.max(MOVE.slowest, d / r));
        }
      }
    const sl = Math.hypot(sx, sy) || 1;
    sx /= sl;
    sy /= sl;
    const step = ants.speed[i]! * pace;
    // 회피 때문에 뒤로 가거나 벽에 걸리면 원래 진로로 되돌린다.
    if (sx * dx + sy * dy < 0.25 || !this.clear(px, py, px + sx * step, py + sy * step)) {
      sx = dx;
      sy = dy;
    }
    ants.x[i] = px + sx * step;
    ants.y[i] = py + sy * step;
    let turn = Math.atan2(sy, sx) - ants.heading[i]!;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    ants.heading[i] = ants.heading[i]! + turn * 0.3;
    return true;
  }

  /** 쉬는 개미가 겹치면 조금씩 물러나 자리를 넓힌다. */
  settle(i: number): void {
    const { grid, ants } = this;
    const px = ants.x[i]!;
    const py = ants.y[i]!;
    let sx = 0;
    let sy = 0;
    let seen = 0;
    const r = MOVE.restGap;
    for (let y = Math.floor(py) - 1; y <= py + 1; y++)
      for (let x = Math.floor(px) - 1; x <= px + 1; x++) {
        if (!grid.inside(x, y)) continue;
        for (let j = this.head[grid.index(x, y)]!; j >= 0 && seen < 8; j = this.link[j]!) {
          if (j === i || !ants.working[j]) continue;
          const ox = px - ants.prevX[j]!;
          // 몸이 옆으로 길므로 위아래 간격은 더 좁아도 된다.
          const oy = (py - ants.prevY[j]!) * 1.8;
          const d = Math.hypot(ox, oy);
          if (d >= r) continue;
          seen++;
          // 완전히 겹쳤으면 번호에 따라 서로 다른 쪽으로 간다.
          const side = ants.id[i]! > ants.id[j]! ? 1 : -1;
          sx += (d < 0.05 ? side : ox / d) * (r - d);
          sy += (d < 0.05 ? 0 : oy / d) * (r - d);
        }
      }
    if (!seen) return;
    const step = 0.03 / Math.max(0.2, Math.hypot(sx, sy));
    if (!this.clear(px, py, px + sx * step, py + sy * step)) return;
    ants.x[i] = px + sx * step;
    ants.y[i] = py + sy * step;
  }

  /** 한 틱의 이동은 한 셀보다 짧으므로 도착 셀과 대각선 양옆만 확인하면 된다. */
  private clear(ax: number, ay: number, bx: number, by: number): boolean {
    const { grid } = this;
    const x0 = Math.floor(ax);
    const y0 = Math.floor(ay);
    // 좌표는 32비트로 저장된다. 반올림되어 벽 칸으로 넘어가지 않는지 저장될 값으로 본다.
    const x1 = Math.floor(Math.fround(bx));
    const y1 = Math.floor(Math.fround(by));
    return grid.walkable(x1, y1) && grid.walkable(x1, y0) && grid.walkable(x0, y1);
  }
}
