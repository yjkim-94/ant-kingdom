import type { TaskType } from "../sim/tasks/taskManager";

export type PolicyId = "balanced" | "food" | "breed" | "build" | "explore";
export interface Policy {
  name: string;
  about: string;
  /** 작업 우선순위에 곱하는 값 */
  weight: Partial<Record<TaskType, number>>;
  /** 산란 간격에 곱하는 값 */
  laying: number;
  /** 알을 낳을 때 새끼 한 마리 몫으로 남겨 둘 먹이 */
  reserve: number;
  /** 다음 방을 파기 시작하는 붐빔의 정도에 곱하는 값 */
  crowd: number;
  /** 살 수 있는 수에 곱하는 값. 1보다 크면 비좁게 지낸다 */
  density: number;
  /** 저장 용량에 곱하는 값 */
  packing: number;
  /** 먹이터 한 곳에 더 보내는 수 */
  foragers: number;
  /** 파는 속도에 곱하는 값 */
  digging: number;
  /** 한곳에서 함께 팔 수 있는 수에 더하는 값 */
  crew: number;
  /** 굴 안에서 주변 땅을 살피는 개미의 수 */
  scouts: number;
}

// 임시값. 방어 우선은 전투가 생길 때 더한다.
export const POLICIES: Record<PolicyId, Policy> = {
  balanced: {
    name: "균형",
    about: "모든 일을 고르게 합니다",
    weight: {},
    laying: 1,
    reserve: 0.6,
    crowd: 1,
    density: 1,
    packing: 1,
    foragers: 0,
    digging: 1,
    crew: 0,
    scouts: 0,
  },
  food: {
    name: "식량 우선",
    about: "채집을 늘리고 빽빽하게 쌓아 둡니다. 번식과 굴착은 느려집니다",
    weight: { forage: 1.9, dig: 0.55, explore: 1.2 },
    laying: 1.25,
    reserve: 1,
    crowd: 1.15,
    density: 0.9,
    packing: 1.3,
    foragers: 4,
    digging: 1,
    crew: -1,
    scouts: 0,
  },
  breed: {
    name: "번식 우선",
    about: "비좁아도 알을 자주 낳습니다. 먹이가 빨리 줄어듭니다",
    weight: { feed: 1.3, move: 1.3, forage: 1.3, dig: 0.8 },
    laying: 0.55,
    reserve: 0.3,
    crowd: 0.9,
    density: 1.3,
    packing: 1,
    foragers: 0,
    digging: 1,
    crew: 0,
    scouts: 0,
  },
  build: {
    name: "건설 우선",
    about: "여럿이 함께 빠르게 파고 다음 방을 일찍 시작합니다",
    weight: { dig: 1.9, haul: 1.1, forage: 0.75 },
    laying: 1.1,
    reserve: 0.7,
    crowd: 0.75,
    density: 0.9,
    packing: 1,
    foragers: 0,
    digging: 1.6,
    crew: 3,
    scouts: 0,
  },
  explore: {
    name: "탐험 우선",
    about: "굴 주변을 살펴 안개를 걷고 묻힌 자원을 찾습니다",
    weight: { explore: 3.2, dig: 0.9 },
    laying: 1,
    reserve: 0.6,
    crowd: 1,
    density: 1,
    packing: 1,
    foragers: 0,
    digging: 1,
    crew: 0,
    scouts: 4,
  },
};
