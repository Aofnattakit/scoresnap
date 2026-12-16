"""สร้าง v4/index.html จาก index.html (รุ่น 3) + v4src/v4core.js
ใช้: python3 v4src/build.py <SB_KEY>"""
import sys, re, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
key = sys.argv[1] if len(sys.argv) > 1 else '__SB_KEY__'
s = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
core = open(os.path.join(ROOT, 'v4src', 'v4core.js'), encoding='utf-8').read()

def rep(a, b, cnt=1):
    global s
    n = s.count(a)
    assert n == cnt, (a[:80], n)
    s = s.replace(a, b)

old_api = re.search(r"const API_URL_DEFAULT='([^']*)'", s).group(1)
core = core.replace('__SB_KEY__', key).replace('__OLD_API__', old_api)

# 1) ที่เก็บในเครื่องแยกจากรุ่น 3 (โดเมนเดียวกัน)
for k in ['cache_v2', 'queue_v1', 'token_v1', 'student_v1', 'me_v1', 'pub_v1', 'api']:
    s = s.replace("'scoresnap_" + k + "'", "'ssv4_" + k + "'")
s = re.sub(r"'ss_([a-z_]+)'", r"'ssv4s_\1'", s)
rep("const API_URL_DEFAULT='" + old_api + "'", "const API_URL_DEFAULT=''")

# 2) ไฟล์ประกอบอยู่โฟลเดอร์แม่ · ไม่ใช้ service worker/manifest ในรุ่นทดลอง
for a in ['lib/xlsx.full.min.js', 'lib/qrcode.min.js', 'lib/html5-qrcode.min.js', 'lib/jspdf.umd.min.js']:
    rep('src="' + a + '"', 'src="../' + a + '"')
rep('<script src="../lib/jspdf.umd.min.js"></script>', '<script src="../lib/jspdf.umd.min.js"></script>\n<script src="../lib/supabase.js"></script>')
# manifest + service worker ของ v4 อยู่ในโฟลเดอร์ v4 เอง
rep('href="icons/icon-192.png"', 'href="../icons/icon-192.png"')
rep('href="icons/icon-180.png"', 'href="../icons/icon-180.png"')
assert "register('sw.js')" in s

# 3) แทนส่วนเริ่มทำงาน (boot) ด้วยตัวเชื่อม Supabase
rep('function logout(msg){', 'function logoutV3(msg){')
rep("if(/AUTH/.test(m))logout();else{setSync", "if(/AUTH/.test(m))logout('กรุณาเข้าสู่ระบบอีกครั้ง');else{setSync")
i = s.index('(async function boot(){')
j = s.index('})();', i) + len('})();')
s = s[:i] + core + s[j:]
rep("okB.textContent=ok;cB.hidden=false;", "okB.textContent=ok;okB.hidden=false;cB.hidden=false;")

# 4) หน้าตั้งค่า
i = s.index('  <div class="panel stack">\n    <div class="ptitle"><span class="ico">📗</span>')
j = s.index('</section>', i)
s = s[:i] + '''  <div class="panel stack">
    <div class="ptitle"><span class="ico">🗄️</span><div><h2>ข้อมูลและไฟล์</h2>
    <p class="small muted">ข้อมูลเก็บในฐานข้อมูลกลางของโรงเรียน บันทึกอัตโนมัติทุกครั้ง · ครูแต่ละท่านเห็นเฉพาะวิชาของตัวเอง</p></div></div>
    <div class="row">
      <button class="btn quiet" onclick="reloadAll()">โหลดข้อมูลใหม่</button>
      <button class="btn quiet" onclick="exportGrades()">ดาวน์โหลดสรุปเกรด (Excel)</button>
      <button class="btn quiet" onclick="exportAll()">ดาวน์โหลดข้อมูลทั้งหมด (Excel)</button>
    </div>
  </div>
  <div class="panel stack" id="pgPanel">
    <div class="ptitle"><span class="ico">🔗</span><div><h2>ทางลัดของฉัน (หน้าสำหรับนักเรียน)</h2>
    <p class="small muted">ส่งลิงก์เดียวให้นักเรียน แล้วนักเรียนเปิดทุกอย่างของครูได้จากหน้าเดียว · ปุ่ม ScoreSnap (ดูคะแนน/งานค้าง) มีให้อัตโนมัติ · แก้ปุ่มเมื่อไรก็ได้ ลิงก์เดิมใช้ต่อได้เลย</p></div></div>
    <div class="pgshare">
      <div class="pgprev" id="pgPrev"></div>
      <div class="pglink" id="pgUrl">กำลังโหลด…</div>
      <div class="row" style="gap:6px">
        <button class="btn sm" onclick="pgCopy()">⧉ คัดลอกลิงก์</button>
        <button class="btn sm" style="background:#06c755;border-color:#06c755;color:#fff" onclick="pgLine()">💬 ส่งเข้า LINE</button>
        <button class="btn quiet sm" onclick="pgQR()">▦ QR ให้นักเรียนสแกน</button>
        <button class="btn quiet sm" onclick="pgOpen()">👀 เปิดดู</button>
      </div>
    </div>
    <details class="pgedit" id="pgEdit"><summary>✏️ ตั้งชื่อห้องเรียน · แก้ปุ่ม · ชื่อลิงก์</summary>
      <div class="row">
        <div class="col grow"><label for="pgTitle">ชื่อห้องเรียน · บรรทัดบน</label><input id="pgTitle" maxlength="30" placeholder="ห้องเรียน" oninput="pgPreview()"></div>
        <div class="col grow"><label for="pgTitle2">บรรทัดล่าง (ตัวสีทอง)</label><input id="pgTitle2" maxlength="29" oninput="pgPreview()"></div>
      </div>
      <p class="small muted" style="margin:0 0 6px">ตัวอย่าง: "ห้องเรียนฟิสิกส์" + "ครูบี" · "Math Lab" + "ม.5/1–5/3" · ไม่ใส่บรรทัดล่าง = ใช้ชื่อครู</p>
      <div class="row">
        <div class="col grow"><label for="pgSlug">ชื่อท้ายลิงก์ (a-z, 0-9, -)</label><input id="pgSlug" maxlength="20" autocapitalize="off" autocomplete="off" spellcheck="false"></div>
      </div>
      <div id="pgList" class="pglist"></div>
      <div class="row" style="gap:6px"><span class="small muted">เพิ่มปุ่ม:</span>
        <button class="btn quiet sm" onclick="pgAdd('🏫','Google Classroom','sky')">🏫 Classroom</button>
        <button class="btn quiet sm" onclick="pgAdd('📝','แบบฟอร์ม / ใบงาน','orange')">📝 ใบงาน/ฟอร์ม</button>
        <button class="btn quiet sm" onclick="pgAdd('▶️','คลิปการสอน','rose')">▶️ คลิป</button>
        <button class="btn quiet sm" onclick="pgAdd('🔗','','forest')">＋ ปุ่มอื่น ๆ</button>
      </div>
      <div class="row"><button class="btn" onclick="pgSave()">บันทึกทางลัด</button><span class="small muted" id="pgMsg"></span></div>
    </details>
  </div>
  <div class="panel stack" id="adminPanel" hidden>
    <div class="ptitle"><span class="ico">👥</span><div><h2>ครูในหมวด (แอดมิน)</h2>
    <p class="small muted">ครูท่านใหม่เปิด ScoreSnap › เข้าสู่ระบบด้วย Google › กด "ขอเข้าใช้" แล้วคำขอจะมาขึ้นที่นี่ให้กดอนุมัติ · หรือเชิญล่วงหน้าด้วยอีเมลก็ได้ · ครูแต่ละท่านเห็นเฉพาะวิชาของตัวเอง</p></div></div>
    <div class="row"><div class="col grow"><label for="tEmail">อีเมลครูที่จะเชิญ</label><input id="tEmail" type="email" placeholder="name@gmail.com"></div>
      <button class="btn" onclick="inviteTeacher()">เชิญ</button></div>
    <div class="row"><span class="small muted">เชิญแล้วส่งข้อความชวนให้ครูท่านนั้น:</span>
      <button class="btn quiet sm" onclick="copyInvite()">⧉ คัดลอกข้อความชวน</button>
      <button class="btn sm" style="background:#06c755;border-color:#06c755;color:#fff" onclick="lineInvite()">💬 ส่งเข้า LINE</button></div>
    <div id="tList" class="tlist"></div>
  </div>
  <div class="panel stack">
    <div class="ptitle"><span class="ico">📦</span><div><h2>ย้ายข้อมูลจาก ScoreSnap เดิม (Google Sheet)</h2>
    <p class="small muted">ดึงรายวิชา นักเรียน ชิ้นงาน คะแนน และการเช็กชื่อจากระบบเดิมมาไว้ที่นี่ ข้อมูลในชีตเดิมไม่หาย · ทำครั้งเดียวพอ</p></div></div>
    <div class="row"><div class="col grow"><label for="impPw">รหัสผ่านครูของ ScoreSnap เดิม</label><input id="impPw" type="password" autocomplete="off"></div>
      <button class="btn" id="impBtn" onclick="importV3()">ย้ายข้อมูล</button></div>
    <p class="small" id="impMsg"></p>
  </div>
  <div class="panel stack" id="acPanel">
    <div class="ptitle"><span class="ico">🔐</span><div><h2>บัญชีครู</h2>
    <p class="small muted">เข้าระบบด้วย Google: <b id="acEmail"></b> · นักเรียนเข้าด้วยเลขประจำตัว + PIN ทุกคน (ดู PIN ได้ที่หน้านักเรียน/บัตร QR)</p></div></div>
    <div class="row">
      <div class="col grow"><label for="acName">ชื่อครูที่แสดงบนเว็บ</label><input id="acName" placeholder="ครูนัฎฐกิตติ์"></div>
      <div class="col grow"><label for="acSchool">โรงเรียน</label><input id="acSchool"></div>
    </div>
    <div class="row"><button class="btn" onclick="saveAccount()">บันทึกข้อมูลครู</button><span class="small muted" id="acMsg"></span></div>
    <div class="ac-sep"></div>
    <h3 class="ac-h">สำรองข้อมูลและภาคเรียน</h3>
    <p class="small muted">กด "สำรองข้อมูล" เพื่อดาวน์โหลดไฟล์เก็บไว้ในเครื่อง · เริ่มภาคเรียนใหม่ = เก็บวิชาเดิมไว้ดูย้อนหลัง แล้วสร้างวิชาชุดใหม่ (รายชื่อนักเรียนคงเดิม)</p>
    <div class="row">
      <button class="btn quiet" onclick="backupNow()">สำรองข้อมูล (ดาวน์โหลด)</button>
      <button class="btn quiet" onclick="newTerm()">เริ่มภาคเรียนใหม่</button>
    </div>
    <div class="ac-sep"></div>
    <div class="row">
      <button class="btn quiet" onclick="logout()">ออกจากระบบ</button>
      <span class="spacer"></span>
      <button class="btn danger-quiet" onclick="wipeAll()">ลบวิชาของฉันทั้งหมด</button>
    </div>
  </div>
''' + s[j:]

# 5) ข้อความที่อ้างถึง Google Sheet/Drive
rep("""    const url=await run('apiSavePdf',TOKEN,b64,name);
    showLink('บันทึกบัตร QR แล้ว','ไฟล์ PDF อยู่ใน Google Drive ของครู เปิดแล้วสั่งพิมพ์ได้เลย',url,'เปิดไฟล์ PDF');""",
    """    pdf.save(name);toast('ดาวน์โหลดบัตร QR (PDF) แล้ว');""")
s = s.replace("toast('โหลดข้อมูลล่าสุดจากชีตแล้ว')", "toast('โหลดข้อมูลล่าสุดแล้ว')")
s = s.replace("'บันทึกลงชีตแล้ว'", "'บันทึกแล้ว'")
s = s.replace('<span class="sync" id="sync">เชื่อมต่อ Google Sheet</span>', '<span class="sync" id="sync">เชื่อมต่อฐานข้อมูล</span>')
s = s.replace('<li><span>📗</span>บันทึกลง Google Sheet</li>', '<li><span>🗄️</span>ฐานข้อมูลกลาง ใช้ร่วมกันทั้งหมวด</li>')
s = s.replace('<button class="btn text" onclick="openSheet()">หรือพิมพ์ใน Google Sheet</button>', '')
s = s.replace(">ตั้งค่าและ Google Sheet</button>", ">ตั้งค่าและข้อมูล</button>")
s = s.replace("showLink('เริ่มภาคเรียนใหม่แล้ว','เก็บสำเนาภาคเรียนเดิมไว้ใน Google Drive แล้ว เปิดดูย้อนหลังได้ตลอด',r.url,'เปิดสำเนาภาคเรียนเดิม');",
              "toast('เริ่มภาคเรียนใหม่แล้ว · วิชาเดิมเก็บไว้ในฐานข้อมูล');reloadAll();")
s = s.replace('<title>ScoreSnap', '<title>ScoreSnap 4', 1)

rep('  <h2 class="sec-title t-only">เมนูหลัก</h2>', '''  <div class="pgbar t-only" id="pgBar" hidden><span class="ico">🔗</span><div class="grow"><b id="pgBarName">ทางลัดสำหรับนักเรียน</b><br><span class="small muted" id="pgBarUrl"></span></div>
    <div class="row" style="gap:6px"><button class="btn sm" onclick="pgCopy()">⧉ คัดลอก</button><button class="btn sm" style="background:#06c755;border-color:#06c755;color:#fff" onclick="pgLine()">💬 LINE</button><button class="btn quiet sm" onclick="pgQR()">▦ QR</button><button class="btn quiet sm" onclick="pgEditOpen()">✏️ แก้</button></div></div>
  <h2 class="sec-title t-only">เมนูหลัก</h2>''')

rep("    card.innerHTML=stamp+tabs+renderDash(stu,{greeting:true});}", "    ME_NAME=stu.name||'';card.innerHTML=meQrBtn()+stamp+tabs+renderDash(stu,{greeting:true});}")


# รายชื่อนักเรียน: ปุ่มเพิ่มเด่น, นำเข้าแบบพับเก็บ, ตัดปุ่มลบทั้งหมด
rep('<div><h1>นักเรียน</h1><p>นำเข้ารายชื่อจาก Excel, CSV หรือวางจากตาราง ระบบจะแยกระดับชั้นจากห้องให้เอง</p></div>\n    <button class="btn quiet" onclick="addStudentPrompt()"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>เพิ่มทีละคน</button>',
    '<div><h1>นักเรียน</h1><p>เลือกห้องเพื่อเพิ่มนักเรียน ย้ายออก หรือเรียงเลขที่ใหม่ · รายชื่อใช้ร่วมกันทั้งโรงเรียน</p></div>\n    <button class="btn" onclick="addStudentPrompt()"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>เพิ่มนักเรียน</button>')
rep('  <div class="panel stack">\n    <div class="row">\n      <div class="col grow">\n        <label for="fileImp">', '  <details class="panel impd"><summary>📥 นำเข้าหลายคนจาก Excel หรือวางจากตาราง</summary><div class="stack" style="margin-top:12px">\n    <div class="row">\n      <div class="col grow">\n        <label for="fileImp">')
rep('      <span class="small muted">หัวคอลัมน์ที่รู้จัก: เลขประจำตัว, ชื่อ-สกุล, ชั้น, เลขที่ (หรือ id, name, class, no)</span>\n    </div>\n  </div>',
    '      <span class="small muted">หัวคอลัมน์ที่รู้จัก: เลขประจำตัว, ชื่อ-สกุล, ชั้น, เลขที่ (หรือ id, name, class, no) · คนที่มีอยู่แล้วจะถูกอัปเดตห้อง/เลขที่ (แอดมิน)</span>\n    </div>\n  </div></details>')
rep('<div class="tablewrap"><div id="stuTable"></div></div>', '<div id="stuBar"></div><div class="tablewrap"><div id="stuTable"></div></div><div id="stuMoved"></div>')
rep('    <hr class="sep">\n    <div class="row"><span class="spacer"></span><button class="btn danger-quiet sm" onclick="clearStudents()">ลบรายชื่อทั้งหมด</button></div>\n', '')

# 6) หน้าตาเพิ่มเติม
s = s.replace('</style>', '''.meqr-btn{display:flex;align-items:center;gap:12px;width:100%;padding:12px 16px;margin:0 0 12px;border-radius:16px;border:2px dashed var(--accent,#0b6b64);background:color-mix(in srgb,var(--accent,#0b6b64) 8%,var(--surface));color:inherit;font:inherit;text-align:left;cursor:pointer}
.meqr-btn .i{font-size:28px}.meqr-btn b{display:block;font-size:16px}
.meqr{position:fixed;inset:0;z-index:9999;background:#fff;color:#111;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center}
.meqr #meQrBox img,.meqr #meQrBox canvas{width:min(78vw,52vh,380px)!important;height:auto!important;image-rendering:pixelated}
.meqr h2{margin:0;font-size:22px}.meqr .id{font-family:var(--f-mono,monospace);font-size:26px;font-weight:700;letter-spacing:.1em}
.meqr .x{position:absolute;top:calc(14px + env(safe-area-inset-top,0px));right:14px;width:48px;height:48px;border-radius:50%;border:0;background:#eee;font-size:22px;cursor:pointer}
.impd>summary{cursor:pointer;font-weight:600}
.clsbar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;margin:0 0 10px;border-radius:12px;background:color-mix(in srgb,var(--accent,#0b6b64) 7%,var(--surface));border:1px solid var(--line)}
details.moved{margin-top:14px}details.moved>summary{cursor:pointer;font-weight:600;padding:6px 0;color:var(--muted)}details.moved table{opacity:.85}
table.rnum tr.chg td{background:color-mix(in srgb,#f2b21b 16%,transparent)}table.rnum input{width:64px;text-align:center}
.addf{display:flex;flex-direction:column;gap:12px}.addf .chips{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 6px}
.addf .afrow{gap:10px;flex-wrap:nowrap}.addf input#afId,.addf input#afNo{font-size:18px}
.afdup{padding:10px 12px;border-radius:12px;background:#fff6dc;color:#5c4400;border:1px solid #f2d27a;line-height:1.6}.afdup .btn{margin-left:4px}
.afex{display:flex;gap:8px;align-items:flex-start;font-size:13.5px;line-height:1.5;padding:8px 10px;border-radius:10px;background:var(--surface2,rgba(0,0,0,.03))}.afex input{margin-top:2px;width:20px!important;height:20px;min-width:0;flex:0 0 auto;padding:0}
.afrecent{font-size:13.5px;color:var(--muted);display:flex;flex-direction:column;gap:2px}.afrecent:empty{display:none}.afrecent b{color:var(--ink)}
.pgbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:16px;border:1px solid var(--line);background:var(--surface);margin:4px 0 14px}.pgbar .ico{font-size:24px}.pgbar .grow{flex:1;min-width:160px;word-break:break-all}
.pgshare{display:flex;flex-direction:column;gap:10px;padding:12px;border-radius:14px;background:color-mix(in srgb,var(--accent,#0b6b64) 8%,var(--surface));border:1px solid var(--line)}
.pgprev{font-family:Kanit,'IBM Plex Sans Thai',sans-serif;font-weight:700;font-size:22px;line-height:1.15;color:var(--ink,#0f3b2a)}.pgprev span{color:#e0a200}
.pglink{font-weight:700;word-break:break-all;font-size:15px}
.pgedit summary{cursor:pointer;font-weight:600;padding:6px 0}.pgedit[open]{display:flex;flex-direction:column;gap:12px}
.pglist{display:flex;flex-direction:column;gap:8px}
.pgrow{display:grid;grid-template-columns:52px 1fr auto;gap:6px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.pgrow input,.pgrow select{min-width:0;width:100%}.pgrow .em{text-align:center;font-size:20px;padding:6px 2px}
.pgrow .f{display:grid;grid-template-columns:1fr 1fr;gap:6px}.pgrow .f .u{grid-column:1/-1}
.pgrow .b{display:flex;flex-direction:column;gap:4px}.pgrow .b button{padding:4px 8px;min-width:34px}
@media (max-width:520px){.pgrow .f{grid-template-columns:1fr}}
.pgqr{display:flex;flex-direction:column;align-items:center;gap:8px}.pgqr canvas,.pgqr img{width:240px;height:240px;background:#fff;padding:10px;border-radius:12px}
.gbtn{display:inline-flex;align-items:center;gap:10px;background:#fff;color:#1f1f1f;border:1px solid #dadce0;font-weight:600;padding:10px 18px;width:100%;justify-content:center}
.tlist{display:flex;flex-direction:column;gap:8px}.trow{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.trow.req{border-color:var(--warn);background:var(--warn-soft)}.trow.rej{opacity:.6}
.pill{font-size:.72rem;background:var(--accent-soft);color:var(--accent);padding:1px 8px;border-radius:99px}.pill.off{background:var(--bad-soft);color:var(--bad)}.pill.wait{background:var(--warn-soft);color:var(--warn)}
.v4tag{font-size:.7rem;background:#ffb36b;color:#0f2648;border-radius:99px;padding:1px 7px;margin-left:6px;vertical-align:middle}
</style>''', 1)
# 7) ชื่อใหม่: BJ1 Smart Score (ไม่ซ้ำระบบของครูท่านอื่น) · ขึ้นเว็บที่ aofnattakit.github.io/smartscore/
LOGO = '<span class="logo"><img src="icons/icon.svg" alt="" width="40" height="40" style="width:40px;height:40px;border-radius:11px;display:block"></span>'
s = re.sub(r'<span class="logo"><svg viewBox="0 0 40 40">.*?</svg></span>', LOGO, s, count=1, flags=re.S)
rep('<b class="wordmark">Score<em>Snap</em></b>', '<b class="wordmark">BJ1 Smart <em>Score</em></b>')
rep('<span class="eyebrow"><i></i>ScoreSnap · ระบบตรวจงานนักเรียน</span>', '<span class="eyebrow"><i></i>BJ1 Smart Score · ระบบสแกนส่งงานและติดตามภาระงานนักเรียน</span>')
rep('<span class="l1">สแกนปุ๊บ</span><span class="hl">คะแนนปั๊บ', '<span class="l1">Scan. Score.</span><span class="hl">Succeed.')
rep('<p>เลือกชิ้นงาน สแกนปุ๊บ คะแนนปั๊บ</p>', '<p>เลือกชิ้นงาน แล้วสแกนได้เลย</p>')
rep('<b>Score<span style="color:#ffb36b">Snap</span></b><small>สแกนปุ๊บ คะแนนปั๊บ<br>', '<b>BJ1 Smart <span style="color:#ffb36b">Score</span></b><small>Scan. Score. Succeed. · BJ1 Smart Classroom<br>')
s = re.sub(r'<title>[^<]*</title>', '<title>BJ1 Smart Score · Scan. Score. Succeed.</title>', s, count=1)
rep('content="ScoreSnap"', 'content="Smart Score"')
s = s.replace('ScoreSnap เดิม', 'ระบบเดิม').replace('ScoreSnap', 'Smart Score')
s = s.replace('src="../lib/', 'src="lib/').replace('href="../icons/icon-192.png"', 'href="icons/icon-192.png"').replace('href="../icons/icon-180.png"', 'href="icons/icon-180.png"')
assert '../lib/' not in s and '../icons/' not in s
OUT = os.path.join(os.path.dirname(ROOT), 'aofnattakit.github.io', 'smartscore')
os.makedirs(OUT, exist_ok=True)
import shutil
for f in ['manifest.json', 'sw.js']: shutil.copy(os.path.join(ROOT, 'v4src', f), os.path.join(OUT, f))
for f in os.listdir(os.path.join(ROOT, 'lib')): shutil.copy(os.path.join(ROOT, 'lib', f), os.path.join(OUT, 'lib', f))
open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(s)
print('built smartscore/index.html', len(s))
