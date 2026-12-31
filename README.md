# SODA SPRECHEN Worker

학생용 말하기 연습(SODA-Lehrwerk의 sprechen/)이 쓰는 서버입니다. 주소는 https://sprechen.windschlaf.workers.dev 입니다.

- 로그인 확인, 시험·Teil별 연습 횟수 저장(D1 `sprechen`), ElevenLabs 연결 주소 발급, 결과 메일 중계, 학습 포탈 연동을 맡습니다.
- `main` 브랜치에 커밋하면 Cloudflare Workers Builds가 `npx wrangler deploy`로 배포합니다.
- 비밀값(ELEVENLABS_API_KEY, MAIL_KEY, MAIL_URL)은 Cloudflare에만 있고 이 저장소에는 없습니다. 변수(AGENT_EXAMINER, AGENT_PARTNER, AGENT_EVALUATOR)는 `keep_vars`로 대시보드 값을 그대로 둡니다.

## 새 시험·연습을 추가할 때

말하기 페이지(SODA-Lehrwerk `sprechen/index.html`)에 시험을 더하면, `worker.js`의 `EXAM_MAP`(`/*EXAM_MAP*/{…}/*END*/`)에도 같은 id를 `{"access": 여는 키, "teile": Teil 수}`로 더해야 학생이 시작할 수 있습니다. `access`는 말하기 페이지의 `keyOf`와 같게 적습니다. 서버를 먼저 올리고 말하기 페이지를 나중에 올립니다.

## 누구에게 열리는가 (2026-12-27)

| `access` | 연습 | 열리는 학생 |
|---|---|---|
| `Goethe-A2` · `Goethe-B1` · `Goethe-B2`, `telc-A2` · `telc-B1` · `telc-B2`, `telc-C1-HS`, `DTZ` | 모의고사 | 자격증 대비반: 학습 포탈의 레벨·반이 ZERTIFIKAT인 학생 |
| `Kapitel` | 챕터 연습(`ueb-a2` · `b1` · `b2` · `c1`) | 그 챕터를 비밀번호로 연 학생 |
| `A1` | 문법 과제(`ueb-a1`) | `accounts.levels`에 A1이 있는 학생(포탈의 GRAMMATIK) |

관리자 계정에는 모두 열려 있습니다. `accounts.levels`에 남아 있는 A2 · B1 · B2 · C1은 이제 아무것도 열지 않습니다. 평가와 결과 메일은 연습 기록이 있으면 받습니다.

- **자격증 대비반.** 포탈 로그인 확인값(sid, k)이 함께 온 `/login`마다 학생 파일을 열어 레벨과 시험 종류를 보고, 열 키를 `zert(id, lv, keys, at)` 표에 새로 적습니다(`portalSync`, `zertKeys`). telc이면 그 레벨의 telc, GZ이면 Goethe, 고르지 않았으면 둘 다이고, A2 · B1에는 DTZ를 더합니다. C1 HS는 `telc-C1-HS`입니다. 대비반이 아니게 된 학생은 다음 포탈 로그인 때 비워집니다.
- **챕터.** 챕터 화면이 넘긴 열쇠가 `/login`의 `kap: { e, k }`로 오면, 그 열쇠로 챕터 본문(`SODA-B2/05 text.bin`)이 실제로 풀리는지 확인하고 `kapitel(id, exam, at)` 표에 한 줄을 적습니다(`kapitelAuf`). 답의 `kap`은 `ok` · `no`(맞지 않음) · `net`(챕터 파일을 받지 못함)입니다. 열쇠는 저장하지도 기록하지도 않습니다. 이 규칙을 넣을 때, 그 전에 말하기를 한 챕터는 `attempts`에서 옮겨 적어 그대로 열어 두었습니다.
- **손으로 더 여는 방법(D1 `sprechen`).** 대비반 학생에게 반의 시험 말고 다른 모의고사를 더 열 때는 그 계정의 `accounts.levels`에 키를 더합니다(예: ZERTIFIKAT C1 HS 학생에게 `telc-B1`). 이 키는 대비반 학생에게만 듣습니다. 대비반이 아닌 학생에게 모의고사를 열려면 학습 포탈 관리자 화면에서 레벨·반을 ZERTIFIKAT으로 바꿉니다. 챕터를 열 때는 `INSERT OR IGNORE INTO kapitel(id, exam, at) VALUES('학생', 'ueb-b2-05', unixepoch()*1000)`을 실행합니다.

## 관리자 접속 기록 (2026-12-31)

학습 포탈 관리자 화면이 열릴 때 오는 `/portal/status`에서 시각 · 기기 · 지역을 `admin_log` 표에 남기고, 최근 100줄을 답의 `adm`으로 돌려줍니다(`adminSeen`). 처음 보는 기기이면 선생님께 메일을 보냅니다(`adminMail`).

- 기기는 관리자 화면이 보낸 무작위 값 `dev`로 구별하고, 표에는 그 값을 해시한 것만 둡니다. `dev`가 없으면 기기 이름과 지역으로 구별합니다. IP 주소는 남기지 않습니다.
- 같은 기기가 같은 지역에서 30분 안에 다시 열면 한 줄로 묶고, 180일 동안 쓰지 않은 줄은 지웁니다.
- 메일은 결과 메일 중계(`MAIL_URL` · `MAIL_KEY`)로 보내고, 받지 않으면 SODA Modelltest 제출 받기 중계(`NOTICE_URL`)로 보냅니다. 하루 10통까지이고 `mails` 표에 id `~admin`으로 셉니다.
- 기록이나 메일이 실패해도 학생 현황은 그대로 갑니다(이때 `adm`은 null, 까닭은 Worker 로그).
- 시험: `node --no-warnings test/admin-log.test.mjs` (Node 22 이상, 실제 서버와 메일을 쓰지 않음)

## 배포 기록

- 2026-12-13: Cloudflare Workers Builds 연결(sprechen ← 이 저장소 main). main에 올린 커밋은 자동으로 배포됩니다.
- 2026-12-13 09:5x: 연결 저장 확인 뒤 첫 빌드용 커밋
- 2026-12-27: 모의고사는 자격증 대비반에게만, 챕터 연습은 비밀번호로 연 챕터만 열리게 바꿈(표 `zert`, `kapitel` 추가)
- 2026-12-31: 관리자 접속 기록과 처음 보는 기기 메일(표 `admin_log` 추가)
