import { Container, Sprite, Texture } from "pixi.js";
import { Stage } from "../sim/brood";
import type { Colony } from "../sim/colony";
import { floorUnder } from "./field";
import { Rng } from "../sim/core/rng";

const PX = 56; // 그림 한 장의 크기
const SEEDS = ["#c98a45", "#a4622f", "#e0b26a", "#7c3b2a", "#8fae4a", "#b8433c"];

function bake(draw: (c: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PX;
  const c = canvas.getContext("2d")!;
  c.translate(PX / 2, PX / 2);
  draw(c);
  const t = Texture.from(canvas, true);
  t.source.autoGenerateMipmaps = true;
  t.source.updateMipmaps();
  return t;
}
function oval(c: CanvasRenderingContext2D, rx: number, ry: number, fill: string, line: string, x = 0, y = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, 7);
  c.fillStyle = fill;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = line;
  c.stroke();
  c.beginPath();
  c.ellipse(x - rx * 0.25, y - ry * 0.4, rx * 0.4, ry * 0.2, 0, 0, 7);
  c.fillStyle = "#ffffff66";
  c.fill();
}
const TEXTURES = () => ({
  seeds: SEEDS.map((color) => bake((c) => oval(c, 20, 14, color, "#4a2612"))),
  waste: ["#8a7a5c", "#5e6b4a", "#b9ae93"].map((color) => bake((c) => oval(c, 17, 9, color, "#2a1b10"))),
  egg: bake((c) => oval(c, 17, 12, "#f8f2e1", "#a8976f")),
  larva: bake((c) => {
    c.lineCap = "round";
    for (const [w, color] of [[19, "#a58a5c"], [15, "#efe0bd"]] as const) {
      c.lineWidth = w;
      c.strokeStyle = color;
      c.beginPath();
      c.arc(0, 9, 14, Math.PI * 1.05, Math.PI * 1.95);
      c.stroke();
    }
    c.lineWidth = 1.5;
    c.strokeStyle = "#c9b283";
    for (const a of [1.25, 1.42, 1.6, 1.77]) {
      c.beginPath();
      c.moveTo(Math.cos(a * Math.PI) * 8, 9 + Math.sin(a * Math.PI) * 8);
      c.lineTo(Math.cos(a * Math.PI) * 20, 9 + Math.sin(a * Math.PI) * 20);
      c.stroke();
    }
  }),
  pupa: bake((c) => {
    oval(c, 22, 12, "#e3cc9b", "#8d6f40");
    c.strokeStyle = "#a88a55";
    c.lineWidth = 2;
    for (const x of [-9, 0, 9]) {
      c.beginPath();
      c.ellipse(x, 0, 3, 10, 0, -1.4, 1.4);
      c.stroke();
    }
  }),
});

interface Heap {
  sprites: Sprite[];
  share: number;
}

/** 알·유충·번데기와, 방에 쌓인 먹이·폐기물. 실제 수량을 따라 늘고 준다. */
export class ItemsView {
  /** 개미 뒤에 쌓인 것 */
  readonly heaps = new Container();
  /** 새끼는 여왕과 개미에 가리지 않게 앞에 그린다. */
  readonly brood = new Container();
  private readonly tex = TEXTURES();
  private readonly pool: Sprite[] = [];
  private food: Heap[] = [];
  private waste: Heap[] = [];
  private built = -1;

  constructor(private readonly colony: Colony) {}

  update(): void {
    const { brood, rooms, stock } = this.colony;
    if (this.built !== rooms.revision) this.layout();
    this.fill(this.food, stock.food / this.colony.foodCapacity);
    this.fill(this.waste, stock.waste / 80);

    let n = 0;
    for (const b of brood) {
      if (b.holder) continue; // 나르는 개미가 함께 그린다
      const s = (this.pool[n] ??= this.brood.addChild(new Sprite({ anchor: 0.5 })));
      n++;
      s.visible = true;
      s.texture = b.stage === Stage.Egg ? this.tex.egg : b.stage === Stage.Larva ? this.tex.larva : this.tex.pupa;
      const size = b.stage === Stage.Egg ? 0.95 : b.stage === Stage.Larva ? 1 + 0.45 * (b.age / 700) : 1.5;
      s.setSize(size, size);
      // 같은 칸에 놓인 것이 겹쳐 하나로 보이지 않게 조금씩 비킨다.
      s.position.set(b.x + ((b.id * 0.618) % 1) * 1.1 - 0.55, floorUnder(this.colony.world.grid, b) - 0.14 - ((b.id * 0.38) % 1) * 0.4);
      s.rotation = ((b.id * 0.27) % 1) * 0.8 - 0.4;
    }
    for (let k = n; k < this.pool.length; k++) this.pool[k]!.visible = false;
  }

  private layout(): void {
    const { rooms, world } = this.colony;
    this.built = rooms.revision;
    this.heaps.removeChildren().forEach((c) => c.destroy());
    const of = (kind: "storage" | "waste") => rooms.done.filter((c) => c.kind === kind);
    const stores = of("storage");
    const start = { x: world.start.x - 1, y: floorUnder(world.grid, world.start) - 0.95, w: 4, h: 1.6 };
    this.food = (stores.length ? stores : [start]).map((r) => this.heap(r, this.tex.seeds, 0.74));
    this.waste = of("waste").map((r) => this.heap(r, this.tex.waste, 0.8));
  }

  private heap(room: { x: number; y: number; w: number; h: number }, textures: Texture[], size: number): Heap {
    const rng = new Rng(room.x * 4099 + room.y);
    const w = room.w * 0.62;
    const h = room.h * 0.5;
    const sprites = Array.from({ length: Math.round(w * h * 11) }, () => {
      const t = rng.range(-1, 1);
      const up = rng.next() * (1 - Math.abs(t) ** 1.6) * h;
      const s = new Sprite({ texture: textures[rng.int(textures.length)]!, anchor: 0.5 });
      s.setSize(size * rng.range(0.85, 1.2), size * rng.range(0.85, 1.1));
      s.position.set(room.x + 0.5 + (t * w) / 2, room.y + 0.6 - up);
      s.rotation = rng.range(-1.5, 1.5);
      return { s, order: up + Math.abs(t) * h * 0.4 };
    })
      .sort((a, b) => a.order - b.order) // 바닥 가운데부터 쌓인다
      .map(({ s }) => this.heaps.addChild(s));
    return { sprites, share: -1 };
  }

  private fill(heaps: Heap[], share: number): void {
    for (const heap of heaps) {
      const n = share <= 0 ? 0 : Math.min(heap.sprites.length, Math.ceil(share * heap.sprites.length));
      if (heap.share === n) continue;
      heap.share = n;
      heap.sprites.forEach((s, k) => {
        s.visible = k < n;
      });
    }
  }
}
