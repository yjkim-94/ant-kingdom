import type { Grid } from "../world/grid";

export const UNREACHABLE = 0xffff;
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];
const STRAIGHT = 5;
const DIAGONAL = 7;

/** 목적지 하나까지의 거리장. 같은 목적지로 가는 모든 개미가 함께 쓴다. */
export class DistanceField {
  readonly dist: Uint16Array;
  private builtVersion = -1;
  constructor(
    private readonly grid: Grid,
    readonly tx: number,
    readonly ty: number,
  ) {
    this.dist = new Uint16Array(grid.width * grid.height);
  }

  /** 지형이 바뀐 경우에만 다시 계산한다. */
  refresh(): boolean {
    if (this.builtVersion === this.grid.version) return false;
    this.builtVersion = this.grid.version;
    const { grid, dist } = this;
    const w = grid.width;
    dist.fill(UNREACHABLE);
    if (!grid.walkable(this.tx, this.ty)) return true;
    // 간선 비용이 최대 7이므로 버킷 8개를 돌려 쓰는 다익스트라
    const buckets: number[][] = Array.from({ length: DIAGONAL + 1 }, () => []);
    const start = grid.index(this.tx, this.ty);
    dist[start] = 0;
    buckets[0]!.push(start);
    let pending = 1;
    for (let d = 0; pending > 0; d++) {
      const bucket = buckets[d % buckets.length]!;
      while (bucket.length) {
        const i = bucket.pop()!;
        pending--;
        if (dist[i] !== d) continue;
        const x = i % w;
        const y = (i - x) / w;
        for (let k = 0; k < 8; k++) {
          if (!canStep(grid, x, y, k)) continue;
          const j = i + DX[k]! + DY[k]! * w;
          const nd = d + (k < 4 ? STRAIGHT : DIAGONAL);
          if (nd < dist[j]!) {
            dist[j] = nd;
            buckets[nd % buckets.length]!.push(j);
            pending++;
          }
        }
      }
    }
    return true;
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
}

/** 대각선은 양옆 셀이 모두 열려 있어야 한다(모서리 통과 금지). */
function canStep(grid: Grid, x: number, y: number, k: number): boolean {
  const dx = DX[k]!;
  const dy = DY[k]!;
  if (!grid.walkable(x + dx, y + dy)) return false;
  return k < 4 || (grid.walkable(x + dx, y) && grid.walkable(x, y + dy));
}
