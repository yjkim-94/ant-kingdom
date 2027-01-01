// 임시값. 행동 규칙의 근거는 docs/개미-생태-조사.md 3장과 6.2를 본다.
export const COLONY = {
  /** 동시에 일하는 개미의 최대 비율. 나머지는 쉬면서 빈자리를 채운다. */
  activeShare: 0.55,
  /** 먹이가 이 비율(일꾼 한 마리당)보다 적으면 쉬던 개미까지 나선다 */
  hungry: { food: 0.5, activeShare: 0.85 },
  /** 작업을 다시 배정하는 간격(틱) */
  planEvery: 5,
  /** 실패한 작업을 다시 시도하기까지(틱) */
  retryAfter: 100,
  /** 쉬는 곳의 수. 늘리면 더 흩어지지만 길 계산이 늘어난다. */
  restHubs: 40,
  dig: {
    /** 보통 흙 한 칸에 걸리는 시간(틱) */
    ticks: 34,
    /** 한 번에 물고 나르는 흙의 칸 수 */
    carry: 3,
    /** 가까이 모여 함께 팔 수 있는 수 */
    crew: 3,
    crewRadius: 3,
    /** 굴착지가 붐빌 때 되돌아갈 확률. 불개미 모의실험의 0.34에서 시작한다. */
    retreat: 0.34,
    crowd: 5,
  },
  forage: { ticks: 30, perSource: 14 },
  haul: { ticks: 10 },
  priority: { entrance: 5, feed: 4.6, move: 3.4, forageLow: 4, forage: 2.5, dig: 3.2, grow: 2.9, haul: 3.2, explore: 1.5 },
  /** 식량이 이 비율보다 적으면 채집을 우선한다. */
  lowFood: 0.3,
  trail: { deposit: 1, halfLifeTicks: 1200, max: 20 },
  food: { sources: 7, min: 30, max: 90, regrowTicks: 50, spacing: 9 },
  sight: 6,
  /** 굴 안에서 살필 때 밝히는 거리 */
  scoutSight: 8,
} as const;

export const MOVE = {
  speedMin: 2.4, // 셀/초
  speedMax: 3.6,
  separation: 0.85,
  /** 쉬는 개미 사이의 간격 */
  restGap: 1.5,
  /** 진행 방향의 오른쪽으로 비켜 걷는 정도. 마주 오는 개미와 길이 갈린다. */
  laneMin: 0.25,
  laneMax: 0.75,
  /** 앞이 막혔을 때 줄어드는 최저 속도 비율. 0이면 정체가 풀리지 않는다. */
  slowest: 0.45,
} as const;
