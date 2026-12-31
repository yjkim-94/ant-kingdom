import { Sprite, Texture } from "pixi.js";

/** 여왕 주변의 따뜻한 빛 */
export function createGlow(size: number): Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const c = canvas.getContext("2d")!;
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,190,90,.42)");
  g.addColorStop(1, "rgba(255,170,70,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const s = new Sprite({ texture: Texture.from(canvas), anchor: 0.5, blendMode: "add" });
  s.setSize(size, size * 0.7);
  return s;
}
