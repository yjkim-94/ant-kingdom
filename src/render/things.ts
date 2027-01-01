import { Container, Graphics } from "pixi.js";
import { Load } from "../sim/ants/ants";
import { type Colony, Mark } from "../sim/colony";
import { Rng } from "../sim/core/rng";
import type { FoodSource } from "../sim/world/food";

/** 파기 표시, 바닥의 짐, 먹이터, 흙더미. 군체의 revision이 바뀔 때만 다시 그린다. */
export class ThingsView {
  /** 개미보다 뒤에 그릴 것 */
  readonly back = new Container();
  /** 안개 위에 그려야 하는 표시 */
  readonly marks = new Graphics();
  private readonly piles = new Graphics();
  private readonly ground = new Graphics();
  private drawn = -1;

  constructor(private readonly colony: Colony) {
    this.back.addChild(this.ground, this.piles);
  }

  update(): void {
    if (this.drawn === this.colony.revision) return;
    this.drawn = this.colony.revision;
    const { grid } = this.colony.world;
    const w = grid.width;

    this.marks.clear();
    this.colony.marks.forEach((on, i) => {
      if (on === Mark.Player) this.marks.roundRect((i % w) + 0.1, Math.floor(i / w) + 0.1, 0.8, 0.8, 0.2);
    });
    this.marks.fill({ color: 0xffd27a, alpha: 0.3 }).stroke({ color: 0xffe2a8, width: 0.07, alpha: 0.5 });
    this.colony.marks.forEach((on, i) => {
      if (on === Mark.Build) this.marks.rect(i % w, Math.floor(i / w), 1, 1);
    });
    this.marks.fill({ color: 0xffd27a, alpha: 0.26 });
    // 군체가 스스로 파려는 곳은 은은한 점으로만 보인다.
    this.colony.marks.forEach((on, i) => {
      if (on === Mark.Own) this.marks.circle((i % w) + 0.5, Math.floor(i / w) + 0.5, 0.14);
    });
    this.marks.fill({ color: 0xffd9a0, alpha: 0.32 });

    this.piles.clear();
    for (const p of this.colony.piles) {
      const rng = new Rng(p.cell * 31 + p.kind);
      const x = (p.cell % w) + 0.5;
      const y = Math.floor(p.cell / w) + 0.95;
      const n = Math.min(9, p.amount * 2);
      const color = p.kind === Load.Soil ? 0x7a4f2f : p.kind === Load.Food ? 0x7fb53d : p.kind === Load.Waste ? 0x3a2a20 : 0xe8a33a;
      for (let k = 0; k < n; k++)
        this.piles
          .circle(x + rng.range(-0.55, 0.55) * (1 - k / 12), y - 0.15 - (k / n) * Math.min(0.8, p.amount * 0.12), rng.range(0.14, 0.24))
          .fill(color)
          .stroke({ color: 0x2a170c, width: 0.04 });
    }

    this.ground.clear();
    this.mound(grid.surfaceY);
    for (const f of this.colony.foods) if (f.amount >= 1) this.food(f);
  }

  private mound(floor: number): void {
    const { mound } = this.colony;
    const at = (x: number) => mound[x] ?? 0;
    // 양이 늘수록 높아지지만 점점 더디게 쌓인다.
    const height = (x: number) => 0.42 * Math.sqrt(0.25 * at(x - 1) + 0.5 * at(x) + 0.25 * at(x + 1));
    for (let x = 0; x < mound.length; x++) {
      if (height(x) < 0.1) continue;
      let end = x;
      while (end < mound.length && height(end) >= 0.1) end++;
      this.ground.moveTo(x - 0.6, floor + 0.25);
      for (let k = x; k < end; k++)
        this.ground.quadraticCurveTo(k + 0.1, floor + 0.1 - height(k), k + 0.5, floor + 0.12 - (height(k) + height(k + 1)) / 2);
      this.ground.lineTo(end + 0.5, floor + 0.25).closePath().fill(0x7d5232).stroke({ color: 0x4a2e1a, width: 0.09 });
      const rng = new Rng(x + 7);
      for (let k = x; k < end; k++)
        for (let n = 0; n < 3; n++)
          this.ground.circle(k + rng.next(), floor + 0.1 - rng.next() * height(k) * 0.8, rng.range(0.08, 0.17)).fill(n % 2 ? 0x94653f : 0x64401f);
      x = end;
    }
  }

  private food(f: FoodSource): void {
    const g = this.ground;
    const rng = new Rng(f.id * 101);
    const size = 0.45 + 0.55 * Math.sqrt(f.amount / f.max);
    const base = f.y + 1.05;
    if (f.kind === "leaf") {
      for (let k = 0; k < 4; k++) {
        const s = (k % 2 ? 1 : -1) * size * rng.range(1.1, 1.7);
        const x = f.x + 0.5 + s * 0.12;
        const up = size * rng.range(0.8, 1.7);
        g.moveTo(x, base).bezierCurveTo(x + s * 0.2, base - up, x + s * 0.8, base - up * 1.1, x + s * 1.2, base - up * 0.7);
        g.bezierCurveTo(x + s * 0.9, base - up * 0.1, x + s * 0.4, base, x, base).fill(k % 2 ? 0x6fa539 : 0x8cc04c).stroke({ color: 0x3f6a1c, width: 0.07 });
      }
    } else if (f.kind === "seed") {
      const n = Math.ceil(12 * size);
      for (let k = 0; k < n; k++) {
        const t = rng.range(-1, 1);
        const x = f.x + 0.5 + t * 1.5 * size;
        const y = base - 0.2 - rng.next() * (1 - Math.abs(t)) * 1.1 * size;
        g.ellipse(x, y, 0.3, 0.2).fill([0xc98a45, 0xa4622f, 0xe0b26a, 0xb8433c][k % 4]!).stroke({ color: 0x4a2612, width: 0.05 });
      }
    } else {
      for (let k = 0; k < 4; k++) {
        const r = size * rng.range(0.28, 0.5);
        const x = f.x + 0.5 + (k - 1.5) * 0.55 * size;
        g.circle(x, base - r, r).fill({ color: 0xf0a92e, alpha: 0.88 }).stroke({ color: 0x9a5a10, width: 0.06 });
        g.circle(x - r * 0.3, base - r * 1.35, r * 0.25).fill({ color: 0xffffff, alpha: 0.7 });
      }
    }
  }
}
