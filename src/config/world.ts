// M1 임시값. 월드 크기는 휴대폰 실측 후 확정한다.
export const WORLD = {
  width: 96,
  height: 64,
  surfaceY: 8,
  start: { rx: 3.6, ry: 2.5, clearRadius: 8, revealRadius: 11, surfaceReveal: 16 },
  /** 시작 방에서 지표까지 반드시 비워 두는 길의 반폭 */
  corridorHalfWidth: 2.2,
  rocks: { count: 32, min: 0.8, max: 2.6 },
  roots: { count: 8, minLength: 6, maxLength: 17 },
  waters: { count: 3 },
  deposits: { count: 8, nearMin: 10, nearMax: 14, spacing: 10 },
  hardness: { soft: 84, hard: 158 },
  digRevealRadius: 5,
  /** 통과 조건: 팔 수 있는 흙 중 시작 방에서 이어진 비율 */
  minReachable: 0.95,
  maxAttempts: 30,
} as const;
