import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import type { Grid } from "../sim/world/grid";
import { type Ants, Job, Load } from "../sim/ants/ants";
import type { Queen } from "../sim/colony";
import type { queenStand } from "./field";
import { ANT_SCALE, bakeParts, bakeQueen, bakeSheet, type Clip, FRAME, LEGS, type Part, QUEEN_ART } from "./antArt";

export type AntMode = "sheet" | "parts";
/** 그림에서 구분하는 동작 */
const Act = { Walk: 0, CarryFood: 1, CarrySoil: 2, CarryBrood: 3, CarryWaste: 4, Dig: 5, Pause: 6 } as const;
const CARRY = { [Load.None]: Act.Walk, [Load.Food]: Act.CarryFood, [Load.Soil]: Act.CarrySoil, [Load.Special]: Act.CarrySoil, [Load.Brood]: Act.CarryBrood, [Load.Waste]: Act.CarryWaste };
function actOf(a: Ants, i: number): number {
  if (a.job[i] === Job.Dig && a.working[i]) return Act.Dig;
  if (a.load[i]) return CARRY[a.load[i] as keyof typeof CARRY];
  if (!a.working[i]) return Act.Walk;
  return a.job[i] === Job.Rest ? Act.Pause : Act.Dig;
}
const CLIP: Clip[] = ["walk", "food", "soil", "brood", "waste", "dig", "idle"];
const HEAD: Part[] = ["head", "headFood", "headSoil", "headSoil", "headSoil", "head", "head"];
const TAU = Math.PI * 2;

/** 시뮬레이션을 읽기만 하며 개미를 그린다. */
export class AntView {
  readonly view = new Container();
  private readonly workers = new Container();
  /** 짐을 든 개미. 좁은 통로에서도 짐이 가리지 않게 위에 그린다. */
  private readonly porters = new Container();
  /** 디딜 바닥이 없는 통로에서 여왕을 받치는 흙 선반 */
  private readonly ledge = new Graphics();
  private ledgeKey = "";
  /** 겹친 행렬을 풀기 위해 그릴 때만 옆으로 옮긴 거리 */
  private aside = new Float32Array(0);
  private readonly sheet = bakeSheet();
  private readonly parts = bakeParts();
  private roots: Container[] = [];
  private flip = new Int8Array(0);
  private phase = new Float32Array(0);
  private distance = new Float32Array(0);
  private mode: AntMode = "sheet";
  private readonly royal = bakeQueen();
  private readonly queen: Sprite;

  constructor(private readonly grid: Grid) {
    // 여왕은 항상 일꾼 앞에 그린다.
    this.queen = new Sprite({ texture: this.royal.idle[0]!, anchor: QUEEN_ART.anchor });
    this.queen.scale.set(QUEEN_ART.scale);
    this.view.addChild(this.ledge, this.workers, this.porters, this.queen);
  }

  /** 늘거나 준 만큼만 개미 그림을 더하고 뺀다. */
  resize(count: number): void {
    while (this.roots.length > count) this.roots.pop()!.destroy({ children: true });
    if (this.flip.length < count) {
      const size = Math.max(64, count * 2);
      const grown = <T extends Int8Array | Float32Array>(old: T, next: T): T => {
        next.set(old);
        return next;
      };
      this.flip = grown(this.flip, new Int8Array(size).fill(1));
      this.phase = Float32Array.from({ length: size }, (_, i) => (i * 2.399) % TAU);
      this.distance = grown(this.distance, new Float32Array(size));
      this.aside = grown(this.aside, new Float32Array(size));
    }
    while (this.roots.length < count) {
      const root = this.mode === "sheet" ? this.sprite(this.sheet.walk[0]!) : this.assemble();
      this.roots.push(this.workers.addChild(root));
    }
  }
  setMode(mode: AntMode): void {
    this.mode = mode;
    this.resize(0);
  }

  /** stand: 여왕을 세울 자리. alpha: 직전 틱과 현재 틱 사이의 보간 비율 */
  draw(s: Ants, queen: Queen, stand: ReturnType<typeof queenStand>, alpha: number, timeMs: number): void {
    this.resize(s.count);
    const gap = Math.hypot(stand.x - this.queen.x, stand.y - this.queen.y);
    this.queen.texture = gap > 0.04 ? frame(this.royal.walk, timeMs / 110) : frame(this.royal.idle, timeMs / 125);
    // 여왕은 몇 틱에 한 번 움직이므로 화면에서는 부드럽게 따라간다.
    const pull = gap > 7 ? 1 : 0.08;
    this.queen.x += (stand.x - this.queen.x) * pull;
    this.queen.y += (stand.y - this.queen.y) * pull;
    this.drawLedge(stand);
    this.queen.scale.x = Math.cos(queen.heading) < 0 ? -QUEEN_ART.scale : QUEEN_ART.scale;
    for (let i = 0; i < this.roots.length; i++) {
      const root = this.roots[i]!;
      const dx = s.x[i]! - s.prevX[i]!;
      const dy = s.y[i]! - s.prevY[i]!;
      root.x = s.prevX[i]! + dx * alpha;
      root.y = s.prevY[i]! + dy * alpha;
      const h = s.heading[i]!;
      // 번호마다 다른 만큼 옆으로 비켜 그린다. 벽에 닿으면 덜 비킨다.
      let want = (((s.id[i]! * 0.618) % 1) - 0.5) * 0.9;
      const nx = -Math.sin(h);
      const ny = Math.cos(h);
      for (let k = 0; k < 3; k++) {
        const reach = want + Math.sign(want) * 0.35;
        if (this.grid.walkable(Math.floor(root.x + nx * reach), Math.floor(root.y + ny * reach))) break;
        want = k === 2 ? 0 : want / 2;
      }
      this.aside[i] = this.aside[i]! + (want - this.aside[i]!) * 0.15;
      root.x += nx * this.aside[i]!;
      root.y += ny * this.aside[i]!;
      const cos = Math.cos(h);
      // 수직으로 움직일 때 좌우가 깜박이지 않도록 여유를 둔다.
      if (cos > 0.25) this.flip[i] = 1;
      else if (cos < -0.25) this.flip[i] = -1;
      root.rotation = h;
      const size = ANT_SCALE * s.size[i]! * 0.92;
      root.scale.set(size, size * this.flip[i]!);
      const act = actOf(s, i);
      const moving = act <= Act.CarryWaste;
      // 발걸음은 실제 이동 거리에 맞춰 미끄러짐을 줄인다.
      const phase = moving ? this.phase[i]! + this.distance[i]! + Math.hypot(dx, dy) * alpha * STRIDE : act === Act.Pause ? (timeMs / 380) * (0.8 + 0.4 * ((i * 0.618) % 1)) + i : timeMs / 90 + i;
      const layer = s.load[i] ? this.porters : this.workers;
      if (root.parent !== layer) layer.addChild(root);
      // 개체마다 조금 다른 색으로 겹쳐도 한 덩어리로 보이지 않게 한다.
      root.tint = TINTS[s.id[i]! % TINTS.length]!;
      if (this.mode === "sheet") (root as Sprite).texture = frame(this.sheet[CLIP[act]!], (phase / TAU) * 8);
      else this.pose(root, act, phase);
    }
  }

  private drawLedge({ firm, left, right, y }: ReturnType<typeof queenStand>): void {
    this.ledge.visible = !firm;
    const key = `${left},${right},${y}`;
    if (firm || key === this.ledgeKey) return;
    this.ledgeKey = key;
    const [x0, x1] = [left - 0.35, right + 0.35];
    const n = 14;
    const at = (k: number) => x0 + ((x1 - x0) * k) / n;
    // 양끝은 두껍고 가운데는 얇으며, 아랫면은 울퉁불퉁하다.
    const under = (k: number) => y + 0.5 + 0.45 * Math.abs((2 * k) / n - 1) ** 2 + 0.12 * Math.sin(k * 2.3 + left);
    const g = this.ledge.clear();
    g.moveTo(x0, y - 0.04);
    g.lineTo(x1, y - 0.04);
    for (let k = n; k >= 0; k--) g.lineTo(at(k), under(k));
    g.closePath().fill(0x6a452b);
    g.moveTo(x0, under(0));
    for (let k = 1; k <= n; k++) g.lineTo(at(k), under(k));
    g.stroke({ color: 0x2e1a10, width: 0.12 });
    g.moveTo(x0, y).lineTo(x1, y).stroke({ color: 0xcc965c, width: 0.1 });
  }

  /** 화면에 그린 위치 */
  at(i: number): { x: number; y: number } {
    return this.roots[i]!.position;
  }

  /** 틱이 끝날 때마다 걸은 거리를 누적한다. */
  onTick(s: Ants): void {
    for (let i = 0; i < s.count; i++)
      this.distance[i] = (this.distance[i]! + Math.hypot(s.x[i]! - s.prevX[i]!, s.y[i]! - s.prevY[i]!) * STRIDE) % TAU;
  }

  private pose(root: Container, act: number, phase: number): void {
    const kids = root.children as Sprite[];
    const moving = act <= Act.CarryWaste;
    for (let k = 0; k < 6; k++) {
      const leg = kids[k < 3 ? k : k + 2]!;
      const t = phase + (k % 2) * Math.PI;
      const rest = (k < 3 ? -1 : 1) * [-0.45, 0.2, 0.85][k % 3]!;
      leg.rotation = rest + (moving ? Math.sin(t) * 0.32 : act === Act.Dig && k % 3 === 0 ? Math.sin(t) * 0.6 - 0.5 : 0);
    }
    kids[3]!.rotation = Math.sin(phase) * 0.03;
    const head = kids[8]!;
    head.texture = this.parts[HEAD[act]!];
    head.rotation = Math.sin(phase) * (act === Act.Dig ? 0.12 : 0.03);
  }

  private assemble(): Container {
    const root = new Container();
    const leg = (part: Part, i: number) => {
      const s = this.sprite(this.parts[part]);
      s.position.set(LEGS[i]!.hip, 0);
      return s;
    };
    root.addChild(
      ...[0, 1, 2].map((i) => leg("legFar", i)),
      this.sprite(this.parts.gaster),
      this.sprite(this.parts.thorax),
      ...[0, 1, 2].map((i) => leg("leg", i)),
      this.sprite(this.parts.head),
    );
    return root;
  }

  private sprite(texture: Texture): Sprite {
    return new Sprite({ texture, anchor: { x: FRAME.cx / FRAME.w, y: FRAME.cy / FRAME.h } });
  }
}

const TINTS = [0xffffff, 0xe6cfc4, 0xcdb0a6, 0xf6e0d2, 0xd8bdb0];
/** 한 셀을 걸을 때 진행되는 걸음 위상(라디안) */
const STRIDE = 9;
function frame(clip: Texture[], t: number): Texture {
  return clip[((Math.floor(t) % clip.length) + clip.length) % clip.length]!;
}
