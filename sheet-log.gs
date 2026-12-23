// سجل خروج الطلاب في Google Sheet — إعداد: صبري محمد حمد
// القيمتان مأخوذتان من ملف config.js
const API_KEY = 'AIzaSyBBclFm5A8Nlpq3sRfuIQQWdwtwew3jDYk';
const DB_URL  = 'https://student-exit-b8ca0-default-rtdb.europe-west1.firebasedatabase.app';
const EMAIL   = 'mushref@school.app';

const TZ = 'Asia/Bahrain';
const SHEET = 'السجل';
const HEAD = ['التاريخ', 'اليوم', 'الصف', 'المسلسل', 'اسم الطالب', 'وقت الطلب', 'وقت الخروج', 'أخرجه', 'الحالة'];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('سجل الخروج')
    .addItem('تحديث سجل اليوم', 'updateToday')
    .addItem('جلب يوم سابق', 'updateOtherDay')
    .addSeparator()
    .addItem('١) حفظ كلمة مرور المشرف', 'savePassword')
    .addItem('٢) تشغيل التحديث التلقائي', 'startAuto')
    .addItem('إيقاف التحديث التلقائي', 'stopAuto')
    .addToUi();
}

function savePassword() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('كلمة مرور المشرف', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().setProperty('PASS', r.getResponseText());
  ui.alert('تم الحفظ');
}

function startAuto() {
  stopAuto();
  ScriptApp.newTrigger('updateToday').timeBased().everyMinutes(5).create();
  updateToday();
}
function stopAuto() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
}

function updateToday() { updateDay(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd')); }

function updateOtherDay() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('اكتب التاريخ هكذا: 2026-12-23', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const day = r.getResponseText().trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return ui.alert('صيغة التاريخ غير صحيحة');
  if (!updateDay(day)) ui.alert('لا توجد بيانات لهذا اليوم');
}

function signIn() {
  const pass = PropertiesService.getScriptProperties().getProperty('PASS');
  if (!pass) throw new Error('احفظ كلمة مرور المشرف أولاً من قائمة سجل الخروج');
  const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + API_KEY, {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify({ email: EMAIL, password: pass, returnSecureToken: true })
  });
  return JSON.parse(res.getContentText()).idToken;
}

function read(path, token) {
  const url = DB_URL.replace(/\/$/, '') + '/' + path + '.json?auth=' + token;
  return JSON.parse(UrlFetchApp.fetch(url).getContentText());
}

function updateDay(day) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const token = signIn();
    const status = read('status/' + day, token);
    if (!status) return false;            // لا نمسح ما سُجّل سابقاً إذا كانت القاعدة فارغة
    const roster = read('roster', token) || {};

    const time = t => t ? Utilities.formatDate(new Date(t), TZ, 'HH:mm:ss') : '';
    const safe = v => /^[=+\-@]/.test(v) ? "'" + v : v;
    const dayName = DAYS[new Date(day + 'T12:00:00Z').getUTCDay()];
    const rows = Object.keys(status)
      .sort((a, b) => status[a].req.at - status[b].req.at)
      .map(id => {
        const x = status[id], s = roster[id] || { c: '', s: '', n: id };
        return [day, dayName, s.c, s.s, safe(s.n), time(x.req.at),
                time(x.left && x.left.at), x.left ? safe(x.left.by) : '', x.left ? 'خرج' : 'لم يخرج بعد'];
      });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
    sh.setRightToLeft(true);
    // نحتفظ بالأيام الأخرى ونعيد كتابة هذا اليوم فقط
    const last = sh.getLastRow();
    const old = last > 1 ? sh.getRange(2, 1, last - 1, HEAD.length).getDisplayValues().filter(r => r[0] !== day) : [];
    const all = [HEAD].concat(old.map(r => r.map(safe)), rows);
    sh.clearContents();
    sh.getRange(1, 1, all.length, HEAD.length).setNumberFormat('@').setValues(all);
    sh.getRange(1, 1, 1, HEAD.length).setFontWeight('bold');
    sh.setFrozenRows(1);
    return true;
  } finally {
    lock.releaseLock();
  }
}
