// 임시값. npm run balance로 조정한다. 실제 기간을 줄이되 단계 사이의 비율만 참고했다.
// 1초 = 20틱
export const LIFE = {
  /** 알, 유충, 번데기 기간(틱) */
  stages: [500, 700, 600] as const,
  /** 유충이 다 자라는 데 필요한 먹이 */
  larvaFood: 2,
  /** 첫 일꾼은 작고 빨리 자란다. */
  first: { count: 5, speed: 1.7, size: 0.8 },
  /** 일꾼의 수명(틱) */
  lifespan: { min: 22000, max: 34000 },
  hunger: {
    /** 배부른 상태에서 완전히 배고파질 때까지의 시간(틱). 실제로는 eatAt에서 먹으므로 그 비율만큼 자주 먹는다 */
    perFood: 4200,
    /** 이만큼 배고프면 쉴 때 먹는다 */
    eatAt: 0.5,
    /** 일을 멈추고 돌아온다 */
    quitAt: 0.9,
    /** 굶어 죽는다 */
    starveAt: 1.6,
  },
  queen: {
    /** 날개 근육 등 몸에 비축한 양분. 첫 유충을 혼자 키우는 데 쓴다. */
    reserve: 12,
    /** 일꾼이 하나도 없을 때 비축분이 조금씩 되살아나는 간격(틱). 왕국이 끝나 버리지 않게 한다. */
    recover: 1200,
    layEvery: 75,
    firstLayEvery: 50,
    perFood: 900,
    speed: 0.035,
  },
  /** 시작 방에서 돌볼 수 있는 새끼 수와, 육아실 한 칸이 더하는 수 */
  brood: { base: 8, perCell: 0.55 },
  /** 살 수 있는 개미 수 = base + 칸 수 × 그 칸의 값. 통로보다 방이, 방 중에서는 휴게실이 많이 재운다 */
  housing: { base: 8, tunnel: 0.18, room: 0.31, rest: 0.5 },
  /** 폐기물방 없이 일꾼이 이만큼 넘으면 둥지가 지저분해져 산란이 느려진다 */
  dirty: { workers: 100, laying: 1.15 },
  storage: { base: 40, perCell: 2.4 },
  /** 이 비율만큼 차면 다음 방을 판다 */
  grow: { crowd: 0.72, food: 0.9, workers: 4 },
  /** 나이에 따라 어울리는 일(수명 대비 비율). 젊을수록 안쪽 일을 맡는다. */
  prefer: { feed: 0.12, move: 0.15, dig: 0.4, haul: 0.45, explore: 0.8, forage: 0.75 },
  preferWeight: 22,
} as const;
