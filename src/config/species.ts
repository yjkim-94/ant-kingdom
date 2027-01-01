export interface Species {
  id: string;
  name: string;
  about: string;
  ready: boolean;
}
// 특성 차이는 MVP 이후에 넣는다. 고를 수 있는 종족은 하나다.
export const SPECIES: readonly Species[] = [
  { id: "brown", name: "갈색 숲개미", about: "숲 가장자리의 흙에 굴을 파고 씨앗과 잎, 수액을 모읍니다.", ready: true },
  { id: "black", name: "검은 큰개미", about: "몸집이 큰 종족", ready: false },
  { id: "red", name: "붉은 불개미", about: "무리가 큰 종족", ready: false },
];
