import { Sprite, Texture } from "pixi.js";
import type { Grid } from "../sim/world/grid";
import { smooth } from "./field";

const W = 18;
const H = 12;
const T = 6;

/** 여왕 주변의 따뜻한 빛. 굴 안쪽만 비추고 흙과 돌은 물들이지 않는다. */
export class GlowView {
  readonly view: Sprite;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private key = "";

  constructor(private readonly grid: Grid) {
    const canvas = document.createElement("canvas");
    canvas.width = W * T;
    canvas.height = H * T;
    this.ctx = canvas.getContext("2d")!;
    this.image = this.ctx.createImageData(W * T, H * T);
    this.view = new Sprite({ texture: Texture.from(canvas, true), blendMode: "add" });
    this.view.setSize(W, H);
  }

  /** 여왕이 움직이거나 굴이 바뀌었을 때만 다시 굽는다. */
  update(x: number, y: number): void {
    const cx = Math.round(x * 2) / 2;
    const cy = Math.round(y * 2) / 2;
    const key = `${cx},${cy},${this.grid.opened.length}`;
    if (key === this.key) return;
    this.key = key;
    const left = cx - W / 2;
    const top = cy - H / 2 - 0.8;
    const { grid, image } = this;
    const open = (ix: number, iy: number) => (grid.walkable(ix, iy) && iy >= grid.surfaceY ? 1 : 0);
    for (let py = 0; py < H * T; py++)
      for (let px = 0; px < W * T; px++) {
        const wx = left + (px + 0.5) / T - 0.5;
        const wy = top + (py + 0.5) / T - 0.5;
        const ix = Math.floor(wx);
        const iy = Math.floor(wy);
        const u = wx - ix;
        const v = wy - iy;
        const hole = (open(ix, iy) * (1 - u) + open(ix + 1, iy) * u) * (1 - v) + (open(ix, iy + 1) * (1 - u) + open(ix + 1, iy + 1) * u) * v;
        const d = Math.hypot((px / T - W / 2) / (W / 2), (py / T - H / 2) / (H / 2));
        const light = smooth(1 - d) ** 1.3 * smooth(hole * 1.6 - 0.5);
        const o = (py * W * T + px) * 4;
        image.data[o] = 255;
        image.data[o + 1] = 176;
        image.data[o + 2] = 84;
        image.data[o + 3] = 92 * light;
      }
    this.ctx.putImageData(image, 0, 0);
    this.view.texture.source.update();
    this.view.position.set(left, top);
  }
}
