import { type Grid, Terrain } from "../sim/world/grid";

const rgb = (hex: number) => [hex >> 16, (hex >> 8) & 255, hex & 255];
const COLORS: Record<number, number[]> = {
  [Terrain.Sky]: rgb(0x9cc7b4),
  [Terrain.Surface]: rgb(0x5f9540),
  [Terrain.Soil]: rgb(0x5d3d26),
  [Terrain.SoftSoil]: rgb(0x6e472a),
  [Terrain.HardSoil]: rgb(0x4d3a2e),
  [Terrain.Rock]: rgb(0x8b867e),
  [Terrain.Root]: rgb(0x90693f),
  [Terrain.Water]: rgb(0x4f93a8),
  [Terrain.Deposit]: rgb(0xe8a33a),
};
const DUG = rgb(0xe2ab6c);
const HIDDEN = rgb(0x1b120c);

/** 한 칸을 한 픽셀로 그린다. 확대는 CSS가 맡는다. */
export function paintMinimap(ctx: CanvasRenderingContext2D, grid: Grid): void {
  const image = ctx.createImageData(grid.width, grid.height);
  for (let i = 0; i < grid.terrain.length; i++) {
    const c = !grid.explored[i] ? HIDDEN : grid.dug[i] ? DUG : COLORS[grid.terrain[i]!]!;
    image.data.set([c[0]!, c[1]!, c[2]!, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
}
