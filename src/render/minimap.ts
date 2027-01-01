import type { Rooms } from "../sim/rooms";
import { type Grid, Terrain } from "../sim/world/grid";

const rgb = (hex: number) => [hex >> 16, (hex >> 8) & 255, hex & 255];
const COLORS: Record<number, number[]> = {
  [Terrain.Sky]: rgb(0xa9cfae),
  [Terrain.Surface]: rgb(0x5f9540),
  [Terrain.Soil]: rgb(0x54351f),
  [Terrain.SoftSoil]: rgb(0x603d24),
  [Terrain.HardSoil]: rgb(0x482f20),
  [Terrain.Rock]: rgb(0x7d7971),
  [Terrain.Root]: rgb(0x7a5a38),
  [Terrain.Water]: rgb(0x4f93a8),
  [Terrain.Deposit]: rgb(0xe8a33a),
};
const DUG = rgb(0xb98555);
const HIDDEN = rgb(0x1b120c);
const ROOMS = { storage: "#ff9d3c", nursery: "#fff0cf", rest: "#a9ad6a", waste: "#77695a", queen: "" } as const;

/** 한 칸을 한 픽셀로 그린다. 확대는 CSS가 맡는다. 방은 색 점으로 표시한다. */
export function paintMinimap(ctx: CanvasRenderingContext2D, grid: Grid, rooms: Rooms): void {
  const image = ctx.createImageData(grid.width, grid.height);
  for (let i = 0; i < grid.terrain.length; i++) {
    const c = !grid.explored[i] ? HIDDEN : grid.dug[i] ? DUG : COLORS[grid.terrain[i]!]!;
    image.data.set([c[0]!, c[1]!, c[2]!, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
  for (const r of rooms.done) {
    if (!ROOMS[r.kind]) continue;
    ctx.fillStyle = ROOMS[r.kind];
    ctx.fillRect(r.x - 1, r.y - 2, 3, 3);
  }
}
