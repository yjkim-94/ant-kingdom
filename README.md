# ANT KINGDOM

지하 개미 왕국 시뮬레이션. 현재 단계는 M0(기술 검증)이며 게임 플레이는 아직 없다.

```bash
npm install
npm run dev          # 개발 서버
npm test             # 시뮬레이션 테스트
npm run e2e          # 브라우저 테스트
npm run build        # 배포용 빌드(dist)
npm run build:single # 휴대폰 측정용 단일 HTML(dist-single)
```

- `src/sim`은 PixiJS, React, DOM을 참조하지 않는다(테스트로 강제).
- 수치는 `src/config`에 둔다. 모두 임시값이다.
- 개발 계획: `docs/개발계획.md`
- M0 결과: `docs/M0-결과.md`
