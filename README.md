# SODA SPRECHEN Worker

학생용 말하기 연습(SODA-Lehrwerk의 sprechen/)이 쓰는 서버입니다. 주소는 https://sprechen.windschlaf.workers.dev 입니다.

- 로그인 확인, 시험·Teil별 연습 횟수 저장(D1 `sprechen`), ElevenLabs 연결 주소 발급, 결과 메일 중계, 학습 포탈 연동을 맡습니다.
- `main` 브랜치에 커밋하면 Cloudflare Workers Builds가 `npx wrangler deploy`로 배포합니다.
- 비밀값(ELEVENLABS_API_KEY, MAIL_KEY, MAIL_URL)은 Cloudflare에만 있고 이 저장소에는 없습니다. 변수(AGENT_EXAMINER, AGENT_PARTNER, AGENT_EVALUATOR)는 `keep_vars`로 대시보드 값을 그대로 둡니다.

## 새 시험·연습을 추가할 때

말하기 페이지(SODA-Lehrwerk `sprechen/index.html`)에 시험을 더하면, `worker.js`의 `EXAM_MAP`(`/*EXAM_MAP*/{…}/*END*/`)에도 같은 id를 `{"access": 레벨 키, "teile": Teil 수}`로 더해야 학생이 시작할 수 있습니다. `access`를 배열로 적으면 그 가운데 하나만 있어도 열립니다(DTZ는 `["A2","B1"]`). 서버를 먼저 올리고 말하기 페이지를 나중에 올립니다.

## 배포 기록

- 2026-12-13: Cloudflare Workers Builds 연결(sprechen ← 이 저장소 main). main에 올린 커밋은 자동으로 배포됩니다.
- 2026-12-13 09:5x: 연결 저장 확인 뒤 첫 빌드용 커밋
