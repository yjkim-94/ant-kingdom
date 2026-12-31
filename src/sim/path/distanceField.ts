import { MinHeap } from "../core/heap";
import type { Grid } from "../world/grid";

export const UNREACHABLE = 0xffff;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];
const STRAIGHT = 5;
const DIAGONAL = 7;
const heap = new MinHeap();

/**
 * 목적지 하나까지의 거리장. 같은 목적지로 가는 모든 개미가 함께 쓴다.
 * 흙은 파이기만 하고 다시 막히지 않으므로, 새로 열린 칸 주변만 고쳐 나간다.
 */
export class DistanceField {
  readonly dist: Uint16Array;
  /** 여기까지의 굴착 기록을 반영했다. -1은 아직 계산 전 */
  private seen = -1;

  constructor(
    private readonly grid: Grid,
    readonly tx: number,
    readonly ty: number,
  ) {
    this.dist = new Uint16Array(grid.width * grid.height);
  }

  refresh(): boolean {
    const { grid, dist } = this;
    const log = grid.opened;
    if (this.seen === log.length) return false;
    if (this.seen < 0) {
      dist.fill(UNREACHABLE);
      if (grid.walkable(this.tx, this.ty)) {
        const start = grid.index(this.tx, this.ty);
        dist[start] = 0;
        heap.push(0, start);
      }
    } else {
      for (let k = this.seen; k < log.length; k++) {
        // 열린 칸의 이웃에서 다시 퍼뜨리면, 새로 가능해진 대각선까지 함께 반영된다.
        const x = log[k]! % grid.width;
        const y = Math.floor(log[k]! / grid.width);
        if (x === this.tx && y === this.ty) dist[log[k]!] = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!grid.inside(x + dx, y + dy)) continue;
            const i = grid.index(x + dx, y + dy);
            if (dist[i] !== UNREACHABLE) heap.push(dist[i]!, i);
          }
      }
    }
    this.seen = log.length;
    this.spread();
    return true;
  }

  at(x: number, y: number): number {
    return this.grid.inside(x, y) ? this.dist[this.grid.index(x, y)]! : UNREACHABLE;
  }

  /** 목적지에 더 가까운 이웃 셀 번호. 없으면 -1 */
  nextCell(x: number, y: number): number {
    const w = this.grid.width;
    const i = y * w + x;
    let best = this.dist[i]!;
    let cell = -1;
    for (let k = 0; k < 8; k++) {
      const j = i + DX[k]! + DY[k]! * w;
      if (canStep(this.grid, x, y, k) && this.dist[j]! < best) {
        best = this.dist[j]!;
        cell = j;
      }
    }
    return cell;
  }

  private spread(): void {
    const { grid, dist } = this;
    const w = grid.width;
    while (heap.size) {
      const i = heap.pop();
      const d = heap.key;
      if (dist[i] !== d) continue;
      const x = i % w;
      const y = (i - x) / w;
      for (let k = 0; k < 8; k++) {
        if (!canStep(grid, x, y, k)) continue;
        const j = i + DX[k]! + DY[k]! * w;
        const nd = d + (k < 4 ? STRAIGHT : DIAGONAL);
        if (nd < dist[j]!) {
          dist[j] = nd;
          heap.push(nd, j);
        }
      }
    }
  }
}

/** 대각선은 양옆 셀이 모두 열려 있어야 한다(모서리 통과 금지). */
function canStep(grid: Grid, x: number, y: number, k: number): boolean {
  const dx = DX[k]!;
  const dy = DY[k]!;
  if (!grid.walkable(x + dx, y + dy)) return false;
  return k < 4 || (grid.walkable(x + dx, y) && grid.walkable(x, y + dy));
}
