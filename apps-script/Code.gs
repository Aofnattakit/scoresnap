/**
 * ScoreSnap — สแกนปุ๊บ คะแนนปั๊บ  (By KruNattakit · รุ่น 3.1 เข้าระบบเร็วขึ้น)
 * ระบบหลังบ้านบน Google Sheet  ·  หน้าเว็บอยู่บน GitHub Pages แล้วเรียกผ่านลิงก์ /exec
 *
 * ติดตั้ง: วางไฟล์นี้เป็น Code.gs > เมนู ScoreSnap > 1) ตั้งค่าครั้งแรก
 *         > ทำให้ใช้งานได้ (เว็บแอป · ฉัน · ทุกคน) > เมนู ScoreSnap > 2) ลิงก์และ QR
 */

// ====== ค่าเริ่มต้น ======
const DEFAULT_TEACHER = 'KruNattakit';
const DEFAULT_SCHOOL  = 'โรงเรียนบรรหารแจ่มใสวิทยา ๑';
const DEFAULT_SETTINGS = {
  calc: 'raw',             // raw = รวมคะแนนจริง (ไม่เกินสัดส่วน) · scale = เทียบสัดส่วนจากงานที่สั่งแล้ว
  pPre: 25, pMid: 20, pPost: 25, pFinal: 20,   // คะแนนเก็บก่อนกลางภาค · สอบกลางภาค · คะแนนเก็บหลังกลางภาค · สอบปลายภาค
  pAtt: 10,                // จิตพิสัย คิดจากพฤติกรรมการส่งงาน
  behLate: 0.5,            // งานที่ส่งช้า ได้คะแนนจิตพิสัยกี่ส่วน (1 = เต็ม, 0.5 = ครึ่ง, 0 = ไม่ได้)
  late: { mode: 'percent', perDay: 10, cap: 50, fixed: 2 },   // none | percent | fixed
  riskMissing: 2, riskAtt: 80,
  cutoffs: [{g:'4',min:80},{g:'3.5',min:75},{g:'3',min:70},{g:'2.5',min:65},{g:'2',min:60},{g:'1.5',min:55},{g:'1',min:50}]
};
const TYPES_ = ['pre', 'mid', 'post', 'final'];
const TYPE_W_ = { pre: 'pPre', mid: 'pMid', post: 'pPost', final: 'pFinal' };
/** รองรับการตั้งค่ารุ่นเก่า (pWork) */
function normSettings_(x) {
  const st = Object.assign({}, DEFAULT_SETTINGS, x || {});
  if (!x || x.pPre == null) {
    const w = Number(x && x.pWork != null ? x.pWork : 60), a = Number(x && x.pAtt != null ? x.pAtt : 10);
    const rest = Math.max(0, w - a); st.pPre = Math.ceil(rest / 2); st.pPost = rest - st.pPre; st.pAtt = a;
  }
  ['pPre', 'pMid', 'pPost', 'pFinal', 'pAtt'].forEach(k => st[k] = Math.round(Number(st[k]) || 0));
  return st;
}

// ====== โครงสร้างแท็บ ======
const T = {
  subj: { name: 'รายวิชา', cols: ['รหัส (ห้ามแก้)','รหัสวิชา','ชื่อวิชา','ห้องที่สอน','ภาคเรียน','เกณฑ์คะแนน (ห้ามแก้)'], keys: ['id','code','name','classes','term','settings'] },
  stu: { name: 'นักเรียน', cols: ['เลขประจำตัว','ชื่อ-สกุล','ชั้น','เลขที่','PIN'], keys: ['id','name','cls','no','pin'] },
  asg: { name: 'ชิ้นงาน', cols: ['รหัสงาน','ชื่อชิ้นงาน','ประเภท','คะแนนเต็ม','มอบให้','กำหนดส่ง','เวลาส่ง','หักส่งช้า','วิชา (ห้ามแก้)'], keys: ['id','title','type','max','scope','due','dueTime','latePolicy','subj'] },
  sco: { name: 'คะแนน', cols: ['คีย์ (ห้ามแก้)','เลขประจำตัว','รหัสงาน','คะแนน','สถานะ','ส่งเมื่อ','บันทึกเมื่อ','หมายเหตุ'], keys: ['key','sid','aid','score','status','at','saved','note'] },
  att: { name: 'เช็กชื่อ', cols: ['คีย์ (ห้ามแก้)','วันที่','ห้อง','คาบ','เลขประจำตัว','สถานะ','บันทึกเมื่อ','วิชา (ห้ามแก้)'], keys: ['key','date','cls','period','sid','st','saved','subj'] },
  log: { name: 'ประวัติ', cols: ['เวลา','การกระทำ','เลขประจำตัว','รหัสงาน','ค่าเดิม','ค่าใหม่','หมายเหตุ'], keys: ['time','act','sid','aid','from','to','note'] },
  cfg: { name: 'ตั้งค่า', cols: ['หัวข้อ','ค่า'], keys: ['k','v'] }
};
const TYPE_TH = { pre: 'เก็บก่อนกลางภาค', mid: 'สอบกลางภาค', post: 'เก็บหลังกลางภาค', final: 'สอบปลายภาค' };
const TYPE_EN = { 'เก็บก่อนกลางภาค': 'pre', 'ก่อนกลางภาค': 'pre', 'คะแนนเก็บ': 'pre', work: 'pre', pre: 'pre',
  'สอบกลางภาค': 'mid', 'กลางภาค': 'mid', mid: 'mid', 'เก็บหลังกลางภาค': 'post', 'หลังกลางภาค': 'post', post: 'post',
  'สอบปลายภาค': 'final', 'ปลายภาค': 'final', final: 'final' };
const ST_TH = { ok: 'ส่งแล้ว', late: 'ส่งช้า', missing: 'ขาดส่ง', excused: 'ยกเว้น' };
const ST_EN = { 'ส่งแล้ว': 'ok', 'ส่งช้า': 'late', 'ขาดส่ง': 'missing', 'ยกเว้น': 'excused', ok: 'ok', late: 'late', missing: 'missing', excused: 'excused' };
const ATT_TH = { p: 'มา', l: 'สาย', a: 'ขาด', e: 'ลา' };
const ATT_EN = { 'มา': 'p', 'สาย': 'l', 'ขาด': 'a', 'ลา': 'e', p: 'p', l: 'l', a: 'a', e: 'e' };

// =========================================================
//  เมนูในชีต
// =========================================================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🔵 ScoreSnap')
    .addItem('1) ตั้งค่าครั้งแรก', 'setupFirstTime')
    .addItem('2) ลิงก์และ QR', 'showLinks')
    .addSeparator()
    .addItem('เปลี่ยนลิงก์เว็บแอป (/exec)', 'setWebAppUrl')
    .addItem('เปลี่ยนลิงก์หน้าเว็บ (GitHub)', 'setFrontUrl')
    .addItem('เปลี่ยนรหัสผ่านครู', 'changePassword')
    .addItem('สร้าง PIN ให้นักเรียนที่ยังไม่มี', 'menuFillPins')
    .addSeparator()
    .addItem('สำรองข้อมูลตอนนี้', 'menuBackup')
    .addItem('เปิดสำรองอัตโนมัติทุกสัปดาห์', 'menuWeekly')
    .addToUi();
}

function setupFirstTime() {
  const ui = SpreadsheetApp.getUi();
  Object.keys(T).forEach(k => sheetOf_(T[k]));
  const ss = SpreadsheetApp.getActive();
  ['Sheet1', 'ชีต1'].forEach(n => { const d = ss.getSheetByName(n); if (d && d.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(d); });
  const name = ui.prompt('ตั้งค่าครั้งแรก (1/3)', 'ชื่อครูที่จะแสดงบนหน้าเว็บ', ui.ButtonSet.OK_CANCEL);
  if (name.getSelectedButton() !== ui.Button.OK) return;
  const school = ui.prompt('ตั้งค่าครั้งแรก (2/3)', 'ชื่อโรงเรียน', ui.ButtonSet.OK_CANCEL);
  if (school.getSelectedButton() !== ui.Button.OK) return;
  const pw = ui.prompt('ตั้งค่าครั้งแรก (3/3)', 'ตั้งรหัสผ่านครู (อย่างน้อย 4 ตัว)', ui.ButtonSet.OK_CANCEL);
  if (pw.getSelectedButton() !== ui.Button.OK) return;
  const p = String(pw.getResponseText()).trim();
  if (p.length < 4) { ui.alert('รหัสผ่านสั้นเกินไป ลองใหม่อีกครั้ง'); return; }
  setCfg_('ชื่อครู', String(name.getResponseText()).trim() || DEFAULT_TEACHER);
  setCfg_('โรงเรียน', String(school.getResponseText()).trim() || DEFAULT_SCHOOL);
  if (!getCfg_('เกณฑ์คะแนน')) setCfg_('เกณฑ์คะแนน', JSON.stringify(DEFAULT_SETTINGS));
  if (!getCfg_('ใช้ PIN นักเรียน')) setCfg_('ใช้ PIN นักเรียน', 'ไม่');
  setPassword_(p);
  migrate_();
  try { installWeekly_(); } catch (e) {}
  ui.alert('ตั้งค่าเสร็จแล้ว ✅',
    'ขั้นต่อไป: Apps Script > ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ > เว็บแอป\n' +
    'เรียกใช้ในฐานะ: ฉัน  |  ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน > ทำให้ใช้งานได้\n\n' +
    'แล้วกลับมากดเมนู ScoreSnap > 2) ลิงก์และ QR', ui.ButtonSet.OK);
}

function isExecUrl_(u) { return /^https:\/\/script\.google\.com\/(a\/macros\/[^\/]+|macros)\/s\/[^\/]+\/exec$/.test(String(u || '').trim()); }
function askUrl_(title, hint, check, key) {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt(title, hint, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return '';
  const u = String(r.getResponseText()).trim().split('?')[0].split('#')[0];
  if (!check(u)) { ui.alert('ลิงก์ไม่ถูกต้อง ลองคัดลอกใหม่อีกครั้ง'); return ''; }
  setCfg_(key, u); return u;
}
function setWebAppUrl() {
  if (askUrl_('ลิงก์เว็บแอป (/exec)', 'Apps Script > ทำให้ใช้งานได้ > จัดการการทำให้ใช้งานได้ > คัดลอกช่องเว็บแอป (ลงท้าย /exec)', isExecUrl_, 'ลิงก์เว็บแอป')) showLinks();
}
function setFrontUrl() {
  if (askUrl_('ลิงก์หน้าเว็บ', 'ลิงก์ GitHub Pages ของหน้าเว็บ เช่น https://aofnattakit.github.io/scoresnap/', u => /^https:\/\/\S+$/.test(u), 'ลิงก์หน้าเว็บ')) showLinks();
}

function showLinks() {
  const ui = SpreadsheetApp.getUi();
  let api = getCfg_('ลิงก์เว็บแอป');
  if (!isExecUrl_(api)) {
    let auto = ''; try { auto = ScriptApp.getService().getUrl() || ''; } catch (e) {}
    api = isExecUrl_(auto) ? auto : askUrl_('ลิงก์เว็บแอป (/exec) — ครั้งเดียว', 'Apps Script > ทำให้ใช้งานได้ > จัดการการทำให้ใช้งานได้ > คัดลอกช่องเว็บแอป (ลงท้าย /exec)', isExecUrl_, 'ลิงก์เว็บแอป');
    if (!api) return; setCfg_('ลิงก์เว็บแอป', api);
  }
  let front = getCfg_('ลิงก์หน้าเว็บ');
  if (!front) front = askUrl_('ลิงก์หน้าเว็บ (GitHub Pages) — ครั้งเดียว', 'เช่น https://aofnattakit.github.io/scoresnap/  (ถ้ายังไม่มี กดยกเลิกได้)', u => /^https:\/\/\S+$/.test(u), 'ลิงก์หน้าเว็บ');
  const stu = front ? front + (front.indexOf('?') < 0 ? '?' : '&') + 'mode=student' : '';
  const html = HtmlService.createHtmlOutput(`
    <style>body{font-family:Tahoma,sans-serif;color:#0e2240;margin:0;padding:6px 4px}h3{margin:4px 0 8px;font-size:15px}
    .box{border:1px solid #d3e6f3;border-radius:12px;padding:12px;margin-bottom:12px;background:#f3f9fe}
    input{width:100%;box-sizing:border-box;padding:8px;border:1px solid #b9d4e8;border-radius:8px;font-size:12px}
    .row{display:flex;gap:8px;margin-top:8px}a,button{flex:1;text-align:center;padding:9px;border-radius:999px;border:0;font-weight:bold;font-size:13px;cursor:pointer;text-decoration:none}
    a{background:#1d6fc4;color:#fff}button{background:#fff;border:1px solid #b9d4e8;color:#0e2240}small{color:#4f6782}.qr{display:flex;justify-content:center;margin-top:10px}</style>
    <div class="box"><h3>🔗 ลิงก์ API (ใส่ในไฟล์ index.html บรรทัด API_URL)</h3>
      <input id="a" value="${api}" readonly><div class="row"><button onclick="cp('a',this)">คัดลอก</button></div></div>
    ${front ? `<div class="box"><h3>👩‍🏫 หน้าเว็บ (ครูและนักเรียน)</h3><input id="f" value="${front}" readonly>
      <div class="row"><a href="${front}" target="_blank">เปิดหน้าเว็บ</a><button onclick="cp('f',this)">คัดลอก</button></div></div>
    <div class="box"><h3>🎒 ลิงก์สำหรับนักเรียน</h3><input id="s" value="${stu}" readonly>
      <div class="row"><button onclick="cp('s',this)">คัดลอก</button></div><div class="qr" id="q"></div></div>` :
      '<div class="box"><small>ยังไม่ได้ใส่ลิงก์หน้าเว็บ GitHub — ใส่ได้ที่เมนู "เปลี่ยนลิงก์หน้าเว็บ"</small></div>'}
    <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
    <script>function cp(id,b){var i=document.getElementById(id);i.select();try{document.execCommand('copy');b.textContent='คัดลอกแล้ว ✓';}catch(e){}}
    try{${stu ? `new QRCode(document.getElementById('q'),{text:${JSON.stringify(stu)},width:150,height:150});` : ''}}catch(e){}</script>`).setWidth(440).setHeight(front ? 600 : 260);
  ui.showModalDialog(html, 'ลิงก์ ScoreSnap');
}

function changePassword() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('เปลี่ยนรหัสผ่านครู', 'ใส่รหัสผ่านใหม่ (อย่างน้อย 4 ตัว)', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const p = String(r.getResponseText()).trim();
  if (p.length < 4) { ui.alert('รหัสผ่านสั้นเกินไป'); return; }
  setPassword_(p); ui.alert('เปลี่ยนรหัสผ่านแล้ว เครื่องที่เคยเข้าไว้จะต้องใส่รหัสใหม่');
}
function menuFillPins() { const n = fillPins_(); SpreadsheetApp.getUi().alert(n ? `สร้าง PIN ให้นักเรียน ${n} คนแล้ว` : 'นักเรียนทุกคนมี PIN แล้ว'); }

// =========================================================
//  API — หน้าเว็บบน GitHub เรียกด้วย POST {fn, args}
// =========================================================
const API = {
  apiProfile, apiPublic, apiStudent, apiLogin, apiGetAll, apiOp,
  apiExportGrades, apiSavePdf, apiSheetUrl, apiTemplateUrl, apiAccount
};
function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const f = API[req.fn];
    if (!f) throw new Error('ไม่รู้จักคำสั่ง ' + req.fn);
    out = { ok: true, result: f.apply(null, req.args || []) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function doGet() {
  const front = getCfg_('ลิงก์หน้าเว็บ');
  return HtmlService.createHtmlOutput(
    '<div style="font-family:Tahoma,sans-serif;padding:40px;text-align:center;color:#0e2240">' +
    '<h2>ScoreSnap API พร้อมใช้งาน ✅</h2>' +
    (front ? `<p><a href="${front}" target="_top" style="background:#1d6fc4;color:#fff;padding:10px 22px;border-radius:999px;text-decoration:none">เปิดหน้าเว็บ ScoreSnap</a></p>` : '<p>ลิงก์นี้เป็นลิงก์ API สำหรับใส่ในหน้าเว็บ</p>') +
    '</div>').setTitle('ScoreSnap API');
}

// ---------- ฟังก์ชันที่หน้าเว็บเรียก ----------
function apiProfile() { return profile_(); }

function apiLogin(password) {
  const props = PropertiesService.getScriptProperties();
  const hash = props.getProperty('PW_HASH');
  if (!hash) throw new Error('ยังไม่ได้ตั้งรหัสผ่าน ให้เปิดชีตแล้วกดเมนู ScoreSnap > ตั้งค่าครั้งแรก');
  guard_('T');
  if (sha_(String(password || '').trim()) !== hash) { fail_('T'); throw new Error('รหัสผ่านไม่ถูกต้อง'); }
  pass_('T');
  ensureTriggers_();
  return { token: props.getProperty('TOKEN'), profile: profC_(), data: allDataC_() };
}
function apiGetAll(token) {
  auth_(token);
  ensureTriggers_();
  return { profile: profC_(), data: allDataC_() };
}

function apiOp(token, op, p) {
  auth_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  bump_();
  try {
    switch (op) {
      case 'upsertStudents': {
        const map = {}; readT_(T.stu).forEach(r => map[r.id] = r);
        (p.rows || []).forEach(s => {
          const id = String(s.id || '').trim(); if (!id) return;
          const ex = map[id] || {};
          map[id] = { id, name: s.name, cls: s.cls, no: s.no, pin: s.pin || ex.pin || '' };
        });
        writeT_(T.stu, Object.keys(map).map(k => map[k])); fillPins_();
        return { students: readStudents_() };
      }
      case 'deleteStudent': {
        writeT_(T.stu, readT_(T.stu).filter(r => r.id !== String(p.id)));
        writeT_(T.sco, readT_(T.sco).filter(r => r.sid !== String(p.id)));
        writeT_(T.att, readT_(T.att).filter(r => r.sid !== String(p.id)));
        log_('ลบนักเรียน', p.id, '', '', '', ''); return {};
      }
      case 'clearStudents': { writeT_(T.stu, []); writeT_(T.sco, []); writeT_(T.att, []); log_('ลบนักเรียนทั้งหมด', '', '', '', '', ''); return {}; }
      case 'addAssign':
      case 'updateAssign': {
        const a = p.a; const rows = readT_(T.asg).filter(r => r.id !== String(a.id));
        const row = { id: a.id, title: a.title, type: TYPE_TH[TYPE_EN[a.type] || 'pre'], max: Math.round(Number(a.max) || 10), scope: a.scope === 'all' ? 'ทุกคน' : a.scope,
          due: a.due || '', dueTime: a.dueTime || '', latePolicy: a.latePolicy === 'none' ? 'ไม่หัก' : '', subj: a.subj || firstSubjId_() };
        const idx = readT_(T.asg).findIndex(r => r.id === String(a.id));
        if (idx >= 0) rows.splice(idx, 0, row); else rows.push(row);
        writeT_(T.asg, rows); return {};
      }
      case 'deleteAssign': {
        writeT_(T.asg, readT_(T.asg).filter(r => r.id !== String(p.id)));
        writeT_(T.sco, readT_(T.sco).filter(r => r.aid !== String(p.id)));
        log_('ลบชิ้นงาน', '', p.id, '', '', ''); return {};
      }
      case 'setScore': { setScores_([p]); return {}; }
      case 'bulkSetScores': { setScores_(p.items || []); return {}; }
      case 'saveAttendance': {
        const k = [p.date, p.cls, p.period].join('|');
        const rows = readT_(T.att).filter(r => r.key.split('|').slice(0, 3).join('|') !== k);
        const now = now_();
        Object.keys(p.marks || {}).forEach(sid => {
          rows.push({ key: k + '|' + sid, date: p.date, cls: p.cls, period: p.period, sid, st: ATT_TH[p.marks[sid]] || p.marks[sid], saved: now, subj: p.subj || firstSubjId_() });
        });
        writeT_(T.att, rows); return {};
      }
      case 'deleteAttendance': {
        const k = [p.date, p.cls, p.period].join('|');
        writeT_(T.att, readT_(T.att).filter(r => r.key.split('|').slice(0, 3).join('|') !== k)); return {};
      }
      case 'saveSettings': {
        const st = JSON.stringify(normSettings_(p.settings));
        const rows = readT_(T.subj); const r = rows.find(x => x.id === String(p.subj || ''));
        if (r) { r.settings = st; writeT_(T.subj, rows); } else setCfg_('เกณฑ์คะแนน', st);
        return {};
      }
      case 'saveSubject': {
        const x = p.s || {}; const id = String(x.id || Utilities.getUuid().slice(0, 8));
        const rows = readT_(T.subj); const ex = rows.find(r => r.id === id);
        const cls = (Array.isArray(x.classes) ? x.classes : String(x.classes || '').split(',')).map(c => String(c).trim()).filter(Boolean);
        const row = { id, code: String(x.code || ''), name: String(x.name || 'รายวิชา'), classes: cls.length ? cls.join(', ') : 'ทุกห้อง', term: String(x.term || ''),
          settings: JSON.stringify(normSettings_(x.settings || (ex && parseJson_(ex.settings)) || parseJson_(getCfg_('เกณฑ์คะแนน')))) };
        if (ex) Object.assign(ex, row); else rows.push(row);
        writeT_(T.subj, rows); return {};
      }
      case 'deleteSubject': {
        const id = String(p.id); const subs = readT_(T.subj);
        if (subs.length < 2) throw new Error('ต้องมีอย่างน้อย 1 รายวิชา');
        const of = r => (r.subj || f0_(subs)) === id;
        const aids = {}; readT_(T.asg).forEach(r => { if (of(r)) aids[r.id] = 1; });
        writeT_(T.asg, readT_(T.asg).filter(r => !of(r)));
        writeT_(T.sco, readT_(T.sco).filter(r => !aids[r.aid]));
        writeT_(T.att, readT_(T.att).filter(r => !of(r)));
        writeT_(T.subj, subs.filter(r => r.id !== id));
        log_('ลบรายวิชา', '', '', id, '', Object.keys(aids).length + ' ชิ้นงาน'); return {};
      }
      case 'backupNow': { return { url: backupNow_('สั่งจากหน้าเว็บ'), at: getCfg_('สำรองล่าสุด') }; }
      case 'newTerm': {
        const url = backupNow_('ปิดภาค ' + String(p.label || '').trim(), true);
        [T.asg, T.sco, T.att].forEach(t => writeT_(t, []));
        const subs = readT_(T.subj); if (p.term != null) subs.forEach(r => r.term = String(p.term)); writeT_(T.subj, subs);
        const lg = sheetOf_(T.log); if (lg.getLastRow() > 1) lg.getRange(2, 1, lg.getLastRow() - 1, T.log.cols.length).clearContent();
        log_('เริ่มภาคเรียนใหม่', '', '', '', String(p.term || ''), 'สำเนาเทอมเก่า: ' + url);
        return { url };
      }
      case 'wipeAll': { [T.stu, T.asg, T.sco, T.att].forEach(t => writeT_(t, [])); log_('ล้างข้อมูลทั้งหมด', '', '', '', '', ''); return {}; }
      default: throw new Error('ไม่รู้จักคำสั่ง ' + op);
    }
  } finally { bump_(); lock.releaseLock(); }
}

/** บัญชีครู: ชื่อ โรงเรียน PIN นักเรียน รหัสผ่าน · ข้อมูลสำรอง */
function apiAccount(token, p) {
  auth_(token); p = p || {};
  const out = {};
  if (p.name != null) setCfg_('ชื่อครู', String(p.name).trim() || DEFAULT_TEACHER);
  if (p.school != null) setCfg_('โรงเรียน', String(p.school).trim() || DEFAULT_SCHOOL);
  if (p.requirePin != null) { setCfg_('ใช้ PIN นักเรียน', p.requirePin ? 'ใช่' : 'ไม่'); if (p.requirePin) fillPins_(); }
  if (p.newPw != null) {
    guard_('T');
    if (sha_(String(p.oldPw || '').trim()) !== PropertiesService.getScriptProperties().getProperty('PW_HASH')) { fail_('T'); throw new Error('รหัสผ่านเดิมไม่ถูกต้อง'); }
    const np = String(p.newPw).trim(); if (np.length < 4) throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัว');
    pass_('T'); setPassword_(np); out.token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  }
  bump_();
  let weekly = false; try { weekly = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'weeklyJob'); } catch (e) {}
  return Object.assign(out, { profile: profile_(), backupAt: getCfg_('สำรองล่าสุด'), weekly, students: p.requirePin ? readT_(T.stu).map(r => ({ id: r.id, pin: r.pin })) : null });
}

function apiExportGrades(token, head, rows, label) {
  auth_(token);
  const ss = SpreadsheetApp.getActive();
  const name = ('สรุปเกรด ' + String(label || '')).replace(/[\[\]\*\?\/\\:]/g, ' ').trim().slice(0, 90);
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#dcecfb');
  if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  sh.setFrozenRows(1); sh.autoResizeColumns(1, head.length);
  return ss.getUrl() + '#gid=' + sh.getSheetId();
}
function apiSavePdf(token, base64, filename) {
  auth_(token);
  return DriveApp.createFile(Utilities.newBlob(Utilities.base64Decode(base64), 'application/pdf', filename)).getUrl();
}
function apiSheetUrl(token) { auth_(token); return SpreadsheetApp.getActive().getUrl(); }
function apiTemplateUrl(token) {
  auth_(token);
  const props = PropertiesService.getScriptProperties();
  let ss = null; const id = props.getProperty('TEMPLATE_ID');
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create('แม่แบบรายชื่อนักเรียน ScoreSnap');
    const sh = ss.getSheets()[0]; sh.setName('นักเรียน');
    sh.getRange(2, 1, 300, 4).setNumberFormat('@');
    sh.getRange(1, 1, 1, 4).setValues([['เลขประจำตัว', 'ชื่อ-สกุล', 'ชั้น', 'เลขที่']]).setFontWeight('bold').setBackground('#1d6fc4').setFontColor('#ffffff');
    sh.getRange(2, 1, 2, 4).setValues([['12001', 'เด็กชายตัวอย่าง ใจดี', 'ม.1/1', '1'], ['12002', 'เด็กหญิงตัวอย่าง รักเรียน', 'ม.1/1', '2']]).setFontColor('#9aa7b5');
    sh.setFrozenRows(1); sh.setColumnWidth(1, 130); sh.setColumnWidth(2, 260); sh.setColumnWidth(3, 90); sh.setColumnWidth(4, 70);
    const n = ss.insertSheet('วิธีกรอก');
    const lines = [['วิธีกรอกรายชื่อนักเรียน (ScoreSnap)'], [''], ['1. ลบแถวตัวอย่าง 2 แถว (สีเทา) ออกก่อน'], ['2. กรอก 1 คนต่อ 1 แถว ห้ามเว้นแถวว่าง'],
      ['3. เลขประจำตัว: เลขเดียวกับในระบบโรงเรียน'], ['4. ชั้น: พิมพ์แบบ ม.1/1 (มี / คั่นห้อง)'], ['5. เลขที่: เลขที่ในห้อง'], ['6. บันทึกแล้วอัปโหลดในหน้า "นักเรียน"']];
    n.getRange(1, 1, lines.length, 1).setValues(lines); n.getRange(1, 1).setFontWeight('bold').setFontSize(14).setFontColor('#1d6fc4'); n.setColumnWidth(1, 560);
    try { DriveApp.getFileById(ss.getId()).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    props.setProperty('TEMPLATE_ID', ss.getId());
  }
  return 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=xlsx';
}

/** มุมนักเรียน */
function apiStudent(id, pin) {
  id = String(id || '').trim(); pin = String(pin || '').trim();
  const pf = profC_();
  const studs = cacheGet_('STUS') || cachePut_('STUS', readStudents_());
  const s = studs.find(x => x.id === id);
  if (!s) throw new Error('ไม่พบเลขประจำตัวนี้');
  if (pf.requirePin) {
    if (!s.pin) throw new Error('ยังไม่มี PIN ให้ติดต่อครูประจำวิชา');
    guard_('S' + id);
    if (s.pin !== pin) { fail_('S' + id); throw new Error('PIN ไม่ถูกต้อง'); }
    pass_('S' + id);
  }
  const hit = cacheGet_('STU_' + id); if (hit) return hit;
  return cachePut_('STU_' + id, studentOf_(s, allDataC_(), pf));
}
function studentOf_(s, d, pf) {
  const id = s.id;
  const subs = d.subjects.filter(x => inSubj_(x, s)); const ids = {}; subs.forEach(x => ids[x.id] = 1);
  const scores = {}; scores[id] = d.scores[id] || {};
  const att = {}; att[id] = d.att[id] || {};
  return { profile: pf, data: {
    students: [{ id: s.id, name: s.name, cls: s.cls, grade: s.grade, no: s.no }], subjects: subs,
    assignments: d.assignments.filter(a => ids[a.subj]), scores, att, sessions: d.sessions.filter(x => x.cls === s.cls && ids[x.subj]) } };
}

/** หน้าแรกสาธารณะ: ตัวเลขรวม ไม่มีชื่อหรือคะแนนรายคน */
function publicOf_(d) {
  const st = d.students;
  const inScope = (a, s) => a.scope === 'all' || s.cls === a.scope || s.grade === a.scope;
  const rec = (s, a) => (d.scores[s.id] || {})[a.id];
  const counted = r => r && (r.st === 'ok' || r.st === 'late');
  let scored = 0;
  const assignments = d.assignments.map(a => {
    const t = st.filter(s => inScope(a, s) && !(rec(s, a) && rec(s, a).st === 'excused'));
    const done = t.filter(s => counted(rec(s, a))).length; scored += done;
    return { id: a.id, title: a.title, type: a.type, max: a.max, scope: a.scope, due: a.due, dueTime: a.dueTime, done, total: t.length };
  });
  const clsNames = []; st.forEach(s => { if (s.cls && clsNames.indexOf(s.cls) < 0) clsNames.push(s.cls); });
  const classes = clsNames.map(c => {
    const kids = st.filter(s => s.cls === c);
    const asg = d.assignments.filter(a => kids.some(s => inScope(a, s))).map(a => {
      const t = kids.filter(s => inScope(a, s) && !(rec(s, a) && rec(s, a).st === 'excused'));
      return { id: a.id, done: t.filter(s => counted(rec(s, a))).length, total: t.length };
    });
    const tot = asg.reduce((n, a) => n + a.total, 0), dn = asg.reduce((n, a) => n + a.done, 0);
    const gs = kids.map(s => computeGrade_(s, d));
    const dist = {}; gs.forEach(g => dist[g.grade] = (dist[g.grade] || 0) + 1);
    const attP = gs.filter(g => g.attPct != null);
    return { cls: c, grade: kids[0].grade, students: kids.length, done: dn, total: tot, rate: tot ? Math.round(dn / tot * 100) : 0,
      avg: gs.length ? Math.round(gs.reduce((n, g) => n + g.total, 0) / gs.length * 10) / 10 : 0,
      good: gs.filter(g => Number(g.grade) >= 3).length, dist,
      attRate: attP.length ? Math.round(attP.reduce((n, g) => n + g.attPct, 0) / attP.length) : null, assignments: asg };
  });
  return { stats: { students: st.length, classes: classes.length, assignments: assignments.length, scored },
    assignments, classes, gradeOrder: d.settings.cutoffs.slice().sort((a, b) => b.min - a.min).map(c => c.g).concat(['0']) };
}

function apiPublic() {
  const hit = cacheGet_('PUB'); if (hit) return hit;
  const all = allDataC_();
  return cachePut_('PUB', { profile: profC_(), subjects: all.subjects.map(x => Object.assign({ id: x.id, code: x.code, name: x.name, term: x.term }, publicOf_(view_(all, x)))) });
}

// =========================================================
//  คิดคะแนน (ให้ตรงกับหน้าเว็บ)
// =========================================================
function lateDays_(a, at) {
  if (!a.due || !at) return 0;
  const due = new Date(a.due + 'T' + (a.dueTime || '23:59') + ':59+07:00');
  const sub = new Date(String(at).replace(' ', 'T') + (String(at).length <= 16 ? ':00+07:00' : ''));
  const ms = sub - due; return ms > 0 ? Math.ceil(ms / 864e5) : 0;
}
function effScore_(a, r, st) {
  if (!r) return { got: 0, counted: true };
  if (r.st === 'excused') return { got: 0, counted: false };
  if (r.st === 'missing') return { got: 0, counted: true };
  if (r.score == null) return { got: 0, counted: false };
  let sc = Number(r.score) || 0;
  if (r.st === 'late' && a.latePolicy !== 'none') {
    const L = st.late || {}; const days = Math.max(1, lateDays_(a, r.at));
    if (L.mode === 'percent') sc = sc * (1 - Math.min(Number(L.cap) || 100, (Number(L.perDay) || 0) * days) / 100);
    else if (L.mode === 'fixed') sc = Math.max(0, sc - (Number(L.fixed) || 0));
  }
  return { got: Math.round(sc), counted: true };
}
function pastDue_(a) { return !!a.due && new Date() > new Date(a.due + 'T' + (a.dueTime || '23:59') + ':59+07:00'); }
function inScope_(a, s) { return a.scope === 'all' || a.scope === s.cls || a.scope === s.grade; }
/** จิตพิสัย: ส่งตรงเวลา = 1, ส่งช้า = behLate, ขาดส่ง/เลยกำหนดยังไม่ส่ง = 0 (นับเฉพาะงานเก็บ) */
function behavior_(stu, d) {
  const b = { ok: 0, late: 0, miss: 0, pend: 0, n: 0, sum: 0 }; const lw = Number(d.settings.behLate);
  d.assignments.forEach(a => {
    if ((a.type !== 'pre' && a.type !== 'post') || !inScope_(a, stu)) return;
    const r = (d.scores[stu.id] || {})[a.id];
    if (r && r.st === 'excused') return;
    if (r && r.st === 'ok') { b.ok++; b.n++; b.sum += 1; }
    else if (r && r.st === 'late') { b.late++; b.n++; b.sum += isNaN(lw) ? 0.5 : lw; }
    else if ((r && r.st === 'missing') || (!r && pastDue_(a))) { b.miss++; b.n++; }
    else b.pend++;
  });
  b.ratio = b.n ? b.sum / b.n : 1; return b;
}
function attPct_(stu, d) {
  const marks = d.att[stu.id] || {}; let got = 0, tot = 0;
  d.sessions.forEach(x => {
    if (x.cls !== stu.cls) return;
    const m = marks[x.key]; if (!m || m === 'e') return;
    tot += 1; got += m === 'p' ? 1 : m === 'l' ? 0.5 : 0;
  });
  return tot ? got / tot * 100 : null;
}
function inSubj_(sub, stu) { const L = sub.classes || []; return !L.length || L.indexOf('ทุกห้อง') >= 0 || L.indexOf(stu.cls) >= 0 || L.indexOf(stu.grade) >= 0; }
/** ข้อมูลเฉพาะรายวิชา (รูปแบบเดียวกับข้อมูลรวม) */
function view_(d, sub) {
  return { students: d.students.filter(s => inSubj_(sub, s)), assignments: d.assignments.filter(a => a.subj === sub.id),
    scores: d.scores, att: d.att, sessions: d.sessions.filter(x => x.subj === sub.id), settings: sub.settings };
}
function computeGrade_(stu, d) {
  const st = d.settings; let total = 0, wsum = 0; const parts = {}; const raw = st.calc !== 'scale';
  TYPES_.forEach(t => {
    let got = 0, max = 0; const w = Number(st[TYPE_W_[t]]) || 0;
    d.assignments.forEach(a => {
      if (a.type !== t || !inScope_(a, stu)) return;
      const e = effScore_(a, (d.scores[stu.id] || {})[a.id], st);
      if (!e.counted) return; max += Number(a.max) || 0; got += e.got;
    });
    parts[t] = raw ? Math.min(w, got) : (max > 0 ? Math.round(got / max * w) : 0); total += parts[t]; wsum += w;
  });
  const b = behavior_(stu, d); const aw = Number(st.pAtt) || 0;
  parts.att = Math.round(b.ratio * aw); total += parts.att; wsum += aw;
  const pct = wsum > 0 ? total / wsum * 100 : 0;
  let grade = '0';
  const cuts = st.cutoffs.slice().sort((a, b) => b.min - a.min);
  for (let i = 0; i < cuts.length; i++) { if (pct >= cuts[i].min) { grade = cuts[i].g; break; } }
  return { total, grade, parts, attPct: attPct_(stu, d) };
}

// =========================================================
//  ภายใน
// =========================================================
function auth_(token) { const t = PropertiesService.getScriptProperties().getProperty('TOKEN'); if (!t || token !== t) throw new Error('AUTH'); }
function setPassword_(p) { const pr = PropertiesService.getScriptProperties(); pr.setProperty('PW_HASH', sha_(p)); pr.setProperty('TOKEN', Utilities.getUuid()); }
function sha_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'scoresnap:' + s, Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function requirePin_() { return /^(ใช่|yes|y|true|1)$/i.test(String(getCfg_('ใช้ PIN นักเรียน')).trim()); }
function profile_() { return { name: getCfg_('ชื่อครู') || DEFAULT_TEACHER, school: getCfg_('โรงเรียน') || DEFAULT_SCHOOL, requirePin: requirePin_() }; }
function now_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm'); }

function sheetOf_(t) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(t.name);
  if (!sh) {
    sh = ss.insertSheet(t.name);
    sh.getRange(1, 1, 1, t.cols.length).setValues([t.cols]).setFontWeight('bold').setBackground('#dcecfb');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, sh.getMaxRows() - 1, t.cols.length).setNumberFormat('@');
  } else if (sh.getLastColumn && sh.getLastColumn() < t.cols.length) {
    if (t === T.sco) migrateScores_(sh);
    sh.getRange(1, 1, 1, t.cols.length).setValues([t.cols]).setFontWeight('bold').setBackground('#dcecfb');
  }
  return sh;
}
function readT_(t) {
  const sh = sheetOf_(t); const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, t.cols.length).getDisplayValues().filter(r => r.join('').trim() !== '')
    .map(r => { const o = {}; t.keys.forEach((k, i) => o[k] = String(r[i]).trim()); return o; });
}
function writeT_(t, rows) {
  bump_();
  const sh = sheetOf_(t); const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, t.cols.length).clearContent();
  if (!rows.length) return;
  const vals = rows.map(o => t.keys.map(k => o[k] == null ? '' : String(o[k])));
  const rng = sh.getRange(2, 1, vals.length, t.cols.length); rng.setNumberFormat('@'); rng.setValues(vals);
}
function appendT_(t, rows) {
  bump_();
  if (!rows.length) return;
  const sh = sheetOf_(t); const last = sh.getLastRow();
  const vals = rows.map(o => t.keys.map(k => o[k] == null ? '' : String(o[k])));
  const rng = sh.getRange(last + 1, 1, vals.length, t.cols.length); rng.setNumberFormat('@'); rng.setValues(vals);
}
function log_(act, sid, aid, from, to, note) { appendT_(T.log, [{ time: now_(), act, sid, aid, from, to, note }]); }
function getCfg_(k) { const r = readT_(T.cfg).find(x => x.k === k); return r ? r.v : ''; }
function setCfg_(k, v) { const rows = readT_(T.cfg); const r = rows.find(x => x.k === k); if (r) r.v = v; else rows.push({ k, v }); writeT_(T.cfg, rows); }
function gradeOf_(cls) { const m = String(cls || '').match(/^(.*?)[\/\-]/); return m ? m[1].trim() : String(cls || '').trim(); }
function readStudents_() { return readT_(T.stu).filter(s => s.id).map(s => ({ id: s.id, name: s.name, cls: s.cls, grade: gradeOf_(s.cls), no: s.no, pin: s.pin })); }
function fillPins_() {
  const rows = readT_(T.stu); let n = 0;
  rows.forEach(r => { if (r.id && !r.pin) { r.pin = String(Math.floor(1000 + Math.random() * 9000)); n++; } });
  if (n) writeT_(T.stu, rows); return n;
}
function recLabel_(r) { return r ? (ST_TH[ST_EN[r.status] || 'ok'] + (r.score !== '' ? ' ' + r.score : '')) : 'ยังไม่ส่ง'; }

/** บันทึกคะแนน/สถานะหลายรายการ พร้อมเก็บประวัติ
 *  item: {sid, aid, score, status(ok|late|missing|excused|null), at, note}  — status null และ score null = กลับเป็น "ยังไม่ส่ง" */
function setScores_(items) {
  if (!items.length) return;
  const t = T.sco, sh = sheetOf_(t), nc = t.cols.length;
  const n = sh.getLastRow() - 1;
  const vals = n > 0 ? sh.getRange(2, 1, n, nc).getDisplayValues() : [];
  const idx = {}; vals.forEach((r, i) => { const k = String(r[0]).trim(); if (k) idx[k] = i; });
  const obj = r => { const o = {}; t.keys.forEach((k, i) => o[k] = String(r[i] == null ? '' : r[i]).trim()); return o; };
  const now = now_(); const logs = []; const changed = {}; const add = []; const addIdx = {};
  items.forEach(it => {
    const sid = String(it.sid), aid = String(it.aid), key = sid + '|' + aid;
    const old = idx[key] != null ? obj(vals[idx[key]]) : (addIdx[key] != null ? add[addIdx[key]] : null);
    const clear = (it.status == null || it.status === '') && (it.score == null || it.score === '');
    if (clear) {
      if (!old) return;
      if (idx[key] != null) { vals[idx[key]] = t.keys.map(() => ''); changed[idx[key]] = 1; delete idx[key]; }
      else { add[addIdx[key]] = null; delete addIdx[key]; }
      logs.push({ time: now, act: 'ยกเลิกการส่ง', sid, aid, from: recLabel_(old), to: 'ยังไม่ส่ง', note: it.note || '' });
      return;
    }
    const st = it.status || 'ok';
    const row = { key, sid, aid, score: it.score == null || it.score === '' ? '' : String(Math.round(Number(it.score))), status: ST_TH[st] || st,
      at: it.at || (old && old.at) || now, saved: now, note: it.note || (old && old.note) || '' };
    if (idx[key] != null) { vals[idx[key]] = t.keys.map(k => row[k]); changed[idx[key]] = 1; }
    else if (addIdx[key] != null) add[addIdx[key]] = row;
    else { addIdx[key] = add.length; add.push(row); }
    const from = recLabel_(old), to = recLabel_(row);
    if (from !== to) logs.push({ time: now, act: old ? 'แก้ไข' : 'บันทึก', sid, aid, from, to, note: it.note || '' });
  });
  // เขียนเฉพาะแถวที่เปลี่ยน: แถวติดกันรวมเป็นก้อนเดียว ถ้าเปลี่ยนเยอะเขียนช่วงเดียวตั้งแต่แถวแรกถึงแถวสุดท้าย
  const ch = Object.keys(changed).map(Number).sort((a, b) => a - b);
  const put = (lo, hi) => { const r = sh.getRange(lo + 2, 1, hi - lo + 1, nc); r.setNumberFormat('@'); r.setValues(vals.slice(lo, hi + 1)); };
  if (ch.length > 40) put(ch[0], ch[ch.length - 1]);
  else { let lo = null, prev = null; ch.forEach(i => { if (lo == null) lo = i; else if (i !== prev + 1) { put(lo, prev); lo = i; } prev = i; }); if (lo != null) put(lo, prev); }
  appendT_(t, add.filter(Boolean));
  appendT_(T.log, logs);
}

function parseJson_(v) { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }
function f0_(subs) { return subs.length ? subs[0].id : 'S1'; }
function firstSubjId_() { return f0_(readT_(T.subj)); }
function readSubjects_() {
  return readT_(T.subj).filter(r => r.id).map(r => ({ id: r.id, code: r.code, name: r.name || 'รายวิชา', term: r.term,
    classes: String(r.classes || '').split(',').map(c => c.trim()).filter(c => c && c !== 'ทุกห้อง'),
    settings: normSettings_(parseJson_(r.settings)) }));
}

/** แท็บคะแนนรุ่นเดิม: คีย์ | เลขประจำตัว | รหัสงาน | คะแนน | บันทึกเมื่อ  → รูปแบบใหม่ 8 คอลัมน์ */
function migrateScores_(sh) {
  if (String(sh.getRange(1, 5).getDisplayValues()[0][0]).trim() !== 'บันทึกเมื่อ') return;
  const n = sh.getLastRow() - 1;
  const old = n > 0 ? sh.getRange(2, 1, n, 5).getDisplayValues().filter(r => r[0]) : [];
  if (n > 0) sh.getRange(2, 1, n, 5).clearContent();
  if (old.length) {
    const rng = sh.getRange(2, 1, old.length, 8); rng.setNumberFormat('@');
    rng.setValues(old.map(r => [r[0], r[1], r[2], r[3], 'ส่งแล้ว', r[4], r[4], '']));
  }
}
/** ย้ายข้อมูลจากรุ่นเดิม (วิชาเดียว) — ทำครั้งเดียว */
function migrate_() {
  const pr = PropertiesService.getScriptProperties();
  if (pr.getProperty('SCHEMA') === '2' && readT_(T.subj).length) return;
  const ss = SpreadsheetApp.getActive();
  if (!readT_(T.subj).length) {
    const cfg = parseJson_(getCfg_('เกณฑ์คะแนน')); const st = normSettings_(cfg);
    if (cfg && cfg.pPre == null) {   // รุ่นเดิมมีแค่ "คะแนนเก็บ" — ให้ช่วงก่อนกลางภาครับคะแนนเก็บที่สั่งไปแล้วได้ครบ
      const used = readT_(T.asg).filter(a => a.id && (TYPE_EN[a.type] || 'pre') === 'pre').reduce((n, a) => n + (Math.round(Number(a.max)) || 0), 0);
      const rest = st.pPre + st.pPost;
      if (used > st.pPre) { st.pPre = Math.min(rest, used); st.pPost = rest - st.pPre; }
    }
    writeT_(T.subj, [{ id: 'S1', code: '', name: 'รายวิชาที่ 1', classes: 'ทุกห้อง', term: '', settings: JSON.stringify(st) }]);
  }
  pr.setProperty('SCHEMA', '2');
}

function allData_(fill, withLog) {
  if (fill) { migrate_(); fillPins_(); }
  const subjects = readSubjects_();
  if (!subjects.length) subjects.push({ id: 'S1', code: '', name: 'รายวิชาที่ 1', term: '', classes: [], settings: normSettings_(parseJson_(getCfg_('เกณฑ์คะแนน'))) });
  const f = subjects[0].id;
  const students = readStudents_();
  const assignments = readT_(T.asg).filter(a => a.id).map(a => ({
    id: a.id, title: a.title, type: TYPE_EN[a.type] || 'pre', max: Math.round(Number(a.max)) || 10,
    scope: (a.scope === 'ทุกคน' || !a.scope) ? 'all' : a.scope, due: a.due, dueTime: a.dueTime || '',
    latePolicy: /ไม่หัก|none/.test(a.latePolicy) ? 'none' : '', subj: a.subj || f
  }));
  const scores = {};
  readT_(T.sco).forEach(r => {
    if (!r.sid || !r.aid) return;
    (scores[r.sid] = scores[r.sid] || {})[r.aid] = { score: r.score === '' ? null : Number(r.score), st: ST_EN[r.status] || 'ok', at: r.at, note: r.note };
  });
  const att = {}; const sess = {};
  readT_(T.att).forEach(r => {
    if (!r.sid) return; const k = [r.date, r.cls, r.period].join('|');
    sess[k] = sess[k] || { key: k, date: r.date, cls: r.cls, period: r.period, subj: r.subj || f };
    (att[r.sid] = att[r.sid] || {})[k] = ATT_EN[r.st] || 'p';
  });
  const out = { subjects, students, assignments, scores, att, sessions: Object.keys(sess).map(k => sess[k]).sort((a, b) => (a.date + a.period).localeCompare(b.date + b.period)) };
  if (withLog) { const lg = readT_(T.log); out.log = lg.slice(Math.max(0, lg.length - 300)); }
  return out;
}


// =========================================================
//  ความเร็ว (รุ่น 3.1): จำข้อมูลไว้นานสุด 6 ชั่วโมง แต่ล้างทันทีเมื่อมีการบันทึก
//  หรือครูแก้ในชีตเอง (onEdit) · เตรียมข้อมูลไว้ล่วงหน้าทุก 5 นาทีในเวลาเรียน (warmJob)
// =========================================================
const TTL_ = 21600, CHUNK_ = 30000;
let VER_ = null;
function ver_() {
  if (VER_) return VER_;
  try { const c = CacheService.getScriptCache(); VER_ = c.get('VER'); if (!VER_) { VER_ = String(Date.now()); c.put('VER', VER_, TTL_); } } catch (e) { VER_ = '0'; }
  return VER_;
}
function bump_() { VER_ = String(Date.now()) + Math.random().toString(36).slice(2, 6); try { CacheService.getScriptCache().put('VER', VER_, TTL_); } catch (e) {} }
/** เก็บข้อมูลก้อนใหญ่โดยแบ่งเป็นชิ้น (Cache เก็บได้ชิ้นละไม่เกิน 100KB) */
function cacheGet_(k) {
  try {
    const c = CacheService.getScriptCache(), kk = k + '@' + ver_(), n = Number(c.get(kk + '#n') || 0);
    if (!n) return null;
    const keys = []; for (let i = 0; i < n; i++) keys.push(kk + '#' + i);
    const m = c.getAll(keys); let j = '';
    for (let i = 0; i < n; i++) { const v = m[keys[i]]; if (v == null) return null; j += v; }
    return JSON.parse(j);
  } catch (e) { return null; }
}
function cachePut_(k, v) {
  try {
    const j = JSON.stringify(v), kk = k + '@' + ver_(), o = {}; let n = 0;
    for (let i = 0; i < j.length; i += CHUNK_) o[kk + '#' + (n++)] = j.slice(i, i + CHUNK_);
    if (n <= 300) { o[kk + '#n'] = String(n); CacheService.getScriptCache().putAll(o, TTL_); }
  } catch (e) {}
  return v;
}
/** ข้อมูลทั้งหมด (จำไว้) — ถ้ายังไม่มี ค่อยอ่านชีต + ซ่อม/สร้าง PIN เฉพาะตอนนี้ */
function allDataC_() {
  const hit = cacheGet_('ALL'); if (hit) return hit;
  try { migrate_(); } catch (e) {}
  try { fillPins_(); } catch (e) {}
  return cachePut_('ALL', allData_(false, true));
}
function profC_() { return cacheGet_('PROF') || cachePut_('PROF', profile_()); }
/** ตรวจตัวตั้งเวลา วันละครั้งพอ (เดิมตรวจทุกครั้งที่เข้าระบบ ทำให้ช้า) */
function ensureTriggers_() {
  const c = CacheService.getScriptCache(); if (c.get('TRG31')) return;
  try {
    const h = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
    if (h.indexOf('weeklyJob') < 0) installWeekly_();
    if (h.indexOf('warmJob') < 0) ScriptApp.newTrigger('warmJob').timeBased().everyMinutes(5).create();
  } catch (e) {}
  c.put('TRG31', '1', TTL_);
}
/** เตรียมข้อมูลไว้ล่วงหน้า จันทร์–ศุกร์ 06:00–17:59 */
function warmJob() {
  const d = new Date(), h = Number(Utilities.formatDate(d, 'Asia/Bangkok', 'H')), w = Number(Utilities.formatDate(d, 'Asia/Bangkok', 'u'));
  if (w > 5 || h < 6 || h >= 18) return;
  allDataC_(); profC_();
  try { cacheGet_('STUS') || cachePut_('STUS', readStudents_()); } catch (e) {}
  try { apiPublic(); } catch (e) {}
}
/** ครูแก้ในชีตเอง → ล้างข้อมูลที่จำไว้ทันที */
function onEdit(e) { bump_(); }

// =========================================================
//  ความปลอดภัย: ใส่รหัสผิด 5 ครั้ง พัก 10 นาที
// =========================================================
function guard_(k) { let n = 0; try { n = Number(CacheService.getScriptCache().get('FAIL_' + k) || 0); } catch (e) {} if (n >= 5) throw new Error('ใส่รหัสผิดหลายครั้ง ระบบพักไว้ 10 นาที แล้วค่อยลองใหม่'); }
function fail_(k) { try { const c = CacheService.getScriptCache(); c.put('FAIL_' + k, String(Number(c.get('FAIL_' + k) || 0) + 1), 600); } catch (e) {} }
function pass_(k) { try { CacheService.getScriptCache().remove('FAIL_' + k); } catch (e) {} }

// =========================================================
//  สำรองข้อมูล + ดูแลชีต
// =========================================================
const BACKUP_PREFIX = 'สำรอง ScoreSnap';
function backupFolder_() {
  const pr = PropertiesService.getScriptProperties(); const id = pr.getProperty('BACKUP_FOLDER');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder('ScoreSnap สำรองข้อมูล'); pr.setProperty('BACKUP_FOLDER', f.getId()); return f;
}
/** keep=true: สำเนาปิดภาค เก็บถาวร ไม่ถูกลบอัตโนมัติ */
function backupNow_(label, keep) {
  const ss = SpreadsheetApp.getActive(); const folder = backupFolder_();
  const name = (keep ? 'ScoreSnap ' : BACKUP_PREFIX + ' ') + now_() + (label ? ' · ' + label : '');
  const f = DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  setCfg_('สำรองล่าสุด', now_());
  if (!keep) {
    const list = []; const it = folder.getFiles();
    while (it.hasNext()) { const x = it.next(); if (x.getName().indexOf(BACKUP_PREFIX) === 0) list.push(x); }
    list.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(8).forEach(x => x.setTrashed(true));
  }
  return f.getUrl();
}
/** ย้ายประวัติเก่าออกไปเป็นไฟล์แยกเมื่อเกิน 3,000 แถว (เหลือ 1,000 แถวล่าสุดในชีต) */
function archiveLog_() {
  const rows = readT_(T.log); if (rows.length <= 3000) return 0;
  const old = rows.slice(0, rows.length - 1000), keep = rows.slice(rows.length - 1000);
  const f = SpreadsheetApp.create('ScoreSnap ประวัติ ถึง ' + now_().slice(0, 10));
  const sh = f.getSheets()[0]; sh.getRange(1, 1, 1, T.log.cols.length).setValues([T.log.cols]);
  sh.getRange(2, 1, old.length, T.log.cols.length).setValues(old.map(o => T.log.keys.map(k => o[k])));
  try { DriveApp.getFileById(f.getId()).moveTo(backupFolder_()); } catch (e) {}
  writeT_(T.log, keep); return old.length;
}
/** ลบแถวว่างที่เกิดจากการยกเลิกการส่ง */
function compactScores_() { const lock = LockService.getScriptLock(); lock.waitLock(25000); try { writeT_(T.sco, readT_(T.sco)); } finally { lock.releaseLock(); } }
function weeklyJob() { backupNow_('อัตโนมัติ'); try { archiveLog_(); } catch (e) {} try { compactScores_(); } catch (e) {} }
function installWeekly_() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'weeklyJob').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('weeklyJob').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
}
function menuBackup() { const u = backupNow_('สั่งจากเมนู'); SpreadsheetApp.getUi().alert('สำรองข้อมูลแล้ว ✅', 'เก็บไว้ในโฟลเดอร์ "ScoreSnap สำรองข้อมูล" ใน Google Drive\n' + u, SpreadsheetApp.getUi().ButtonSet.OK); }
function menuWeekly() { installWeekly_(); SpreadsheetApp.getUi().alert('เปิดสำรองอัตโนมัติแล้ว ✅', 'ระบบจะสำรองทุกวันอาทิตย์ ตี 2 เก็บไว้ 8 ชุดล่าสุด', SpreadsheetApp.getUi().ButtonSet.OK); }
