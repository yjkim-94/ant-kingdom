import { Container, Sprite, type Texture } from "pixi.js";
import { type Ants, Job, Load } from "../sim/ants/ants";
import type { Queen } from "../sim/colony";
import { ANT_SCALE, bakeParts, bakeQueen, bakeSheet, type Clip, FRAME, LEGS, type Part, QUEEN_DETAIL } from "./antArt";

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
  private readonly sheet = bakeSheet();
  private readonly parts = bakeParts();
  private roots: Container[] = [];
  private flip = new Int8Array(0);
  private phase = new Float32Array(0);
  private distance = new Float32Array(0);
  private mode: AntMode = "sheet";
  private readonly royal = bakeQueen();
  private readonly queen: Sprite;

  constructor() {
    this.queen = this.sprite(this.royal.idle[0]!);
    this.queen.scale.set(QUEEN_SCALE);
    this.view.addChild(this.queen);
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
    }
    while (this.roots.length < count) {
      const root = this.mode === "sheet" ? this.sprite(this.sheet.walk[0]!) : this.assemble();
      this.roots.push(this.view.addChild(root));
    }
  }
  setMode(mode: AntMode): void {
    this.mode = mode;
    this.resize(0);
  }

  /** alpha: 직전 틱과 현재 틱 사이의 보간 비율 */
  draw(s: Ants, queen: Queen, alpha: number, timeMs: number): void {
    this.resize(s.count);
    const walking = Math.abs(queen.x - this.queen.x) + Math.abs(queen.y - 0.2 - this.queen.y) > 0.002;
    this.queen.texture = walking ? frame(this.royal.walk, timeMs / 160) : frame(this.royal.idle, timeMs / 380);
    // 여왕은 몇 틱에 한 번 움직이므로 화면에서는 부드럽게 따라간다.
    const far = Math.hypot(queen.x - this.queen.x, queen.y - this.queen.y) > 3;
    this.queen.x += (queen.x - this.queen.x) * (far ? 1 : 0.2);
    this.queen.y += (queen.y - 0.2 - this.queen.y) * (far ? 1 : 0.2);
    this.queen.scale.x = Math.cos(queen.heading) < 0 ? -QUEEN_SCALE : QUEEN_SCALE;
    for (let i = 0; i < this.roots.length; i++) {
      const root = this.roots[i]!;
      const dx = s.x[i]! - s.prevX[i]!;
      const dy = s.y[i]! - s.prevY[i]!;
      root.x = s.prevX[i]! + dx * alpha;
      root.y = s.prevY[i]! + dy * alpha;
      const h = s.heading[i]!;
      const cos = Math.cos(h);
      // 수직으로 움직일 때 좌우가 깜박이지 않도록 여유를 둔다.
      if (cos > 0.25) this.flip[i] = 1;
      else if (cos < -0.25) this.flip[i] = -1;
      root.rotation = h;
      const size = ANT_SCALE * s.size[i]!;
      root.scale.set(size, size * this.flip[i]!);
      const act = actOf(s, i);
      const moving = act <= Act.CarryWaste;
      // 발걸음은 실제 이동 거리에 맞춰 미끄러짐을 줄인다.
      const phase = moving ? this.phase[i]! + this.distance[i]! + Math.hypot(dx, dy) * alpha * STRIDE : timeMs / 90 + i;
      if (this.mode === "sheet") (root as Sprite).texture = frame(this.sheet[CLIP[act]!], (phase / TAU) * 8);
      else this.pose(root, act, phase);
    }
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
      const rest = [-0.35, 0.3, 0.95][k % 3]!;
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
      s.position.set(LEGS[i]!.hip, 4);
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

const QUEEN_SCALE = (ANT_SCALE * 3) / QUEEN_DETAIL;
/** 한 셀을 걸을 때 진행되는 걸음 위상(라디안) */
const STRIDE = 9;
function frame(clip: Texture[], t: number): Texture {
  return clip[((Math.floor(t) % clip.length) + clip.length) % clip.length]!;
}
