// M0 임시값. 밸런스 확정값이 아니며 측정 결과에 따라 바꾼다.
export const M0 = {
  world: { width: 96, height: 64, surfaceY: 8 },
  tickRate: 20,
  /** 한 프레임에 처리할 최대 틱. 넘치면 밀린 시간을 버리고 dropped로 센다. */
  maxTicksPerFrame: 8,
  ant: {
    speedMin: 2.4, // 셀/초
    speedMax: 3.6,
    separationRadius: 0.8, // 셀
    diggerRatio: 0.15,
    /** 화면상 몸길이(셀) */
    lengthCells: 1.7,
  },
  render: { texelsPerCell: 24, chunkCells: 16, maxResolution: 2 },
  bench: { warmupMs: 1000, sampleMs: 5000, counts: [100, 500, 1000] },
} as const;
