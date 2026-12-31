import { Container, Sprite, Texture } from "pixi.js";
import type { PlannedChamber } from "../sim/world/nest";
import { Rng } from "../sim/core/rng";

const S = 40; // 한 칸의 픽셀 수
type Draw = (c: CanvasRenderingContext2D, x: number, y: number, r: number, n: number) => void;

const oval = (c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, tilt: number, fill: string, line: string) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, tilt, 0, 7);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 0.04;
  c.strokeStyle = line;
  c.stroke();
  c.beginPath();
  c.ellipse(x - rx * 0.25, y - ry * 0.35, rx * 0.4, ry * 0.22, tilt, 0, 7);
  c.fillStyle = "#ffffff55";
  c.fill();
};
const SEEDS = ["#c98a45", "#a4622f", "#e0b26a", "#7c3b2a", "#8fae4a", "#b8433c"];
const ITEMS: Partial<Record<PlannedChamber["kind"], Draw>> = {
  nursery: (c, x, y, r, n) =>
    n > 0.8
      ? oval(c, x, y, r * 1.9, r * 0.8, (n - 0.9) * 12, "#efe0bd", "#a58a5c") // 유충
      : oval(c, x, y, r * 0.95, r * 0.7, n * 3, "#f7f1df", "#b3a47f"), // 알
  storage: (c, x, y, r, n) => oval(c, x, y, r * 1.2, r * 0.85, n * 6, SEEDS[Math.floor(n * 97) % SEEDS.length]!, "#4a2612"),
  waste: (c, x, y, r, n) => oval(c, x, y, r, r * 0.6, n * 6, n > 0.5 ? "#4b3a2c" : "#66503a", "#2a1b10"),
};

/** 방의 쓰임을 알아볼 수 있게 바닥에 쌓인 것을 그린다. 실제 수량 연동은 M3에서 한다. */
export class PropsView {
  readonly view = new Container();
  constructor(chambers: readonly PlannedChamber[]) {
    for (const ch of chambers) {
      const draw = ITEMS[ch.kind];
      if (!draw) continue;
      const canvas = document.createElement("canvas");
      const w = ch.w * 0.62;
      const h = ch.h * 0.62;
      canvas.width = (w + 1) * S;
      canvas.height = (h + 1) * S;
      const c = canvas.getContext("2d")!;
      c.scale(S, S);
      const rng = new Rng(ch.x * 4099 + ch.y);
      const r = 0.27;
      // 산처럼 쌓이도록 위치를 무작위로 뽑고, 뒤(위)쪽부터 그린다.
      const items = Array.from({ length: Math.round(w * h * 7) }, () => {
        const t = rng.range(-1, 1);
        const pile = (1 - Math.abs(t) ** 1.6) * (0.75 + 0.25 * Math.sin(t * 5 + ch.x));
        return { x: w / 2 + 0.5 + (t * w) / 2, y: h + 0.5 - r - rng.next() * pile * h * 0.85, n: rng.next() };
      }).sort((p, q) => p.y - q.y);
      for (const { x, y, n } of items) draw(c, x, y, r * (0.8 + rng.next() * 0.45), n);
      const s = new Sprite(Texture.from(canvas));
      s.setSize(w + 1, h + 1);
      s.position.set(ch.x + 0.5 - (w + 1) / 2, ch.y + 0.75 - h - 0.5);
      this.view.addChild(s);
    }
  }
}
