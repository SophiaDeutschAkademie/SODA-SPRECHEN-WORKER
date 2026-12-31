// 관리자 접속 기록(/portal/status의 adminSeen) 시험. 사용: node --no-warnings test/admin-log.test.mjs  (Node 22 이상)
// 실제 서버나 메일을 쓰지 않습니다. 학습 포탈 파일과 메일 중계는 이 파일이 흉내 냅니다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeD1 } from './d1.mjs';

const src = path.resolve(process.argv[2] || new URL('../worker.js', import.meta.url).pathname);
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'spw-')), 'worker.mjs'); // 저장소의 worker.js는 확장자 때문에 바로 불러올 수 없음
fs.copyFileSync(src, tmp);

const b64 = u => Buffer.from(u).toString('base64');
const files = {};
async function portalFile(sid, obj) {
  const k = crypto.getRandomValues(new Uint8Array(32)), salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', k, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(sid) }, key, new TextEncoder().encode(JSON.stringify(obj))));
  files[sid] = Buffer.concat([salt, iv, ct]);
  return { sid, k: b64(k) };
}
const ADMIN = await portalFile('a'.repeat(20), { role: 'admin', name: '김종훈', students: [] });
const STUD = await portalFile('b'.repeat(20), { name: '시험학생', level: 'A2' });

let mails = [], relayOk = true, noticeOk = true;
globalThis.fetch = async (url, o) => {
  url = String(url);
  const m = /\/data\/([0-9a-f]{20})\.bin/.exec(url);
  if (m) return files[m[1]] ? new Response(files[m[1]]) : new Response('', { status: 404 });
  const via = url === 'https://relay.test/' ? 'relay' : url.startsWith('https://script.google.com/') ? 'notice' : '';
  if (!via) throw new Error('unexpected fetch ' + url);
  const ok = via === 'relay' ? relayOk : noticeOk;
  mails.push({ via, ok, body: JSON.parse(o.body) });
  return new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: 'no file' }));
};
const realNow = Date.now; let T = Date.UTC(2026, 11, 31, 10, 45, 0); Date.now = () => T;
const quiet = console.log; let logged = []; console.log = (...a) => logged.push(a.join(' '));

const SCHEMA = `CREATE TABLE accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, levels TEXT NOT NULL, max INTEGER NOT NULL DEFAULT 2, admin INTEGER NOT NULL DEFAULT 0);
CREATE TABLE attempts (id TEXT NOT NULL, exam TEXT NOT NULL, teil INTEGER NOT NULL, no INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (id, exam, teil, no));
CREATE TABLE mails (id TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (id, day));
CREATE TABLE fails (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
INSERT INTO accounts VALUES ('시험학생','시험학생','s','h','["A1"]',2,0);
INSERT INTO attempts VALUES ('시험학생','ueb-a1-03',1,1,1000);`;
let gen = 0;
async function server() {
  const w = (await import(pathToFileURL(tmp).href + '?g=' + (++gen))).default, DB = makeD1(); DB._db.exec(SCHEMA);
  const env = { DB, MAIL_URL: 'https://relay.test/', MAIL_KEY: 'k' };
  return {
    DB, env,
    async call(p, body, ua = WIN, cf = ICN, h = {}) {
      const jobs = [];
      const req = new Request('https://sprechen.test' + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': ua, ...h }, body: JSON.stringify(body) });
      Object.defineProperty(req, 'cf', { value: cf });
      const r = await w.fetch(req, env, { waitUntil: j => jobs.push(j) });
      const j = await r.json(); await Promise.all(jobs);
      return { st: r.status, j, jobs: jobs.length };
    }
  };
}
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0';
const AND = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36 EdgA/159.0.0.0';
const ICN = { country: 'KR', city: 'Incheon', asOrganization: 'Korea Telecom' }, ANS = { country: 'KR', city: 'Ansan-si', asOrganization: 'Korea Telecom' };
const dev = c => c.repeat(32), adm = d => ({ ...ADMIN, dev: d });
let n = 0; const t = async (name, f) => { mails = []; relayOk = noticeOk = true; logged = []; await f(); n++; quiet('ok  ' + name); };

await t('학생 키로는 볼 수도 없고 남지도 않음', async () => {
  const s = await server(), r = await s.call('/portal/status', { ...STUD, dev: dev('1') });
  assert.equal(r.st, 403); assert.equal(mails.length, 0);
  assert.equal(s.DB._db.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE name = 'admin_log'").get().c, 0);
});
await t('처음 보는 기기: 한 줄이 남고 메일이 한 통 감', async () => {
  const s = await server(), r = await s.call('/portal/status', adm(dev('1')));
  assert.equal(r.st, 200); assert.equal(r.jobs, 1);
  assert.deepEqual(r.j.adm, { id: 1, devs: 1, rows: [{ id: 1, at: T, last: T, n: 1, d: '윈도우 PC · Edge', p: '인천 · KT', neu: true, me: true }] });
  assert.equal(mails.length, 1); assert.equal(mails[0].via, 'relay'); assert.equal(mails[0].body.key, 'k');
  assert.equal(mails[0].body.subject, '[SODA 학습 포탈] 처음 보는 기기에서 관리자 화면이 열렸습니다 · 윈도우 PC · Edge · 인천 · KT');
  assert.match(mails[0].body.text, /시각: 2026-12-31 19:45 \(한국 시간\)\n기기: 윈도우 PC · Edge\n지역: 인천 · KT/);
  assert.match(mails[0].body.html, /<td[^>]*>윈도우 PC · Edge<\/td>/);
  assert.equal(r.j.sp['시험학생'].n, 1); assert.deepEqual(r.j.seen, {});
});
await t('같은 기기: 30분 안이면 같은 줄, 지나면 새 줄, 지역이 바뀌면 새 줄. 메일은 다시 안 감', async () => {
  const s = await server(), t0 = T; await s.call('/portal/status', adm(dev('1'))); mails = [];
  T += 10 * 60000; let a = (await s.call('/portal/status', adm(dev('1')))).j.adm;
  assert.equal(a.id, 1); assert.equal(a.rows.length, 1); assert.equal(a.rows[0].n, 2); assert.equal(a.rows[0].at, t0); assert.equal(a.rows[0].last, T);
  T += 31 * 60000; a = (await s.call('/portal/status', adm(dev('1')))).j.adm; assert.equal(a.rows.length, 2); assert.equal(a.id, 2); assert.equal(a.rows[0].neu, false);
  T += 60000; a = (await s.call('/portal/status', adm(dev('1')), WIN, ANS)).j.adm; assert.equal(a.rows.length, 3); assert.equal(a.rows[0].p, '안산 · KT'); assert.equal(a.rows[0].neu, false);
  assert.equal(a.devs, 1); assert.equal(mails.length, 0);
});
await t('이름이 같은 기기는 처음 연 순서대로 번호, 다른 기기의 줄은 me가 아님', async () => {
  const s = await server(); await s.call('/portal/status', adm(dev('1'))); T += 1000;
  await s.call('/portal/status', { ...adm(dev('2')), model: 'SM-S928N' }, AND, ICN, { 'Sec-CH-UA-Mobile': '?1' }); T += 1000;
  const a = (await s.call('/portal/status', adm(dev('3')), WIN, ANS)).j.adm;
  assert.deepEqual(a.rows.map(x => [x.d, x.p, x.me]), [['윈도우 PC #2 · Edge', '안산 · KT', true], ['안드로이드 휴대폰 SM-S928N · Edge', '인천 · KT', false], ['윈도우 PC #1 · Edge', '인천 · KT', false]]);
  assert.equal(a.devs, 3); assert.equal(mails.length, 3);
  assert.ok(!JSON.stringify(a).includes(dev('1')) && !JSON.stringify(s.DB._db.prepare('SELECT * FROM admin_log').all()).includes(dev('1')), '기기 값이 응답이나 표에 그대로 나오면 안 됨');
});
await t('기기 값이 없거나 틀리면 기기 이름과 지역으로 구별', async () => {
  const s = await server(); await s.call('/portal/status', { ...ADMIN }); await s.call('/portal/status', { ...ADMIN, dev: 'xyz' });
  assert.equal(mails.length, 1);
  const a = (await s.call('/portal/status', { ...ADMIN }, WIN, ANS)).j.adm; assert.equal(a.devs, 2); assert.equal(mails.length, 2);
});
await t('같은 새 기기의 요청이 한꺼번에 와도 한 줄, 메일 한 통', async () => {
  const s = await server(); await Promise.all([1, 2, 3].map(() => s.call('/portal/status', adm(dev('5')))));
  assert.equal(mails.length, 1); assert.equal(s.DB._db.prepare('SELECT COUNT(*) AS c, SUM(n) AS n FROM admin_log').get().n, 3); assert.equal(s.DB._db.prepare('SELECT COUNT(*) AS c FROM admin_log').get().c, 1);
});
await t('결과 메일 중계가 거절하면 다른 중계로, 둘 다 안 되어도 화면은 그대로', async () => {
  let s = await server(); relayOk = false; let r = await s.call('/portal/status', adm(dev('1')));
  assert.equal(r.st, 200); assert.deepEqual(mails.map(m => m.via), ['relay', 'notice']);
  const b = mails[1].body; assert.equal(b.v, 1); assert.equal(b.app, 'lehrwerk'); assert.ok(b.name && b.appName && b.body.includes('인천 · KT'));
  s = await server(); mails = []; noticeOk = false; r = await s.call('/portal/status', adm(dev('1'))); assert.equal(r.st, 200); assert.equal(r.j.adm.rows.length, 1);
  s = await server(); mails = []; noticeOk = true; delete s.env.MAIL_KEY; await s.call('/portal/status', adm(dev('1'))); assert.deepEqual(mails.map(m => m.via), ['notice']);
});
await t('알림 메일은 하루 10통까지', async () => {
  const s = await server(); for (let i = 0; i < 14; i++) { T += 1000; await s.call('/portal/status', adm(i.toString(16).padStart(32, '0'))); }
  assert.equal(mails.length, 10); assert.equal(s.DB._db.prepare('SELECT COUNT(*) AS c FROM admin_log').get().c, 14);
  T += 86400000; await s.call('/portal/status', adm(dev('e'))); assert.equal(mails.length, 11);
});
await t('180일 동안 쓰지 않은 기록은 지워지고 그 기기는 다시 처음 보는 기기', async () => {
  const s = await server(); await s.call('/portal/status', adm(dev('1'))); T += 181 * 86400000; mails = [];
  const a = (await s.call('/portal/status', adm(dev('1')))).j.adm; assert.equal(a.rows.length, 1); assert.equal(a.rows[0].neu, true); assert.equal(mails.length, 1);
});
await t('기록하지 못해도 학생 현황은 그대로(adm은 null)', async () => {
  const s = await server(); s.DB._db.exec('CREATE TABLE admin_log (x TEXT)');
  const r = await s.call('/portal/status', adm(dev('1'))); assert.equal(r.st, 200); assert.equal(r.j.adm, null); assert.equal(r.j.sp['시험학생'].n, 1); assert.equal(mails.length, 0);
});
await t('기기 이름', async () => {
  const s = await server(), M = 'Mozilla/5.0 '; let i = 0;
  const C = [
    [M + '(iPhone; CPU iPhone OS 20_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/20.1 Mobile/15E148 Safari/604.1', {}, '아이폰 · Safari'],
    [M + '(iPhone; CPU iPhone OS 20_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/20.0 EdgiOS/159.0 Mobile/15E148 Safari/605.1.15', {}, '아이폰 · Edge'],
    [M + '(Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/20.1 Safari/605.1.15', { touch: 5 }, '아이패드 · Safari'],
    [M + '(Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', { touch: 0 }, '맥 · Chrome'],
    [M + '(Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Whale/6.1.2.3 Safari/537.36', {}, '윈도우 PC · 웨일'],
    [M + '(Linux; Android 16; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/30.0 Chrome/140.0.0.0 Mobile Safari/537.36', { model: 'SM-S928N' }, '안드로이드 휴대폰 SM-S928N · 삼성 인터넷'],
    [M + '(Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', { model: 'SM-X910' }, '안드로이드 태블릿 SM-X910 · Chrome'],
    [M + '(X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', {}, '리눅스 PC · Firefox'],
    ['curl/8.0', { model: '<b>x</b>\u0000' + 'y'.repeat(60) }, '알 수 없는 기기 <b>x</b>' + 'y'.repeat(32) + ' · 알 수 없는 브라우저']
  ];
  for (const [ua, x, want] of C) { T += 1000; const a = (await s.call('/portal/status', { ...adm((++i).toString(16).padStart(32, '0')), ...x }, ua)).j.adm; assert.equal(a.rows[0].d.replace(/ #\d+/, ''), want); }
  assert.ok(mails.at(-1).body.html.includes('&lt;b&gt;x&lt;/b&gt;') && !mails.at(-1).body.html.includes('<b>x'), '메일 본문에서 글자를 이스케이프해야 함');
});
await t('지역 이름', async () => {
  const s = await server();
  const C = [
    [{ country: 'KR', city: 'Bucheon-si', asOrganization: 'Korea Telecom' }, '부천 · KT'], [{ country: 'KR', city: 'Seoul', asOrganization: 'SK Broadband Co Ltd' }, '서울 · SK브로드밴드'],
    [{ country: 'KR', city: 'Daegu', asOrganization: 'LG POWERCOMM' }, '대구 · LG유플러스'], [{ country: 'KR', city: 'Jeju City', asOrganization: 'SK Telecom' }, '제주 · SK텔레콤'],
    [{ country: 'KR', city: 'Hongcheon-gun', asOrganization: 'LG HelloVision Corp.' }, 'Hongcheon-gun · LG헬로비전'], [{ country: 'KR', asOrganization: 'Korea Telecom' }, '대한민국 · KT'],
    [{ country: 'DE', city: 'Hannover', asOrganization: 'htp GmbH' }, '독일 Hannover · htp GmbH'], [{ country: 'T1' }, 'Tor 망'], [{ country: 'XX' }, '알 수 없는 지역'], [null, '알 수 없는 지역']
  ];
  for (const [cf, want] of C) { T += 1000; const a = (await s.call('/portal/status', adm(dev('1')), WIN, cf)).j.adm; assert.equal(a.rows[0].p, want); }
});
Date.now = realNow; quiet('\n' + n + '개 모두 통과');
