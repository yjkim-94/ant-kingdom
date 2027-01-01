import { Rectangle, Texture } from "pixi.js";
import { M0 } from "../config/m0";

/**
 * 개미 그림. 부위를 코드로 정의하고 시작할 때 프레임으로 굽는다.
 * 한 정의에서 모든 프레임이 나오므로 크기와 형태가 항상 일치한다.
 */
export const FRAME = { w: 160, h: 96, cx: 76, cy: 48 };
/** 그림 좌표에서 몸길이. 이 값으로 셀 단위 크기를 맞춘다. */
export const ART_LENGTH = 112;
export const ANT_SCALE = M0.ant.lengthCells / ART_LENGTH;

export type Load = "none" | "food" | "soil" | "brood" | "waste";
interface Pose {
  phase: number;
  walking: boolean;
  dig: boolean;
  load: Load;
}

const BODY = { light: "#c26a45", mid: "#843721", dark: "#3d160d" };
const LEG = "#5a2415";
const LEG_FAR = "#3f190f";
// 비스듬히 위에서 본 자세: 다리를 몸 양옆으로 벌려, 어느 면을 걸어도 붙어 보인다.
const LEGS = [
  { hip: 15, foot: 40 },
  { hip: 6, foot: 5 },
  { hip: -3, foot: -34 },
];
const SPREAD = { near: 29, far: -25 };
type Ctx = CanvasRenderingContext2D;

function blob(c: Ctx, x: number, y: number, rx: number, ry: number, rot = 0, rimLight = true): void {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  const g = c.createRadialGradient(-rx * 0.2, -ry * 0.5, 0, 0, 0, rx * 1.08);
  g.addColorStop(0, BODY.light);
  g.addColorStop(0.48, BODY.mid);
  g.addColorStop(1, BODY.dark);
  c.beginPath();
  c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 1.8;
  c.strokeStyle = "#1d0905";
  c.stroke();
  if (rimLight) {
    c.beginPath();
    c.ellipse(0, 0, rx - 1.8, ry - 1.8, 0, Math.PI * 1.12, Math.PI * 1.75);
    c.lineWidth = 1.5;
    c.strokeStyle = "#ffc98766";
    c.stroke();
  }
  c.beginPath();
  c.ellipse(-rx * 0.15, -ry * 0.48, rx * 0.38, ry * 0.17, -0.1, 0, Math.PI * 2);
  c.fillStyle = "#ffe3c04d";
  c.fill();
  c.restore();
}

/** 마디마다 가늘어지는 다리 */
function legLine(c: Ctx, hx: number, hy: number, kx: number, ky: number, fx: number, fy: number, color: string, thick = 1): void {
  c.lineCap = c.lineJoin = "round";
  for (const [w, paint] of [[2.2, "#1d0905"], [0, color]] as const) {
    c.strokeStyle = paint;
    c.lineWidth = 4.2 * thick + w;
    c.beginPath();
    c.moveTo(hx, hy);
    c.lineTo(kx, ky);
    c.stroke();
    c.lineWidth = 2.6 * thick + w * 0.8;
    c.beginPath();
    c.moveTo(kx, ky);
    c.lineTo(fx, fy);
    c.lineTo(fx + 4 * thick, fy + Math.sign(fy - ky) * 1.5);
    c.stroke();
  }
}

function legs(c: Ctx, p: Pose, far: boolean): void {
  const side = far ? SPREAD.far : SPREAD.near;
  const sign = Math.sign(side);
  LEGS.forEach((leg, i) => {
    // 세 발씩 번갈아 딛는 걸음
    const t = p.phase + ((i + (far ? 1 : 0)) % 2) * Math.PI;
    let fx = leg.foot;
    let fy = side;
    if (p.walking) {
      fx += Math.cos(t) * 10;
      fy -= sign * Math.max(0, -Math.sin(t)) * 6;
    } else if (p.dig && i === 0) {
      fx = 50 + Math.cos(t) * 8;
      fy = sign * (11 + Math.sin(t) * 5);
    }
    const kx = leg.hip + (fx - leg.hip) * 0.45;
    const ky = sign * (Math.abs(side) * 0.68 + 1);
    legLine(c, leg.hip, sign * 3, kx, ky, fx, fy, far ? LEG_FAR : LEG);
  });
}

/** 마디가 나뉜 배 */
function gaster(c: Ctx, x: number, y: number, rx: number, ry: number, bands: number): void {
  blob(c, x, y, rx, ry, -0.06);
  for (let k = 1; k < bands; k++) {
    const t = 1 - (2 * k) / bands;
    const h = ry * Math.sqrt(1 - t * t) * 0.94;
    for (const [dx, w, color] of [[0, 2, "#260c06b0"], [-1.7, 1.2, "#d08a5580"]] as const) {
      c.lineWidth = w;
      c.strokeStyle = color;
      c.beginPath();
      c.ellipse(x + rx * t + dx, y, rx * 0.13, h, -0.06, -Math.PI / 2, Math.PI / 2);
      c.stroke();
    }
  }
}

/** 밑동에서 끝으로 좁아지는 턱 */
function jaws(c: Ctx, x: number, y: number, size: number, open: number): void {
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(x, y + s * size * 0.55);
    c.quadraticCurveTo(x + size * 1.25, y + s * size * (0.75 + open), x + size * 1.55, y + s * size * (0.12 + open * 0.5));
    c.quadraticCurveTo(x + size * 0.85, y + s * size * (0.35 + open * 0.6), x, y + s * size * 0.1);
    c.closePath();
    c.fillStyle = "#4a1c10";
    c.fill();
    c.lineWidth = 1.1;
    c.strokeStyle = "#1d0905";
    c.stroke();
  }
}

function antenna(c: Ctx, x: number, y: number, s: number, wave: number, size = 1): void {
  c.lineCap = c.lineJoin = "round";
  for (const [w, color] of [[4.2, "#1d0905"], [2.3, "#6b2c1a"]] as const) {
    c.strokeStyle = color;
    c.lineWidth = w * Math.sqrt(size);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 9 * size, y + s * (11 * size + wave * 0.4));
    c.quadraticCurveTo(x + 18 * size, y + s * (15 * size + wave), x + 28 * size, y + s * (9 * size + wave));
    c.stroke();
  }
}

function drawLoad(c: Ctx, load: Load): void {
  c.lineWidth = 1.8;
  if (load === "food") {
    c.beginPath();
    c.moveTo(18, 3);
    c.bezierCurveTo(18, -17, 34, -27, 52, -23);
    c.bezierCurveTo(54, -6, 42, 7, 18, 3);
    const g = c.createLinearGradient(20, -20, 46, 4);
    g.addColorStop(0, "#b2dc66");
    g.addColorStop(1, "#5f9a2c");
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = "#2f5214";
    c.stroke();
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(19, 2);
    c.quadraticCurveTo(32, -10, 48, -19);
    c.moveTo(29, -7);
    c.lineTo(31, -17);
    c.moveTo(36, -12);
    c.lineTo(44, -8);
    c.stroke();
  } else if (load === "soil") {
    for (const [x, y, r] of [[27, 1, 9], [33, 5, 6], [32, -5, 5.5]] as const) {
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fillStyle = "#a06d42";
      c.fill();
      c.strokeStyle = "#3b2211";
      c.stroke();
    }
    c.fillStyle = "#d3a06a88";
    c.beginPath();
    c.arc(25, -3, 3, 0, 7);
    c.fill();
  } else if (load === "brood") {
    c.beginPath();
    c.ellipse(32, 0, 14, 9.5, -0.15, 0, 7);
    c.fillStyle = "#fbf5e4";
    c.fill();
    c.strokeStyle = "#8d7a52";
    c.stroke();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.ellipse(28, -4, 5, 2, -0.15, 0, 7);
    c.fill();
  } else if (load === "waste") {
    c.beginPath();
    c.ellipse(32, 1, 13, 7, 0.2, 0, 7);
    c.fillStyle = "#3d2b20";
    c.fill();
    c.strokeStyle = "#170e08";
    c.stroke();
    c.strokeStyle = "#5d4331";
    c.beginPath();
    c.moveTo(27, 7);
    c.lineTo(22, 14);
    c.moveTo(35, 7);
    c.lineTo(38, 14);
    c.stroke();
  }
}

function headPart(c: Ctx, p: Pose): void {
  const nod = p.dig ? Math.sin(p.phase) * 3.5 : Math.sin(p.phase * (p.walking ? 2 : 1)) * 0.8;
  c.save();
  c.translate(32 + (p.dig ? nod : 0), p.dig ? 0 : nod);
  for (const s of [-1, 1]) antenna(c, 7, s * 5, s, Math.sin(p.phase + (s + 1) * 0.9) * 3);
  jaws(c, 12, 0, 7, p.load === "none" ? 0.12 + (p.dig ? 0.25 * Math.abs(Math.sin(p.phase)) : 0) : 0.35);
  drawLoad(c, p.load);
  blob(c, 2, 0, 14, 12.5);
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(6, s * 7.6, 3.8, 3, s * 0.35, 0, 7);
    c.fillStyle = "#0b0403";
    c.fill();
    c.beginPath();
    c.arc(7.2, s * 7.6 - 1.1, 1.1, 0, 7);
    c.fillStyle = "#fff";
    c.fill();
  }
  c.restore();
}

function thorax(c: Ctx): void {
  blob(c, -8, 0, 5.5, 5.5, 0, false);
  blob(c, 7, 0, 14.5, 9.5);
}

export function drawAnt(c: Ctx, p: Pose): void {
  c.beginPath();
  c.ellipse(0, 7, 46, 13, 0, 0, 7);
  c.fillStyle = "#1e0f0850";
  c.fill();
  legs(c, p, true);
  legs(c, p, false);
  gaster(c, -31, Math.sin(p.phase) * 0.7, 23, 14.5, 3);
  thorax(c);
  headPart(c, p);
}

/** 여왕은 옆모습으로 바닥에 선다. 크게 보이므로 따로 정성 들여 그린다. */
const QUEEN = { w: 210, h: 116, cx: 118, cy: 72 };
function drawQueen(c: Ctx, phase: number, walking: boolean): void {
  const breath = Math.sin(phase);
  const stride = (i: number, far: boolean) => (walking ? Math.cos(phase + ((i + (far ? 1 : 0)) % 2) * Math.PI) * 7 : 0);
  const lift = (i: number, far: boolean) => (walking ? Math.max(0, -Math.sin(phase + ((i + (far ? 1 : 0)) % 2) * Math.PI)) * 6 : 0);
  c.beginPath();
  c.ellipse(-16, 31, 58, 5, 0, 0, 7);
  c.fillStyle = "#1e0f084d";
  c.fill();
  const stand = [
    { hip: 20, knee: [34, 2], foot: [47, 31] },
    { hip: 6, knee: [4, 15], foot: [0, 32] },
    { hip: -7, knee: [-20, 9], foot: [-38, 31] },
  ] as const;
  stand.forEach((l, i) => legLine(c, l.hip + 4, 2, l.knee[0] + 7, l.knee[1] - 7, l.foot[0] + 9 + stride(i, true), l.foot[1] - 6 - lift(i, true), LEG_FAR, 1.05));
  // 배: 숨 쉬듯 조금 부푼다
  gaster(c, -58, 0 + breath * 0.5, 47 + breath * 0.9, 25 + breath * 0.8, 5);
  blob(c, -12, 3, 8, 9, 0, false);
  blob(c, 8, -2, 21, 15);
  // 떨어져 나간 날개의 자국
  for (const x of [1, 12]) {
    c.beginPath();
    c.ellipse(x, -12, 3.6, 1.9, -0.3, 0, 7);
    c.fillStyle = "#2a0e07";
    c.fill();
    c.beginPath();
    c.ellipse(x - 0.6, -13, 2.6, 0.8, -0.3, 0, 7);
    c.fillStyle = "#e3a06a";
    c.fill();
  }
  stand.forEach((l, i) => legLine(c, l.hip, 8, l.knee[0], l.knee[1] + 4, l.foot[0] + stride(i, false), l.foot[1] - lift(i, false), LEG, 1.25));
  c.save();
  c.translate(42, -7 + breath * 0.6);
  c.rotate(0.1);
  antenna(c, 6, -9, -1, breath * 2.4, 1.15);
  antenna(c, 9, -7, -0.72, Math.sin(phase + 1.4) * 2.4, 1.1);
  c.save();
  c.translate(13, 7);
  c.rotate(0.55);
  jaws(c, 0, 0, 7.5, 0.16);
  c.restore();
  blob(c, 2, 0, 17.5, 15, 0.12);
  c.beginPath();
  c.ellipse(8, -3, 4.4, 5.6, 0.1, 0, 7);
  c.fillStyle = "#0b0403";
  c.fill();
  c.beginPath();
  c.arc(9.4, -5.4, 1.7, 0, 7);
  c.fillStyle = "#fff";
  c.fill();
  c.restore();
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
const QUEEN_DETAIL = 2.5;
/** 여왕 그림을 놓을 기준점과, 한 칸에 맞추는 배율 */
export const QUEEN_ART = { anchor: { x: QUEEN.cx / QUEEN.w, y: (QUEEN.cy + 32) / QUEEN.h }, scale: (ANT_SCALE * 2.75) / QUEEN_DETAIL };
export function bakeQueen(): { idle: Texture[]; walk: Texture[] } {
  const clip = (walking: boolean, n: number) => {
    const across = 6;
    const canvas = document.createElement("canvas");
    const [w, h] = [QUEEN.w * QUEEN_DETAIL, QUEEN.h * QUEEN_DETAIL];
    canvas.width = w * across;
    canvas.height = h * Math.ceil(n / across);
    const c = canvas.getContext("2d")!;
    for (let f = 0; f < n; f++) {
      c.save();
      c.translate((f % across) * w, Math.floor(f / across) * h);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
      c.scale(QUEEN_DETAIL, QUEEN_DETAIL);
      c.translate(QUEEN.cx, QUEEN.cy);
      drawQueen(c, (f / n) * TAU, walking);
      c.restore();
    }
    const source = mipmapped(canvas);
    return Array.from({ length: n }, (_, f) => new Texture({ source, frame: new Rectangle((f % across) * w, Math.floor(f / across) * h, w, h) }));
  };
  return { idle: clip(false, 24), walk: clip(true, 12) };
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
/** 파츠 방식 비교용(성능 측정 화면). 부위별 텍스처를 실행 중에 회전시켜 조립한다. */
export function bakeParts(): Record<Part, Texture> {
  const still: Pose = { phase: 0, walking: false, dig: false, load: "none" };
  const draw: Record<Part, (c: Ctx) => void> = {
    gaster: (c) => gaster(c, -31, 0, 23, 14.5, 3),
    thorax: (c) => thorax(c),
    head: (c) => headPart(c, still),
    headFood: (c) => headPart(c, { ...still, load: "food" }),
    headSoil: (c) => headPart(c, { ...still, load: "soil" }),
    leg: (c) => legLine(c, 0, 0, 5, 17, 10, 26, LEG),
    legFar: (c) => legLine(c, 0, 0, 5, -14, 10, -22, LEG_FAR),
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
  // true: Pixi의 전역 보관함에 넣지 않는다. 화면을 다시 만들 때마다 그림이 쌓이지 않게 한다.
  const source = Texture.from(canvas, true).source;
  source.autoGenerateMipmaps = true;
  source.style.mipmapFilter = "linear";
  source.updateMipmaps();
  return source;
}
