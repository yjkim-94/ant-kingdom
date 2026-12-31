import type { Grid } from "../world/grid";
import { DistanceField } from "./distanceField";

const LIMIT = 256;

/** 목적지별 거리장을 보관한다. 오래 안 쓴 것부터 버린다. */
export class Navigator {
  private readonly fields = new Map<number, DistanceField>();
  constructor(private readonly grid: Grid) {}

  to(cell: number): DistanceField {
    let f = this.fields.get(cell);
    if (f) this.fields.delete(cell);
    else {
      f = new DistanceField(this.grid, cell % this.grid.width, Math.floor(cell / this.grid.width));
      if (this.fields.size >= LIMIT) this.fields.delete(this.fields.keys().next().value!);
    }
    this.fields.set(cell, f);
    f.refresh();
    return f;
  }
}
