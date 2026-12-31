import { Rectangle, Texture } from "pixi.js";
import { M0 } from "../config/m0";

/**
 * 개미 그림. 부위를 코드로 정의하고 시작할 때 프레임으로 굽는다.
 * 한 정의에서 모든 프레임이 나오므로 크기와 형태가 항상 일치한다.
 */
export const FRAME = { w: 160, h: 96, cx: 80, cy: 56 };
/** 그림 좌표에서 몸길이. 이 값으로 셀 단위 크기를 맞춘다. */
export const ART_LENGTH = 112;
export const ANT_SCALE = M0.ant.lengthCells / ART_LENGTH;

export type Load = "none" | "food" | "soil" | "brood" | "waste";
interface Pose {
  phase: number;
  walking: boolean;
  dig: boolean;
  load: Load;
  queen?: boolean;
}

const BODY = { light: "#a8573a", mid: "#74301d", dark: "#3a150d" };
const LEG = "#4d1f13";
const LEG_FAR = "#34140c";
// 엉덩관절 x, 발끝 x (몸 중심 기준). 앞·가운데·뒤
const LEGS = [
  { hip: 14, foot: 38 },
  { hip: 5, foot: 4 },
  { hip: -4, foot: -32 },
];
const GROUND = 30;

function blob(c: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  const g = c.createRadialGradient(-rx * 0.15, -ry * 0.5, 0, 0, 0, rx * 1.05);
  g.addColorStop(0, BODY.light);
  g.addColorStop(0.5, BODY.mid);
  g.addColorStop(1, BODY.dark);
  c.beginPath();
  c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 1.6;
  c.strokeStyle = "#220b06";
  c.stroke();
  c.beginPath();
  c.ellipse(-rx * 0.1, -ry * 0.55, rx * 0.45, ry * 0.15, 0, 0, Math.PI * 2);
  c.fillStyle = "#ffd9b044";
  c.fill();
  c.restore();
}

function legLine(c: CanvasRenderingContext2D, hx: number, hy: number, fx: number, fy: number, color: string): void {
  const kx = hx + (fx - hx) * 0.55;
  const ky = Math.min(hy, fy) - 13;
  c.strokeStyle = color;
  c.lineCap = c.lineJoin = "round";
  c.lineWidth = 4.2;
  c.beginPath();
  c.moveTo(hx, hy);
  c.lineTo(kx, ky);
  c.stroke();
  c.lineWidth = 2.8;
  c.beginPath();
  c.moveTo(kx, ky);
  c.lineTo(fx, fy);
  c.lineTo(fx + 4, fy + 1);
  c.stroke();
}

function legs(c: CanvasRenderingContext2D, p: Pose, far: boolean): void {
  LEGS.forEach((leg, i) => {
    // 세 발씩 번갈아 딛는 걸음
    const t = p.phase + ((i + (far ? 1 : 0)) % 2) * Math.PI;
    let fx = leg.foot + (far ? 5 : 0);
    let fy = GROUND - (far ? 5 : 0);
    if (p.walking) {
      fx += Math.cos(t) * 11;
      fy -= Math.max(0, -Math.sin(t)) * 8;
    } else if (p.dig && i === 0) {
      fx = 46 + Math.cos(t) * 8;
      fy = 8 + Math.sin(t) * 9;
    }
    legLine(c, leg.hip + (far ? 3 : 0), 4, fx, fy, far ? LEG_FAR : LEG);
  });
}

function gaster(c: CanvasRenderingContext2D, sway: number, queen: boolean): void {
  const rx = queen ? 35 : 23;
  const ry = queen ? 20 : 15;
  const x = queen ? -42 : -31;
  blob(c, x, -1 + sway, rx, ry, -0.12);
  c.strokeStyle = "#2a0e0788";
  c.lineWidth = 2;
  for (const k of queen ? [-0.55, -0.15, 0.25] : [-0.35, 0.15]) {
    c.beginPath();
    c.ellipse(x + rx * k, -1 + sway, 5, ry * Math.sqrt(1 - k * k) * 0.92, -0.12, -Math.PI / 2, Math.PI / 2);
    c.stroke();
  }
}

function thorax(c: CanvasRenderingContext2D, queen: boolean): void {
  blob(c, -7, 0, 6, 6);
  blob(c, 7, -3, queen ? 17 : 14, queen ? 12 : 9.5, 0.08);
}

function headPart(c: CanvasRenderingContext2D, p: Pose): void {
  const nod = p.dig ? Math.sin(p.phase) * 4 : Math.sin(p.phase * (p.walking ? 2 : 1)) * 0.8;
  c.save();
  c.translate(32, -5 + nod);
  c.rotate(p.dig ? 0.2 : 0.06);
  c.strokeStyle = LEG;
  c.lineWidth = 2.6;
  c.lineCap = c.lineJoin = "round";
  for (const s of [0, 1]) {
    const wave = Math.sin(p.phase + s * 1.7) * 3;
    c.beginPath();
    c.moveTo(5, -7);
    c.lineTo(11 + s * 4, -24 + wave * 0.4);
    c.quadraticCurveTo(20 + s * 5, -29 + wave, 30 + s * 3, -20 + wave + s * 3);
    c.stroke();
  }
  c.lineWidth = 3.6;
  c.beginPath();
  c.moveTo(11, 5);
  c.quadraticCurveTo(20, 6, 19, 12);
  c.moveTo(11, 2);
  c.quadraticCurveTo(23, 2, 23, 9);
  c.stroke();
  blob(c, 2, 0, 14, 12, 0.15);
  c.beginPath();
  c.ellipse(6, -3, 3.4, 4, 0, 0, 7);
  c.fillStyle = "#0d0504";
  c.fill();
  c.beginPath();
  c.arc(7, -4.6, 1.2, 0, 7);
  c.fillStyle = "#fff";
  c.fill();
  if (p.load === "food") {
    c.beginPath();
    c.moveTo(18, 9);
    c.bezierCurveTo(16, -12, 32, -24, 44, -26);
    c.bezierCurveTo(46, -10, 38, 8, 18, 9);
    c.fillStyle = "#7fb53d";
    c.fill();
    c.strokeStyle = "#3f6a1c";
    c.lineWidth = 1.8;
    c.stroke();
    c.beginPath();
    c.moveTo(19, 8);
    c.lineTo(40, -21);
    c.stroke();
  } else if (p.load !== "none") {
    c.beginPath();
    c.ellipse(27, 8, p.load === "soil" ? 9 : 13, 8, 0.4, 0, 7);
    c.fillStyle = p.load === "soil" ? "#8c5d38" : p.load === "brood" ? "#f8f2e1" : "#3a2a20";
    c.fill();
    c.strokeStyle = "#432815";
    c.lineWidth = 1.8;
    c.stroke();
  }
  c.restore();
}

export function drawAnt(c: CanvasRenderingContext2D, p: Pose): void {
  const queen = !!p.queen;
  legs(c, p, true);
  gaster(c, Math.sin(p.phase) * (queen ? 1.4 : 0.7), queen);
  thorax(c, queen);
  legs(c, p, false);
  headPart(c, p);
}

const TAU = Math.PI * 2;
const CLIPS = {
  walk: { n: 8, walking: true, dig: false, load: "none" },
  food: { n: 8, walking: true, dig: false, load: "food" },
  soil: { n: 8, walking: true, dig: false, load: "soil" },
  brood: { n: 8, walking: true, dig: false, load: "brood" },
  waste: { n: 8, walking: true, dig: false, load: "waste" },
  dig: { n: 8, walking: false, dig: true, load: "none" },
  idle: { n: 8, walking: false, dig: false, load: "none" },
} as const;
/** 여왕은 크게 보이므로 따로 더 촘촘하게 굽는다. */
export const QUEEN_DETAIL = 3;
export function bakeQueen(): { idle: Texture[]; walk: Texture[] } {
  const row = (walking: boolean) => {
    const canvas = document.createElement("canvas");
    canvas.width = FRAME.w * QUEEN_DETAIL * 4;
    canvas.height = FRAME.h * QUEEN_DETAIL * 2;
    const c = canvas.getContext("2d")!;
    c.scale(QUEEN_DETAIL, QUEEN_DETAIL);
    for (let f = 0; f < 8; f++) {
      c.save();
      c.beginPath();
      c.rect((f % 4) * FRAME.w, Math.floor(f / 4) * FRAME.h, FRAME.w, FRAME.h);
      c.clip();
      c.translate((f % 4) * FRAME.w + FRAME.cx, Math.floor(f / 4) * FRAME.h + FRAME.cy);
      drawAnt(c, { phase: (f / 8) * TAU, walking, dig: false, load: "none", queen: true });
      c.restore();
    }
    const source = mipmapped(canvas);
    const [w, h] = [FRAME.w * QUEEN_DETAIL, FRAME.h * QUEEN_DETAIL];
    return Array.from({ length: 8 }, (_, f) => new Texture({ source, frame: new Rectangle((f % 4) * w, Math.floor(f / 4) * h, w, h) }));
  };
  return { idle: row(false), walk: row(true) };
}
export type Clip = keyof typeof CLIPS;

export function bakeSheet(): Record<Clip, Texture[]> {
  const names = Object.keys(CLIPS) as Clip[];
  const canvas = document.createElement("canvas");
  canvas.width = FRAME.w * 8;
  canvas.height = FRAME.h * names.length;
  const c = canvas.getContext("2d")!;
  names.forEach((name, row) => {
    const clip = CLIPS[name];
    for (let f = 0; f < clip.n; f++) {
      c.save();
      c.beginPath();
      c.rect(f * FRAME.w, row * FRAME.h, FRAME.w, FRAME.h);
      c.clip();
      c.translate(f * FRAME.w + FRAME.cx, row * FRAME.h + FRAME.cy);
      drawAnt(c, { ...clip, phase: (f / clip.n) * TAU });
      c.restore();
    }
  });
  const source = mipmapped(canvas);
  return Object.fromEntries(
    names.map((name, row) => [
      name,
      Array.from(
        { length: CLIPS[name].n },
        (_, f) => new Texture({ source, frame: new Rectangle(f * FRAME.w, row * FRAME.h, FRAME.w, FRAME.h) }),
      ),
    ]),
  ) as Record<Clip, Texture[]>;
}

export type Part = "gaster" | "thorax" | "head" | "headFood" | "headSoil" | "leg" | "legFar";
/** 파츠 방식 비교용. 부위별 텍스처를 실행 중에 회전시켜 조립한다. */
export function bakeParts(): Record<Part, Texture> {
  const still: Pose = { phase: 0, walking: false, dig: false, load: "none" };
  const draw: Record<Part, (c: CanvasRenderingContext2D) => void> = {
    gaster: (c) => gaster(c, 0, false),
    thorax: (c) => thorax(c, false),
    head: (c) => headPart(c, still),
    headFood: (c) => headPart(c, { ...still, load: "food" }),
    headSoil: (c) => headPart(c, { ...still, load: "soil" }),
    leg: (c) => legLine(c, 0, 0, 10, 26, LEG),
    legFar: (c) => legLine(c, 0, 0, 10, 26, LEG_FAR),
  };
  const names = Object.keys(draw) as Part[];
  const canvas = document.createElement("canvas");
  canvas.width = FRAME.w * names.length;
  canvas.height = FRAME.h;
  const c = canvas.getContext("2d")!;
  names.forEach((name, i) => {
    c.save();
    c.translate(i * FRAME.w + FRAME.cx, FRAME.cy);
    draw[name](c);
    c.restore();
  });
  const source = mipmapped(canvas);
  return Object.fromEntries(
    names.map((name, i) => [name, new Texture({ source, frame: new Rectangle(i * FRAME.w, 0, FRAME.w, FRAME.h) })]),
  ) as Record<Part, Texture>;
}
export { LEGS };

function mipmapped(canvas: HTMLCanvasElement) {
  const source = Texture.from(canvas).source;
  source.autoGenerateMipmaps = true;
  source.style.mipmapFilter = "linear";
  source.updateMipmaps();
  return source;
}
