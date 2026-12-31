# ANT KINGDOM

지하 개미 왕국 시뮬레이션. 현재 단계는 M3(자율 순환)이다. 여왕 한 마리에서 시작해 일꾼이 태어나고, 먹이를 모으고, 방을 하나씩 늘리며 스스로 자란다.

![45분 자란 왕국](docs/M3-왕국-45분.jpg)

```bash
npm install
npm run dev          # 개발 서버
npm test             # 시뮬레이션 테스트
npm run e2e          # 브라우저 테스트
npm run balance      # 화면 없이 여러 땅의 성장을 측정(--seeds, --minutes, --from)
npm run build        # 배포용 빌드(dist)
npm run build:single # 휴대폰 확인용 단일 HTML(dist-single: 게임, dist-single-lab: 성능 측정)
```

게임은 `/`, 성능 측정 화면은 `/lab.html`이다.

- `src/sim`은 PixiJS, React, DOM을 참조하지 않는다(테스트로 강제).
- 수치는 `src/config`에 둔다. 모두 임시값이다.
- 개발 계획: `docs/개발계획.md`
- 개미굴과 생태 조사: `docs/개미-생태-조사.md`
- M0 결과: `docs/M0-결과.md`
