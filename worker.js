/* SODA SPRECHEN Worker
   - 로그인 확인, 시험·Teil별 연습 횟수 저장(D1), ElevenLabs 연결 주소(signed URL) 발급을 맡습니다.
   - 에이전트 ID와 API 키는 이 Worker의 변수·비밀값에만 있고 학생용 HTML에는 없습니다.
   - 필요한 설정: D1 연결 이름 DB / 변수 AGENT_EXAMINER, AGENT_PARTNER, AGENT_EVALUATOR / 비밀값 ELEVENLABS_API_KEY
   - 선택 변수: ORIGINS (허용 출처, 쉼표로 구분. 비우면 모든 출처 허용)
   - 결과 메일: MAIL_URL(Google Apps Script 웹 앱 주소), MAIL_KEY(중계와 맞춘 공유 키) — 둘 다 있어야 /report가 동작합니다.
   - 학습 포탈 연동(2026-11): /portal/seen 은 포탈 로그인 시각을 남기고, /portal/status 는 포탈 관리자에게 학생별 마지막 로그인과 마지막 말하기를 알려 줍니다.
     포탈은 서버가 없으므로, 보낸 키로 포탈의 학생 파일(GitHub Pages의 data/{sid}.bin)이 실제로 열리는지 확인해 로그인한 사람인지 판단합니다.
     키는 확인에만 쓰고 저장하지 않습니다. 기록 표(portal_seen)는 처음 쓸 때 자동으로 만듭니다. 선택 변수: PORTAL_DATA (기본값은 아래 주소)
   - 관리자 접속 기록(2026-12-31): /portal/status 가 관리자 화면이 열린 시각 · 기기 · 지역을 admin_log 표에 남기고, 처음 보는 기기이면 선생님께 메일을 보냅니다(아래 adminSeen).
   - 포탈 로그인으로 계정 맞추기(2026-11-12): /login 요청에 포탈 로그인 확인값(sid, k)이 함께 왔는데 아이디·비밀번호가 맞지 않으면,
     그 포탈 학생 파일이 실제로 열리는지 확인한 뒤 그 학생의 말하기 계정을 만들거나(없을 때) 비밀번호를 방금 보낸 것으로 바꿉니다(다를 때).
     포탈에서 학생을 추가하거나 비밀번호를 새로 만들어도 말하기 계정을 따로 등록하지 않아도 됩니다. 자세한 규칙은 아래 portalAccount에 있습니다.
   - 여는 규칙(2026-12-27, EXAM_MAP의 access):
     · 모의고사(Goethe-A2, telc-B1 …): 학습 포탈의 레벨·반이 ZERTIFIKAT(자격증 대비반)인 학생에게만 엽니다. 포탈 로그인 확인값이 함께 온 로그인 때마다
       포탈의 레벨과 시험 종류로 키를 새로 정해 zert 표에 둡니다(portalSync, zertKeys). 대비반이 아니게 되면 그 표에서 빠집니다. 손으로 더한 키(accounts.levels)는
       대비반 학생에게 반의 시험 말고 다른 모의고사를 더 열 때만 듣습니다(keysOf).
     · 챕터 연습(access가 Kapitel, ueb-a2 · b1 · b2 · c1): 그 챕터를 비밀번호로 연 학생에게만 엽니다. 챕터 화면이 넘긴 열쇠로 챕터 본문이 실제로 풀리는지 확인하고
       kapitel 표에 남깁니다(kapitelAuf). 열쇠는 확인에만 쓰고 저장하지 않습니다. 한 번 연 챕터는 다른 기기에서도 열려 있습니다.
     · 문법 과제(A1, ueb-a1): 예전처럼 A1 키가 있는 계정(포탈의 GRAMMATIK).
     · 관리자 계정은 모두 열려 있습니다. accounts.levels에 남은 A2 · B1 · B2 · C1 키는 이제 아무것도 열지 않습니다.
     평가 요청과 결과 메일은 연습 기록이 있으면 받습니다(여는 규칙이 바뀌어도 이미 한 연습은 평가받을 수 있음).
   - 실패한 연결의 횟수 돌려주기(2026-12-14): 음성 서버와 대화가 시작되기 전에 실패한 시도(noconn)는 REFUND_CAP과 따로 셉니다.
     결과 없이 끝난 평가 연결은 평가 요청 횟수를 돌려줍니다. 실패 사유는 fail_log 표에 남습니다(아래 hRefund). */

const EXAM_MAP = /*EXAM_MAP*/{"goethe-a2":{"access":"Goethe-A2","teile":3},"goethe-a2-2":{"access":"Goethe-A2","teile":3},"goethe-a2-3":{"access":"Goethe-A2","teile":3},"goethe-a2-4":{"access":"Goethe-A2","teile":3},"goethe-a2-5":{"access":"Goethe-A2","teile":3},"goethe-a2-6":{"access":"Goethe-A2","teile":3},"goethe-a2-7":{"access":"Goethe-A2","teile":3},"goethe-a2-8":{"access":"Goethe-A2","teile":3},"goethe-a2-9":{"access":"Goethe-A2","teile":3},"goethe-a2-10":{"access":"Goethe-A2","teile":3},"telc-a2":{"access":"telc-A2","teile":3},"telc-a2-2":{"access":"telc-A2","teile":3},"telc-a2-3":{"access":"telc-A2","teile":3},"telc-a2-4":{"access":"telc-A2","teile":3},"telc-a2-5":{"access":"telc-A2","teile":3},"dtz":{"access":"DTZ","teile":3},"dtz-2":{"access":"DTZ","teile":3},"dtz-3":{"access":"DTZ","teile":3},"dtz-4":{"access":"DTZ","teile":3},"dtz-5":{"access":"DTZ","teile":3},"goethe-b1":{"access":"Goethe-B1","teile":3},"goethe-b1-2":{"access":"Goethe-B1","teile":3},"goethe-b1-3":{"access":"Goethe-B1","teile":3},"goethe-b1-4":{"access":"Goethe-B1","teile":3},"goethe-b1-5":{"access":"Goethe-B1","teile":3},"goethe-b1-6":{"access":"Goethe-B1","teile":3},"goethe-b1-7":{"access":"Goethe-B1","teile":3},"goethe-b1-8":{"access":"Goethe-B1","teile":3},"goethe-b1-9":{"access":"Goethe-B1","teile":3},"goethe-b1-10":{"access":"Goethe-B1","teile":3},"goethe-b1-11":{"access":"Goethe-B1","teile":3},"goethe-b1-12":{"access":"Goethe-B1","teile":3},"goethe-b1-13":{"access":"Goethe-B1","teile":3},"goethe-b1-14":{"access":"Goethe-B1","teile":3},"goethe-b1-15":{"access":"Goethe-B1","teile":3},"goethe-b1-16":{"access":"Goethe-B1","teile":3},"goethe-b1-17":{"access":"Goethe-B1","teile":3},"goethe-b1-18":{"access":"Goethe-B1","teile":3},"goethe-b1-19":{"access":"Goethe-B1","teile":3},"goethe-b1-20":{"access":"Goethe-B1","teile":3},"telc-b1":{"access":"telc-B1","teile":3},"telc-b1-2":{"access":"telc-B1","teile":3},"telc-b1-3":{"access":"telc-B1","teile":3},"telc-b1-4":{"access":"telc-B1","teile":3},"telc-b1-5":{"access":"telc-B1","teile":3},"telc-b1-6":{"access":"telc-B1","teile":3},"telc-b1-7":{"access":"telc-B1","teile":3},"telc-b1-8":{"access":"telc-B1","teile":3},"telc-b1-9":{"access":"telc-B1","teile":3},"telc-b1-10":{"access":"telc-B1","teile":3},"goethe-b2":{"access":"Goethe-B2","teile":2},"goethe-b2-2":{"access":"Goethe-B2","teile":2},"goethe-b2-3":{"access":"Goethe-B2","teile":2},"goethe-b2-4":{"access":"Goethe-B2","teile":2},"goethe-b2-5":{"access":"Goethe-B2","teile":2},"goethe-b2-6":{"access":"Goethe-B2","teile":2},"goethe-b2-7":{"access":"Goethe-B2","teile":2},"goethe-b2-8":{"access":"Goethe-B2","teile":2},"goethe-b2-9":{"access":"Goethe-B2","teile":2},"goethe-b2-10":{"access":"Goethe-B2","teile":2},"goethe-b2-11":{"access":"Goethe-B2","teile":2},"goethe-b2-12":{"access":"Goethe-B2","teile":2},"telc-b2":{"access":"telc-B2","teile":3},"telc-b2-2":{"access":"telc-B2","teile":3},"telc-b2-3":{"access":"telc-B2","teile":3},"telc-b2-4":{"access":"telc-B2","teile":3},"telc-b2-5":{"access":"telc-B2","teile":3},"telc-b2-6":{"access":"telc-B2","teile":3},"telc-b2-7":{"access":"telc-B2","teile":3},"telc-b2-8":{"access":"telc-B2","teile":3},"telc-b2-9":{"access":"telc-B2","teile":3},"telc-b2-10":{"access":"telc-B2","teile":3},"telc-b2-11":{"access":"telc-B2","teile":3},"telc-b2-12":{"access":"telc-B2","teile":3},"telc-c1-hs":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-2":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-3":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-4":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-5":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-6":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-7":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-8":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-9":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-10":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-11":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-12":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-13":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-14":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-15":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-16":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-17":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-18":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-19":{"access":"telc-C1-HS","teile":2},"telc-c1-hs-20":{"access":"telc-C1-HS","teile":2},"ueb-a1-01":{"access":"A1","teile":1},"ueb-a1-02":{"access":"A1","teile":1},"ueb-a1-03":{"access":"A1","teile":1},"ueb-a1-04":{"access":"A1","teile":1},"ueb-a1-05":{"access":"A1","teile":1},"ueb-a1-06":{"access":"A1","teile":1},"ueb-a1-07":{"access":"A1","teile":1},"ueb-a1-08":{"access":"A1","teile":1},"ueb-a1-09":{"access":"A1","teile":1},"ueb-a1-10":{"access":"A1","teile":1},"ueb-a1-11":{"access":"A1","teile":1},"ueb-a1-12":{"access":"A1","teile":1},"ueb-a1-13":{"access":"A1","teile":1},"ueb-a1-14":{"access":"A1","teile":1},"ueb-a1-15":{"access":"A1","teile":1},"ueb-a1-16":{"access":"A1","teile":1},"ueb-a2-01":{"access":"Kapitel","teile":1},"ueb-a2-02":{"access":"Kapitel","teile":1},"ueb-a2-03":{"access":"Kapitel","teile":1},"ueb-a2-04":{"access":"Kapitel","teile":1},"ueb-a2-05":{"access":"Kapitel","teile":1},"ueb-a2-06":{"access":"Kapitel","teile":1},"ueb-a2-07":{"access":"Kapitel","teile":1},"ueb-a2-08":{"access":"Kapitel","teile":1},"ueb-a2-09":{"access":"Kapitel","teile":1},"ueb-a2-10":{"access":"Kapitel","teile":1},"ueb-a2-11":{"access":"Kapitel","teile":1},"ueb-a2-12":{"access":"Kapitel","teile":1},"ueb-a2-13":{"access":"Kapitel","teile":1},"ueb-a2-14":{"access":"Kapitel","teile":1},"ueb-a2-15":{"access":"Kapitel","teile":1},"ueb-a2-16":{"access":"Kapitel","teile":1},"ueb-a2-17":{"access":"Kapitel","teile":1},"ueb-a2-18":{"access":"Kapitel","teile":1},"ueb-b1-01":{"access":"Kapitel","teile":1},"ueb-b1-02":{"access":"Kapitel","teile":1},"ueb-b1-03":{"access":"Kapitel","teile":1},"ueb-b1-04":{"access":"Kapitel","teile":1},"ueb-b1-05":{"access":"Kapitel","teile":1},"ueb-b1-06":{"access":"Kapitel","teile":1},"ueb-b1-07":{"access":"Kapitel","teile":1},"ueb-b1-08":{"access":"Kapitel","teile":1},"ueb-b1-09":{"access":"Kapitel","teile":1},"ueb-b1-10":{"access":"Kapitel","teile":1},"ueb-b1-11":{"access":"Kapitel","teile":1},"ueb-b1-12":{"access":"Kapitel","teile":1},"ueb-b1-13":{"access":"Kapitel","teile":1},"ueb-b1-14":{"access":"Kapitel","teile":1},"ueb-b1-15":{"access":"Kapitel","teile":1},"ueb-b1-16":{"access":"Kapitel","teile":1},"ueb-b1-17":{"access":"Kapitel","teile":1},"ueb-b1-18":{"access":"Kapitel","teile":1},"ueb-b1-19":{"access":"Kapitel","teile":1},"ueb-b1-20":{"access":"Kapitel","teile":1},"ueb-b1-21":{"access":"Kapitel","teile":1},"ueb-b1-22":{"access":"Kapitel","teile":1},"ueb-b1-23":{"access":"Kapitel","teile":1},"ueb-b1-24":{"access":"Kapitel","teile":1},"ueb-b2-01":{"access":"Kapitel","teile":1},"ueb-b2-02":{"access":"Kapitel","teile":1},"ueb-b2-03":{"access":"Kapitel","teile":1},"ueb-b2-04":{"access":"Kapitel","teile":1},"ueb-b2-05":{"access":"Kapitel","teile":1},"ueb-b2-06":{"access":"Kapitel","teile":1},"ueb-b2-07":{"access":"Kapitel","teile":1},"ueb-b2-08":{"access":"Kapitel","teile":1},"ueb-b2-09":{"access":"Kapitel","teile":1},"ueb-b2-10":{"access":"Kapitel","teile":1},"ueb-b2-11":{"access":"Kapitel","teile":1},"ueb-b2-12":{"access":"Kapitel","teile":1},"ueb-b2-13":{"access":"Kapitel","teile":1},"ueb-b2-14":{"access":"Kapitel","teile":1},"ueb-b2-15":{"access":"Kapitel","teile":1},"ueb-b2-16":{"access":"Kapitel","teile":1},"ueb-b2-17":{"access":"Kapitel","teile":1},"ueb-b2-18":{"access":"Kapitel","teile":1},"ueb-b2-19":{"access":"Kapitel","teile":1},"ueb-b2-20":{"access":"Kapitel","teile":1},"ueb-b2-21":{"access":"Kapitel","teile":1},"ueb-c1-01":{"access":"Kapitel","teile":1},"ueb-c1-02":{"access":"Kapitel","teile":1}}/*END*/;

const TICKET_TTL_MS = 60 * 60 * 1000;   // 시작 허가 코드 유효 시간
const TICKET_EXAMINER = 6;              // 한 시도에서 시험관 연결을 받을 수 있는 횟수
const TICKET_PARTNER = 2;               // 한 시도에서 파트너 연결을 받을 수 있는 횟수
const REFUND_CAP = 2;                   // Teil마다 대화가 시작된 뒤 60초 안에 끊긴 시도를 돌려받을 수 있는 횟수(관리자는 제한 없음)
const NOCONN_CAP = 10;                  // Teil마다 대화가 시작되기 전에 연결이 실패한 시도를 돌려받을 수 있는 횟수(위와 따로 셈)
const NOCONN_WINDOW_MS = 10 * 60 * 1000; // 그런 실패는 시작 허가를 받은 뒤 이 시간 안에만 돌려받음
const EVAL_BACK_MS = 10 * 60 * 1000;    // 결과 없이 끝난 평가 연결을 이 시간 안에 알리면 평가 요청 횟수를 돌려줌
const EVAL_TRY_CAP = 12;                // Teil마다 평가 연결을 받을 수 있는 전체 횟수(돌려받은 것 포함)
const LOCK_MS = 60 * 1000;              // 비밀번호 5회 실패 시 잠금 시간
const IP_LOCK_MS = 5 * 60 * 1000;       // 같은 주소에서 30회 실패 시 잠금 시간
const MAIL_DAILY = 40;                  // 한 계정이 하루에 보낼 수 있는 결과 메일 수
const MAIL_DAILY_ADMIN = 400;
const FILE_MAX = 300 * 1000;            // 첨부 HTML 최대 글자 수
const enc = new TextEncoder();

const norm = s => String(s == null ? '' : s).normalize('NFC').trim();
const idKey = s => norm(s).toLowerCase();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const now = () => Date.now();

class HttpError extends Error {
  constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra || {}; }
}

async function hashPw(salt, pw) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode('soda-sprechen|' + salt + '|' + norm(pw))));
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function randHex(n) { const u = new Uint8Array(n); crypto.getRandomValues(u); return hex(u); }

function corsHeaders(req, env) {
  const origin = req.headers.get('Origin') || '';
  const list = (env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  let allow = '*';
  if (list.length) allow = list.includes(origin) ? origin : list[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(req, env, status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders(req, env) } });
}

/* ---------------- 로그인 실패 기록 ---------------- */
async function checkLock(env, keys) {
  const t = now();
  for (const k of keys) {
    const r = await env.DB.prepare('SELECT n, until FROM fails WHERE k = ?1').bind(k).first();
    if (r && r.until > t) throw new HttpError(429, 'locked', '로그인에 여러 번 실패했습니다. ' + Math.ceil((r.until - t) / 1000) + '초 뒤에 다시 시도해 주십시오.', { retry: Math.ceil((r.until - t) / 1000) });
  }
}
async function addFail(env, k, limit, lockMs) {
  const t = now();
  const r = await env.DB.prepare('SELECT n FROM fails WHERE k = ?1').bind(k).first();
  const n = (r ? r.n : 0) + 1;
  if (n >= limit) await env.DB.prepare('INSERT INTO fails(k, n, until) VALUES(?1, 0, ?2) ON CONFLICT(k) DO UPDATE SET n = 0, until = ?2').bind(k, t + lockMs).run();
  else await env.DB.prepare('INSERT INTO fails(k, n, until) VALUES(?1, ?2, 0) ON CONFLICT(k) DO UPDATE SET n = ?2').bind(k, n).run();
}

const BAD_LOGIN = '아이디 또는 비밀번호가 맞지 않습니다.';
const ACC_COLS = 'SELECT id, name, salt, hash, levels, max, admin FROM accounts WHERE ';
/* portal: 로그인 요청(/login)에서만 참입니다. 아이디·비밀번호가 맞지 않을 때, 함께 온 학습 포탈 로그인 확인값으로 계정을 맞춰 봅니다(아래 portalAccount). */
async function authenticate(env, req, body, portal) {
  const id = idKey(body.id), pw = norm(body.pw);
  if (!id || !pw || id.length > 40 || pw.length > 80) throw new HttpError(401, 'bad_login', BAD_LOGIN);
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const uk = 'u:' + id, ik = 'i:' + ip;
  await checkLock(env, [uk, ik]);
  let acc = await env.DB.prepare(ACC_COLS + 'id = ?1').bind(id).first();
  const h = await hashPw(acc ? acc.salt : '0'.repeat(32), pw);
  if (!acc || !same(h, acc.hash)) {
    acc = portal && body.sid && body.k ? await portalAccount(env, body, id, pw) : null;
    if (!acc) {
      await addFail(env, uk, 5, LOCK_MS);
      await addFail(env, ik, 30, IP_LOCK_MS);
      throw new HttpError(401, 'bad_login', BAD_LOGIN);
    }
  }
  await env.DB.prepare('DELETE FROM fails WHERE k = ?1').bind(uk).run();
  return { id: acc.id, name: acc.name, levels: JSON.parse(acc.levels), max: acc.max, admin: !!acc.admin };
}

/* 시험 id와 Teil 번호가 맞는지 */
function checkExam(exam, teil) {
  const ex = EXAM_MAP[exam];
  if (!ex) throw new HttpError(400, 'bad_exam', '알 수 없는 시험입니다.');
  const t = Number(teil);
  if (!Number.isInteger(t) || t < 1 || t > ex.teile) throw new HttpError(400, 'bad_teil', '알 수 없는 Teil입니다.');
  return t;
}
/* 이 계정에 열려 있는지(2026-12-27). 말하기 페이지의 opens와 같은 규칙입니다. */
async function checkOpen(env, acc, exam) {
  const key = EXAM_MAP[exam].access;
  if (acc.admin) return;
  if (key === 'Kapitel') {
    if (await env.DB.prepare('SELECT 1 AS x FROM kapitel WHERE id = ?1 AND exam = ?2').bind(acc.id, exam).first()) return;
    throw new HttpError(403, 'kapitel', '이 말하기는 챕터를 비밀번호로 연 뒤에 할 수 있습니다. 챕터 화면을 새로고침해 다시 연 다음 「말하기 연습 열기」를 눌러 주십시오.');
  }
  if ((await keysOf(env, acc)).includes(key)) return;
  throw new HttpError(403, 'no_access', key === 'A1' ? '이 연습은 열려 있지 않습니다.' : '모의고사 말하기는 자격증 대비반 수강생만 할 수 있습니다. 대비반 수강생이면 학습 포탈에서 로그아웃한 뒤 다시 로그인해 주십시오.');
}
/* 모의고사와 A1을 여는 키: 자격증 대비반의 키(zert)와 손으로 더한 키(accounts.levels). 손으로 더한 모의고사 키도 대비반 학생에게만 듣습니다.
   대비반인지는 학습 포탈 관리자 화면의 레벨·반이 정합니다: 대비반이면 zert.keys가 비어 있지 않습니다. */
const MOCK = /^(Goethe|telc)-|^DTZ$/;
async function keysOf(env, acc) {
  const r = await env.DB.prepare('SELECT keys FROM zert WHERE id = ?1').bind(acc.id).first();
  let z = []; try { z = r ? JSON.parse(r.keys) : []; } catch (e) { }
  const own = acc.levels.filter(k => z.length || !MOCK.test(k));
  return own.concat(z.filter(k => !own.includes(k)));
}
async function kapitelOf(env, id) {
  return ((await env.DB.prepare('SELECT exam FROM kapitel WHERE id = ?1 ORDER BY exam').bind(id).all()).results || []).map(r => r.exam);
}
/* 챕터 화면(SODA A2 · B1 · B2 · C1)이 넘긴 열쇠로 그 챕터를 엽니다. 챕터 본문 파일: salt(16) + iv(12) + 암호문(AES-256-GCM, 추가 데이터 SODA-B2-05)
   돌려주는 값: ok 열었음, no 열쇠가 맞지 않음, net 챕터 파일을 받지 못함(다시 시도하면 됨) */
const KURS_SITE = 'https://sophiadeutschakademie.github.io/';
async function kapitelAuf(env, acc, exam, k) {
  const m = /^ueb-(a2|b1|b2|c1)-(\d\d)$/.exec(exam);
  if (!m || !EXAM_MAP[exam] || k.length < 40 || k.length > 64) return 'no';
  let kb; try { kb = Uint8Array.from(atob(k), c => c.charCodeAt(0)); } catch (e) { return 'no'; }
  if (kb.length !== 32) return 'no';
  const kurs = 'SODA-' + m[1].toUpperCase();
  const key = await crypto.subtle.importKey('raw', kb, { name: 'AES-GCM' }, false, ['decrypt']);
  /* 챕터 파일이 방금 바뀌었으면 저장해 둔 사본이 늦을 수 있어, 풀리지 않으면 한 번 더 새로 받아 봅니다 */
  for (let i = 0; i < 2; i++) {
    let b;
    try {
      const r = await fetch((env.KURS_SITE || KURS_SITE) + kurs + '/' + m[2] + '%20text.bin' + (i ? '?t=' + now() : ''), { cf: i ? { cacheTtl: 0 } : { cacheTtl: 300, cacheEverything: true } });
      if (r.status === 404) return 'no';
      if (!r.ok) return 'net';
      b = new Uint8Array(await r.arrayBuffer());
    } catch (e) { return 'net'; }
    try {
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28), additionalData: enc.encode(kurs + '-' + m[2]) }, key, b.slice(28));
    } catch (e) { continue; }
    await env.DB.prepare('INSERT OR IGNORE INTO kapitel(id, exam, at) VALUES(?1, ?2, ?3)').bind(acc.id, exam, now()).run();
    return 'ok';
  }
  return 'no';
}

async function usageOf(env, id) {
  const rs = await env.DB.prepare('SELECT exam, teil, COUNT(*) AS c FROM attempts WHERE id = ?1 GROUP BY exam, teil').bind(id).all();
  const used = {};
  for (const r of rs.results || []) used[r.exam + '|' + r.teil] = r.c;
  return used;
}

/* ---------------- 처리 ---------------- */
async function hLogin(env, req, body) {
  const acc = await authenticate(env, req, body, true);
  if (body.sid && body.k && !acc.admin) await portalSync(env, acc, body);
  const kap = body.kap && typeof body.kap === 'object' && !acc.admin ? await kapitelAuf(env, acc, String(body.kap.e || ''), String(body.kap.k || '')) : undefined;
  return { id: acc.name, levels: await keysOf(env, acc), kapitel: await kapitelOf(env, acc.id), kap, max: acc.max, admin: acc.admin, used: await usageOf(env, acc.id) };
}
/* 포탈 반영(2026-12-27): 포탈 로그인 확인값(sid, k)이 함께 온 로그인에서, 그 포탈 학생 파일에 적힌 이름이 이 계정과 같으면 자격증 대비반의 모의고사 키를 새로 정합니다.
   문법 과정(GRAMMATIK)이면 A1 키를 계정에 더합니다(더하기만 함). 포탈 파일을 열지 못하면 바꾸지 않고 로그인을 계속합니다(선생님이 학생 파일을 새로 저장한 뒤에는
   학생이 포탈에 다시 로그인해야 열립니다). */
async function portalSync(env, acc, body) {
  try {
    const p = await portalOpen(env, body);
    if (p.admin || squash(idKey(p.name)) !== squash(acc.id)) return;
    await env.DB.prepare('INSERT INTO zert(id, lv, keys, at) VALUES(?1, ?2, ?3, ?4) ON CONFLICT(id) DO UPDATE SET lv = ?2, keys = ?3, at = ?4')
      .bind(acc.id, clean([p.level, p.exam].filter(Boolean).join(' · '), 60), JSON.stringify(zertKeys(p)), now()).run();
    const add = portalLevels(p).filter(l => !acc.levels.includes(l));
    if (!add.length) return;
    acc.levels = acc.levels.concat(add);
    await env.DB.prepare('UPDATE accounts SET levels = ?2 WHERE id = ?1').bind(acc.id, JSON.stringify(acc.levels)).run();
  } catch (e) { if (!(e instanceof HttpError)) console.log('portalSync', e && e.message); }
}
/* 자격증 대비반(포탈의 레벨·반이 ZERTIFIKAT …)에 여는 모의고사. 시험 종류(telc, GZ)를 골랐으면 그 시험만, 고르지 않았으면 두 시험을 모두 엽니다. DTZ는 A2 · B1 대비반에 엽니다. */
function zertKeys(p) {
  const m = /^ZERTIFIKAT\s+(A2|B1|B2|C1 HS)$/.exec(String(p.level || '').toUpperCase().trim());
  if (!m) return [];
  if (m[1] === 'C1 HS') return ['telc-C1-HS'];
  const x = String(p.exam || '').toLowerCase(), out = [];
  if (x !== 'gz') out.push('telc-' + m[1]);
  if (x !== 'telc') out.push('Goethe-' + m[1]);
  if (m[1] !== 'B2') out.push('DTZ');
  return out;
}

async function hStart(env, req, body) {
  const acc = await authenticate(env, req, body);
  const exam = String(body.exam || ''), teil = checkExam(exam, body.teil);
  await checkOpen(env, acc, exam);
  let reserved = false;
  for (let i = 0; i < 4 && !reserved; i++) {
    try {
      const r = await env.DB.prepare(
        'INSERT INTO attempts(id, exam, teil, no, at) SELECT ?1, ?2, ?3, COALESCE(MAX(no), 0) + 1, ?4 FROM attempts WHERE id = ?1 AND exam = ?2 AND teil = ?3 HAVING COALESCE(MAX(no), 0) < ?5'
      ).bind(acc.id, exam, teil, now(), acc.max).run();
      if (!r.meta.changes) throw new HttpError(409, 'used_up', '이 Teil의 연습 횟수를 모두 사용했습니다.');
      reserved = true;
    } catch (e) {
      if (e instanceof HttpError) throw e;
      if (i === 3) throw e;                       // 동시에 시작한 요청과 부딪힌 경우에만 다시 시도합니다.
    }
  }
  const row = await env.DB.prepare('SELECT MAX(no) AS no, COUNT(*) AS c FROM attempts WHERE id = ?1 AND exam = ?2 AND teil = ?3').bind(acc.id, exam, teil).first();
  const ticket = randHex(24);
  await env.DB.prepare('DELETE FROM tickets WHERE exp < ?1').bind(now()).run();
  await env.DB.prepare('INSERT INTO tickets(code, id, exam, teil, no, exp, ex_left, pa_left) VALUES(?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
    .bind(ticket, acc.id, exam, teil, row.no, now() + TICKET_TTL_MS, TICKET_EXAMINER, TICKET_PARTNER).run();
  return { ok: true, no: row.no, used: row.c, ticket };
}

async function signedUrl(env, agentId) {
  if (!agentId || !env.ELEVENLABS_API_KEY) throw new HttpError(500, 'config', '서버 설정이 끝나지 않았습니다. 선생님께 알려 주십시오.');
  let r;
  try {
    r = await fetch('https://api.elevenlabs.io/v1/convai/conversation/get-signed-url?agent_id=' + encodeURIComponent(agentId), { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY } });
  } catch (e) { throw new HttpError(502, 'upstream', '음성 서버에 연결하지 못했습니다. 잠시 뒤에 다시 시도해 주십시오.'); }
  if (!r.ok) throw new HttpError(502, 'upstream', '음성 서버가 연결을 허가하지 않았습니다(' + r.status + '). 선생님께 알려 주십시오.');
  const j = await r.json().catch(() => null);
  if (!j || typeof j.signed_url !== 'string' || !j.signed_url.startsWith('wss://api.elevenlabs.io/')) throw new HttpError(502, 'upstream', '음성 서버의 응답이 올바르지 않습니다.');
  return j.signed_url;
}

async function hSign(env, req, body) {
  const acc = await authenticate(env, req, body);
  const role = String(body.role || '');
  if (role === 'examiner' || role === 'partner') {
    const col = role === 'examiner' ? 'ex_left' : 'pa_left';
    const r = await env.DB.prepare('UPDATE tickets SET ' + col + ' = ' + col + ' - 1 WHERE code = ?1 AND id = ?2 AND exp > ?3 AND ' + col + ' > 0')
      .bind(String(body.ticket || ''), acc.id, now()).run();
    if (!r.meta.changes) throw new HttpError(403, 'no_ticket', '연습 시작 허가가 없거나 만료되었습니다. 처음부터 다시 시작해 주십시오.');
    try {
      return { url: await signedUrl(env, role === 'examiner' ? env.AGENT_EXAMINER : env.AGENT_PARTNER) };
    } catch (e) {
      await env.DB.prepare('UPDATE tickets SET ' + col + ' = ' + col + ' + 1 WHERE code = ?1').bind(String(body.ticket)).run();
      throw e;
    }
  }
  if (role === 'evaluator') {
    const exam = String(body.exam || ''), teil = checkExam(exam, body.teil);
    const has = await env.DB.prepare('SELECT 1 AS x FROM attempts WHERE id = ?1 AND exam = ?2 AND teil = ?3 LIMIT 1').bind(acc.id, exam, teil).first();
    if (!has) throw new HttpError(403, 'no_attempt', '연습 기록이 없는 Teil은 평가할 수 없습니다.');
    const cap = Math.max(4, acc.max * 2);
    const r = await env.DB.prepare('INSERT INTO evals(id, exam, teil, n, at, tries) VALUES(?1, ?2, ?3, 1, ?5, 1) ON CONFLICT(id, exam, teil) DO UPDATE SET n = n + 1, at = ?5, tries = tries + 1 WHERE n < ?4 AND tries < ?6')
      .bind(acc.id, exam, teil, cap, now(), EVAL_TRY_CAP).run();
    if (!r.meta.changes) throw new HttpError(429, 'eval_limit', '이 Teil의 평가 요청 횟수를 모두 사용했습니다.');
    try {
      return { url: await signedUrl(env, env.AGENT_EVALUATOR) };
    } catch (e) {
      await env.DB.prepare('UPDATE evals SET n = n - 1, tries = tries - 1, at = 0 WHERE id = ?1 AND exam = ?2 AND teil = ?3 AND n > 0').bind(acc.id, exam, teil).run();
      throw e;
    }
  }
  throw new HttpError(400, 'bad_role', '알 수 없는 요청입니다.');
}

/* 횟수 돌려받기(2026-12-14 바꿈)
   - kind 'noconn': 음성 서버와 대화가 시작되기 전에 연결이 실패한 시도. 시작 허가를 받은 지 10분 안이면 Teil마다 NOCONN_CAP번까지 돌려줍니다.
     예전에는 이것도 REFUND_CAP 2회에 함께 들어가, 음성 서버가 연결을 받지 않으면 세 번째 실패부터 학생의 연습 횟수가 그대로 줄었습니다.
   - kind 'eval': 평가 연결이 결과 없이 끝남. 마지막 평가 연결을 받은 지 10분 안이면 평가 요청 횟수 1회를 돌려줍니다.
   - 그 밖(대화가 시작된 뒤 60초 안에 끊김, 연습 도중 페이지가 새로 열림): Teil마다 REFUND_CAP번까지.
   학생 화면이 보낸 실패 사유(why)는 fail_log 표에 남깁니다(30일 지난 줄은 지움). */
async function logFail(env, acc, exam, teil, kind, why) {
  try {
    await env.DB.prepare('INSERT INTO fail_log(id, at, exam, teil, kind, why) VALUES(?1, ?2, ?3, ?4, ?5, ?6)').bind(acc.id, now(), exam, teil, kind, clean(why, 300)).run();
    await env.DB.prepare('DELETE FROM fail_log WHERE at < ?1').bind(now() - 30 * 86400000).run();
  } catch (e) { console.log('fail_log', e && e.message); }
}
async function hRefund(env, req, body) {
  const acc = await authenticate(env, req, body);
  const kind = String(body.kind || '');
  if (kind === 'eval') {
    const exam = String(body.exam || ''), teil = checkExam(exam, body.teil);
    await logFail(env, acc, exam, teil, 'eval', body.why);
    const r = await env.DB.prepare('UPDATE evals SET n = n - 1, at = 0 WHERE id = ?1 AND exam = ?2 AND teil = ?3 AND n > 0 AND at > ?4')
      .bind(acc.id, exam, teil, now() - EVAL_BACK_MS).run();
    if (!r.meta.changes) throw new HttpError(409, 'no_eval', '돌려줄 평가 요청을 찾지 못했습니다.');
    return { ok: true };
  }
  const code = String(body.ticket || '');
  const tk = await env.DB.prepare('SELECT exam, teil, no, exp FROM tickets WHERE code = ?1 AND id = ?2').bind(code, acc.id).first();
  if (!tk) throw new HttpError(403, 'no_ticket', '돌려줄 시도를 찾지 못했습니다.');
  const noconn = kind === 'noconn' && tk.exp - TICKET_TTL_MS > now() - NOCONN_WINDOW_MS;
  await logFail(env, acc, tk.exam, tk.teil, noconn ? 'noconn' : 'short', body.why);
  const r = noconn
    ? await env.DB.prepare('INSERT INTO refunds(id, exam, teil, n, nc) VALUES(?1, ?2, ?3, 0, 1) ON CONFLICT(id, exam, teil) DO UPDATE SET nc = nc + 1 WHERE nc < ?4')
      .bind(acc.id, tk.exam, tk.teil, acc.admin ? 9999 : NOCONN_CAP).run()
    : await env.DB.prepare('INSERT INTO refunds(id, exam, teil, n) VALUES(?1, ?2, ?3, 1) ON CONFLICT(id, exam, teil) DO UPDATE SET n = n + 1 WHERE n < ?4')
      .bind(acc.id, tk.exam, tk.teil, acc.admin ? 9999 : REFUND_CAP).run();
  if (!r.meta.changes) throw new HttpError(429, 'refund_limit', '이 Teil은 더 이상 횟수를 돌려받을 수 없습니다.');
  await env.DB.prepare('DELETE FROM tickets WHERE code = ?1').bind(code).run();
  await env.DB.prepare('DELETE FROM attempts WHERE id = ?1 AND exam = ?2 AND teil = ?3 AND no = ?4').bind(acc.id, tk.exam, tk.teil, tk.no).run();
  const c = await env.DB.prepare('SELECT COUNT(*) AS c FROM attempts WHERE id = ?1 AND exam = ?2 AND teil = ?3').bind(acc.id, tk.exam, tk.teil).first();
  return { ok: true, used: c.c };
}

async function hAdminUsage(env, req, body) {
  const acc = await authenticate(env, req, body);
  if (!acc.admin) throw new HttpError(403, 'no_access', '관리자만 볼 수 있습니다.');
  const accs = (await env.DB.prepare('SELECT id, name, levels, max, admin FROM accounts ORDER BY admin DESC, name').all()).results || [];
  const rs = (await env.DB.prepare('SELECT id, exam, teil, COUNT(*) AS c, MAX(at) AS last FROM attempts GROUP BY id, exam, teil').all()).results || [];
  const ev = (await env.DB.prepare('SELECT id, exam, teil, n FROM evals').all()).results || [];
  const byId = {};
  for (const a of accs) byId[a.id] = { name: a.name, levels: JSON.parse(a.levels), max: a.max, admin: !!a.admin, usage: {}, evals: {} };
  for (const r of rs) if (byId[r.id]) byId[r.id].usage[r.exam + '|' + r.teil] = { n: r.c, last: r.last };
  for (const r of ev) if (byId[r.id]) byId[r.id].evals[r.exam + '|' + r.teil] = r.n;
  for (const r of (await env.DB.prepare('SELECT id, exam FROM kapitel ORDER BY exam').all()).results || []) if (byId[r.id]) (byId[r.id].kapitel = byId[r.id].kapitel || []).push(r.exam);
  for (const r of (await env.DB.prepare('SELECT id, lv, keys, at FROM zert').all()).results || []) if (byId[r.id]) byId[r.id].zert = { lv: r.lv, keys: JSON.parse(r.keys), at: r.at };
  let fails = [];
  try { fails = (await env.DB.prepare('SELECT id, at, exam, teil, kind, why FROM fail_log ORDER BY at DESC LIMIT 40').all()).results || []; } catch (e) { }
  return { accounts: accs.map(a => byId[a.id]), fails };
}

async function hAdminReset(env, req, body) {
  const acc = await authenticate(env, req, body);
  if (!acc.admin) throw new HttpError(403, 'no_access', '관리자만 할 수 있습니다.');
  const target = idKey(body.target);
  const t = await env.DB.prepare('SELECT id FROM accounts WHERE id = ?1').bind(target).first();
  if (!t) throw new HttpError(404, 'no_account', '그 아이디가 없습니다.');
  const where = ['id = ?1'], args = [target];
  if (body.exam) {
    if (!EXAM_MAP[body.exam]) throw new HttpError(400, 'bad_exam', '알 수 없는 시험입니다.');
    where.push('exam = ?2'); args.push(String(body.exam));
    if (body.teil) { where.push('teil = ?3'); args.push(Number(body.teil)); }
  }
  const w = where.join(' AND ');
  const a = await env.DB.prepare('DELETE FROM attempts WHERE ' + w).bind(...args).run();
  await env.DB.prepare('DELETE FROM evals WHERE ' + w).bind(...args).run();
  await env.DB.prepare('DELETE FROM tickets WHERE ' + w).bind(...args).run();
  await env.DB.prepare('DELETE FROM refunds WHERE ' + w).bind(...args).run();
  return { ok: true, removed: a.meta.changes };
}

/* ---------------- 결과 메일 ----------------
   학생 화면이 연습 기록·평가 결과를 보내오면, 서버가 본문을 직접 만들어(모든 글자를 이스케이프) Google Apps Script 메일 중계로 넘깁니다.
   중계 주소(MAIL_URL)와 공유 키(MAIL_KEY)는 Worker 변수에만 있습니다. 받는 사람은 중계 스크립트에서 정합니다. */
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, n);
const hesc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eh = (v, n) => hesc(clean(v, n));
const arr = (v, n) => Array.isArray(v) ? v.slice(0, n) : [];
const num = v => { const x = Number(v); return Number.isFinite(x) ? Math.round(x * 10) / 10 : ''; };
const mmss = s => { s = Math.max(0, Math.round(Number(s) || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const kst = t => new Date(t + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 16);
const MARK = { yes: '✓', maybe: '△', no: '✗' };

function mailBodies(acc, p) {
  const sm = p.summary && typeof p.summary === 'object' ? p.summary : {};
  const isEval = p.kind === 'eval';
  const head = (isEval ? '평가 결과' : '연습 기록');
  const th = 'style="text-align:left;padding:4px 12px 4px 0;color:#555;font-weight:600;white-space:nowrap"';
  let h = '<div style="font-family:Arial,\'Malgun Gothic\',sans-serif;font-size:14px;line-height:1.6;color:#222;max-width:720px">' +
    '<h2 style="margin:0 0 8px">SODA 말하기 연습 · ' + head + '</h2>' +
    '<table style="border-collapse:collapse;margin-bottom:12px">' +
    '<tr><th ' + th + '>학생</th><td>' + eh(acc.name, 40) + '</td></tr>' +
    '<tr><th ' + th + '>시험</th><td>' + eh(p.exam_label, 80) + '</td></tr>' +
    '<tr><th ' + th + '>Teil</th><td>' + eh(p.teil_label, 120) + '</td></tr>' +
    '<tr><th ' + th + '>전송 시각</th><td>' + kst(now()) + ' (한국 시간)</td></tr></table>';
  let tx = 'SODA 말하기 연습 · ' + head + '\n학생: ' + clean(acc.name, 40) + '\n시험: ' + clean(p.exam_label, 80) + '\nTeil: ' + clean(p.teil_label, 120) + '\n';
  const ev = sm.evaluation && typeof sm.evaluation === 'object' ? sm.evaluation : null;
  if (ev) {
    h += '<h3 style="margin:16px 0 4px">총평</h3><p style="margin:0">' + eh(ev.overall, 1500) + '</p>';
    tx += '\n[총평]\n' + clean(ev.overall, 1500) + '\n';
    const gr = arr(ev.grades, 12);
    if (gr.length) {
      h += '<h3 style="margin:16px 0 4px">등급(SODA 추정)' + (ev.pointsMax ? ' · 합계 ' + eh(num(ev.points), 8) + '/' + eh(num(ev.pointsMax), 8) + '점' : '') + '</h3><table style="border-collapse:collapse;width:100%">' +
        gr.map(g => '<tr><td style="border-top:1px solid #ddd;padding:4px 8px 4px 0;vertical-align:top;white-space:nowrap"><b>' + eh(g.name, 60) + '</b></td><td style="border-top:1px solid #ddd;padding:4px 8px;vertical-align:top;white-space:nowrap">' + eh(g.grade, 12) + (g.max ? ' ' + eh(num(g.points), 8) + '/' + eh(num(g.max), 8) : '') + '</td><td style="border-top:1px solid #ddd;padding:4px 0;vertical-align:top">' + eh(g.reason, 400) + '</td></tr>').join('') + '</table>';
      tx += '\n[등급]\n' + gr.map(g => '- ' + clean(g.name, 60) + ': ' + clean(g.grade, 12) + (g.max ? ' ' + num(g.points) + '/' + num(g.max) : '') + ' — ' + clean(g.reason, 400)).join('\n') + '\n';
    }
    const list = (title, items, n) => {
      const a = arr(items, n).map(x => clean(x, 400)).filter(Boolean);
      if (!a.length) return;
      h += '<h3 style="margin:16px 0 4px">' + title + '</h3><ul style="margin:0;padding-left:20px">' + a.map(x => '<li>' + hesc(x) + '</li>').join('') + '</ul>';
      tx += '\n[' + title + ']\n' + a.map(x => '- ' + x).join('\n') + '\n';
    };
    list('잘한 점', ev.strengths, 8);
    const er = arr(ev.errors, 10);
    if (er.length) {
      h += '<h3 style="margin:16px 0 4px">고칠 문장</h3>' + er.map(x => '<div style="margin:0 0 8px"><div style="color:#b3261e">✗ ' + eh(x.o, 300) + '</div><div style="color:#1b6e3c">✓ ' + eh(x.c, 300) + '</div><div style="color:#555;font-size:13px">' + eh(x.why, 300) + '</div></div>').join('');
      tx += '\n[고칠 문장]\n' + er.map(x => '✗ ' + clean(x.o, 300) + '\n✓ ' + clean(x.c, 300) + '\n  ' + clean(x.why, 300)).join('\n') + '\n';
    }
    list('다음 연습', ev.next, 8);
    if (ev.comparison) { h += '<h3 style="margin:16px 0 4px">시도 비교</h3><p style="margin:0">' + eh(ev.comparison, 800) + '</p>'; tx += '\n[시도 비교]\n' + clean(ev.comparison, 800) + '\n'; }
  }
  let budget = 14000;
  for (const a of arr(sm.attempts, 2)) {
    if (!a || typeof a !== 'object') continue;
    h += '<h3 style="margin:20px 0 4px;border-top:2px solid #222;padding-top:10px">' + eh(num(a.no), 4) + '번째 시도</h3>';
    h += '<p style="margin:0 0 6px;color:#444">' + [
      '대화 시간 ' + mmss(a.durationSec), '학생 단어 ' + num(a.words), a.share !== '' && a.share != null ? '발화 비율 ' + num(a.share) + '%' : '', '가장 긴 발화 ' + num(a.longest) + '단어',
      '고정 표현 ' + num(a.phrases) + '종', '머뭇거림 ' + num(a.fillers) + '회'].filter(Boolean).map(x => hesc(x)).join(' · ') + '</p>';
    h += '<p style="margin:0 0 6px;color:#444">' + eh(a.reason, 200) + (a.partner ? ' · 파트너 ' + eh(a.partner, 30) : '') + '</p>';
    if (a.topic) h += '<p style="margin:0 0 6px;color:#444">고른 주제·카드: ' + eh(a.topic, 400) + '</p>';
    tx += '\n=== ' + num(a.no) + '번째 시도 · ' + mmss(a.durationSec) + ' · 학생 ' + num(a.words) + '단어 ===\n';
    const ck = arr(a.checks, 14);
    if (ck.length) {
      h += '<div style="margin:6px 0">' + ck.map(c => '<div>' + (MARK[c.status] || '·') + ' ' + eh(c.ko, 200) + (c.note ? ' <span style="color:#777;font-size:13px">— ' + eh(c.note, 200) + '</span>' : '') + '</div>').join('') + '</div>';
      tx += ck.map(c => (MARK[c.status] || '·') + ' ' + clean(c.ko, 200)).join('\n') + '\n';
    }
    let t = '';
    for (const b of arr(a.transcript, 120)) {
      if (!b || budget <= 0) break;
      const line = clean(b.text, 1200).slice(0, budget); budget -= line.length;
      h += (t === '' ? '<div style="margin-top:8px;padding:8px 12px;background:#f5f5f5;border-radius:6px">' : '') + '<div style="margin:0 0 6px"><b>' + eh(b.who, 12) + '</b> ' + hesc(line) + '</div>';
      t += clean(b.who, 12) + ': ' + line + '\n';
    }
    if (t) { h += '</div>'; tx += '\n' + t; }
    if (budget <= 0) h += '<p style="color:#777;font-size:13px">전사가 길어 일부만 표시했습니다. 전체는 첨부 파일에 있습니다.</p>';
  }
  h += '<p style="margin-top:20px;color:#777;font-size:13px">점수와 등급은 전사를 바탕으로 한 SODA의 추정이며 공식 채점이 아닙니다. 전체 내용은 첨부 파일(HTML)을 열어 확인해 주십시오.</p></div>';
  return { html: h, text: tx };
}

async function hReport(env, req, body) {
  const acc = await authenticate(env, req, body);
  const exam = String(body.exam || ''), teil = checkExam(exam, body.teil);
  const kind = body.kind === 'eval' ? 'eval' : 'attempt';
  const has = await env.DB.prepare('SELECT 1 AS x FROM attempts WHERE id = ?1 AND exam = ?2 AND teil = ?3 LIMIT 1').bind(acc.id, exam, teil).first();
  if (!has) throw new HttpError(403, 'no_attempt', '연습 기록이 없는 Teil의 결과는 보낼 수 없습니다.');
  if (!env.MAIL_URL || !env.MAIL_KEY) throw new HttpError(503, 'mail_off', '결과 전송 설정이 끝나지 않았습니다. 선생님께 알려 주십시오.');
  const file = body.file && typeof body.file === 'object' ? body.file : null;
  if (file && String(file.html || '').length > FILE_MAX) throw new HttpError(413, 'too_large', '결과 파일이 너무 큽니다.');
  const day = kst(now()).slice(0, 10), cap = acc.admin ? MAIL_DAILY_ADMIN : MAIL_DAILY;
  const q = await env.DB.prepare('INSERT INTO mails(id, day, n) VALUES(?1, ?2, 1) ON CONFLICT(id, day) DO UPDATE SET n = n + 1 WHERE n < ?3').bind(acc.id, day, cap).run();
  if (!q.meta.changes) throw new HttpError(429, 'mail_limit', '오늘 보낼 수 있는 결과 전송 횟수를 모두 사용했습니다. 내일 다시 시도해 주십시오.');
  const m = mailBodies(acc, { kind, exam_label: body.exam_label, teil_label: body.teil_label, summary: body.summary });
  const no = kind === 'attempt' && body.summary && Array.isArray(body.summary.attempts) && body.summary.attempts[0] ? num(body.summary.attempts[0].no) : '';
  const subject = '[SODA 말하기] ' + clean(acc.name, 40) + ' · ' + clean(body.exam_label, 60) + ' ' + clean(body.teil_label, 60).split(' · ')[0] + ' · ' + (kind === 'eval' ? '평가 결과' : (no ? no + '번째 ' : '') + '연습 기록');
  const payload = { key: env.MAIL_KEY, subject: clean(subject, 200), text: m.text, html: m.html };
  if (file && file.html) payload.file = { name: clean(file.name || 'SODA 말하기 결과.html', 120).replace(/[\\/:*?"<>|_]/g, ' ').replace(/\s+/g, ' '), html: String(file.html) };
  const undo = () => env.DB.prepare('UPDATE mails SET n = n - 1 WHERE id = ?1 AND day = ?2 AND n > 0').bind(acc.id, day).run().catch(() => { });
  let r, j = null;
  try {
    r = await fetch(env.MAIL_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow', signal: AbortSignal.timeout(25000) });
    j = await r.json().catch(() => null);
  } catch (e) { await undo(); throw new HttpError(502, 'mail_fail', '메일 서버에 연결하지 못했습니다. 잠시 뒤에 다시 시도해 주십시오.'); }
  if (!r.ok || !j || j.ok !== true) { await undo(); console.log('mail relay', r.status, j && j.error); throw new HttpError(502, 'mail_fail', '메일 서버가 발송을 거절했습니다. 잠시 뒤에 다시 시도해 주십시오.'); }
  return { ok: true };
}

/* ---------------- 학습 포탈 연동 ---------------- */
const PORTAL_DATA = 'https://sophiadeutschakademie.github.io/SODA-LERNPORTAL/data/';
let portalReady = null;
function portalTable(env) {
  if (!portalReady) portalReady = env.DB.prepare('CREATE TABLE IF NOT EXISTS portal_seen (sid TEXT PRIMARY KEY, name TEXT, at INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0)').run().catch(e => { portalReady = null; throw e; });
  return portalReady;
}
/* 포탈 학생 파일: salt(16) + iv(12) + 암호문(AES-256-GCM, 추가 데이터 = sid). k는 그 파일을 여는 32바이트 키(base64) */
async function portalOpen(env, body) {
  const sid = String(body.sid || ''), k = String(body.k || '');
  if (!/^[0-9a-f]{20}$/.test(sid) || k.length < 40 || k.length > 64) throw new HttpError(400, 'bad_portal', '요청 형식이 올바르지 않습니다.');
  let kb;
  try { kb = Uint8Array.from(atob(k), c => c.charCodeAt(0)); } catch (e) { throw new HttpError(400, 'bad_portal', '요청 형식이 올바르지 않습니다.'); }
  if (kb.length !== 32) throw new HttpError(400, 'bad_portal', '요청 형식이 올바르지 않습니다.');
  /* 학생 파일이 방금 바뀌었으면 저장해 둔 사본이 몇 분 늦을 수 있습니다. 처음 받은 파일이 열리지 않으면 저장해 둔 사본을 피해 한 번 더 받아 봅니다. */
  for (let i = 0; i < 2; i++) {
    let r;
    try { r = await fetch((env.PORTAL_DATA || PORTAL_DATA) + sid + '.bin' + (i ? '?t=' + now() : ''), { cf: i ? { cacheTtl: 0 } : { cacheTtl: 60, cacheEverything: true } }); }
    catch (e) { throw new HttpError(502, 'portal_fetch', '학습 포탈 파일을 불러오지 못했습니다.'); }
    if (r.status === 404) throw new HttpError(403, 'portal_auth', '학습 포탈 로그인을 확인하지 못했습니다.');
    if (!r.ok) throw new HttpError(502, 'portal_fetch', '학습 포탈 파일을 불러오지 못했습니다.');
    const b = new Uint8Array(await r.arrayBuffer());
    if (b.length < 29) continue;
    try {
      const key = await crypto.subtle.importKey('raw', kb, { name: 'AES-GCM' }, false, ['decrypt']);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28), additionalData: enc.encode(sid) }, key, b.slice(28));
      const d = JSON.parse(new TextDecoder().decode(pt)) || {};
      return { sid, name: String(d.name || ''), admin: d.role === 'admin', level: String(d.level || ''), exam: String(d.exam || ''), gr: Array.isArray(d.grammatik) };
    } catch (e) { /* 열리지 않으면 다음 차례에 새로 받아 다시 확인합니다 */ }
  }
  throw new HttpError(403, 'portal_auth', '학습 포탈 로그인을 확인하지 못했습니다.');
}

/* ---------------- 포탈 로그인으로 말하기 계정 맞추기 ----------------
   로그인 요청의 아이디·비밀번호가 맞지 않을 때만 부릅니다. 함께 온 포탈 로그인 확인값(sid, k)으로 포탈 학생 파일이 열리면,
   그 파일에 적힌 이름과 같은 아이디의 말하기 계정을 만들거나(없을 때) 비밀번호를 방금 보낸 것으로 바꿉니다(다를 때).
   - 보낸 아이디가 그 학생 파일의 이름과 같아야 합니다(띄어쓰기와 대소문자는 가리지 않음). 그래서 다른 학생의 계정은 바뀌지 않습니다.
     포탈 아이디가 이름과 다른 학생(이름이 같은 학생이 둘일 때 등)은 대상이 아니므로 계정을 직접 등록해야 합니다.
   - 관리자 계정과 포탈 관리자 파일은 대상이 아닙니다.
   - 새 계정: 아이디는 이름(소문자), 레벨은 포탈 레벨에서 정하고(portalLevels), Teil당 연습 횟수는 NEW_MAX입니다.
     이미 있는 계정은 비밀번호만 바꾸고 레벨·횟수·연습 기록은 그대로 둡니다.
   돌려주는 값: 계정 행. 맞출 수 없으면 null(보통의 로그인 실패로 처리합니다).
   포탈 파일을 받아 오지 못한 경우(502)는 그대로 알려, 학생 화면이 잠시 뒤 다시 시도하게 합니다. */
const NEW_MAX = 2;
const squash = s => s.replace(/\s+/g, '');
/* 포탈 레벨 → 계정에 넣는 키. GRAMMATIK(또는 GRAMMATIK 탭이 있는 학생) → A1. 그 밖의 레벨은 계정에 넣지 않습니다(2026-12-27):
   챕터 연습은 비밀번호로 연 챕터에서(kapitel), 모의고사는 자격증 대비반에(zert) 엽니다. */
function portalLevels(p) {
  return String(p.level || '').toUpperCase().trim() === 'GRAMMATIK' || p.gr ? ['A1'] : [];
}
async function portalAccount(env, body, id, pw) {
  let p;
  try { p = await portalOpen(env, body); }
  catch (e) { if (e instanceof HttpError && e.status === 502) throw e; return null; }
  const key = idKey(p.name);
  if (p.admin || !key || key.length > 40 || squash(key) !== squash(id)) return null;
  /* 이 학생의 계정: 이름과 같은 아이디. 없으면 띄어쓰기만 다른 아이디(하나뿐일 때) */
  let acc = await env.DB.prepare(ACC_COLS + 'id = ?1').bind(key).first();
  if (!acc) {
    const rs = (await env.DB.prepare(ACC_COLS + "REPLACE(id, ' ', '') = ?1 LIMIT 2").bind(squash(key)).all()).results || [];
    if (rs.length > 1) return null;
    acc = rs[0] || null;
  }
  if (acc && acc.admin) return null;
  if (acc && same(await hashPw(acc.salt, pw), acc.hash)) return acc;
  const salt = randHex(16), hash = await hashPw(salt, pw);
  if (acc) await env.DB.prepare('UPDATE accounts SET salt = ?2, hash = ?3 WHERE id = ?1').bind(acc.id, salt, hash).run();
  else await env.DB.prepare('INSERT INTO accounts(id, name, salt, hash, levels, max, admin) SELECT ?1, ?2, ?3, ?4, ?5, ?6, 0 WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE id = ?1)')
    .bind(key, norm(p.name).slice(0, 40), salt, hash, JSON.stringify(portalLevels(p)), NEW_MAX).run();
  acc = await env.DB.prepare(ACC_COLS + 'id = ?1').bind(acc ? acc.id : key).first();
  return acc && !acc.admin && same(await hashPw(acc.salt, pw), acc.hash) ? acc : null;
}
async function hPortalSeen(env, req, body) {
  const p = await portalOpen(env, body);
  if (p.admin) return { ok: true };
  await portalTable(env);
  await env.DB.prepare('INSERT INTO portal_seen(sid, name, at, n) VALUES(?1, ?2, ?3, 1) ON CONFLICT(sid) DO UPDATE SET name = ?2, at = ?3, n = n + 1')
    .bind(p.sid, p.name.slice(0, 40), now()).run();
  return { ok: true };
}

/* ---------------- 관리자 접속 기록 ----------------
   학습 포탈 관리자 화면이 열릴 때마다(/portal/status) 시각 · 기기 · 지역을 admin_log 표에 남기고, 처음 보는 기기이면 선생님께 메일을 보냅니다.
   - 기기는 관리자 화면(admin.js)이 그 브라우저에 만들어 둔 무작위 값(dev)으로 구별합니다. 표에는 그 값을 해시한 것만 둡니다.
     dev 없이 온 접속(예전 화면, 저장을 막은 브라우저)은 기기 이름과 지역으로 구별합니다. 시크릿 창이나 인터넷 사용 기록을 지운 브라우저는 새 기기가 됩니다.
   - 같은 기기가 같은 지역에서 ADMIN_GAP_MS 안에 다시 열면 새 줄을 만들지 않고 그 줄의 마지막 시각(last)과 횟수(n)를 고칩니다. neu가 1인 줄은 그 기기의 첫 접속입니다.
   - 지역은 Cloudflare가 인터넷 회선으로 짐작한 곳이라 실제 위치와 다를 수 있습니다. IP 주소는 남기지 않습니다.
   - ADMIN_KEEP_MS 동안 쓰지 않은 줄은 지웁니다. 그 뒤에 다시 쓰는 기기는 처음 보는 기기가 됩니다.
   - 기록이나 메일이 실패해도 학생 현황은 그대로 보냅니다(이때 adm은 null). */
const ADMIN_GAP_MS = 30 * 60 * 1000;
const ADMIN_KEEP_MS = 180 * 24 * 3600 * 1000;
const ADMIN_ROWS = 100;        // 관리자 화면에 돌려주는 줄 수
const ADMIN_MAIL_DAILY = 10;   // 하루에 보내는 알림 메일 수
/* 말하기 결과 메일 중계(MAIL_URL · MAIL_KEY)가 받지 않으면 쓰는 주소: SODA Modelltest 제출 받기 Apps Script의 lehrwerk 형식(학생 화면에도 있는 공개 주소) */
const NOTICE_URL = 'https://script.google.com/macros/s/AKfycbxMAWjrhVgLqgKBYa3tZBIxbfnQ7Y1DYzmKO9fOonJbSdHE6_g1TDEXeykziZo1ujTt7g/exec';
const CITY_KO = { seoul: '서울', busan: '부산', daegu: '대구', incheon: '인천', gwangju: '광주', daejeon: '대전', ulsan: '울산', sejong: '세종', suwon: '수원', seongnam: '성남', goyang: '고양', yongin: '용인', bucheon: '부천',
  ansan: '안산', anyang: '안양', namyangju: '남양주', hwaseong: '화성', pyeongtaek: '평택', uijeongbu: '의정부', siheung: '시흥', paju: '파주', gimpo: '김포', gwangmyeong: '광명', gunpo: '군포', icheon: '이천', osan: '오산',
  hanam: '하남', yangju: '양주', guri: '구리', anseong: '안성', pocheon: '포천', uiwang: '의왕', yeoju: '여주', gwacheon: '과천', dongducheon: '동두천', chuncheon: '춘천', wonju: '원주', gangneung: '강릉', cheongju: '청주',
  chungju: '충주', cheonan: '천안', asan: '아산', jeonju: '전주', iksan: '익산', gunsan: '군산', mokpo: '목포', yeosu: '여수', suncheon: '순천', pohang: '포항', gyeongju: '경주', gumi: '구미', andong: '안동',
  changwon: '창원', gimhae: '김해', jinju: '진주', yangsan: '양산', jeju: '제주', seogwipo: '서귀포' };

let adminReady = null;
function adminTable(env) {
  if (!adminReady) adminReady = env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS admin_log (id INTEGER PRIMARY KEY, dev TEXT NOT NULL, at INTEGER NOT NULL, last INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 1, label TEXT NOT NULL, place TEXT NOT NULL, neu INTEGER NOT NULL DEFAULT 0)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS admin_log_dev ON admin_log(dev, last)')
  ]).catch(e => { adminReady = null; throw e; });
  return adminReady;
}
/* 「윈도우 PC · Edge」, 「안드로이드 휴대폰 SM-S928N · Edge」. 기종(model)과 손가락 터치 수(touch)는 관리자 화면이 함께 보냅니다 */
function deviceLabel(req, body) {
  const ua = req.headers.get('User-Agent') || '', plat = req.headers.get('Sec-CH-UA-Platform') || '';
  const phone = req.headers.get('Sec-CH-UA-Mobile') === '?1' || /Mobile/.test(ua), model = clean(body.model, 40).trim();
  const os = /iPhone|iPod/.test(ua) ? '아이폰'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && Number(body.touch) > 1) ? '아이패드'
    : /Android/.test(ua + plat) ? (phone ? '안드로이드 휴대폰' : '안드로이드 태블릿')
    : /Windows/.test(ua) ? '윈도우 PC' : /CrOS/.test(ua) ? '크롬북' : /Macintosh/.test(ua) ? '맥' : /Linux/.test(ua) ? '리눅스 PC' : '알 수 없는 기기';
  const br = /KAKAOTALK/i.test(ua) ? '카카오톡' : /Edg(A|iOS)?\//.test(ua) ? 'Edge' : /Whale\//.test(ua) ? '웨일' : /SamsungBrowser\//.test(ua) ? '삼성 인터넷' : /OPR\//.test(ua) ? 'Opera'
    : /(Firefox|FxiOS)\//.test(ua) ? 'Firefox' : /(Chrome|CriOS)\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '알 수 없는 브라우저';
  return os + (model ? ' ' + model : '') + ' · ' + br;
}
/* 「부천 · KT」, 「독일 Hannover · htp GmbH」 */
function placeLabel(cf) {
  const cc = String((cf && cf.country) || '').toUpperCase(), city = clean(cf && cf.city, 60).trim(), org = clean(cf && cf.asOrganization, 60).trim();
  let land = '';
  if (cc === 'T1') land = 'Tor 망';
  else if (cc && cc !== 'XX' && (cc !== 'KR' || !city)) { try { land = new Intl.DisplayNames(['ko'], { type: 'region' }).of(cc) || cc; } catch (e) { land = cc; } }
  const ort = cc === 'KR' ? CITY_KO[city.toLowerCase().replace(/[- ](si|gun|gu|city)$/, '')] || city : city;
  const isp = /^(korea telecom|kt\b)/i.test(org) ? 'KT' : /sk broadband/i.test(org) ? 'SK브로드밴드' : /sk telecom/i.test(org) ? 'SK텔레콤' : /hellovision/i.test(org) ? 'LG헬로비전' : /^lg ?(powercomm|uplus|u\+|dacom|telecom)/i.test(org) ? 'LG유플러스' : org;
  return [[land, ort].filter(Boolean).join(' '), isp].filter(Boolean).join(' · ') || '알 수 없는 지역';
}
async function adminSeen(env, req, body, ctx) {
  await adminTable(env);
  const t = now(), label = deviceLabel(req, body), place = placeLabel(req.cf), DB = env.DB;
  const own = /^[0-9a-f]{32}$/.test(String(body.dev || ''));
  const dev = hex(await crypto.subtle.digest('SHA-256', enc.encode(own ? 'soda-admin|' + body.dev : 'soda-admin-x|' + label + '|' + place))).slice(0, 32);
  /* 한 묶음(트랜잭션)으로 실행해, 같은 기기의 요청 두 개가 함께 와도 한 번만 새 기기가 됩니다 */
  const r = await DB.batch([
    DB.prepare('DELETE FROM admin_log WHERE last < ?1').bind(t - ADMIN_KEEP_MS),
    DB.prepare('UPDATE admin_log SET last = ?1, n = n + 1, label = ?2 WHERE id = (SELECT id FROM admin_log WHERE dev = ?3 AND place = ?4 AND last > ?5 ORDER BY last DESC LIMIT 1) RETURNING id').bind(t, label, dev, place, t - ADMIN_GAP_MS),
    DB.prepare('INSERT INTO admin_log(dev, at, last, n, label, place, neu) SELECT ?1, ?2, ?2, 1, ?3, ?4, NOT EXISTS (SELECT 1 FROM admin_log WHERE dev = ?1) WHERE NOT EXISTS (SELECT 1 FROM admin_log WHERE dev = ?1 AND place = ?4 AND last > ?5) RETURNING id, neu').bind(dev, t, label, place, t - ADMIN_GAP_MS),
    DB.prepare('SELECT id, dev, at, last, n, label, place, neu FROM admin_log ORDER BY last DESC, id DESC LIMIT ?1').bind(ADMIN_ROWS),
    DB.prepare('SELECT dev, label, MIN(at) AS first, MAX(last) AS last FROM admin_log GROUP BY dev, label ORDER BY first')
  ]);
  const fresh = (r[2].results || [])[0], cur = fresh || (r[1].results || [])[0] || {};
  if (fresh && fresh.neu) {
    const job = adminMail(env, t, label, place).catch(e => console.log('admin mail', e && e.message || e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
  }
  /* 기기 이름: 가장 최근 이름을 쓰고, 이름이 같은 기기가 여러 대면 처음 연 순서대로 번호를 붙입니다 */
  const devs = {}, num = {}, nm = {};
  for (const x of r[4].results || []) { const d = devs[x.dev] || (devs[x.dev] = { last: 0 }); if (x.last > d.last) { d.last = x.last; d.label = x.label; } }
  for (const k in devs) (num[devs[k].label] = num[devs[k].label] || []).push(k);
  for (const l in num) num[l].forEach((k, i) => { nm[k] = num[l].length > 1 ? l.replace(' · ', ' #' + (i + 1) + ' · ') : l; });
  return { id: cur.id || 0, devs: Object.keys(devs).length, rows: (r[3].results || []).map(x => ({ id: x.id, at: x.at, last: x.last, n: x.n, d: nm[x.dev] || x.label, p: x.place, neu: !!x.neu, me: x.dev === dev })) };
}
async function adminMail(env, t, label, place) {
  const day = kst(t).slice(0, 10);
  const q = await env.DB.prepare('INSERT INTO mails(id, day, n) VALUES(?1, ?2, 1) ON CONFLICT(id, day) DO UPDATE SET n = n + 1 WHERE n < ?3').bind('~admin', day, ADMIN_MAIL_DAILY).run();
  if (!q.meta.changes) return false;
  const rows = [['시각', kst(t) + ' (한국 시간)'], ['기기', label], ['지역', place]];
  const p = [
    '직접 여신 것이면 그대로 두시면 됩니다. 같은 기기는 다시 알리지 않습니다.',
    '직접 여신 것이 아니면 다른 사람이 관리 비밀번호를 알고 있는 것입니다. 관리 비밀번호를 바꿔야 합니다.',
    '지역은 인터넷 회선으로 짐작한 곳이라 실제 위치와 다를 수 있습니다. 시크릿 창을 쓰거나 인터넷 사용 기록을 지우면 쓰시던 기기도 처음 보는 기기로 나옵니다. 지금까지의 기록은 관리자 화면 맨 위의 「지난 접속」을 누르면 볼 수 있습니다.'
  ];
  const head = '학습 포탈 관리자 화면이 처음 보는 기기에서 열렸습니다.';
  const text = head + '\n\n' + rows.map(x => x[0] + ': ' + x[1]).join('\n') + '\n\n' + p.join('\n\n');
  const html = '<div style="font-family:sans-serif;font-size:15px;line-height:1.7;color:#262220;max-width:620px"><p style="font-size:17px;font-weight:700;margin:0 0 12px">' + hesc(head) + '</p><table style="border-collapse:collapse;margin:0 0 16px">'
    + rows.map(x => '<tr><td style="padding:4px 18px 4px 0;color:#6b665f">' + hesc(x[0]) + '</td><td style="padding:4px 0;font-weight:600">' + hesc(x[1]) + '</td></tr>').join('') + '</table>'
    + p.map((x, i) => '<p style="margin:0 0 10px' + (i === 2 ? ';color:#6b665f;font-size:13px' : '') + '">' + hesc(x) + '</p>').join('') + '</div>';
  const post = async (url, o) => {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(o), redirect: 'follow', signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.ok === true) return true;
      console.log('admin mail relay', r.status, j && (j.error || j.message));
    } catch (e) { console.log('admin mail relay', e && e.message); }
    return false;
  };
  if (env.MAIL_URL && env.MAIL_KEY && await post(env.MAIL_URL, { key: env.MAIL_KEY, subject: clean('[SODA 학습 포탈] 처음 보는 기기에서 관리자 화면이 열렸습니다 · ' + label + ' · ' + place, 200), text, html })) return true;
  return post(NOTICE_URL, { v: 1, app: 'lehrwerk', appName: '학습 포탈 관리자', name: '처음 보는 기기에서 열림', finished: kst(t), body: text, count: '1' });
}

async function hPortalStatus(env, req, body, ctx) {
  const p = await portalOpen(env, body);
  if (!p.admin) throw new HttpError(403, 'no_access', '관리자만 볼 수 있습니다.');
  await portalTable(env);
  const adm = await adminSeen(env, req, body, ctx).catch(e => { console.log('admin log', e && e.stack || e); return null; });
  const seen = {};
  for (const r of (await env.DB.prepare('SELECT sid, at, n FROM portal_seen').all()).results || []) seen[r.sid] = { at: r.at, n: r.n };
  const sp = {};
  const accs = (await env.DB.prepare('SELECT id, name FROM accounts').all()).results || [];
  for (const a of accs) sp[a.id] = { name: a.name, n: 0, last: null, exam: null, teil: null };
  for (const r of (await env.DB.prepare('SELECT id, COUNT(*) AS c FROM attempts GROUP BY id').all()).results || []) if (sp[r.id]) sp[r.id].n = r.c;
  const last = (await env.DB.prepare('SELECT a.id, a.exam, a.teil, a.at FROM attempts a JOIN (SELECT id, MAX(at) AS m FROM attempts GROUP BY id) b ON a.id = b.id AND a.at = b.m').all()).results || [];
  for (const r of last) if (sp[r.id]) { sp[r.id].last = r.at; sp[r.id].exam = r.exam; sp[r.id].teil = r.teil; }
  return { now: now(), seen, sp, adm };
}

const ROUTES = { '/login': hLogin, '/start': hStart, '/sign': hSign, '/refund': hRefund, '/report': hReport, '/admin/usage': hAdminUsage, '/admin/reset': hAdminReset, '/portal/seen': hPortalSeen, '/portal/status': hPortalStatus };
const BODY_MAX = { '/report': 420 * 1000 };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) return json(req, env, 200, { ok: true, service: 'soda-sprechen' });
    const h = ROUTES[url.pathname];
    if (!h || req.method !== 'POST') return json(req, env, 404, { error: 'not_found', message: '없는 주소입니다.' });
    try {
      const text = await req.text();
      if (text.length > (BODY_MAX[url.pathname] || 4000)) throw new HttpError(413, 'too_large', '요청이 너무 큽니다.');
      let body; try { body = JSON.parse(text || '{}'); } catch (e) { throw new HttpError(400, 'bad_json', '요청 형식이 올바르지 않습니다.'); }
      if (!body || typeof body !== 'object') throw new HttpError(400, 'bad_json', '요청 형식이 올바르지 않습니다.');
      return json(req, env, 200, await h(env, req, body, ctx));
    } catch (e) {
      if (e instanceof HttpError) return json(req, env, e.status, { error: e.code, message: e.message, ...e.extra });
      console.log('error', e && e.stack || e);
      return json(req, env, 500, { error: 'server', message: '서버에 문제가 생겼습니다. 잠시 뒤에 다시 시도해 주십시오.' });
    }
  }
};
