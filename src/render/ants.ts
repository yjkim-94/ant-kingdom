import { Container, Sprite, type Texture } from "pixi.js";
import { type Ants, Job, Load } from "../sim/ants/ants";
import { ANT_SCALE, bakeParts, bakeSheet, type Clip, FRAME, LEGS, type Part } from "./antArt";

export type AntMode = "sheet" | "parts";
/** 그림에서 구분하는 동작 */
const Act = { Walk: 0, CarryFood: 1, CarrySoil: 2, Dig: 3, Pause: 4 } as const;
function actOf(a: Ants, i: number): number {
  if (a.load[i]) return a.load[i] === Load.Food ? Act.CarryFood : Act.CarrySoil;
  if (!a.working[i]) return Act.Walk;
  return a.job[i] === Job.Rest ? Act.Pause : Act.Dig;
}
const CLIP: Clip[] = ["walk", "food", "soil", "dig", "idle"];
const HEAD: Part[] = ["head", "headFood", "headSoil", "head", "head"];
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
  private readonly queen: Sprite;

  /** 여왕은 M3에서 군체에 들어온다. 그 전에는 실험 화면에서만 위치를 받아 그린다. */
  constructor(queen?: { x: number; y: number }) {
    this.queen = this.sprite(this.sheet.queen[0]!);
    this.queen.visible = queen !== undefined;
    if (queen) this.queen.position.set(queen.x, queen.y);
    this.queen.scale.set(ANT_SCALE * 3.4);
    this.view.addChild(this.queen);
  }

  rebuild(count: number, mode: AntMode): void {
    this.mode = mode;
    for (const r of this.roots) r.destroy({ children: true });
    this.flip = new Int8Array(count).fill(1);
    this.phase = Float32Array.from({ length: count }, (_, i) => (i * 2.399) % TAU);
    this.distance = new Float32Array(count);
    this.roots = Array.from({ length: count }, () => {
      const root = mode === "sheet" ? this.sprite(this.sheet.walk[0]!) : this.assemble();
      this.view.addChild(root);
      return root;
    });
  }

  /** alpha: 직전 틱과 현재 틱 사이의 보간 비율 */
  draw(s: Ants, alpha: number, timeMs: number): void {
    this.queen.texture = frame(this.sheet.queen, timeMs / 380);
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
      root.scale.set(ANT_SCALE, ANT_SCALE * this.flip[i]!);
      const act = actOf(s, i);
      const moving = act <= Act.CarrySoil;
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
    const moving = act <= Act.CarrySoil;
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

/** 한 셀을 걸을 때 진행되는 걸음 위상(라디안) */
const STRIDE = 9;
function frame(clip: Texture[], t: number): Texture {
  return clip[((Math.floor(t) % clip.length) + clip.length) % clip.length]!;
}
