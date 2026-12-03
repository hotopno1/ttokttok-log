// 똑똑! 저장 연결 — 0.10.0
// 2인 배치(cloud): 학교마다 자기 파이어베이스 프로젝트에 모든 기록을 암호화해서 저장해요.
// 1인 배치(pc): 기록은 보건실 PC의 기록 폴더(예: D:\똑똑일지)에 암호 파일로만 저장해요.
//   학생 태블릿을 쓰면 학년·반·번호·아픈 곳만 암호화해서 파이어베이스를 잠깐 거쳐 가고, PC가 받으면 바로 지워요.
// 모든 학생 정보는 보건실 비밀번호로 이 기기에서 암호화한 뒤에 올려요.
// 파이어베이스에는 알아볼 수 없는 암호문과 저장 시각만 남아요.
window.CLOUD_LOADED = true;

const FB = '11.10.0';
const KN = window.KNOCK;
const CFG_KEY = 'knock.fb';
const ITER = 310000;               // 비밀번호 → 열쇠 만들기 반복 횟수
const PIECE = 900000;              // 문서 하나에 넣는 암호문 글자 수 (파이어베이스 문서 한도 1MB)
const SINGLE = ['call', 'drugs', 'roster', 'stockLog']; // 따로 저장하는 묶음 (나머지 설정은 meta)
const esc = KN.esc;
const DEMO = !!KN.demo;
const enterDemo = () => { try { localStorage.setItem('knock.demo', '1'); } catch (e) {} location.replace(location.pathname + '#start'); };
const demoBtn = '<button class="btn big ghost" id="cgDemo">비밀번호 없이 둘러보기</button><div class="xs muted" style="margin-top:-4px">둘러보기는 클라우드에 올리지 않고 이 기기에만 잠깐 저장해요. 예시 자료로 화면과 기능을 시험할 수 있어요.</div>';
const bindDemo = () => { const b = document.getElementById('cgDemo'); if (b) b.onclick = enterDemo; };

/* ---------------- 작은 도구 ---------------- */
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
const b64url = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const hash = (str) => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36); };
const rid = () => Math.random().toString(36).slice(2, 10);

/* ---------------- 학교 연결 설정 ---------------- */
function parseConfig(text) {
  const pick = (k) => { const m = String(text).match(new RegExp(k + '["\']?\\s*:\\s*["\']([^"\']+)["\']')); return m ? m[1].trim() : ''; };
  const c = { apiKey: pick('apiKey'), authDomain: pick('authDomain'), projectId: pick('projectId'), storageBucket: pick('storageBucket'), messagingSenderId: pick('messagingSenderId'), appId: pick('appId') };
  if (!c.apiKey || !c.projectId || !c.appId) return null;
  if (!c.authDomain) c.authDomain = c.projectId + '.firebaseapp.com';
  if (!c.messagingSenderId) c.messagingSenderId = (c.appId.split(':')[1] || '');
  return c;
}
function readConfig() { try { const c = JSON.parse(lsGet(CFG_KEY)); return c && c.apiKey && c.projectId && c.appId ? c : null; } catch (e) { return null; } }
function linkOf(c) { const o = { k: c.apiKey, p: c.projectId, a: c.appId }; if (c.authDomain !== c.projectId + '.firebaseapp.com') o.d = c.authDomain; return b64url(JSON.stringify(o)); }
function fromLink(s) { try { const o = JSON.parse(unb64url(s)); if (!o.k || !o.p || !o.a) return null; return { apiKey: o.k, projectId: o.p, appId: o.a, authDomain: o.d || o.p + '.firebaseapp.com', messagingSenderId: o.a.split(':')[1] || '' }; } catch (e) { return null; } }
function forgetLocal() {
  // 다른 학교로 바꿀 때: 이 기기에 남은 기록 사본과 동기화 정보를 지워요
  lsDel(KN.KEY);
  Object.keys(localStorage).filter((k) => k.startsWith('knock.sync')).forEach(lsDel);
  try { sessionStorage.clear(); } catch (e) {}
  KN.setS(KN.blankState());
}
function useConfig(c) {
  const old = readConfig();
  if (old && old.projectId !== c.projectId) forgetLocal();
  lsSet(CFG_KEY, JSON.stringify(c));
}
// QR이나 연결 주소(?fb=…)로 들어오면 그 학교로 연결해요
(() => {
  const q = new URLSearchParams(location.search).get('fb');
  if (!q) return;
  const c = fromLink(q);
  if (c) useConfig(c);
  history.replaceState(null, '', location.pathname + location.hash);
})();
const CFG = readConfig();
// 1인 배치 태블릿 중계: 모든 학교가 함께 쓰는 파이어베이스 (학교는 만들 필요 없어요)
// 방 번호와 열쇠는 학교 PC에서 만들어 QR로만 태블릿에 건네요. 중계에는 열쇠가 가지 않아서 운영자도 내용을 볼 수 없어요.
const RELAY_CFG = { apiKey: 'AIzaSyBAIL7Cez34XrbVro8_ssDseS6rSxYJTH4', authDomain: 'ttokttok-log.firebaseapp.com', projectId: 'ttokttok-log', appId: '1:585681754255:web:a5adcf7da691b79b53f8fa' };
let RELAY = null; // { room, key } — 중계로 연결할 때
let MODE = lsGet('knock.mode'); if (MODE === null) MODE = CFG ? 'cloud' : ''; if (MODE === 'choose') MODE = '';
const ISK = KN.route() === 'kiosk';
const PCT = MODE === 'pc' && !DEMO && !ISK;  // 1인 배치 · 보건실 PC
const PQK = MODE === 'pc' && !DEMO && ISK;   // 1인 배치 · 학생 태블릿
const SYNC_KEY = CFG ? 'knock.sync.' + CFG.projectId : '';
if (CFG && !lsGet(SYNC_KEY) && lsGet('knock.sync')) { lsSet(SYNC_KEY, lsGet('knock.sync')); lsDel('knock.sync'); } // 0.3.0판에서 옮겨요

/* ---------------- 화면 (연결 전) ---------------- */
const $app = () => document.getElementById('app');
let FB_PHASE = false; // 1인 배치 PC: 기록 폴더를 연 뒤 태블릿 연결(파이어베이스)을 확인하는 중
function gate(inner, wide) {
  const skip = PCT && FB_PHASE ? '<button class="link small" id="cgSkip" style="align-self:flex-start;color:var(--muted)">태블릿 연결은 건너뛰고 기록만 열기</button>' : '';
  $app().innerHTML = `<div class="wrap" style="max-width:${wide ? 640 : 520}px"><div class="card stack" style="margin-top:50px">
    <div class="row">${KN.SYMBOL(48)}<div><h1 style="font-size:26px;font-weight:900">똑똑!</h1><div class="muted b">보건실 접수 도우미${PCT || PQK ? ' · 1인 배치' : ''}</div></div></div>${PCT && FB_PHASE ? '<div class="tag t" style="align-self:flex-start">학생 태블릿 연결</div>' : ''}${inner}${skip}</div></div>`;
  const sk = document.getElementById('cgSkip'); if (sk) sk.onclick = () => { FBST = 'skip'; bootPC(); };
}
const msg = (t) => gate(`<p class="muted" style="margin:0">${t}</p>`);
const errBox = (t) => t ? `<div class="note small" style="color:var(--or-d)">${esc(t)}</div>` : '';

/* ---------------- 2인 배치 설치 도우미 ---------------- */
// 단계마다 파이어베이스 화면을 새 창으로 열어 주고, 거기서 할 일만 짧게 알려 줘요.
const WIZ_KEY = 'knock.wiz';
const fbc = (pid, path) => `https://console.firebase.google.com/project/${encodeURIComponent(pid || '_')}/${path}`;
const DOMAIN = location.hostname;
async function copyText(t, btn, done) {
  try { await navigator.clipboard.writeText(t); if (btn) { const o = btn.textContent; btn.textContent = done || '복사했어요 ✓'; setTimeout(() => { btn.textContent = o; }, 2500); } }
  catch (e) { KN.toast('복사하지 못했어요 · 글을 직접 골라 복사해 주세요'); }
}
async function rulesText() { const r = await fetch('firestore.rules', { cache: 'no-cache' }); return r.text(); }
const wzOpen = (url, label) => `<a class="btn" href="${url}" target="_blank" rel="noopener" style="align-self:flex-start">${label} <span aria-hidden="true">↗</span></a>`;
const wzStyle = `<style>
  .wz{border:1px solid var(--line);border-radius:14px;background:#fff}
  .wz.on{border:2px solid var(--teal)}
  .wz-h{display:flex;align-items:center;gap:10px;width:100%;background:none;border:none;padding:12px 14px;font:inherit;font-weight:700;color:inherit;text-align:left;cursor:pointer}
  .wz-n{flex:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--line);font-size:14px}
  .wz.on .wz-n{background:var(--teal);color:#fff}.wz.done .wz-n{background:var(--teal-s,#E6F2F0);color:var(--teal)}
  .wz.done .wz-h{color:var(--muted)}
  .wz-b{padding:0 16px 16px 52px;display:flex;flex-direction:column;gap:10px}
  .wz-b ol{margin:0;padding-left:20px;line-height:1.9}
  .wz-b .say{background:#F5F7F6;border-radius:6px;padding:1px 6px;font-weight:700}
</style>`;

function showConnect(err) {
  if (PQK) { gate(`<h2 style="font-size:20px;margin:0">아직 보건실 PC와 연결되지 않았어요</h2><p class="muted small" style="margin:0;line-height:1.7">보건실 PC의 똑똑일지 <b>설정 › 학생 화면(태블릿) 연결</b>에 있는 QR을 이 태블릿 카메라로 찍어 주세요.</p>`); return; }
  let w = {}; try { w = JSON.parse(lsGet(WIZ_KEY) || '{}') || {}; } catch (e) { w = {}; }
  const step = Math.min(6, Math.max(1, w.step || 1));
  const pid = w.cfg ? w.cfg.projectId : '';
  const go = (n, extra) => { lsSet(WIZ_KEY, JSON.stringify(Object.assign(w, extra || {}, { step: n }))); showConnect(); window.scrollTo(0, 0); };
  const S1 = `<p class="small muted" style="margin:0;line-height:1.7">파이어베이스는 구글이 무료로 주는 <b>온라인 저장 공간</b>이에요. 우리 학교 구글 계정 안에 똑똑일지 기록을 넣어 둘 칸을 만드는 거예요.</p>
    ${wzOpen('https://console.firebase.google.com/', '파이어베이스 열기')}
    <ol class="small"><li><b>학교 업무용 구글 계정</b>으로 로그인해요. (계속 쓸 계정이에요)</li>
      <li><span class="say">프로젝트 만들기</span> (또는 <span class="say">시작하기</span>)를 눌러요.</li>
      <li>이름은 <span class="say">똑똑일지</span>처럼 아무거나 쓰고, 약관에 체크한 뒤 <span class="say">계속</span>을 눌러요.</li>
      <li>Gemini, Google 애널리틱스는 <b>꺼도 돼요</b>. <span class="say">프로젝트 만들기</span> → 다 되면 <span class="say">계속</span>.</li></ol>`;
  const S2 = `${wzOpen(fbc('', 'settings/general'), '웹앱 등록 화면 열기')}
    <ol class="small"><li>프로젝트를 고르라고 하면 <b>방금 만든 프로젝트</b>를 눌러요.</li>
      <li>아래쪽 <b>내 앱</b>에서 <span class="say">&lt;/&gt;</span> 모양(웹) 단추를 눌러요.</li>
      <li>앱 닉네임에 <span class="say">똑똑</span>을 쓰고 <span class="say">앱 등록</span>을 눌러요. (호스팅 체크는 하지 않아요)</li>
      <li><code>const firebaseConfig = {</code> 로 시작하는 회색 상자를 <b>통째로 복사</b>해서 아래 칸에 붙여 넣어요.</li></ol>
    <textarea id="wzCfg" rows="7" placeholder="여기에 붙여 넣어요 (Ctrl+V)" style="font-family:monospace;font-size:13px">${w.cfg ? esc('const firebaseConfig = ' + JSON.stringify(w.cfg, null, 2) + ';') : ''}</textarea>
    <div id="wzCfgMsg" class="small">${pid ? `<span style="color:var(--teal);font-weight:700">✓ 프로젝트 '${esc(pid)}'를 찾았어요</span>` : ''}</div>`;
  const S3 = `${wzOpen(fbc(pid, 'authentication/providers'), '로그인 설정 열기')}
    <ol class="small"><li><span class="say">시작하기</span>가 보이면 눌러요.</li>
      <li>로그인 방법 목록에서 <span class="say">Google</span>을 눌러요.</li>
      <li><span class="say">사용 설정</span>을 켜고, <b>프로젝트 지원 이메일</b>에서 내 계정을 고른 뒤 <span class="say">저장</span>을 눌러요.</li></ol>
    ${wzOpen(fbc(pid, 'authentication/settings'), '승인된 도메인 열기')}
    <ol class="small"><li>왼쪽 목록에서 <span class="say">승인된 도메인</span>을 눌러요.</li>
      <li><span class="say">도메인 추가</span>를 누르고 아래 주소를 붙여 넣은 뒤 <span class="say">추가</span>를 눌러요.</li></ol>
    <div class="row"><code style="font-size:15px;background:#F5F7F6;padding:6px 10px;border-radius:8px">${esc(DOMAIN)}</code><button class="btn line" id="wzDomain">주소 복사</button></div>`;
  const S4 = `${wzOpen(fbc(pid, 'firestore'), '데이터베이스 화면 열기')}
    <ol class="small"><li><span class="say">데이터베이스 만들기</span>를 눌러요. (버전을 고르라고 하면 <b>Standard</b>)</li>
      <li>위치는 <span class="say">asia-northeast3 (Seoul)</span>을 골라요. <b>나중에 바꿀 수 없어요.</b></li>
      <li><span class="say">프로덕션 모드에서 시작</span>을 고르고 <span class="say">만들기</span>를 눌러요.</li></ol>`;
  const S5 = `<p class="small muted" style="margin:0;line-height:1.7">우리 학교 계정만 기록을 열 수 있게 잠그는 단계예요.</p>
    <button class="btn line" id="wzRules" style="align-self:flex-start">① 보안 규칙 복사하기</button>
    ${wzOpen(fbc(pid, 'firestore/databases/-default-/rules'), '② 규칙 화면 열기')}
    <ol class="small"><li>열린 화면의 글상자를 눌러 <b>전부 지우고</b> (Ctrl+A → Delete)</li>
      <li>복사한 규칙을 붙여 넣은 뒤 (Ctrl+V) <span class="say">게시</span>를 눌러요.</li>
      <li>규칙 화면이 바로 안 열리면 데이터베이스 화면 위쪽의 <span class="say">규칙</span> 탭을 눌러요.</li></ol>`;
  const S6 = `<p class="small" style="margin:0;line-height:1.7">다 됐어요! <b>연결하기</b>를 누르면 구글 로그인 → 관리 계정 정하기 → 보건실 비밀번호 만들기 순서로 이어져요.</p>
    <button class="btn big" id="wzConnect" style="align-self:flex-start">연결하기</button>`;
  const steps = [['파이어베이스 프로젝트 만들기', S1, '3분'], ['웹앱 등록하고 설정값 붙여 넣기', S2, '3분'], ['구글 로그인 켜기', S3, '3분'], ['데이터베이스 만들기 (서울)', S4, '2분'], ['보안 규칙 붙여 넣기', S5, '2분'], ['똑똑일지와 연결하기', S6, '2분']];
  gate(`${wzStyle}<h2 style="font-size:21px;margin:0">우리 학교 저장소 만들기</h2>
    <p class="muted small" style="margin:0;line-height:1.7">차례대로 따라 하면 15분쯤 걸려요. 초록 단추를 누르면 <b>새 창</b>으로 파이어베이스 화면이 열려요. 거기서 할 일을 마치고 이 창으로 돌아와 <b>했어요</b>를 눌러요. 이 창은 닫지 마세요.</p>
    ${steps.map(([t, body, min], i) => { const n = i + 1; const cls = n === step ? 'on' : n < step ? 'done' : '';
      return `<div class="wz ${cls}"><button class="wz-h" data-wz="${n}"><span class="wz-n">${n < step ? '✓' : n}</span><span style="flex:1">${t}</span><span class="xs muted" style="font-weight:400">${min}</span></button>
        ${n === step ? `<div class="wz-b">${body}${errBox(err)}<div class="row">${n > 1 ? '<button class="btn ghost" id="wzPrev">이전</button>' : ''}${n < 6 ? `<button class="btn" id="wzNext">${n === 2 ? '다음' : '했어요, 다음'}</button>` : ''}</div></div>` : ''}</div>`; }).join('')}
    <div class="note g small" style="line-height:1.7"><b>우리 학교가 이미 쓰고 있다면</b> 만들지 않아도 돼요. 쓰고 있는 PC의 <b>설정</b>에 있는 QR을 찍거나 '다른 기기 연결 주소'로 열면 바로 연결돼요.</div>
    ${demoBtn}<button class="link small" id="mAgain" style="align-self:flex-start;color:var(--muted)">저장 방식 다시 고르기</button>`, true);
  bindDemo();
  document.getElementById('mAgain').onclick = () => { lsSet('knock.mode', 'choose'); location.reload(); };
  document.querySelectorAll('[data-wz]').forEach((b) => { b.onclick = () => go(+b.dataset.wz); });
  const prev = document.getElementById('wzPrev'); if (prev) prev.onclick = () => go(step - 1);
  const next = document.getElementById('wzNext');
  if (next) next.onclick = () => {
    if (step === 2) {
      const c = parseConfig(document.getElementById('wzCfg').value);
      if (!c) { showConnect('설정값을 읽지 못했어요. 회색 상자 안의 글을 통째로 복사해서 붙여 넣어 주세요.'); return; }
      go(3, { cfg: c }); return;
    }
    go(step + 1);
  };
  const ta = document.getElementById('wzCfg');
  if (ta) ta.oninput = () => { const c = parseConfig(ta.value); document.getElementById('wzCfgMsg').innerHTML = c ? `<span style="color:var(--teal);font-weight:700">✓ 프로젝트 '${esc(c.projectId)}'를 찾았어요</span>` : (ta.value.trim() ? '<span style="color:var(--or-d)">아직 다 붙여 넣지 않은 것 같아요</span>' : ''); };
  const dm = document.getElementById('wzDomain'); if (dm) dm.onclick = () => copyText(DOMAIN, dm);
  const rl = document.getElementById('wzRules'); if (rl) rl.onclick = async () => { try { await copyText(await rulesText(), rl, '① 복사했어요 ✓'); } catch (e) { KN.toast('규칙을 불러오지 못했어요'); } };
  const cn = document.getElementById('wzConnect');
  if (cn) cn.onclick = () => { if (!w.cfg) { go(2); return; } useConfig(w.cfg); location.reload(); };
}

/* ---------------- 파이어베이스 불러오기 ---------------- */
let fbApp = null, fbAuth = null, fbFs = null;
if ((CFG || MODE === 'pc') && !DEMO) {
  try {
    [fbApp, fbAuth, fbFs] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${FB}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${FB}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${FB}/firebase-firestore.js`)
    ]);
  } catch (e) { fbApp = null; }
}
const { initializeApp } = fbApp || {};
const { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } = fbAuth || {};
const { getFirestore, doc, getDoc, setDoc, deleteDoc, updateDoc, arrayUnion, arrayRemove, collection, query, where, onSnapshot, writeBatch, serverTimestamp, Timestamp } = fbFs || {};

function offlineGate(text) {
  if (PCT) { FBST = 'off'; bootPC(); return; } // 기록은 PC에 있으니 그대로 열어요
  if (PQK) { gate(`<p style="margin:0">${text}</p><button class="btn big" id="cgRetry">다시 연결하기</button>`); document.getElementById('cgRetry').onclick = () => location.reload(); return; }
  const st = lsGet(SYNC_KEY);
  gate(`<p style="margin:0">${text}</p>
    <div class="row"><button class="btn big" id="cgRetry">다시 연결하기</button>${st ? '<button class="btn big ghost" id="cgLocal">이 기기 자료로 열기</button>' : ''}</div>
    ${st ? '<div class="note g small">이 기기 자료로 열면 마지막으로 받아 둔 기록으로 일할 수 있어요. 다음에 연결되면 그동안 적은 기록을 클라우드에 올려요.</div>' : ''}`);
  document.getElementById('cgRetry').onclick = () => location.reload();
  const l = document.getElementById('cgLocal'); if (l) l.onclick = () => { setStatus('off'); KN.boot(); drawBadge(); };
}

/* ---------------- 암호화 ---------------- */
const te = new TextEncoder(), td = new TextDecoder();
const b64 = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => { const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; };
async function derive(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', te.encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: unb64(salt), iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
let KEYC = null;
async function encWith(key, str) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(str)); return { iv: b64(iv), d: b64(ct) }; }
const enc = (str) => encWith(KEYC, str);
async function decWith(key, iv, d) { return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(d))); }
async function keyOk(key, cfg) { try { return (await decWith(key, cfg.check.iv, cfg.check.d)) === 'knock-ok'; } catch (e) { return false; } }

// 열쇠는 꺼낼 수 없는 형태로 이 기기 안(IndexedDB)에만 보관해요
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('knock-cloud', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbDo(mode, fn) { try { const d = await idb(); return await new Promise((res) => { const q = fn(d.transaction('keys', mode).objectStore('keys')); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); }); } catch (e) { return null; } }
const keyName = (salt) => 'key-' + (CFG ? CFG.projectId : '') + '-' + salt;
const idbGet = (k) => idbDo('readonly', (s) => s.get(k));
const idbPut = (k, v) => idbDo('readwrite', (s) => s.put(v, k));
const idbClear = () => idbDo('readwrite', (s) => s.clear());
const idbDel = (k) => idbDo('readwrite', (s) => s.delete(k));

/* ---------------- 묶음 나누기 ---------------- */
let SY = null; // { salt, lastU, acked: { p: {}, v: {} } }
let syncTimer = null;
function writeSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => lsSet(SYNC_KEY, JSON.stringify(SY)), 300); }
function partsOf(S) {
  const out = {}; const meta = {};
  for (const k of Object.keys(S)) if (k !== 'visits' && k !== 'archives' && !SINGLE.includes(k)) meta[k] = S[k];
  out.meta = meta;
  for (const k of SINGLE) out[k] = S[k] ?? null;
  for (const a of (S.archives || [])) out['archive-' + a.year] = a;
  return out;
}
function applyPart(name, val, del) {
  const S = KN.getS();
  if (name === 'meta') { if (!del) Object.assign(S, val); }
  else if (name.startsWith('archive-')) {
    const y = Number(name.slice(8));
    S.archives = (S.archives || []).filter((a) => a.year !== y);
    if (!del) S.archives.push(val);
    S.archives.sort((a, b) => a.year - b.year);
  } else if (SINGLE.includes(name)) S[name] = del ? KN.blankState()[name] : val;
}

/* ---------------- 상태 표시 ---------------- */
let STATUS = 'ok', USER = null, OWNER = null;
const badge = document.createElement('button');
badge.className = 'noprint';
badge.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:40;border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.08);display:none';
document.body.appendChild(badge);
const STATUS_TEXT = { ok: '☁ 저장됨', up: '☁ 올리는 중…', off: '⚠ 오프라인 · 이 기기에만 저장 중', err: '⚠ 저장 실패 · 다시 시도할게요' };
function setStatus(s) { STATUS = s; drawBadge(); const el = document.getElementById('cgStatus'); if (el) el.textContent = STATUS_TEXT[s]; }
function drawBadge() {
  const kiosk = KN.route() === 'kiosk';
  badge.style.display = KN.booted() && !kiosk && !DEMO ? 'block' : 'none';
  if (!KN.booted()) return;
  if (PCT) {
    badge.textContent = (FILE_TEXT[FSTAT] || '') + (FBST !== 'none' ? ' · ' + (FB_TEXT[FBST] || '') : '');
    badge.style.color = FSTAT === 'err' || FBST === 'off' ? 'var(--or-d)' : 'var(--teal-d)';
    const el = document.getElementById('pcLast'); if (el) el.textContent = LAST_SAVE ? new Date(LAST_SAVE).toLocaleString('ko-KR') : '-';
    const f = document.getElementById('pcFbSt'); if (f) f.textContent = FB_TEXT[FBST] || '';
    return;
  }
  badge.textContent = STATUS_TEXT[STATUS] || '';
  badge.style.color = STATUS === 'off' || STATUS === 'err' ? 'var(--or-d)' : 'var(--teal-d)';
}
window.addEventListener('hashchange', drawBadge);
badge.onclick = () => {
  const go = () => setTimeout(() => document.getElementById('cloudCard')?.scrollIntoView({ behavior: 'smooth' }), 80);
  if (location.hash === '#config') go(); else { location.hash = 'config'; go(); }
};

/* ---------------- 설정 화면의 '클라우드 연결' 칸 ---------------- */
const isOwner = () => !!(USER && OWNER && OWNER.uid === USER.uid);
function membersHtml() {
  const members = (OWNER && OWNER.emails) || [];
  return `<div class="stack" style="gap:8px"><div class="b small">함께 쓰는 계정</div>
      <div class="xs muted">${PCT ? '학생 태블릿에서 로그인할 구글 계정(태블릿 전용 계정 등)을 여기에 더해 두세요.' : '태블릿 전용 구글 계정이나 다른 보건 선생님 계정을 더하면 그 계정으로도 열 수 있어요.'} 기록을 보려면 보건실 비밀번호도 알아야 해요.</div>
      ${members.length ? `<div class="chips">${members.map((m) => `<span class="tag">${esc(m)}${isOwner() ? ` <button class="link xs" data-cloud="memberDel" data-email="${esc(m)}" aria-label="${esc(m)} 빼기">빼기</button>` : ''}</span>`).join('')}</div>` : '<div class="xs muted">아직 없어요</div>'}
      ${isOwner() ? `<div class="row" style="flex-wrap:nowrap"><input id="cgMemberIn" type="email" placeholder="더할 구글 계정 (예: knock.tablet@gmail.com)" style="flex:1"><button class="btn line" data-cloud="memberAdd">더하기</button></div>` : (USER ? '<div class="xs muted">함께 쓰는 계정은 관리 계정만 바꿀 수 있어요.</div>' : '')}
    </div>`;
}
const modeBtn = (to) => `<div class="row" style="border-top:1px solid var(--line);padding-top:10px"><button class="link small" data-cloud="modeChange">저장 방식 바꾸기 (${to}로)</button></div>`;
function cardHtml() {
  if (DEMO) return '';
  if (PCT) return pcCardHtml();
  if (!CFG) return '';
  return `<section id="cloudCard" class="card stack"><h2 style="font-size:19px">저장 방식 · 2인 배치 (클라우드)</h2>
    <div class="note small" style="line-height:1.7">학생 이름과 건강 정보를 학교 밖 클라우드에 저장하는 방식이에요. 학생·보호자 <b>개인정보 수집·이용 동의</b>를 받았는지 확인해 주세요. <a href="consent.html" target="_blank" rel="noopener" style="color:var(--teal);font-weight:700">동의서 양식</a></div>
    <div class="small" style="line-height:1.8">연결된 파이어베이스: <b>${esc(CFG.projectId)}</b><br>
      로그인 계정: <b>${esc(USER ? USER.email : '-')}</b> ${USER ? (isOwner() ? '<span class="tag t">관리 계정</span>' : '<span class="tag">함께 쓰는 계정</span>') : ''}<br>
      상태: <span id="cgStatus">${STATUS_TEXT[STATUS]}</span></div>
    ${membersHtml()}
    <div class="stack" style="gap:6px"><div class="b small">다른 PC·휴대폰 연결</div>
      <div class="xs muted">이 주소를 다른 기기에서 열면 우리 학교 클라우드로 바로 연결돼요. 학생 화면(태블릿)은 아래 QR을 쓰세요.</div>
      <div class="row"><input type="text" readonly value="${esc(teacherLink())}" style="flex:1 1 260px" onfocus="this.select()"><button class="btn ghost" data-cloud="copyLink">주소 복사</button></div></div>
    <div class="row"><button class="btn ghost" data-cloud="logout">이 기기에서 로그아웃</button><button class="link" style="color:var(--or-d)" data-cloud="disconnect">다른 학교로 연결 바꾸기</button></div>
    <div class="xs muted">로그아웃하면 이 기기에 남은 기록 사본과 보관한 열쇠를 지워요. 클라우드의 기록은 그대로 있어요.</div>
    ${modeBtn('1인 배치 · PC 저장')}
  </section>`;
}
const teacherLink = () => location.origin + location.pathname + '?fb=' + linkOf(CFG) + '#start';
async function leave(alsoConfig) {
  if (STATUS !== 'ok') { const sure = await KN.ask('아직 다 올리지 못했어요', '지금 나가면 올리지 못한 기록이 사라질 수 있어요. 그래도 나갈까요?', '나가기', true); if (!sure) return; }
  lsDel(KN.KEY); Object.keys(localStorage).filter((k) => k.startsWith('knock.sync')).forEach(lsDel);
  if (alsoConfig) lsDel(CFG_KEY);
  await idbClear();
  try { sessionStorage.clear(); } catch (e) {}
  if (auth) await signOut(auth).catch(() => {});
  location.replace(location.pathname);
}
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-cloud]'); if (!el) return;
  const act = el.dataset.cloud;
  if (act === 'copyLink') { try { await navigator.clipboard.writeText(teacherLink()); KN.toast('주소를 복사했어요'); } catch (er) { KN.toast('복사하지 못했어요 · 주소를 직접 골라 복사해 주세요'); } }
  if (act === 'logout') { if (await KN.ask('이 기기에서 로그아웃할까요?', '이 기기에 남은 기록 사본과 보관한 열쇠를 지워요. 다시 쓰려면 구글 로그인과 보건실 비밀번호를 넣어요.', '로그아웃', true)) leave(false); }
  if (act === 'disconnect') { if (await KN.ask('다른 학교로 연결을 바꿀까요?', '이 기기에서 로그아웃하고 연결 설정도 지워요. 지금 학교 클라우드의 기록은 그대로 있어요.', '연결 바꾸기', true)) leave(true); }
  if (act === 'modeChange') { changeMode(); return; }
  if (act === 'pcFbConnect') {
    const c = parseConfig(document.getElementById('pcCfg').value);
    if (!c) { KN.toast('설정값을 읽지 못했어요 · apiKey, projectId, appId가 있는지 확인해 주세요'); return; }
    lsSet(CFG_KEY, JSON.stringify(c)); await flushFile(); location.reload(); return;
  }
  if (act === 'pcFbRetry') { await flushFile(); location.reload(); return; }
  if (act === 'pcFbForget') {
    if (!(await KN.ask('태블릿 연결을 끊을까요?', '학생 태블릿에서 접수를 받지 않아요. 기록 폴더의 기록은 그대로 있어요. 다시 쓰려면 firebaseConfig를 다시 붙여 넣어요.', '연결 끊기', true))) return;
    if (auth) await signOut(auth).catch(() => {});
    lsDel(CFG_KEY); await flushFile(); location.reload(); return;
  }
  if (act === 'relayNew') { newRelay(); return; }
  if (act === 'pcBackupNow') { await flushFile(true); KN.toast(FSTAT === 'ok' ? '오늘 날짜 백업을 기록 폴더에 저장했어요' : '저장하지 못했어요'); return; }
  if (act === 'memberAdd') {
    const inp = document.getElementById('cgMemberIn'); const em = (inp.value || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { KN.toast('구글 계정 이메일을 적어 주세요'); return; }
    try { await updateDoc(doc(db, 'meta', 'owner'), { emails: arrayUnion(em) }); OWNER.emails = [...new Set([...(OWNER.emails || []), em])]; KN.toast(em + ' 계정을 더했어요'); KN.refresh(); }
    catch (er) { KN.toast('더하지 못했어요 (' + (er.code || er.message) + ')'); }
  }
  if (act === 'memberDel') {
    const em = el.dataset.email;
    if (!(await KN.ask('이 계정을 뺄까요?', `<b>${esc(em)}</b> 계정은 더 이상 우리 학교 기록을 열 수 없어요.`, '빼기', true))) return;
    try { await updateDoc(doc(db, 'meta', 'owner'), { emails: arrayRemove(em) }); OWNER.emails = (OWNER.emails || []).filter((x) => x !== em); KN.toast('뺐어요'); KN.refresh(); }
    catch (er) { KN.toast('빼지 못했어요 (' + (er.code || er.message) + ')'); }
  }
});

/* ---------------- 시작 ---------------- */
let auth = null, db = null;
let loaded = false, loadedP = false, loadedV = false;
const sent = { p: {}, v: {} };
let partDocs = new Map();
let pushTimer = null, pushing = false, again = false;
let MAXN = 400; // 보안 규칙이 큰 묶음을 막으면 작게 나눠 올려요
/* ---------- 함께 입력: 지금 어떤 학생 줄을 고치고 있는지 알려요 ---------- */
// parts 모음에 'zz-presence-<계정>' 문서로 남겨요 (이름·학생 id도 보건실 비밀번호로 잠가요)
const EDITORS = new Map(); // uid → { vid, name, at }
let myEdit = { vid: null, name: '' }, presTimer = null;
async function writePresence() {
  if (!loaded || !USER || !KEYC) return;
  try { const e = await enc(JSON.stringify({ vid: myEdit.vid, name: myEdit.name })); await setDoc(doc(db, 'parts', 'zz-presence-' + USER.uid), { pres: true, iv: e.iv, d: e.d, at: Date.now() }); } catch (er) { console.warn('[똑똑 입력 중 표시]', er.code || er); }
}
async function readPresence(docs) {
  let changed = false;
  for (const d of docs) {
    const m = d.data(); if (!m || !m.pres || d.id === 'zz-presence-' + (USER && USER.uid)) continue;
    const uid = d.id.slice('zz-presence-'.length);
    try { const o = JSON.parse(await decWith(KEYC, m.iv, m.d)); const prev = EDITORS.get(uid); EDITORS.set(uid, { vid: o.vid, name: o.name, at: m.at || 0 }); if (!prev || prev.vid !== o.vid) changed = true; } catch (e) {}
  }
  if (changed) KN.refresh();
}
setInterval(() => { // 오래된 표시 지우기
  let changed = false; for (const [k, e] of EDITORS) if (e.vid && Date.now() - e.at > 60000) { e.vid = null; changed = true; }
  if (changed) KN.refresh();
}, 15000);
window.CLOUD = {
  dirty: () => { if (!loaded) return; clearTimeout(pushTimer); pushTimer = setTimeout(push, 700); setStatus('up'); },
  link: () => CFG && !DEMO ? linkOf(CFG) : '',
  cardHtml,
  me: () => USER ? { uid: USER.uid, name: USER.displayName || (USER.email || '').split('@')[0], email: USER.email } : null,
  setEditing: (vid, name) => {
    myEdit = { vid: vid || null, name: name || '' }; clearInterval(presTimer); writePresence();
    if (vid) presTimer = setInterval(writePresence, 20000);
  },
  editors: () => [...EDITORS.values()].filter((e) => e.vid && Date.now() - e.at < 60000)
};
window.addEventListener('pagehide', () => { if (myEdit.vid) { myEdit.vid = null; writePresence(); } });

// (시작은 이 파일 맨 끝에서 해요)
function fbStart() {
  if (!fbApp) { offlineGate('인터넷에 연결되지 않아 클라우드에 접속하지 못했어요.'); return; }
  const app = initializeApp(CFG);
  auth = getAuth(app);
  db = getFirestore(app);
  getRedirectResult(auth).catch(() => {});
  let handled = false;
  onAuthStateChanged(auth, (user) => {
    if (handled) { if (!user) location.reload(); return; }
    if (!user) { showLogin(); return; }
    handled = true; USER = user; checkMember();
  });
}

/* ---------------- 로그인 ---------------- */
function showLogin(err, fixUrl) {
  gate(`<p class="muted" style="margin:0;line-height:1.6">${PQK ? '학생 태블릿을 연결해요. 보건실에서 더해 둔 구글 계정으로 로그인해 주세요.' : PCT ? '학생 태블릿에서 들어온 접수를 받으려면 보건실 구글 계정으로 로그인해 주세요.' : '보건실 구글 계정으로 로그인해 주세요.'}<br><span class="xs">연결된 학교 클라우드: ${esc(CFG.projectId)}</span></p>
    <button class="btn big" id="cgLogin">Google 계정으로 로그인</button>${errBox(err)}${fixUrl ? `<a class="btn line" href="${fixUrl}" target="_blank" rel="noopener" style="align-self:flex-start">고칠 화면 열기 ↗</a>` : ''}
    ${PCT || PQK ? '' : demoBtn}${PCT ? '' : '<button class="link small" id="cgChange" style="align-self:flex-start;color:var(--muted)">다른 학교로 연결 바꾸기</button>'}`);
  bindDemo();
  document.getElementById('cgLogin').onclick = async () => {
    try { await signInWithPopup(auth, new GoogleAuthProvider()); }
    catch (e) {
      if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) { signInWithRedirect(auth, new GoogleAuthProvider()); return; }
      if (e.code === 'auth/unauthorized-domain') { showLogin(`설치 도우미 3단계를 확인해 주세요. 파이어베이스 '승인된 도메인'에 ${location.hostname}을 더해야 해요.`, fbc(CFG.projectId, 'authentication/settings')); return; }
      if (e.code === 'auth/operation-not-allowed' || e.code === 'auth/configuration-not-found') { showLogin('설치 도우미 3단계를 확인해 주세요. 파이어베이스에서 Google 로그인을 아직 켜지 않았어요.', fbc(CFG.projectId, 'authentication/providers')); return; }
      if (e.code !== 'auth/popup-closed-by-user') showLogin('로그인하지 못했어요 (' + e.code + ')');
    }
  };
  const ch = document.getElementById('cgChange'); if (ch) ch.onclick = () => leave(true);
}
const rulesHelp = `<div class="note small" style="line-height:1.7">처음 설치 중이라면 <b>설치 도우미 5단계(보안 규칙)</b>를 했는지 확인해 주세요. 규칙을 붙여 넣고 <b>게시</b>까지 눌러야 해요.<div class="row" style="margin-top:6px"><button class="btn line" id="cgRulesCopy">보안 규칙 복사</button><a class="btn line" href="${CFG ? fbc(CFG.projectId, 'firestore/databases/-default-/rules') : 'guide.html#rules'}" target="_blank" rel="noopener">규칙 화면 열기 ↗</a></div></div>`;
document.addEventListener('click', async (e) => { const b = e.target.closest && e.target.closest('#cgRulesCopy'); if (b) { try { await copyText(await rulesText(), b); } catch (er) { KN.toast('규칙을 불러오지 못했어요'); } } });
function showDenied() {
  gate(`<p style="margin:0;line-height:1.6"><b>${esc(USER.email)}</b> 계정으로는 이 학교 기록을 열 수 없어요.</p>
    <p class="muted small" style="margin:0;line-height:1.6">이 학교 관리 계정으로 로그인하거나, 관리 계정의 설정 화면에서 이 계정을 '함께 쓰는 계정'에 더해 달라고 부탁해 주세요.</p>
    ${rulesHelp}<div class="row"><button class="btn big" id="cgOther">다른 계정으로 로그인</button><button class="btn big ghost" id="cgRe">다시 확인</button></div>`);
  document.getElementById('cgOther').onclick = () => signOut(auth);
  document.getElementById('cgRe').onclick = () => checkMember();
}

/* ---------------- 관리 계정 ---------------- */
async function checkMember() {
  msg('연결하는 중…');
  let snap;
  try { snap = await getDoc(doc(db, 'meta', 'owner')); }
  catch (e) {
    if (e.code === 'permission-denied') { showDenied(); return; }
    if (e.code === 'not-found' || /does not exist|NOT_FOUND/i.test(e.message || '')) { gate(`<p style="margin:0;line-height:1.7">데이터베이스가 아직 없어요. <b>설치 도우미 4단계(데이터베이스 만들기)</b>를 해 주세요.</p><a class="btn line" href="${fbc(CFG.projectId, 'firestore')}" target="_blank" rel="noopener" style="align-self:flex-start">데이터베이스 화면 열기 ↗</a><button class="btn big" id="cgRe">다 했어요, 다시 확인</button>`); document.getElementById('cgRe').onclick = () => checkMember(); return; }
    offlineGate('클라우드에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 처음 설치 중이라면 설치 도우미 4단계(데이터베이스 만들기)를 했는지도 확인해 주세요.'); return;
  }
  if (snap.exists()) { OWNER = snap.data(); unlock(); return; }
  gate(`<h2 style="font-size:20px;margin:0">관리 계정 정하기</h2>
    <p class="small" style="margin:0;line-height:1.7">이 학교 클라우드(<b>${esc(CFG.projectId)}</b>)를 처음 여는 계정이에요.<br><b>${esc(USER.email)}</b> 계정을 이 학교 보건실의 <b>관리 계정</b>으로 정할까요?</p>
    <div class="note g small" style="line-height:1.7">관리 계정은 바꿀 수 없어요. 학교 업무용으로 계속 쓸 구글 계정인지 확인해 주세요. 태블릿 전용 계정 같은 다른 계정은 나중에 설정에서 '함께 쓰는 계정'으로 더할 수 있어요.</div>
    <div class="row"><button class="btn big" id="cgClaim">이 계정으로 정하기</button><button class="btn big ghost" id="cgOther">다른 계정으로 로그인</button></div>`);
  document.getElementById('cgOther').onclick = () => signOut(auth);
  document.getElementById('cgClaim').onclick = async () => {
    msg('정하는 중…');
    try {
      const owner = { uid: USER.uid, email: (USER.email || '').toLowerCase(), emails: [], createdAt: serverTimestamp() };
      await setDoc(doc(db, 'meta', 'owner'), owner);
      OWNER = owner; unlock();
    } catch (e) {
      if (e.code === 'permission-denied') { gate(`<p style="margin:0">관리 계정을 정하지 못했어요. 다른 계정이 먼저 정했거나 보안 규칙이 아직 없어요.</p>${rulesHelp}<button class="btn big" id="cgRe">다시 확인</button>`); document.getElementById('cgRe').onclick = () => checkMember(); return; }
      offlineGate('클라우드에 연결하지 못했어요.');
    }
  };
}

/* ---------------- 보건실 비밀번호 ---------------- */
async function unlock() {
  msg('연결하는 중…');
  let cfg;
  try { const s = await getDoc(doc(db, 'meta', 'crypto')); cfg = s.exists() ? s.data() : null; }
  catch (e) {
    if (e.code === 'permission-denied') { showDenied(); return; }
    if (e.code === 'not-found' || /does not exist|NOT_FOUND/i.test(e.message || '')) { gate(`<p style="margin:0;line-height:1.7">데이터베이스가 아직 없어요. <b>설치 도우미 4단계(데이터베이스 만들기)</b>를 해 주세요.</p><a class="btn line" href="${fbc(CFG.projectId, 'firestore')}" target="_blank" rel="noopener" style="align-self:flex-start">데이터베이스 화면 열기 ↗</a><button class="btn big" id="cgRe">다 했어요, 다시 확인</button>`); document.getElementById('cgRe').onclick = () => checkMember(); return; }
    offlineGate('클라우드에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. 처음 설치 중이라면 설치 도우미 4단계(데이터베이스 만들기)를 했는지도 확인해 주세요.'); return;
  }
  if (!cfg && PCT && PW && isOwner()) { await makeCrypto(PW); return; } // 1인 배치: 기록 폴더 비밀번호를 그대로 써요
  if (!cfg) {
    if (!isOwner()) { gate('<p style="margin:0">아직 관리 계정이 보건실 비밀번호를 만들지 않았어요. 관리 계정으로 먼저 열어 주세요.</p><button class="btn big" id="cgRe">다시 확인</button>'); document.getElementById('cgRe').onclick = () => unlock(); return; }
    showCreate(); return;
  }
  const saved = await idbGet(keyName(cfg.salt));
  if (saved && await keyOk(saved, cfg)) { KEYC = saved; afterKey(cfg, false); return; }
  if (PCT && PW) { const k = await derive(PW, cfg.salt, cfg.iter); if (await keyOk(k, cfg)) { KEYC = k; await idbPut(keyName(cfg.salt), k); afterKey(cfg, false); return; } }
  showEnter(cfg);
}

function showCreate(err) {
  gate(`<h2 style="font-size:20px;margin:0">보건실 비밀번호 만들기</h2>
    <p class="muted small" style="margin:0;line-height:1.6">학생 이름, 증상, 처치 기록은 이 비밀번호로 잠근 뒤에 클라우드에 올려요. 다른 기기에서 처음 열 때도 이 비밀번호를 넣어요.</p>
    <input id="cgPw1" type="password" placeholder="비밀번호 (8자 이상)" autocomplete="new-password">
    <input id="cgPw2" type="password" placeholder="한 번 더" autocomplete="new-password">
    <div class="note small" style="color:var(--or-d);line-height:1.6"><b>꼭 따로 적어 두세요.</b> 비밀번호를 잊으면 아무도(구글도, 만든 사람도) 기록을 되살릴 수 없어요.</div>
    ${errBox(err)}
    <button class="btn big" id="cgMake">만들고 시작하기</button>
    <div class="note g small" style="line-height:1.6">아직 비밀번호를 만들 준비가 안 됐다면 먼저 둘러봐도 돼요.</div>${demoBtn}`);
  bindDemo();
  const go = async () => {
    const a = document.getElementById('cgPw1').value, b = document.getElementById('cgPw2').value;
    if (a.length < 8) { showCreate('8자 이상으로 만들어 주세요'); return; }
    if (a !== b) { showCreate('두 비밀번호가 달라요'); return; }
    msg('잠금 열쇠를 만드는 중…');
    try {
      const again2 = await getDoc(doc(db, 'meta', 'crypto'));
      if (again2.exists()) { showEnter(again2.data(), '다른 기기에서 이미 비밀번호를 만들었어요. 그 비밀번호를 넣어 주세요.'); return; }
      await makeCrypto(a);
    } catch (e) { showCreate('만들지 못했어요 (' + (e.code || e.message) + ')'); }
  };
  document.getElementById('cgMake').onclick = go;
  document.getElementById('cgPw2').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

function showEnter(cfg, err) {
  gate(`<h2 style="font-size:20px;margin:0">보건실 비밀번호</h2>
    <p class="muted small" style="margin:0">${PCT ? '태블릿 연결에 쓰는 보건실 비밀번호가 기록 폴더 비밀번호와 달라요. 태블릿 연결 때 만든 비밀번호를 넣어 주세요.' : '이 기기에서 처음 열 때 한 번 넣어요.'}</p>
    <input id="cgPw" type="password" placeholder="보건실 비밀번호" autocomplete="current-password">
    <label class="row small" style="gap:8px;cursor:pointer"><input id="cgRemember" type="checkbox" checked style="width:auto"> 이 기기에서 기억하기 (다음부터 묻지 않아요)</label>
    ${errBox(err)}
    <button class="btn big" id="cgOpen">열기</button>`);
  const go = async () => {
    const pw = document.getElementById('cgPw').value; const remember = document.getElementById('cgRemember').checked;
    if (!pw) return;
    msg('비밀번호를 확인하는 중…');
    const key = await derive(pw, cfg.salt, cfg.iter);
    if (!(await keyOk(key, cfg))) { showEnter(cfg, '비밀번호가 달라요'); return; }
    KEYC = key; if (remember) await idbPut(keyName(cfg.salt), key);
    afterKey(cfg, false);
  };
  document.getElementById('cgOpen').onclick = go;
  document.getElementById('cgPw').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  setTimeout(() => document.getElementById('cgPw')?.focus(), 30);
}

async function makeCrypto(pw) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  KEYC = await derive(pw, salt, ITER);
  const check = await enc('knock-ok');
  const cfg = { v: 1, salt, iter: ITER, check };
  await setDoc(doc(db, 'meta', 'crypto'), { ...cfg, createdAt: serverTimestamp() });
  await idbPut(keyName(salt), KEYC);
  afterKey(cfg, true);
}
function afterKey(cfg, created) {
  if (PCT) { startPCQueue(); return; }
  if (PQK) { startQK(); return; }
  start(cfg, created);
}

/* ---------------- 받기 ---------------- */
function start(cfg, created) {
  let prev = null; try { prev = JSON.parse(lsGet(SYNC_KEY)); } catch (e) {}
  if (prev && prev.salt === cfg.salt) SY = prev;
  else {
    SY = { salt: cfg.salt, lastU: 0, acked: { p: {}, v: {} } };
    const S = KN.getS();
    const hasLocal = !!(S.school && S.school.name) || (S.visits || []).length > 0;
    if (!created && hasLocal) {
      // 이 기기에 있던 자료는 지우지 않고 따로 보관해요
      lsSet(KN.KEY + '.before-cloud', JSON.stringify(S));
      KN.setS(KN.blankState());
    }
  }
  sent.p = { ...SY.acked.p }; sent.v = { ...SY.acked.v };
  msg('기록을 받는 중…');

  onSnapshot(collection(db, 'parts'), (snap) => {
    partDocs = new Map(snap.docs.map((d) => [d.id, d]));
    const pres = snap.docChanges().filter((c) => c.type !== 'removed' && c.doc.id.startsWith('zz-presence-')).map((c) => c.doc);
    if (pres.length) queueWork(() => readPresence(pres));
    const names = new Set(snap.docChanges().filter((c) => c.type !== 'removed').map((c) => c.doc.data().name).filter(Boolean));
    queueWork(() => applyParts(names)).then(() => { if (!snap.metadata.fromCache) { loadedP = true; ready(); } });
  }, listenErr);

  const since = Timestamp.fromMillis(Math.max(0, (SY.lastU || 0) - 10 * 60 * 1000));
  onSnapshot(query(collection(db, 'visits'), where('u', '>', since)), (snap) => {
    const ch = snap.docChanges().filter((c) => c.type !== 'removed' && !c.doc.metadata.hasPendingWrites).map((c) => c.doc);
    queueWork(() => applyVisits(ch)).then(() => { if (!snap.metadata.fromCache) { loadedV = true; ready(); } });
  }, listenErr);

  // 오래 걸리면: 이 기기에서 쓰던 자료가 있으면 그것으로 먼저 열어요
  setTimeout(() => {
    if (loaded || KN.booted()) return;
    if (prev && prev.salt === cfg.salt) { setStatus('off'); KN.boot(); drawBadge(); }
    else offlineGate('클라우드에서 기록을 받지 못했어요. 인터넷 연결을 확인해 주세요.');
  }, 12000);
}

let work = Promise.resolve();
function queueWork(fn) { work = work.then(fn).catch((e) => console.error('[똑똑 동기화]', e)); return work; }

async function applyParts(names) {
  let changed = false;
  for (const name of names) {
    const main = partDocs.get(name); if (!main || main.metadata.hasPendingWrites) continue;
    const m = main.data();
    if (m.del) {
      if (sent.p[name] !== 'DEL') { applyPart(name, null, true); changed = true; }
      SY.acked.p[name] = sent.p[name] = 'DEL'; continue;
    }
    let d = m.d || ''; let whole = true;
    for (let i = 1; i < (m.k || 1); i++) { const p = partDocs.get(`${name}~${i}`); const pd = p && p.data(); if (!pd || pd.rev !== m.rev) { whole = false; break; } d += pd.d; }
    if (!whole) continue; // 나머지 조각이 오면 다시 해요
    let json;
    try { json = await decWith(KEYC, m.iv, d); } catch (e) { console.error('[똑똑] 풀지 못한 묶음', name); continue; }
    const h = hash(json);
    const local = partsOf(KN.getS())[name];
    if (local === undefined || hash(JSON.stringify(local)) !== h) { applyPart(name, JSON.parse(json), false); changed = true; }
    SY.acked.p[name] = sent.p[name] = h;
  }
  afterApply(changed);
}

async function applyVisits(docs) {
  if (!docs.length) return;
  const S = KN.getS();
  const idx = new Map(S.visits.map((v, i) => [v.id, i]));
  let changed = false, maxU = SY.lastU || 0;
  const drop = new Set();
  for (const dref of docs) {
    const m = dref.data(); const id = dref.id;
    if (m.u && m.u.toMillis) maxU = Math.max(maxU, m.u.toMillis());
    if (m.x) { if (idx.has(id)) { drop.add(id); changed = true; } SY.acked.v[id] = sent.v[id] = 'DEL'; continue; }
    let json; try { json = await decWith(KEYC, m.iv, m.d); } catch (e) { console.error('[똑똑] 풀지 못한 기록', id); continue; }
    const h = hash(json);
    if (idx.has(id)) {
      const i = idx.get(id);
      if (hash(JSON.stringify(S.visits[i])) !== h) { S.visits[i] = JSON.parse(json); changed = true; }
    } else { S.visits.push(JSON.parse(json)); idx.set(id, S.visits.length - 1); changed = true; }
    SY.acked.v[id] = sent.v[id] = h;
  }
  if (drop.size) S.visits = S.visits.filter((v) => !drop.has(v.id));
  SY.lastU = maxU;
  afterApply(changed);
}

function afterApply(changed) { writeSync(); if (!changed) return; KN.saveLocal(); KN.refresh(); }

function ready() {
  if (loaded || !loadedP || !loadedV) return;
  loaded = true; writeSync();
  if (!KN.booted()) KN.boot(); else KN.refresh();
  setStatus('ok'); drawBadge();
  push(); // 이 기기에만 있던 기록을 올려요
}

function listenErr(e) {
  console.error('[똑똑 연결]', e);
  if (e.code === 'permission-denied') { showDenied(); badge.style.display = 'none'; return; }
  setStatus('off');
}

/* ---------------- 올리기 ---------------- */
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pushTimer) { clearTimeout(pushTimer); pushTimer = null; push(); } });

async function push() {
  pushTimer = null;
  if (!loaded) return;
  if (pushing) { again = true; return; }
  pushing = true;
  const done = []; // [kind, id, hash]
  try {
    const S = KN.getS();
    const ops = []; // { ref, data | null, size }
    // 1) 설정·명단·약품·지난 학년도 묶음
    const parts = partsOf(S);
    for (const name of new Set([...Object.keys(parts), ...Object.keys(sent.p)])) {
      const oldK = (partDocs.get(name)?.data()?.k) || 1;
      if (!(name in parts)) {
        if (sent.p[name] === 'DEL') continue;
        for (let i = 1; i < oldK; i++) ops.push({ ref: doc(db, 'parts', `${name}~${i}`), data: null, size: 100 });
        ops.push({ ref: doc(db, 'parts', name), data: { name, k: 0, del: true, rev: rid(), u: serverTimestamp() }, size: 200 });
        sent.p[name] = 'DEL'; done.push(['p', name, 'DEL']); continue;
      }
      const json = JSON.stringify(parts[name]); const h = hash(json);
      if (sent.p[name] === h) continue;
      const e = await enc(json); const rev = rid();
      const pieces = []; for (let i = 0; i < e.d.length; i += PIECE) pieces.push(e.d.slice(i, i + PIECE)); if (!pieces.length) pieces.push('');
      for (let i = 1; i < pieces.length; i++) ops.push({ ref: doc(db, 'parts', `${name}~${i}`), data: { name, i, rev, d: pieces[i] }, size: pieces[i].length + 200 });
      for (let i = pieces.length; i < oldK; i++) ops.push({ ref: doc(db, 'parts', `${name}~${i}`), data: null, size: 100 });
      ops.push({ ref: doc(db, 'parts', name), data: { name, k: pieces.length, rev, iv: e.iv, d: pieces[0], u: serverTimestamp() }, size: pieces[0].length + 300 });
      sent.p[name] = h; done.push(['p', name, h]);
    }
    // 2) 방문 기록 (한 건씩)
    const ids = new Set();
    for (const v of S.visits) {
      ids.add(v.id);
      const json = JSON.stringify(v); const h = hash(json);
      if (sent.v[v.id] === h) continue;
      const e = await enc(json);
      ops.push({ ref: doc(db, 'visits', v.id), data: { iv: e.iv, d: e.d, x: false, u: serverTimestamp() }, size: e.d.length + 200 });
      sent.v[v.id] = h; done.push(['v', v.id, h]);
    }
    for (const id of Object.keys(sent.v)) {
      if (ids.has(id) || sent.v[id] === 'DEL') continue;
      ops.push({ ref: doc(db, 'visits', id), data: { x: true, u: serverTimestamp() }, size: 100 });
      sent.v[id] = 'DEL'; done.push(['v', id, 'DEL']);
    }
    if (!ops.length) { setStatus('ok'); return; }
    setStatus('up');
    // 3) 묶어서 올리기 (한 번에 400개·8MB까지)
    let batch = writeBatch(db), n = 0, bytes = 0;
    for (const op of ops) {
      if (n >= MAXN || bytes + op.size > 8e6) { await batch.commit(); batch = writeBatch(db); n = 0; bytes = 0; }
      if (op.data) batch.set(op.ref, op.data); else batch.delete(op.ref);
      n++; bytes += op.size;
    }
    if (n) await batch.commit();
    for (const [k, id, h] of done) if (sent[k][id] === h) SY.acked[k][id] = h;
    writeSync();
    setStatus('ok');
  } catch (e) {
    console.error('[똑똑 올리기]', e);
    for (const [k, id] of done) { if (SY.acked[k][id] === undefined) delete sent[k][id]; else sent[k][id] = SY.acked[k][id]; }
    if (e.code === 'permission-denied' && MAXN > 5) { MAXN = 5; again = true; }
    else { setStatus('err'); setTimeout(() => window.CLOUD.dirty(), 10000); }
  } finally {
    pushing = false;
    if (again) { again = false; push(); }
  }
}

/* =====================================================================
   저장 방식 고르기 (처음 한 번)
   ===================================================================== */
const cardBtn = 'text-align:left;border:2px solid var(--line);border-radius:16px;background:#fff;padding:16px 18px;cursor:pointer;font:inherit;color:inherit;display:flex;flex-direction:column;gap:6px;width:100%';
function showChoose() {
  gate(`<h2 style="font-size:21px;margin:0">우리 학교 보건실은 어떻게 쓰나요?</h2>
    <p class="muted small" style="margin:0;line-height:1.7">저장하는 곳만 다르고 접수·보건일지·요보호·약품·통계 기능은 똑같아요. 나중에 백업 파일로 옮겨서 바꿀 수도 있어요.</p>
    <button id="mPc" style="${cardBtn}"><span class="row" style="gap:8px"><b style="font-size:18px">보건교사 1명 · 1인 배치</b><span class="tag t">PC 저장</span></span>
      <span class="small" style="line-height:1.6">기록을 <b>보건실 PC의 D드라이브 폴더</b>에만 암호화해서 저장해요. 학생 이름과 건강 기록이 학교 밖으로 나가지 않아요.</span>
      <span class="xs muted" style="line-height:1.6">크롬·엣지 필요 · 날짜별 자동 백업 · 학생 태블릿은 골라서 써요 (학년·반·번호와 아픈 곳만 잠깐 거쳐 가요)</span></button>
    <button id="mCloud" style="${cardBtn}"><span class="row" style="gap:8px"><b style="font-size:18px">보건교사 2명 · 2인 배치</b><span class="tag">클라우드 저장</span></span>
      <span class="small" style="line-height:1.6">두 선생님이 각자 PC에서 함께 입력해요. 기록을 학교 구글 계정의 <b>파이어베이스(서울)</b>에 암호화해서 저장해요.</span>
      <span class="xs muted" style="line-height:1.6">파이어베이스 만들기 필요 · <b>개인정보 수집·이용 동의서</b>와 학교 절차가 필요할 수 있어요</span></button>
    ${demoBtn}`, true);
  bindDemo();
  document.getElementById('mPc').onclick = () => { lsSet('knock.mode', 'pc'); location.reload(); };
  document.getElementById('mCloud').onclick = showCloudNotice;
}
function showCloudNotice() {
  gate(`<h2 style="font-size:20px;margin:0">2인 배치 · 시작하기 전에 확인해 주세요</h2>
    <div class="note or small" style="line-height:1.7">학생의 <b>이름과 건강 정보</b>(증상·처치·요보호 질환 등)를 학교 밖 클라우드(<b>Google Firebase, 서울</b>)에 저장해요. 보건실 비밀번호로 암호화해서 올리지만, 학교에 따라 아래 절차가 필요할 수 있어요.</div>
    <ul class="small" style="margin:0;padding-left:20px;line-height:1.8">
      <li>학생·보호자의 <b>개인정보 수집·이용 동의</b>, 건강 정보(민감정보)는 <b>따로 동의</b> · 만 14세 미만은 <b>보호자(법정대리인) 동의</b></li>
      <li>Google에 저장을 맡기는 <b>개인정보 처리 위탁</b>을 학교 개인정보 처리방침에 알리기</li>
      <li>학교 방침에 따라 <b>학교운영위원회 심의</b>나 학교 개인정보 보호 담당자 확인</li></ul>
    <a class="btn ghost" href="consent.html" target="_blank" rel="noopener" style="align-self:flex-start">동의서 양식 보기 · 내려받기</a>
    <div class="xs muted" style="line-height:1.6">양식은 참고용 초안이에요. 학교 개인정보 보호 담당자와 확인한 뒤 학교에 맞게 고쳐 쓰세요. 절차가 부담되면 1인 배치(PC 저장)를 골라도 돼요.</div>
    <label class="row small" style="gap:8px;cursor:pointer"><input id="mAgree" type="checkbox" style="width:auto"> 위 내용을 확인했어요</label>
    <div class="row"><button class="btn big" id="mGo" disabled>계속하기</button><button class="btn big ghost" id="mBack">뒤로</button></div>`, true);
  document.getElementById('mAgree').onchange = (e) => { document.getElementById('mGo').disabled = !e.target.checked; };
  document.getElementById('mBack').onclick = showChoose;
  document.getElementById('mGo').onclick = () => { lsSet('knock.mode', 'cloud'); if (CFG) location.reload(); else showConnect(); };
}
async function changeMode() {
  const to = PCT ? '2인 배치(클라우드)' : '1인 배치(PC 저장)';
  const ok = await KN.ask('저장 방식을 바꿀까요?', `${to}로 바꿔요. 먼저 지금 기록을 <b>백업 파일</b>로 내려받아요. 새 방식으로 연결한 뒤 설정 › 자료 보관 › <b>백업 파일로 되살리기</b>에 그 파일을 넣으면 기록이 옮겨져요. 지금 저장된 곳의 기록은 지우지 않아요.`, '백업 받고 바꾸기', true);
  if (!ok) return;
  KN.backup();
  if (PCT) { await flushFile(); await idbDel('pc-dir'); await idbDel('pc-key'); }
  else { lsDel(KN.KEY); Object.keys(localStorage).filter((k) => k.startsWith('knock.sync')).forEach(lsDel); }
  lsSet('knock.mode', 'choose');
  setTimeout(() => location.replace(location.pathname), 1500);
}

/* =====================================================================
   1인 배치 · 보건실 PC의 기록 폴더 (크롬·엣지 File System Access API)
   기록 폴더/똑똑일지.knock  ← 보건실 비밀번호로 잠근 파일 (AES-GCM)
   기록 폴더/백업/똑똑일지_YYYY-MM-DD.knock  ← 날짜별 백업 (최근 60개)
   ===================================================================== */
const DATA_FILE = '똑똑일지.knock', BK_DIR = '백업', BK_KEEP = 60;
let DIR = null, FKEY = null, FMETA = null, PW = '';
let fileTimer = null, fileBusy = false, fileAgain = false, dirtyN = 0, savedN = 0, LAST_SAVE = 0, BK_DAY = '', errToast = false;
let FSTAT = 'ok', FBST = 'none';
const FILE_TEXT = { ok: '💾 기록 폴더에 저장됨', up: '💾 저장하는 중…', err: '⚠ 기록 폴더에 저장하지 못했어요' };
const FB_TEXT = { ok: '태블릿 연결 준비됨', off: '⚠ 인터넷이 끊겨 태블릿 접수를 못 받아요', skip: '태블릿 연결 건너뜀', wait: '태블릿 연결 중…', none: '' };

async function startPC() {
  if (!window.showDirectoryPicker || !window.isSecureContext) {
    gate(`<h2 style="font-size:20px;margin:0">이 브라우저에서는 1인 배치를 쓸 수 없어요</h2>
      <p class="muted small" style="margin:0;line-height:1.7">1인 배치(PC 저장)는 보건실 PC의 <b>크롬</b>이나 <b>엣지</b>에서 열어 주세요. 태블릿·휴대폰이나 사파리·파이어폭스에서는 기록 폴더를 쓸 수 없어요.</p>
      <button class="link small" id="mAgain" style="align-self:flex-start;color:var(--muted)">저장 방식 다시 고르기</button>`);
    document.getElementById('mAgain').onclick = () => { lsSet('knock.mode', 'choose'); location.reload(); };
    return;
  }
  if (navigator.locks) { // 한 PC에서 두 창이 같은 파일을 고치면 기록이 엉켜요
    const got = await new Promise((res) => navigator.locks.request('knock-pc-teacher', { ifAvailable: true }, (lock) => { res(!!lock); return lock ? new Promise(() => {}) : undefined; }));
    if (!got) { gate('<p style="margin:0;line-height:1.7">이 PC의 다른 창(탭)에서 똑똑일지가 이미 열려 있어요. 기록이 엉키지 않도록 한 창에서만 써 주세요.</p><button class="btn big" id="cgRe">다시 확인</button>'); document.getElementById('cgRe').onclick = () => location.reload(); return; }
  }
  DIR = await idbGet('pc-dir');
  if (!DIR) { showPCSetup(); return; }
  try { // 이미 허락받았고 비밀번호를 기억하면 바로 열어요
    if ((await DIR.queryPermission({ mode: 'readwrite' })) === 'granted') {
      const rk = await idbGet('pc-key'); const meta = rk ? await readData() : null;
      if (meta && rk.salt === meta.salt && await keyOk(rk.key, meta)) { await openWith(rk.key, meta, ''); return; }
    }
  } catch (e) {}
  showPCOpen();
}

function showPCSetup(err) {
  gate(`<h2 style="font-size:20px;margin:0">1인 배치 · 기록 폴더 정하기</h2>
    <ol class="small" style="margin:0;padding-left:20px;line-height:1.9">
      <li>아래 단추를 누르고, 열린 창에서 <b>D드라이브</b>로 가요.</li>
      <li><b>새 폴더</b>를 만들어 이름을 <b>똑똑일지</b>로 바꾼 뒤, 그 폴더를 골라 <b>폴더 선택</b>을 눌러요.</li>
      <li>브라우저가 '파일 수정 허용'을 물으면 <b>허용</b>을 눌러요. 그다음 보건실 비밀번호를 만들어요.</li></ol>
    ${errBox(err)}
    <button class="btn big" id="pcPick">기록 폴더 고르기</button>
    <div class="note g small" style="line-height:1.7">기록은 <b>이 PC의 기록 폴더에만</b> 암호화해서 저장해요. C드라이브(바탕화면·문서)보다 D드라이브를 권해요. 윈도우를 다시 깔아도 남아요. 다른 PC에서 쓰던 똑똑일지 폴더를 옮겨 왔다면 그 폴더를 고르면 돼요.</div>
    <button class="link small" id="mAgain" style="align-self:flex-start;color:var(--muted)">저장 방식 다시 고르기</button>`, true);
  document.getElementById('pcPick').onclick = pickFolder;
  document.getElementById('mAgain').onclick = () => { lsSet('knock.mode', 'choose'); location.reload(); };
}
async function pickFolder() {
  let h;
  try { h = await window.showDirectoryPicker({ id: 'ttokttok', mode: 'readwrite' }); }
  catch (e) { if (e.name !== 'AbortError') (DIR ? showPCOpen : showPCSetup)('그 폴더는 쓸 수 없어요. 바탕화면이나 C드라이브 시스템 폴더 말고 D드라이브의 폴더를 골라 주세요.'); return; }
  DIR = h; await idbPut('pc-dir', h); await idbDel('pc-key');
  let meta = null;
  try { meta = await readData(); } catch (e) { showPCSetup('그 폴더의 기록 파일을 읽지 못했어요 (' + e.message + ')'); return; }
  if (meta) showPCOpen(); else showPCCreate();
}
async function readData() {
  try {
    const fh = await DIR.getFileHandle(DATA_FILE);
    const o = JSON.parse(await (await fh.getFile()).text());
    if (!o || o.app !== 'ttokttok-log' || !o.salt || !o.check) throw new Error('똑똑일지 기록 파일이 아니에요');
    return o;
  } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
}

async function showPCOpen(err) {
  const rk = await idbGet('pc-key');
  gate(`<h2 style="font-size:20px;margin:0">보건일지 열기</h2>
    <div class="small">기록 폴더: <b>${esc(DIR.name)}</b></div>
    ${rk ? '' : `<input id="pcPw" type="password" placeholder="보건실 비밀번호" autocomplete="current-password">
    <label class="row small" style="gap:8px;cursor:pointer"><input id="pcRemember" type="checkbox" checked style="width:auto"> 이 PC에서 기억하기 (다음부터 묻지 않아요)</label>`}
    ${errBox(err)}
    <button class="btn big" id="pcOpen">열기</button>
    <div class="xs muted" style="line-height:1.6">브라우저가 '파일 수정 허용'을 물으면 <b>허용</b>을 눌러요. '방문할 때마다 허용'을 고르면 다음부터 묻지 않아요.</div>
    <div class="row"><button class="link small" id="pcOther" style="color:var(--muted)">다른 기록 폴더 고르기</button>${rk ? '<button class="link small" id="pcForgetPw" style="color:var(--muted)">비밀번호 다시 넣기</button>' : ''}</div>`);
  const go = async () => {
    const pwEl = document.getElementById('pcPw'); const pw = pwEl ? pwEl.value : '';
    const remember = !!(document.getElementById('pcRemember') || {}).checked;
    if (pwEl && !pw) { pwEl.focus(); return; }
    let perm; try { perm = await DIR.requestPermission({ mode: 'readwrite' }); } catch (e) { perm = 'denied'; }
    if (perm !== 'granted') { showPCOpen('기록 폴더를 쓸 수 있게 허용해 주세요. 폴더를 옮기거나 지웠다면 "다른 기록 폴더 고르기"를 눌러요.'); return; }
    msg('기록을 여는 중…');
    let meta; try { meta = await readData(); } catch (e) { showPCOpen('기록 파일을 읽지 못했어요 (' + e.message + ')'); return; }
    if (!meta) { showPCCreate('이 폴더에 기록 파일(똑똑일지.knock)이 없어요. 처음 쓰는 폴더라면 비밀번호를 만들어 시작해요. 기록이 있던 폴더라면 "다른 기록 폴더 고르기"로 그 폴더를 골라 주세요.'); return; }
    let key;
    if (pwEl) {
      key = await derive(pw, meta.salt, meta.iter);
      if (!(await keyOk(key, meta))) { showPCOpen('비밀번호가 달라요'); return; }
      if (remember) await idbPut('pc-key', { salt: meta.salt, key });
    } else {
      if (!rk || rk.salt !== meta.salt || !(await keyOk(rk.key, meta))) { await idbDel('pc-key'); showPCOpen('비밀번호를 다시 넣어 주세요'); return; }
      key = rk.key;
    }
    await openWith(key, meta, pw);
  };
  document.getElementById('pcOpen').onclick = go;
  const pe = document.getElementById('pcPw'); if (pe) { pe.onkeydown = (e) => { if (e.key === 'Enter') go(); }; setTimeout(() => pe.focus(), 30); }
  document.getElementById('pcOther').onclick = pickFolder;
  const fp = document.getElementById('pcForgetPw'); if (fp) fp.onclick = async () => { await idbDel('pc-key'); showPCOpen(); };
}

function showPCCreate(err) {
  gate(`<h2 style="font-size:20px;margin:0">보건실 비밀번호 만들기</h2>
    <div class="small">기록 폴더: <b>${esc(DIR.name)}</b></div>
    <p class="muted small" style="margin:0;line-height:1.6">보건일지·명렬표·요보호·약품 기록을 이 비밀번호로 잠가서 기록 폴더에 저장해요. 학생 태블릿을 연결할 때도 같은 비밀번호를 써요.</p>
    <input id="cgPw1" type="password" placeholder="비밀번호 (8자 이상)" autocomplete="new-password">
    <input id="cgPw2" type="password" placeholder="한 번 더" autocomplete="new-password">
    <label class="row small" style="gap:8px;cursor:pointer"><input id="pcRemember" type="checkbox" checked style="width:auto"> 이 PC에서 기억하기 (다음부터 묻지 않아요)</label>
    <div class="note small" style="color:var(--or-d);line-height:1.6"><b>꼭 따로 적어 두세요.</b> 비밀번호를 잊으면 아무도(만든 사람도) 기록을 되살릴 수 없어요.</div>
    ${errBox(err)}
    <button class="btn big" id="cgMake">만들고 시작하기</button>
    <button class="link small" id="pcOther" style="align-self:flex-start;color:var(--muted)">다른 기록 폴더 고르기</button>`);
  const go = async () => {
    const a = document.getElementById('cgPw1').value, b = document.getElementById('cgPw2').value, remember = document.getElementById('pcRemember').checked;
    if (a.length < 8) { showPCCreate('8자 이상으로 만들어 주세요'); return; }
    if (a !== b) { showPCCreate('두 비밀번호가 달라요'); return; }
    msg('잠금 열쇠를 만드는 중…');
    try {
      if (await readData()) { showPCOpen('이 폴더에 이미 기록이 있어요. 그 비밀번호로 열어 주세요.'); return; }
      const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
      const key = await derive(a, salt, ITER);
      FKEY = key; FMETA = { salt, iter: ITER, check: await encWith(key, 'knock-ok') }; PW = a;
      KN.setS(KN.blankState()); dirtyN++;
      await writeFile();
      if (FSTAT === 'err') { FKEY = null; showPCCreate('기록 폴더에 저장하지 못했어요. 다른 폴더를 골라 주세요.'); return; }
      if (remember) await idbPut('pc-key', { salt, key });
      afterFileOpen();
    } catch (e) { showPCCreate('만들지 못했어요 (' + e.message + ')'); }
  };
  document.getElementById('cgMake').onclick = go;
  document.getElementById('cgPw2').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  document.getElementById('pcOther').onclick = pickFolder;
}

async function openWith(key, meta, pw) {
  let json;
  try { json = await decWith(key, meta.iv, meta.d); } catch (e) { await idbDel('pc-key'); showPCOpen('기록 파일을 풀지 못했어요. 비밀번호를 다시 넣어 주세요.'); return; }
  FKEY = key; FMETA = { salt: meta.salt, iter: meta.iter, check: meta.check }; PW = pw || ''; LAST_SAVE = meta.savedAt || 0;
  KN.setS(JSON.parse(json)); savedN = dirtyN; FSTAT = 'ok';
  afterFileOpen();
}
function afterFileOpen() {
  if (CFG) { FB_PHASE = true; FBST = 'wait'; fbStart(); return; } // 학교 파이어베이스로 태블릿 연결 (고급)
  startRelayPC();
}
function bootPC() { FB_PHASE = false; if (!KN.booted()) KN.boot(); else KN.refresh(); drawBadge(); }

/* ---------- 파일에 쓰기 ---------- */
async function writeText(dir, name, text) { const fh = await dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(text); await w.close(); }
async function backupFile(out, day) {
  const bk = await DIR.getDirectoryHandle(BK_DIR, { create: true });
  await writeText(bk, `똑똑일지_${day}.knock`, out);
  const names = []; for await (const [name, h] of bk.entries()) if (h.kind === 'file' && /^똑똑일지_\d{4}-\d\d-\d\d\.knock$/.test(name)) names.push(name);
  names.sort(); while (names.length > BK_KEEP) await bk.removeEntry(names.shift()).catch(() => {});
}
async function writeFile() {
  fileTimer = null;
  if (!FKEY || !DIR) return;
  if (fileBusy) { fileAgain = true; return; }
  fileBusy = true; const n = dirtyN;
  try {
    const e = await encWith(FKEY, JSON.stringify(KN.getS()));
    const out = JSON.stringify({ app: 'ttokttok-log', v: 1, salt: FMETA.salt, iter: FMETA.iter, check: FMETA.check, iv: e.iv, d: e.d, savedAt: Date.now() });
    const day = KN.ymd(Date.now());
    if (BK_DAY !== day) { await backupFile(out, day); BK_DAY = day; }
    await writeText(DIR, DATA_FILE, out);
    savedN = n; LAST_SAVE = Date.now(); FSTAT = dirtyN === savedN ? 'ok' : 'up'; errToast = false;
  } catch (er) {
    console.error('[똑똑 기록 폴더]', er); FSTAT = 'err';
    if (!errToast) { errToast = true; KN.toast('기록 폴더에 저장하지 못했어요 · 폴더를 옮기거나 지우지 않았는지 확인해 주세요'); }
    setTimeout(() => { if (dirtyN !== savedN) writeFile(); }, 10000);
  } finally {
    fileBusy = false; drawBadge();
    if (fileAgain) { fileAgain = false; writeFile(); }
  }
}
async function flushFile(forceBackup) {
  if (!PCT || !FKEY) return;
  clearTimeout(fileTimer); fileTimer = null;
  while (fileBusy) await new Promise((r) => setTimeout(r, 50));
  if (forceBackup) { BK_DAY = ''; dirtyN++; }
  if (dirtyN !== savedN) await writeFile();
}
function pcDirty() {
  if (!FKEY) return;
  dirtyN++; FSTAT = 'up';
  clearTimeout(fileTimer); fileTimer = setTimeout(writeFile, 600);
  drawBadge(); kioskDirty();
}
window.addEventListener('beforeunload', (e) => { if (PCT && FKEY && (dirtyN !== savedN || fileBusy)) { writeFile(); e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('visibilitychange', () => { if (PCT && document.visibilityState === 'hidden') flushFile(); });

/* ---------- 설정 화면 칸 ---------- */
function pcCardHtml() {
  return `<section id="cloudCard" class="card stack"><h2 style="font-size:19px">저장 방식 · 1인 배치 (보건실 PC)</h2>
    <div class="small" style="line-height:1.8">기록 폴더: <b>${esc(DIR ? DIR.name : '-')}</b> › <code>${DATA_FILE}</code> <span class="tag t">암호화</span><br>
      마지막 저장: <span id="pcLast">${LAST_SAVE ? new Date(LAST_SAVE).toLocaleString('ko-KR') : '-'}</span><br>
      날짜별 백업: 기록 폴더 안 <code>${BK_DIR}</code> 폴더 (최근 ${BK_KEEP}일치)</div>
    <div class="row"><button class="btn ghost" data-cloud="pcBackupNow">지금 백업 저장</button></div>
    <div class="note g small" style="line-height:1.7">기록은 이 PC에만 있어요. 고장에 대비해 기록 폴더를 가끔 <b>USB에 통째로 복사</b>해 두세요. PC를 바꿀 때는 기록 폴더를 새 PC로 옮긴 뒤, 새 PC에서 1인 배치 › <b>기록 폴더 고르기</b>로 그 폴더를 고르면 같은 비밀번호로 열려요.</div>
    <div class="stack" style="gap:8px;border-top:1px solid var(--line);padding-top:12px"><h3 style="font-size:17px;margin:0">학생 태블릿 연결</h3>
    ${CFG ? `<div class="small" style="line-height:1.8">연결된 파이어베이스: <b>${esc(CFG.projectId)}</b><br>로그인 계정: <b>${esc(USER ? USER.email : '-')}</b>${USER && isOwner() ? ' <span class="tag t">관리 계정</span>' : ''}<br>상태: <span id="pcFbSt">${FB_TEXT[FBST] || ''}</span></div>
      <div class="xs muted" style="line-height:1.7">태블릿에서는 학년·반·번호와 아픈 곳만 암호화해서 보내고, 이 PC가 받는 즉시 파이어베이스에서 지워요. 이름과 보건 기록은 올라가지 않아요.</div>
      ${USER && OWNER ? membersHtml() : ''}
      <div class="row">${FBST === 'ok' ? '' : '<button class="btn line" data-cloud="pcFbRetry">다시 연결</button>'}<button class="link small" style="color:var(--or-d)" data-cloud="pcFbForget">태블릿 연결 끊기</button></div>`
    : `<div class="small" style="line-height:1.8">아래 <b>학생 화면(태블릿) 연결</b>의 QR을 태블릿 카메라로 찍으면 끝이에요. 설치나 로그인이 필요 없어요.<br>상태: <span id="pcFbSt">${FB_TEXT[FBST] || ''}</span></div>
      <div class="xs muted" style="line-height:1.7">태블릿에서는 학년·반·번호와 아픈 곳만 우리 학교 열쇠로 잠가서 똑똑일지 중계 서버로 보내고, 이 PC가 받는 즉시 지워요. 이름과 보건 기록은 보내지 않아요. 열쇠는 이 PC와 태블릿에만 있어서 중계 서버도 내용을 볼 수 없어요.</div>
      <div class="row"><button class="btn line" data-cloud="relayNew">연결 열쇠 바꾸기</button>${FBST === 'ok' ? '' : '<button class="btn line" data-cloud="pcFbRetry">다시 연결</button>'}</div>
      <details class="small"><summary style="cursor:pointer;color:var(--muted)">고급: 우리 학교 파이어베이스로 연결하기</summary>
        <div class="stack" style="gap:8px;margin-top:8px"><div class="xs muted" style="line-height:1.7">중계 서버 대신 학교가 직접 만든 파이어베이스를 쓰려면 <code>firebaseConfig</code>를 붙여 넣어요 (<a href="guide.html#pc" target="_blank" rel="noopener" style="color:var(--teal);font-weight:700">설치 안내</a>). 대부분의 학교는 필요 없어요.</div>
        <textarea id="pcCfg" rows="5" placeholder="const firebaseConfig = { … };" style="font-family:monospace;font-size:13px"></textarea>
        <div class="row"><button class="btn ghost" data-cloud="pcFbConnect">학교 파이어베이스로 연결</button></div></div></details>`}
    </div>
    ${modeBtn('2인 배치 · 클라우드')}
  </section>`;
}

/* ---------- 보건실 PC: 태블릿 접수 받기 ---------- */
// visits 모음에서 q=1인 문서만 봐요 (2인 배치로 쓰던 기록 문서는 건드리지 않아요)
function startPCQueue() {
  FBST = 'ok';
  onSnapshot(qSource(), (snap) => {
    if (!snap.metadata.fromCache) FBST = 'ok';
    const docs = snap.docChanges().filter((c) => c.type !== 'removed').map((c) => c.doc);
    if (docs.length) queueWork(() => pickUp(docs));
    drawBadge();
  }, (e) => { console.error('[똑똑 태블릿 접수]', e); FBST = 'off'; drawBadge(); });
  setInterval(kioskDirty, 60000); // 날짜가 바뀌면 태블릿 화면도 새로
  bootPC();
  kioskDirty();
}
async function pickUp(docs) {
  const today = KN.ymd(Date.now()); const del = [];
  for (const d of docs) {
    const m = d.data();
    if (!m || m.q !== 1 || !m.iv) continue;
    let e; try { e = JSON.parse(await decWith(KEYC, m.iv, m.d)); } catch (er) { continue; }
    if (KN.ymd(e.at || 0) === today) KN.addQueued(e); // 지난날 남은 접수는 받지 않고 지워요
    del.push(d.ref);
  }
  if (!del.length) return;
  await flushFile(); // 기록 폴더에 먼저 저장한 뒤 지워요
  if (FSTAT !== 'ok') return;
  try { const b = writeBatch(db); del.forEach((r) => b.delete(r)); await b.commit(); } catch (er) { console.warn('[똑똑 태블릿 접수 지우기]', er.code || er); }
}
let kTimer = null, kLast = '';
function kioskDirty() { if (!PCT || FBST !== 'ok' || !KEYC || !KN.booted()) return; clearTimeout(kTimer); kTimer = setTimeout(pubKiosk, 400); }
async function pubKiosk() {
  const json = JSON.stringify(KN.kioskInfo()); const h = hash(json);
  if (h === kLast) return;
  try { const e = await enc(json); await setDoc(kRef(), { kq: true, iv: e.iv, d: e.d, u: serverTimestamp() }); kLast = h; }
  catch (er) { console.warn('[똑똑 태블릿 화면]', er.code || er); }
}

/* ---------- 학생 태블릿 (1인 배치) ---------- */
function startQK() {
  let got = false;
  msg('보건실 PC와 연결하는 중…');
  onSnapshot(kRef(), async (snap) => {
    if (!snap.exists()) {
      if (!got) gate('<h2 style="font-size:20px;margin:0">보건실 PC를 기다리는 중이에요</h2><p class="muted small" style="margin:0;line-height:1.7">보건실 PC에서 똑똑일지를 열면 이 화면이 저절로 학생 화면으로 바뀌어요. 오래 바뀌지 않으면 보건실 PC의 <b>설정 › 학생 화면(태블릿) 연결</b> QR을 다시 찍어 주세요.</p>');
      return;
    }
    const m = snap.data(); let info;
    try { info = JSON.parse(await decWith(KEYC, m.iv, m.d)); } catch (e) { if (!got) gate('<h2 style="font-size:20px;margin:0">연결 열쇠가 맞지 않아요</h2><p class="muted small" style="margin:0;line-height:1.7">보건실 PC의 <b>설정 › 학생 화면(태블릿) 연결</b> QR을 다시 찍어 주세요.</p>'); return; }
    got = true; KN.setKiosk(info);
    if (!KN.booted()) KN.boot();
  }, RELAY ? (e) => { console.error('[똑똑 중계]', e); if (!got) offlineGate('보건실 PC와 연결하지 못했어요.'); } : listenErr);
}
window.CLOUD.qAdd = async (e) => {
  if (!KEYC || !db) throw new Error('연결 전');
  const x = await enc(JSON.stringify(e));
  await setDoc(qRef(e.id), { q: 1, iv: x.iv, d: x.d, u: serverTimestamp() });
};
const cloudDirty = window.CLOUD.dirty;
window.CLOUD.dirty = () => { if (PCT) pcDirty(); else if (!PQK) cloudDirty(); };
window.CLOUD.mode = () => (PCT || PQK ? 'pc' : MODE);

/* ---------- 1인 배치 태블릿 중계 (설치 없이 QR만) ---------- */
const rnd64 = (n) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unurl = (t) => t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - t.length % 4) % 4);
const qSource = () => RELAY ? collection(db, 'relay', RELAY.room, 'q') : query(collection(db, 'visits'), where('q', '==', 1));
const qRef = (id) => RELAY ? doc(db, 'relay', RELAY.room, 'q', id) : doc(db, 'visits', id);
const kRef = () => RELAY ? doc(db, 'relay', RELAY.room, 'k', 'info') : doc(db, 'parts', 'zz-kiosk');
async function useRelay(r) {
  RELAY = r;
  KEYC = await crypto.subtle.importKey('raw', unb64(unurl(r.key)), 'AES-GCM', false, ['encrypt', 'decrypt']);
  db = getFirestore(initializeApp(RELAY_CFG, 'relay'));
}
async function startRelayPC() {
  if (!fbApp) { FBST = 'off'; bootPC(); return; } // 인터넷이 없어도 기록은 그대로 써요
  const S = KN.getS();
  if (!S.relay || !S.relay.room) { S.relay = { room: rnd64(18), key: rnd64(32) }; pcDirty(); }
  lsSet('knock.relay', JSON.stringify(S.relay)); // 이 PC에서 '학생 화면 ↗'으로 시험해 볼 수 있게
  try { await useRelay(S.relay); } catch (e) { console.error('[똑똑 중계]', e); FBST = 'off'; bootPC(); return; }
  startPCQueue();
}
async function startRelayQK() {
  if (!fbApp) { offlineGate('인터넷에 연결되지 않았어요.'); return; }
  let r; try { r = JSON.parse(lsGet('knock.relay')); } catch (e) {}
  if (!r || !r.room) { showConnect(); return; }
  try { await useRelay(r); } catch (e) { lsDel('knock.relay'); showConnect(); return; }
  startQK();
}
async function newRelay() {
  if (!(await KN.ask('태블릿 연결 열쇠를 바꿀까요?', '지금 연결된 태블릿은 더 이상 접수를 보낼 수 없어요. 바꾼 뒤 새 QR을 태블릿으로 다시 찍어 주세요. QR이 다른 사람에게 알려졌을 때 바꿔요.', '열쇠 바꾸기', true))) return;
  try { if (RELAY && db) await deleteDoc(kRef()); } catch (e) {}
  const S = KN.getS(); S.relay = { room: rnd64(18), key: rnd64(32) }; lsSet('knock.relay', JSON.stringify(S.relay));
  pcDirty(); await flushFile(); location.reload();
}
window.CLOUD.relayFrag = () => (PCT && RELAY ? '@' + RELAY.room + '.' + RELAY.key : '');

/* =====================================================================
   시작
   ===================================================================== */
if (DEMO) KN.boot();
else if (!MODE) showChoose();
else if (PCT) startPC();
else if (PQK && lsGet('knock.relay') && !CFG) startRelayQK();
else if (!CFG) showConnect();
else fbStart();
