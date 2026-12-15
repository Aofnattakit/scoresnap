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

# 6) หน้าตาเพิ่มเติม
s = s.replace('</style>', '''.gbtn{display:inline-flex;align-items:center;gap:10px;background:#fff;color:#1f1f1f;border:1px solid #dadce0;font-weight:600;padding:10px 18px;width:100%;justify-content:center}
.tlist{display:flex;flex-direction:column;gap:8px}.trow{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.trow.req{border-color:var(--warn);background:var(--warn-soft)}.trow.rej{opacity:.6}
.pill{font-size:.72rem;background:var(--accent-soft);color:var(--accent);padding:1px 8px;border-radius:99px}.pill.off{background:var(--bad-soft);color:var(--bad)}.pill.wait{background:var(--warn-soft);color:var(--warn)}
.v4tag{font-size:.7rem;background:#ffb36b;color:#0f2648;border-radius:99px;padding:1px 7px;margin-left:6px;vertical-align:middle}
</style>''', 1)
os.makedirs(os.path.join(ROOT, 'v4'), exist_ok=True)
import shutil
for f in ['manifest.json', 'sw.js']: shutil.copy(os.path.join(ROOT, 'v4src', f), os.path.join(ROOT, 'v4', f))
open(os.path.join(ROOT, 'v4', 'index.html'), 'w', encoding='utf-8').write(s)
print('built v4/index.html', len(s))
