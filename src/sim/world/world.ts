import type { Grid } from "./grid";

export interface Rock {
  x: number;
  y: number;
  r: number;
  tilt: number;
}
export interface Water {
  x: number;
  y: number;
  rx: number;
  ry: number;
}
/** 지표에서 내려오는 뿌리. 앞쪽 점이 굵다. */
export type Root = { x: number; y: number }[];
export interface Deposit {
  id: number;
  x: number;
  y: number;
}
export interface Features {
  rocks: Rock[];
  waters: Water[];
  roots: Root[];
  deposits: Deposit[];
}
export interface World extends Features {
  seed: number;
  /** 종족 번호. config/species.ts의 id */
  species: string;
  grid: Grid;
  start: { x: number; y: number };
}
