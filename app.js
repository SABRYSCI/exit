import { firebaseConfig } from './config.js';

const FB = 'https://www.gstatic.com/firebasejs/13.5.1/';
const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm';
const EMAILS = { sup: 'mushref@school.app', tea: 'moallem@school.app' };
const DEMO = !firebaseConfig.apiKey;
// صفوف لا تظهر في الموقع (لجان). لإرجاعها اجعل السطر: const HIDDEN = [];
const HIDDEN = ['3ع'];
const hidden = c => HIDDEN.some(p => String(c).startsWith(p));

const $ = s => document.querySelector(s);
const main = $('#main');
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bahrain' }).format(new Date());
const clock = t => t ? new Intl.DateTimeFormat('ar-BH-u-nu-latn', { timeZone: 'Asia/Bahrain', hour: 'numeric', minute: '2-digit' }).format(t) : '';
const norm = s => String(s).replace(/[\u064B-\u065F\u0640\u200E\u200F]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const showDate = () => $('#date').textContent = new Intl.DateTimeFormat('ar-BH-u-nu-latn-ca-gregory', { timeZone: 'Asia/Bahrain', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const get = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

let store, role = '', roster = [], status = {}, day = today(), stops = [];
let ui = { q: '', cls: '', tab: 'all' };
let seenWaiting = null, audio = null, loaded = false;

/* ---------- التخزين: Firebase أو وضع التجربة ---------- */
async function firebaseStore() {
  const [{ initializeApp }, A, D] = await Promise.all(['app', 'auth', 'database'].map(n => import(`${FB}firebase-${n}.js`)));
  const app = initializeApp(firebaseConfig);
  const auth = A.getAuth(app), db = D.getDatabase(app);
  const r = p => D.ref(db, p);
  return {
    onUser: cb => A.onAuthStateChanged(auth, u => cb(u ? (u.email === EMAILS.sup ? 'sup' : 'tea') : '')),
    login: (who, pass) => A.signInWithEmailAndPassword(auth, EMAILS[who], pass),
    logout: () => A.signOut(auth),
    changePass: async (oldPass, newPass) => {
      await A.reauthenticateWithCredential(auth.currentUser, A.EmailAuthProvider.credential(auth.currentUser.email, oldPass));
      await A.updatePassword(auth.currentUser, newPass);
    },
    watch: (path, cb, fail) => D.onValue(r(path), s => cb(s.val()), fail),
    set: (path, val) => D.set(r(path), val),
    get: async path => (await D.get(r(path))).val(),
    now: () => D.serverTimestamp(),
    online: cb => D.onValue(r('.info/connected'), s => cb(!!s.val()))
  };
}
function demoStore() {
  $('#demo').hidden = false;
  const KEY = 'exitdemo', subs = new Set(), ch = new BroadcastChannel(KEY);
  let mem = null, userCb;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return mem || {}; } };
  const at = (o, p) => p.split('/').reduce((x, k) => x?.[k], o) ?? null;
  const emit = () => subs.forEach(s => s.cb(at(load(), s.path)));
  ch.onmessage = emit;
  return {
    onUser: cb => { userCb = cb; let w = ''; try { w = sessionStorage.getItem('demorole') || ''; } catch {} cb(w); },
    login: async who => { try { sessionStorage.setItem('demorole', who); } catch {} userCb(who); },
    logout: async () => { try { sessionStorage.removeItem('demorole'); } catch {} userCb(''); },
    watch: (path, cb) => { const s = { path, cb }; subs.add(s); cb(at(load(), path)); return () => subs.delete(s); },
    set: async (path, val) => {
      const o = load(), keys = path.split('/'), last = keys.pop();
      let x = o; for (const k of keys) x = x[k] ??= {};
      if (val === null) delete x[last]; else x[last] = val;
      mem = o; put(KEY, JSON.stringify(o)); emit(); ch.postMessage(1);
    },
    get: async path => at(load(), path),
    now: () => Date.now(),
    online: cb => cb(true)
  };
}

/* ---------- الدخول ---------- */
function showLogin() {
  $('#title').textContent = 'خروج الطلاب بعد الامتحان';
  $('#out').hidden = true;
  main.innerHTML = `<form class="card" id="f">
    <label>الواجهة<select id="who"><option value="tea">المعلم</option><option value="sup">المشرف</option></select></label>
    <input id="pass" type="password" placeholder="كلمة المرور" autocomplete="current-password" ${DEMO ? 'hidden' : 'required'}>
    <button class="big">دخول</button><p id="err" style="color:var(--bad)"></p></form>`;
  $('#who').value = get('who') || 'tea';
  $('#f').onsubmit = async e => {
    e.preventDefault();
    put('who', $('#who').value);
    try { await store.login($('#who').value, $('#pass').value); }
    catch (x) { $('#err').textContent = x.code === 'auth/network-request-failed' ? 'تعذر الاتصال بالإنترنت' : 'كلمة المرور غير صحيحة'; }
  };
}

function showTeacherSetup() {
  const classes = classList();
  main.innerHTML = `<form class="card" id="f">
    <label>اسمك (يظهر للمشرف)<input id="tname" maxlength="60" required value="${esc(get('tname'))}"></label>
    <label>الصف الذي أنت فيه<select id="tcls" required><option value="">اختر الصف</option>${classes.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
    <button class="big">ابدأ</button>
    ${classes.length ? '' : '<p class="empty">لم يرفع المشرف كشف الطلاب بعد.</p>'}</form>`;
  $('#tcls').value = get('tcls');
  $('#f').onsubmit = e => {
    e.preventDefault();
    if (!$('#tname').value.trim()) return;
    put('tname', $('#tname').value.trim()); put('tcls', $('#tcls').value);
    ui.cls = $('#tcls').value; seenWaiting = null;
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    navigator.wakeLock?.request('screen').catch(() => {});
    build();
  };
}

/* ---------- البيانات ---------- */
function start(who) {
  stops.forEach(f => f()); stops = [];
  role = who; roster = []; status = {}; loaded = false; seenWaiting = null;
  ui = { q: '', cls: '', tab: 'all' };
  if (!role) return showLogin();
  $('#out').hidden = false;
  $('#title').textContent = role === 'sup' ? 'واجهة المشرف' : 'واجهة المعلم';
  main.innerHTML = '<div class="empty">جارٍ تحميل الكشف…</div>';
  const fail = () => { main.innerHTML = '<div class="card">تعذر قراءة البيانات. تأكد من نشر قواعد الحماية في Firebase.</div>'; };
  let shownRoster = '';
  const useRoster = v => {
    shownRoster = JSON.stringify(v);
    roster = Object.entries(v || {}).map(([id, s]) => ({ id, ...s, k: norm(s.n) })).filter(s => !hidden(s.c))
      .sort((a, b) => a.c.localeCompare(b.c, 'ar', { numeric: true }) || a.s - b.s);
    loaded = true; build();
  };
  // نسخة محفوظة على الهاتف لتظهر الأسماء فوراً، ثم تُحدَّث من قاعدة البيانات
  try { const c = JSON.parse(get('roster')); if (c) useRoster(c); } catch {}
  stops.push(store.watch('roster', v => {
    put('roster', JSON.stringify(v));
    if (JSON.stringify(v) !== shownRoster) useRoster(v);
  }, fail));
  watchDay(fail);
}
let dayStop;
function watchDay(fail) {
  dayStop?.();
  dayStop = store.watch('status/' + day, v => { status = v || {}; render(); }, fail);
  stops.push(dayStop);
}
const classList = () => [...new Set(roster.map(s => s.c))];
const state = s => status[s.id]?.absent ? 'a' : status[s.id]?.left ? 'd' : status[s.id]?.req ? 'w' : '';
const who = s => ({ n: s.n, c: s.c, s: s.s }); // تُحفظ مع السجل ليبقى صحيحاً لو تغير الكشف لاحقاً

async function write(path, val) {
  try { await store.set(path, val); }
  catch { toast('لم يُحفظ التغيير. تحقق من الصلاحية أو الاتصال'); }
}

/* ---------- العرض ---------- */
function build() {
  if (!loaded) return;
  if (role === 'tea' && (!ui.cls || !classList().includes(ui.cls))) return showTeacherSetup();
  if (role === 'sup') {
    main.innerHTML = `
      <div id="stats" class="stats"></div>
      <div class="tools">
        <input id="q" type="search" placeholder="ابحث باسم الطالب أو ولي الأمر" autocomplete="off">
        <div class="chips" id="tabs"></div><div class="chips" id="classes"></div>
      </div>
      <div id="list"></div>
      <div class="card" id="report" style="margin-top:20px">
        <b>📋 سجلات الغياب والخروج</b>
        <input type="date" id="rdate" value="${day}" max="${day}">
        <select id="rcls"><option value="">كل المدرسة</option>${classList().map(c => `<option>${esc(c)}</option>`).join('')}</select>
        <button class="big" id="rshow">عرض السجل</button>
        <div id="rout"></div>
      </div>
      <div class="card">
        <b>كشف الطلاب</b><p style="margin:4px 0;color:var(--mute);font-size:14px">ارفع ملف Excel. لا يُقرأ الرقم الشخصي ولا يُحفظ.</p>
        <input type="file" id="file" accept=".xlsx,.xls">
        ${roster.length ? '<button class="big alt" id="reset">إلغاء كل تعليمات اليوم</button>' : ''}
      </div>
      ${DEMO || location.hash !== '#password' ? '' : `<form class="card" id="passform">
        <b>تغيير كلمة مرور المشرف</b>
        <input id="old" type="password" placeholder="كلمة المرور الحالية" autocomplete="current-password" required>
        <input id="new1" type="password" placeholder="كلمة المرور الجديدة (8 خانات على الأقل)" autocomplete="new-password" minlength="8" required>
        <input id="new2" type="password" placeholder="أعد كتابة الجديدة" autocomplete="new-password" required>
        <button class="big">حفظ كلمة المرور</button>
      </form>`}`;
    if ($('#passform')) $('#passform').onsubmit = changePassword;
    $('#q').value = ui.q;
    $('#q').oninput = e => { ui.q = e.target.value; render(); };
    $('#file').onchange = importFile;
    $('#rshow').onclick = showReport;
    if ($('#reset')) $('#reset').onclick = () => confirm('سيتم مسح كل طلبات الخروج لهذا اليوم. متأكد؟') && write('status/' + day, null);
  } else {
    main.innerHTML = `
      <div class="row"><div class="who"><b>الصف ${esc(ui.cls)}</b><small>المعلم: ${esc(get('tname'))}</small></div><button class="act undo" id="change">تغيير</button></div>
      <div id="stats" class="stats"></div><div id="list"></div>`;
    $('#change').onclick = () => { ui.cls = ''; showTeacherSetup(); };
  }
  render();
}

function stats(list) {
  const [w, d, a] = ['w', 'd', 'a'].map(k => list.filter(s => state(s) === k).length);
  return [['', list.length, 'كل الطلاب'], ['a', a, 'الغائبون'], ['', list.length - d - a, 'المتبقون في الصف'], ['w', w, 'مطلوب خروجهم'], ['d', d, 'تم خروجهم']]
    .map(([c, n, t]) => `<div class="stat ${c}"><b>${n}</b><span>${t}</span></div>`).join('');
}

function row(s) {
  const st = state(s), x = status[s.id];
  let info = '', btn = '';
  if (st === 'w') info = `<small class="s-w">⏳ مطلوب للإشراف • ${clock(x.req.at)}</small>`;
  if (st === 'd') info = `<small class="s-d">✓ خرج ${clock(x.left.at)} • أخرجه: ${esc(x.left.by)}</small>`;
  const b = (a, t, cls = '') => `<button class="act ${cls}" data-a="${a}" data-id="${esc(s.id)}">${t}</button>`;
  if (st === 'a') { info = `<small class="s-a">✕ غائب • سجله: ${esc(x.absent.by)}</small>`; btn = b('present', 'تراجع', 'undo'); }
  else if (role === 'sup') btn = st
    ? `<button class="act undo" data-a="cancel" data-id="${esc(s.id)}">إلغاء</button>`
    : `<button class="act" data-a="req" data-id="${esc(s.id)}">طلب خروج</button>`;
  else if (st === 'w') btn = b('left', 'خرج ✓', 'go');
  else if (st === 'd') btn = b('back', 'تراجع', 'undo');
  else btn = b('absent', 'غائب', 'abs');
  return `<div class="row ${st}"><span class="num">${s.s}</span><div class="who"><b>${esc(s.n)}</b>${role === 'sup' ? `<small>الصف ${esc(s.c)}</small>` : ''}${info}</div>${btn}</div>`;
}

function render() {
  const list = $('#list');
  if (!list) return;
  if (role === 'tea') {
    const mine = roster.filter(s => s.c === ui.cls);
    const g = k => mine.filter(s => state(s) === k);
    const waiting = g('w').sort((a, b) => status[a.id].req.at - status[b.id].req.at);
    $('#stats').innerHTML = stats(mine);
    list.innerHTML = `<h2>مطلوب خروجهم الآن</h2>${waiting.map(row).join('') || '<div class="empty">لا يوجد طلاب مطلوبون حالياً</div>'}
      ${g('d').length ? '<h2>تم خروجهم</h2>' + g('d').map(row).join('') : ''}
      ${g('a').length ? '<h2>الغائبون</h2>' + g('a').map(row).join('') : ''}
      <h2>باقي طلاب الصف</h2>${g('').map(row).join('')}`;
    const ids = new Set(waiting.map(s => s.id));
    if (seenWaiting && [...ids].some(i => !seenWaiting.has(i))) alertTeacher();
    seenWaiting = ids;
    document.title = ids.size ? `(${ids.size}) مطلوب خروجهم` : 'خروج الطلاب';
    return;
  }
  const inCls = roster.filter(s => !ui.cls || s.c === ui.cls);
  $('#stats').innerHTML = stats(inCls);
  $('#tabs').innerHTML = [['all', 'الكشف'], ['w', 'بانتظار المعلم'], ['d', 'خرجوا'], ['a', 'الغائبون'], ['rep', '📋 السجلات']]
    .map(([k, t]) => `<button class="chip ${ui.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('');
  const scroll = $('#classes').scrollLeft;
  $('#classes').innerHTML = ['', ...classList()].map(c => {
    const n = c && roster.filter(s => s.c === c && state(s) === 'w').length;
    return `<button class="chip ${ui.cls === c ? 'on' : ''}" data-cls="${esc(c)}">${c ? esc(c) : 'كل الصفوف'}${n ? `<em>${n}</em>` : ''}</button>`;
  }).join('');
  $('#classes').scrollLeft = scroll;
  const words = norm(ui.q).split(/\s+/).filter(Boolean);
  let shown = inCls.filter(s => (ui.tab === 'all' || state(s) === ui.tab) && words.every(w => s.k.includes(w)));
  const limit = 60;
  let empty = roster.length ? 'لا توجد نتائج' : 'ابدأ برفع ملف Excel من الأسفل';
  if (ui.tab === 'all' && !ui.cls && !words.length && roster.length) { shown = []; empty = 'اكتب اسم الطالب أو ولي الأمر، أو اختر الصف'; }
  list.innerHTML = shown.slice(0, limit).map(row).join('') || `<div class="empty">${empty}</div>`;
  if (shown.length > limit) list.innerHTML += `<div class="empty">ظهر ${limit} من ${shown.length} — اكتب جزءاً أكثر من الاسم</div>`;
}

main.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab === 'rep') return $('#report').scrollIntoView({ behavior: 'smooth' });
  if (b.dataset.tab) { ui.tab = b.dataset.tab; return render(); }
  if (b.dataset.cls !== undefined) { ui.cls = b.dataset.cls; return render(); }
  const { a, id } = b.dataset;
  const s = roster.find(x => x.id === id);
  if (!a || !s) return;
  const path = `status/${day}/${id}`;
  if (a === 'req') {
    write(path + '/req', { at: store.now(), ...who(s) });
    toast(`تم طلب: ${s.n} (${s.c})`, () => write(path, null));
  }
  if (a === 'cancel' && (state(s) !== 'd' || confirm(`${s.n} خرج من الصف بالفعل. إلغاء التعليم؟`))) write(path, null);
  if (a === 'left') write(path + '/left', { at: store.now(), by: get('tname') });
  if (a === 'back') write(path + '/left', null);
  if (a === 'absent') {
    write(path + '/absent', { at: store.now(), by: get('tname'), ...who(s) });
    toast(`سُجل غائباً: ${s.n}`, () => write(path + '/absent', null));
  }
  if (a === 'present') write(path + '/absent', null);
});

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>تراجع</button>' : ''}`;
  t.hidden = false;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 5000);
}
function alertTeacher() {
  navigator.vibrate?.([300, 150, 300]);
  if (!audio) return;
  audio.resume();
  [0, .25].forEach(d => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; g.gain.value = .3; o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + d); o.stop(audio.currentTime + d + .18);
  });
}

async function changePassword(e) {
  e.preventDefault();
  const form = e.target;
  if ($('#new1').value !== $('#new2').value) return toast('الكلمتان الجديدتان غير متطابقتين');
  try {
    await store.changePass($('#old').value, $('#new1').value);
    form.reset();
    toast('تم تغيير كلمة المرور');
  } catch (x) {
    toast(['auth/wrong-password', 'auth/invalid-credential'].includes(x.code) ? 'كلمة المرور الحالية غير صحيحة'
      : x.code === 'auth/network-request-failed' ? 'تعذر الاتصال بالإنترنت' : 'تعذر تغيير كلمة المرور');
  }
}

/* ---------- السجلات ---------- */
async function showReport() {
  const date = $('#rdate').value, cls = $('#rcls').value, out = $('#rout');
  if (!date) return toast('اختر التاريخ');
  out.innerHTML = '<div class="empty">جارٍ التحميل…</div>';
  let data;
  try { data = await store.get('status/' + date); }
  catch { out.innerHTML = '<div class="empty">تعذر جلب السجل. تحقق من الاتصال</div>'; return; }
  if (!data) { out.innerHTML = '<div class="empty">لا توجد تسجيلات في هذا اليوم</div>'; return; }
  const byId = new Map(roster.map(s => [s.id, s]));
  const recs = Object.entries(data).map(([id, x]) => {
    const s = x.absent?.n ? x.absent : x.req?.n ? x.req : byId.get(id) || { n: id, c: id.split('_')[0], s: '' };
    return { c: s.c, s: s.s, n: s.n, x };
  }).filter(r => !hidden(r.c) && (!cls || r.c === cls))
    .sort((a, b) => a.c.localeCompare(b.c, 'ar', { numeric: true }) || a.s - b.s);
  const absent = recs.filter(r => r.x.absent), exits = recs.filter(r => !r.x.absent && (r.x.req || r.x.left));
  const sum = (cls ? [cls] : classList()).map(c => [c, roster.filter(s => s.c === c).length,
    absent.filter(r => r.c === c).length, exits.filter(r => r.c === c && r.x.left).length]);
  const total = i => sum.reduce((t, r) => t + r[i], 0);
  const tr = (cells, tag = 'td') => `<tr>${cells.map(c => `<${tag}>${esc(c)}</${tag}>`).join('')}</tr>`;
  out.innerHTML = `<h2>عدد الغائبين: ${absent.length}</h2>
    <table>${tr(['الصف', 'الطلاب', 'الغائبون', 'خرجوا'], 'th')}${sum.map(r => tr(r)).join('')}${cls ? '' : tr(['المجموع', total(1), total(2), total(3)], 'th')}</table>
    <h2>أسماء الغائبين</h2>
    ${absent.length ? '<table>' + tr(['الصف', 'م', 'الاسم'], 'th') + absent.map(r => tr([r.c, r.s, r.n])).join('') + '</table>' : '<div class="empty">لا يوجد غياب مسجل</div>'}
    <button class="big alt" id="rxls">تنزيل السجل (Excel)</button>`;
  $('#rxls').onclick = async () => {
    try {
      const XLSX = await import(XLSX_URL);
      const wb = XLSX.utils.book_new();
      const add = (name, rows) => {
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = rows[0].map(h => ({ wch: h === 'اسم الطالب' ? 34 : 14 }));
        XLSX.utils.book_append_sheet(wb, ws, name);
      };
      add('ملخص', [['الصف', 'عدد الطلاب', 'الغائبون', 'خرجوا'], ...sum, ...(cls ? [] : [['المجموع', total(1), total(2), total(3)]])]);
      add('الغائبون', [['الصف', 'المسلسل', 'اسم الطالب', 'سجله'], ...absent.map(r => [r.c, r.s, r.n, r.x.absent.by])]);
      add('الخروج', [['الصف', 'المسلسل', 'اسم الطالب', 'وقت الطلب', 'وقت الخروج', 'أخرجه'],
        ...exits.map(r => [r.c, r.s, r.n, clock(r.x.req?.at), clock(r.x.left?.at), r.x.left?.by || ''])]);
      wb.Workbook = { Views: [{ RTL: true }] };
      XLSX.writeFile(wb, `exit-log-${date}.xlsx`);
    } catch { toast('تعذر تنزيل الملف'); }
  };
}

/* ---------- رفع الكشف (يتجاهل الرقم الشخصي) ---------- */
async function importFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const XLSX = await import(XLSX_URL);
    const wb = XLSX.read(await file.arrayBuffer());
    const out = {};
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1 });
      const h = rows.findIndex(r => r.some(c => norm(c) === norm('اسم الطالب')));
      if (h < 0) continue;
      const head = Array.from(rows[h], c => norm(c || ''));
      const col = t => head.indexOf(norm(t));
      const cn = col('اسم الطالب'), cs = col('التسلسل'), cc = col('الفرقة');
      for (const r of rows.slice(h + 1)) {
        const n = String(r[cn] || '').trim(), seq = Number(r[cs]);
        if (!n || !seq) continue;               // يتخطى سطر المجموع والأسطر الفارغة
        const c = String(r[cc] || name).replace(/[.#$\[\]\/\u200E\u200F]/g, '').trim();
        out[`${c}_${seq}`] = { c, s: seq, n };
      }
    }
    const count = Object.keys(out).length, classes = new Set(Object.values(out).map(s => s.c)).size;
    if (!count) return toast('لم أجد أعمدة «التسلسل» و«اسم الطالب» في الملف');
    if (!confirm(`وُجد ${count} طالباً في ${classes} صفاً. استبدال الكشف الحالي؟`)) return;
    if (roster.length) await store.set('status/' + day, null);
    await store.set('roster', out);
    toast('تم رفع الكشف');
  } catch { toast('تعذرت قراءة الملف أو حفظه'); }
  finally { e.target.value = ''; }
}

/* ---------- التشغيل ---------- */
addEventListener('hashchange', () => role === 'sup' && build());
$('#out').onclick = () => { if (confirm('تسجيل الخروج؟')) { put('roster', ''); store.logout(); } };
showDate();
setInterval(() => { showDate(); if (today() !== day) { day = today(); status = {}; seenWaiting = null; if (role) { watchDay(); render(); } } }, 30000);
try {
  store = DEMO ? demoStore() : await firebaseStore();
  store.online(ok => { clearTimeout(store.t); store.t = setTimeout(() => $('#net').hidden = ok, ok ? 0 : 2500); });
  store.onUser(start);
} catch {
  main.innerHTML = '<div class="card">تعذر تشغيل الموقع. تحقق من الإنترنت ومن ملف config.js ثم أعد التحميل.</div>';
}
