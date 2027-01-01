import { Container, Graphics, Sprite, Texture } from "pixi.js";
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
  private readonly foods: Sprite[] = [];
  private readonly husks: Sprite[] = [];
  private readonly huskArt = bakeHusk();
  private drawn = -1;

  constructor(private readonly colony: Colony) {
    this.back.addChild(this.piles);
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
    let dead = 0;
    for (const p of this.colony.piles) {
      if (p.kind === Load.Waste) {
        const s = (this.husks[dead] ??= this.back.addChild(new Sprite({ texture: this.huskArt, anchor: { x: 0.5, y: 1 } })));
        dead++;
        s.visible = true;
        s.setSize(1.5, 0.75);
        s.position.set((p.cell % w) + 0.5, Math.floor(p.cell / w) + 1);
        continue;
      }
      const rng = new Rng(p.cell * 31 + p.kind);
      const x = (p.cell % w) + 0.5;
      const y = Math.floor(p.cell / w) + 0.95;
      const n = Math.min(9, p.amount * 2);
      const color = p.kind === Load.Soil ? 0x7a4f2f : p.kind === Load.Food ? 0x7fb53d : 0xe8a33a;
      for (let k = 0; k < n; k++)
        this.piles
          .circle(x + rng.range(-0.55, 0.55) * (1 - k / 12), y - 0.15 - (k / n) * Math.min(0.8, p.amount * 0.12), rng.range(0.14, 0.24))
          .fill(color)
          .stroke({ color: 0x2a170c, width: 0.04 });
    }

    for (let k = dead; k < this.husks.length; k++) this.husks[k]!.visible = false;

    this.colony.foods.forEach((f, k) => {
      const s = (this.foods[k] ??= this.back.addChild(new Sprite({ texture: bakeFood(f), anchor: { x: 0.5, y: 1 } })));
      s.visible = f.amount >= 1;
      const size = 0.5 + 0.5 * Math.sqrt(f.amount / f.max);
      s.setSize(FOOD_W * size, FOOD_H * size);
      s.position.set(f.x + 0.5, f.y + 1.15);
    });
  }
}

/** 뒤집힌 죽은 개미 */
function bakeHusk(): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 120;
  canvas.height = 60;
  const c = canvas.getContext("2d")!;
  c.lineCap = c.lineJoin = "round";
  for (const [w, color] of [[6, "#1d0f08"], [3, "#5a3324"]] as const) {
    c.lineWidth = w;
    c.strokeStyle = color;
    for (const x of [46, 60, 74]) {
      c.beginPath();
      c.moveTo(x, 42);
      c.lineTo(x + (x - 60) * 0.7 + 4, 22);
      c.lineTo(x + (x - 60) * 0.4 - 3, 12);
      c.stroke();
    }
  }
  for (const [x, rx, ry] of [[30, 22, 13], [60, 14, 10], [86, 13, 11]] as const) {
    const g = c.createLinearGradient(0, 30, 0, 58);
    g.addColorStop(0, "#8a5f4b");
    g.addColorStop(1, "#4a2c1f");
    c.beginPath();
    c.ellipse(x, 44, rx, ry, 0, 0, 7);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = "#1d0f08";
    c.stroke();
  }
  const t = Texture.from(canvas, true);
  t.source.autoGenerateMipmaps = true;
  t.source.updateMipmaps();
  return t;
}

const FOOD_W = 5;
const FOOD_H = 3.4;
/** 먹이터 그림을 한 번 구워 쓴다. 양은 크기로 나타낸다. */
function bakeFood(f: FoodSource): Texture {
  const S = 48;
  const canvas = document.createElement("canvas");
  canvas.width = FOOD_W * S;
  canvas.height = FOOD_H * S;
  const c = canvas.getContext("2d")!;
  c.scale(S, S);
  c.translate(FOOD_W / 2, FOOD_H - 0.1);
  c.lineJoin = c.lineCap = "round";
  const rng = new Rng(f.id * 101);
  if (f.kind === "leaf") {
    for (const [angle, len] of [[-2.55, 1.9], [-0.6, 1.9], [-2.05, 2.3], [-1.1, 2.25], [-1.6, 2.1]] as const) {
      c.save();
      c.rotate(angle + rng.range(-0.1, 0.1));
      const wide = len * 0.27;
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(len * 0.25, -wide * 1.5, len * 0.75, -wide * 1.3, len, 0);
      c.bezierCurveTo(len * 0.75, wide * 1.1, len * 0.25, wide * 1.3, 0, 0);
      const g = c.createLinearGradient(0, -wide, 0, wide);
      g.addColorStop(0, "#a5d65c");
      g.addColorStop(1, "#4f8a29");
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = "#2f5214";
      c.lineWidth = 0.06;
      c.stroke();
      c.strokeStyle = "#d5eba0";
      c.lineWidth = 0.05;
      c.beginPath();
      c.moveTo(0.1, 0);
      c.lineTo(len * 0.9, 0);
      for (const t of [0.3, 0.5, 0.7]) for (const s of [-1, 1]) {
        c.moveTo(len * t, 0);
        c.lineTo(len * (t + 0.13), s * wide * 0.6);
      }
      c.stroke();
      c.restore();
    }
  } else if (f.kind === "seed") {
    const colors = ["#c98a45", "#a4622f", "#e0b26a", "#b8433c", "#8d5a2b"];
    const items = Array.from({ length: 30 }, () => {
      const t = rng.range(-1, 1);
      return { x: t * 1.9, y: -0.15 - rng.next() * (1 - Math.abs(t) ** 1.5) * 1.5 };
    }).sort((a, b) => a.y - b.y);
    for (const { x, y } of items) {
      c.save();
      c.translate(x, y);
      c.rotate(rng.range(-0.7, 0.7));
      c.beginPath();
      c.moveTo(-0.34, 0);
      c.quadraticCurveTo(0, -0.32, 0.36, 0);
      c.quadraticCurveTo(0, 0.3, -0.34, 0);
      c.fillStyle = colors[rng.int(colors.length)]!;
      c.fill();
      c.strokeStyle = "#3d1f0e";
      c.lineWidth = 0.05;
      c.stroke();
      c.strokeStyle = "#ffffff66";
      c.beginPath();
      c.moveTo(-0.15, -0.07);
      c.lineTo(0.1, -0.1);
      c.stroke();
      c.restore();
    }
  } else {
    for (const [x, r] of [[-1.15, 0.5], [1.2, 0.46], [-0.4, 0.72], [0.45, 0.6], [1.8, 0.28], [-1.8, 0.3]] as const) {
      const g = c.createRadialGradient(x - r * 0.3, -r * 1.3, r * 0.1, x, -r, r * 1.1);
      g.addColorStop(0, "#fff0b0");
      g.addColorStop(0.35, "#ffc64a");
      g.addColorStop(1, "#b9660f");
      c.beginPath();
      c.ellipse(x, -r * 0.9, r, r * 0.92, 0, 0, 7);
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = "#7a420a";
      c.lineWidth = 0.055;
      c.stroke();
      c.fillStyle = "#ffffffd0";
      c.beginPath();
      c.ellipse(x - r * 0.35, -r * 1.35, r * 0.22, r * 0.13, -0.5, 0, 7);
      c.fill();
    }
  }
  const t = Texture.from(canvas, true);
  t.source.autoGenerateMipmaps = true;
  t.source.updateMipmaps();
  return t;
}
