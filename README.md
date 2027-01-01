# ANT KINGDOM

지하 개미 왕국 시뮬레이션. 현재 단계는 M4(경영)이다. 여왕 한 마리에서 시작해 스스로 자라는 왕국에 방을 짓고 넓히며, 운영 정책으로 방향을 정한다.

![왕국 화면](docs/M4-왕국-경영.jpg)

```bash
npm install
npm run dev          # 개발 서버
npm test             # 시뮬레이션 테스트
npm run e2e          # 브라우저 테스트
npm run balance      # 화면 없이 여러 땅의 성장을 측정(--seeds, --minutes, --from, --policy)
npm run build        # 배포용 빌드(dist)
npm run build:single # 휴대폰 확인용 단일 HTML(dist-single: 게임, dist-single-lab: 성능 측정)
```

게임은 `/`, 성능 측정 화면은 `/lab.html`이다.

- `src/sim`은 PixiJS, React, DOM을 참조하지 않는다(테스트로 강제).
- 수치는 `src/config`에 둔다. 모두 임시값이다.
- 개발 계획: `docs/개발계획.md`
- 개미굴과 생태 조사: `docs/개미-생태-조사.md`
- M0 결과: `docs/M0-결과.md`
