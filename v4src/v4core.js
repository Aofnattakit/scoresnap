/* =====================================================================
   ScoreSnap รุ่น 4 — ฐานข้อมูลกลาง Supabase (ใช้ร่วมกันได้หลายครู)
   ไฟล์นี้ถูกแทรกเข้า index.html ตอน build (v4src/build.py) แทนส่วนที่คุยกับ Google Apps Script
   ===================================================================== */
const SB_URL='https://owwrfnqrvjxpaidphwcp.supabase.co';
const SB_KEY='__SB_KEY__';
const OLD_API='__OLD_API__';            // ScoreSnap รุ่น 3 (Google Sheet) ใช้ตอนย้ายข้อมูล
let SBC=null,ME=null,SID={},SCODE={},ASUBJ={};
function sbc(){
  if(SBC)return SBC;
  const t=window.__SB_TEST;
  SBC=window.supabase.createClient(t?t.url:SB_URL,t?t.key:SB_KEY,t?
    {global:{headers:{Authorization:'Bearer '+t.jwt}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}:
    {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storageKey:'ssv4_auth'}});
  return SBC;
}
async function sbUser(){
  if(window.__SB_TEST)return window.__SB_TEST.user||null;
  const {data}=await sbc().auth.getSession();return data&&data.session?data.session.user:null;
}
function ck(r){if(r&&r.error){const m=r.error.message||String(r.error);throw new Error(/JWT|jwt|not authenticated|permission denied/i.test(m)?'AUTH':m);}return r?r.data:null;}
function toTs(at){if(!at)return null;const s=String(at);return /T/.test(s)?s:s.replace(' ','T')+(s.length<=16?':00':'')+'+07:00';}
function uid(){try{return crypto.randomUUID();}catch(e){return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);});}}
const isUuid=s=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(s||''));
function isAdmin(){return !!(ME&&ME.is_admin);}
function profOf(me){return {name:(me&&me.name)||'ครู',school:(me&&me.school)||'โรงเรียนบรรหารแจ่มใสวิทยา ๑',requirePin:true,v4:true,email:me&&me.email,admin:!!(me&&me.is_admin)};}

/* ---------- แปลงข้อมูลจากฐานข้อมูลกลาง → รูปแบบเดิมของหน้าเว็บ ---------- */
function buildDB(raw){
  ME=raw.me||ME;SID={};SCODE={};ASUBJ={};
  const students=(raw.students||[]).map(s=>{SID[s.code]=s.id;SCODE[s.id]=s.code;return {id:s.code,name:s.name,cls:s.cls,no:s.no==null?'':String(s.no),pin:s.pin};});
  const moved=(raw.moved||[]).map(s=>{SID[s.code]=s.id;SCODE[s.id]=s.code;return {id:s.code,name:s.name,cls:s.cls,no:s.no==null?'':String(s.no),moved:s.moved||''};});
  const edits=(raw.edits||[]).map(e=>({id:e.id,kind:e.kind,code:e.code||'',payload:e.payload||{}}));
  const subjects=(raw.subjects||[]).map(s=>({id:s.id,code:s.code,name:s.name,term:s.term,classes:(s.classes||[]).slice(),settings:s.settings&&Object.keys(s.settings).length?s.settings:null}));
  const assignments=(raw.assignments||[]).map(a=>{ASUBJ[a.id]=a.subject_id;return {id:a.id,title:a.title,type:a.type,max:a.max,scope:a.scope||'all',due:a.due||'',dueTime:a.due_time||'',latePolicy:a.late_policy||'',subj:a.subject_id};});
  const scores={};
  (raw.scores||[]).forEach(r=>{const c=SCODE[r.s];if(!c)return;(scores[c]=scores[c]||{})[r.a]={score:r.score==null?null:Number(r.score),st:r.st||'ok',at:r.at||'',note:r.note||''};});
  const att={},ses={};
  (raw.att||[]).forEach(r=>{const c=SCODE[r.s];const k=[r.date,r.cls,r.period].join('|');
    ses[k+'#'+r.subj]=ses[k+'#'+r.subj]||{key:k,date:r.date,cls:r.cls,period:r.period,subj:r.subj};if(c)(att[c]=att[c]||{})[k]=r.st;});
  const log=(raw.log||[]).map(l=>({time:l.time,act:l.act,sid:SCODE[l.student_id]||'',aid:l.assignment_id||'',from:l.from_v||'',to:l.to_v||'',note:l.note||''})).reverse();
  return {subjects,students,assignments,scores,att,sessions:Object.values(ses).sort((a,b)=>(a.date+a.period).localeCompare(b.date+b.period)),log,moved,edits};
}
function stuView(v){   // มุมนักเรียน: ทุกวิชาจากครูทุกคน
  const s=v.student;const subjects=[],assignments=[],att={},ses={};const scores={};scores[s.code]={};att[s.code]={};
  (v.subjects||[]).forEach(x=>{
    subjects.push({id:x.id,code:x.code,name:x.name+(x.teacher?' · '+x.teacher:''),term:x.term,classes:[s.cls],settings:x.settings&&Object.keys(x.settings).length?x.settings:null});
    (x.assignments||[]).forEach(a=>assignments.push({id:a.id,title:a.title,type:a.type,max:a.max,scope:a.scope||'all',due:a.due||'',dueTime:a.dueTime||'',latePolicy:a.latePolicy||'',subj:x.id}));
    Object.entries(x.scores||{}).forEach(([aid,r])=>{scores[s.code][aid]={score:r.score==null?null:Number(r.score),st:r.st||'ok',at:r.at?String(r.at).replace('T',' ').slice(0,16):'',note:r.note||''};});
    (x.att||[]).forEach(r=>{const k=[r.date,s.cls,r.period].join('|');att[s.code][k]=r.st;ses[k+'#'+x.id]={key:k,date:r.date,cls:s.cls,period:r.period,subj:x.id};});
  });
  return {students:[{id:s.code,name:s.name,cls:s.cls,grade:gradeOf(s.cls),no:s.no==null?'':String(s.no)}],subjects,assignments,scores,att,sessions:Object.values(ses)};
}

/* ---------- ตัวแทน run() เดิม: เรียกชื่อฟังก์ชันเดิม แต่ทำงานกับ Supabase ---------- */
async function loadMine(){const raw=ck(await sbc().rpc('cr_my_data'));return {profile:profOf(raw.me),data:buildDB(raw)};}
async function run(fn,...args){
  const tries=/^(apiStudent|apiGetAll|apiProfile|apiPublic)$/.test(fn)?4:1;let last;
  for(let i=0;i<tries;i++){
    try{return await runOnce(fn,args);}
    catch(e){last=e;const m=errMsg(e);if(!(isNet(m)||isBusy(m))||i===tries-1||navigator.onLine===false)break;
      await sleep(Math.min(6000,600*2**i)*(0.6+Math.random()*0.8));}
  }
  throw last;
}
function isNet(m){return /network|http 0|connection|failed to fetch|load failed|timeout|fetch/i.test(m);}
async function runOnce(fn,a){
  try{return await runOnce0(fn,a);}
  catch(e){ // บัตรผ่านหมดอายุ (ทุก ~1 ชม.) → ต่ออายุเงียบ ๆ แล้วลองใหม่ ไม่เด้งออก
    if(errMsg(e)!=='AUTH'||window.__SB_TEST)throw e;
    let ok=false;try{const r=await sbc().auth.refreshSession();ok=!!(r&&r.data&&r.data.session);}catch(e2){}
    if(!ok)throw e;return await runOnce0(fn,a);}
}
async function runOnce0(fn,a){
  const db=sbc();
  switch(fn){
    case 'apiProfile':return profOf(ME);
    case 'apiPublic':return {profile:profOf(ME),subjects:[]};
    case 'apiGetAll':return loadMine();
    case 'apiStudent':{const v=ck(await db.rpc('cr_student_view',{p_code:String(a[0]||'').trim(),p_pin:String(a[1]||'').trim()}));
      if(!v)throw new Error('ไม่พบเลขประจำตัวนี้');if(v.error)throw new Error(v.error);
      return {profile:{name:'ScoreSnap',school:'โรงเรียนบรรหารแจ่มใสวิทยา ๑',requirePin:true},data:stuView(v)};}
    case 'apiAccount':{const p=a[1]||{};const u=await sbUser();
      if(p.name!=null||p.school!=null){const upd={};if(p.name!=null)upd.name=String(p.name).trim();if(p.school!=null)upd.school=String(p.school).trim()||'โรงเรียนบรรหารแจ่มใสวิทยา ๑';
        const r=ck(await db.from('cr_teachers').update(upd).eq('id',u.id).select().single());ME=r;}
      return {profile:profOf(ME),backupAt:'',weekly:false,students:null};}
    case 'apiOp':return apiOpV4(a[1],a[2]||{});
    default:throw new Error('ระบบรุ่น 4 ไม่มีคำสั่ง '+fn);
  }
}
async function ensureStudents(codes){   // เลขประจำตัว → id ในฐานข้อมูลกลาง
  const need=[...new Set(codes.filter(c=>c&&!SID[c]))];
  for(let i=0;i<need.length;i+=200){
    const rows=ck(await sbc().from('cr_students').select('id,code').in('code',need.slice(i,i+200)));
    rows.forEach(r=>{SID[r.code]=r.id;SCODE[r.id]=r.code;});
  }
}
function stLabel(it){return it.score==null&&it.status==null?'ยังไม่ส่ง':((({ok:'ส่งแล้ว',late:'ส่งช้า',missing:'ขาดส่ง',excused:'ยกเว้น'})[it.status]||'ส่งแล้ว')+(it.score!=null?' '+it.score:''));}
async function apiOpV4(name,p){
  const db=sbc();
  switch(name){
    case 'upsertStudents':{
      const rows=(p.rows||[]).map(s=>({code:String(s.id||'').trim(),name:String(s.name||'').trim(),cls:String(s.cls||'').trim(),no:s.no===''||s.no==null?null:parseInt(s.no,10)||null,pin:s.pin}))
        .filter(r=>/^[0-9A-Za-z]{2,12}$/.test(r.code));
      await ensureStudents(rows.map(r=>r.code));
      const fresh=rows.filter(r=>!SID[r.code]).map(r=>{const o={code:r.code,name:r.name,cls:r.cls,no:r.no};if(/^\d{4}$/.test(String(r.pin||'')))o.pin=String(r.pin);return o;});
      for(let i=0;i<fresh.length;i+=500){
        const ins=ck(await db.from('cr_students').upsert(fresh.slice(i,i+500),{onConflict:'code',ignoreDuplicates:true}).select('id,code'));
        (ins||[]).forEach(r=>{SID[r.code]=r.id;SCODE[r.id]=r.code;});
      }
      let skipped=0;
      if(isAdmin()){for(const r of rows.filter(r=>!fresh.some(f=>f.code===r.code))){ck(await db.from('cr_students').update({name:r.name,cls:r.cls,no:r.no}).eq('code',r.code));}}
      else skipped=rows.length-fresh.length;
      const d=await loadMine();if(skipped)setTimeout(()=>toast(`นักเรียน ${skipped} คนมีในระบบอยู่แล้ว · แก้ชื่อ/ห้องได้เฉพาะแอดมิน`),300);
      return {students:d.data.students};
    }
    case 'deleteStudent':{
      await ensureStudents([p.id]);const id=SID[p.id];if(!id)return {};
      if(isAdmin()){ck(await db.from('cr_students').delete().eq('id',id));return {};}
      const aids=Object.keys(ASUBJ);for(let i=0;i<aids.length;i+=200)ck(await db.from('cr_scores').delete().eq('student_id',id).in('assignment_id',aids.slice(i,i+200)));
      return {};
    }
    case 'clearStudents':return {};
    case 'addAssign':case 'updateAssign':{const x=p.a;ASUBJ[x.id]=x.subj;
      ck(await db.from('cr_assignments').upsert({id:x.id,subject_id:x.subj,title:x.title||'',type:normType(x.type),max:Math.round(Number(x.max)||10),
        scope:x.scope||'all',due:x.due||null,due_time:x.dueTime||'',late_policy:x.latePolicy||''}));return {};}
    case 'deleteAssign':ck(await db.from('cr_assignments').delete().eq('id',p.id));return {};
    case 'setScore':return saveScores([p]);
    case 'bulkSetScores':return saveScores(p.items||[]);
    case 'saveAttendance':{await ensureStudents(Object.keys(p.marks||{}));
      ck(await db.from('cr_attendance').delete().eq('subject_id',p.subj).eq('date',p.date).eq('period',String(p.period||'')).eq('cls',p.cls));
      const rows=Object.entries(p.marks||{}).filter(([c])=>SID[c]).map(([c,st])=>({subject_id:p.subj,date:p.date,period:String(p.period||''),cls:p.cls,student_id:SID[c],st}));
      if(rows.length)ck(await db.from('cr_attendance').insert(rows));return {};}
    case 'deleteAttendance':{let q=db.from('cr_attendance').delete().eq('date',p.date).eq('period',String(p.period||'')).eq('cls',p.cls);
      q=p.subj?q.eq('subject_id',p.subj):q.in('subject_id',DB.subjects.map(s=>s.id));ck(await q);return {};}
    case 'saveSettings':ck(await db.from('cr_subjects').update({settings:p.settings||{}}).eq('id',p.subj||subjOf(DB).id));return {};
    case 'saveSubject':{const s=p.s||{};let cls=(Array.isArray(s.classes)?s.classes:String(s.classes||'').split(',')).map(c=>String(c).trim()).filter(c=>c&&c!=='ทุกห้อง');
      if(!cls.length)cls=[...new Set(DB.allS.map(x=>x.cls).filter(Boolean))];
      const id=isUuid(s.id)?s.id:uid();if(id!==s.id){const o=DB.subjects.find(x=>x.id===s.id);if(o){o.id=id;DB.allA.forEach(a=>{if(a.subj===s.id)a.subj=id;});setCurSid(id);save();}}
      ck(await db.from('cr_subjects').upsert({id,code:s.code||'',name:s.name||'รายวิชา',term:s.term||'',classes:cls,settings:s.settings||{}}));return {};}
    case 'deleteSubject':ck(await db.from('cr_subjects').delete().eq('id',p.id));return {};
    case 'wipeAll':{const ids=(await loadMine()).data.subjects.map(s=>s.id);if(ids.length)ck(await db.from('cr_subjects').delete().in('id',ids));return {};}
    case 'newTerm':{
      const d=await loadMine();
      for(const s of d.data.subjects){
        ck(await db.from('cr_subjects').update({archived:true}).eq('id',s.id));
        ck(await db.from('cr_subjects').insert({code:s.code,name:s.name,term:p.term||s.term,classes:s.classes,settings:s.settings||{}}));
      }
      return {url:''};
    }
    case 'backupNow':downloadBackup();return {url:''};
    default:throw new Error('ไม่รู้จักคำสั่ง '+name);
  }
}
async function saveScores(items){
  const db=sbc();await ensureStudents(items.map(i=>i.sid));
  const up=[],del={},log=[];
  items.forEach(it=>{const s=SID[it.sid];if(!s||!it.aid)return;
    if(it.score==null&&it.status==null)(del[it.aid]=del[it.aid]||[]).push(s);
    else up.push({assignment_id:it.aid,student_id:s,score:it.score==null?null:Number(it.score),status:it.status||'ok',submitted_at:toTs(it.at),note:it.note||''});
    if(ASUBJ[it.aid])log.push({subject_id:ASUBJ[it.aid],act:'บันทึกคะแนน',student_id:s,assignment_id:it.aid,to_v:stLabel(it),note:it.note||''});});
  for(let i=0;i<up.length;i+=500)ck(await db.from('cr_scores').upsert(up.slice(i,i+500),{onConflict:'assignment_id,student_id'}));
  for(const [aid,ids] of Object.entries(del))ck(await db.from('cr_scores').delete().eq('assignment_id',aid).in('student_id',ids));
  if(log.length)await db.from('cr_log').insert(log.slice(0,500));   // ประวัติ: บันทึกไม่ได้ก็ไม่เป็นไร
  return {};
}

/* ---------- เข้าสู่ระบบครูด้วย Google ---------- */
function setRole(r){
  LOGIN_ROLE=r;
  document.querySelectorAll('.roles button').forEach(b=>b.classList.toggle('on',b.dataset.role===r));
  const ok=document.getElementById('mOk');if(ok)ok.hidden=(r==='teacher');
  document.getElementById('roleBody').innerHTML=r==='teacher'?
    `<div class="loginbox"><p>ครูเข้าระบบด้วยบัญชี Google ของตัวเอง (ต้องได้รับเชิญจากแอดมินก่อน)</p>
     <button type="button" class="btn gbtn" onclick="googleLogin()"><svg viewBox="0 0 48 48" width="20" height="20"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> เข้าสู่ระบบด้วย Google</button>
     <div class="err" id="mPwErr"></div></div>`:
    `<div class="loginbox"><p>กรอกเลขประจำตัวและ PIN 4 หลัก (ขอ PIN ได้จากครูประจำวิชา)</p>
     <input id="sId" class="idbox" placeholder="เลขประจำตัว" inputmode="numeric" autocomplete="username">
     <input id="sPin" class="idbox" type="password" maxlength="4" placeholder="PIN" inputmode="numeric" autocomplete="current-password">
     <div class="err" id="sErr"></div></div>`;
  const f=document.querySelector('#roleBody input');if(f)f.focus();
}
async function doLogin(){googleLogin();}
// กลับจาก Google ผ่านลิงก์เดิมที่ลงทะเบียนไว้ใน Supabase แล้ว แล้วหน้านั้นส่งต่อมาที่ /smartscore/ (โดเมนเดียวกัน จึงเข้าระบบต่อได้)
const AUTH_RETURN=()=>location.origin==='https://aofnattakit.github.io'?'https://aofnattakit.github.io/scoresnap/v4/':location.origin+location.pathname;
async function googleLogin(){
  const err=document.getElementById('mPwErr');
  try{const {error}=await sbc().auth.signInWithOAuth({provider:'google',options:{redirectTo:AUTH_RETURN(),queryParams:{prompt:'select_account'}}});
    if(error)throw error;}
  catch(e){if(err)err.textContent='เข้าสู่ระบบไม่สำเร็จ: '+errMsg(e);}
}
async function teacherStart(){   // หลังกลับมาจาก Google
  const st=ck(await sbc().rpc('cr_my_status'));
  if(st&&st.teacher){ME=st.teacher;TOKEN='sb';lsSet(LS_T,TOKEN);
    if(isAdmin())setTimeout(checkRequests,1500);return true;}
  ME=null;setTimeout(()=>accessModal(st||{}),300);return false;
}
function accessModal(st){
  const em=esc(st.email||'');
  const sw=`<p class="small"><a href="#" onclick="switchAccount();return false">ใช้บัญชี Google อื่น</a></p>`;
  if(st.request==='pending')return openModal({title:'⏳ รออนุมัติ',ok:'เช็กอีกครั้ง',cancel:'ปิด',
    body:`<p>ส่งคำขอของ <b>${em}</b> แล้ว รอหัวหน้ากลุ่มสาระกดอนุมัติ</p><p class="small muted">ได้รับอนุมัติแล้ว กด "เช็กอีกครั้ง" หรือเปิดหน้านี้ใหม่ได้เลย</p>${sw}`,
    onOk:()=>{recheck();}});
  if(st.request==='rejected')return openModal({title:'คำขอไม่ได้รับอนุมัติ',ok:'ขออีกครั้ง',cancel:'ปิด',
    body:`<p>คำขอของ <b>${em}</b> ยังไม่ได้รับอนุมัติ</p><p class="small muted">ติดต่อหัวหน้ากลุ่มสาระ หรือกดขออีกครั้ง</p>${sw}`,onOk:()=>{askAccess();}});
  openModal({title:'👋 ขอเข้าใช้ ScoreSnap',ok:'ขอเข้าใช้',cancel:'ปิด',
    body:`<p>บัญชี <b>${em}</b> ยังไม่มีสิทธิ์ครูในระบบ</p><p>กด <b>ขอเข้าใช้</b> แล้วรอหัวหน้ากลุ่มสาระกดอนุมัติ (ไม่ต้องกรอกอะไรเพิ่ม)</p>${sw}`,onOk:()=>{askAccess();}});
}
async function askAccess(){try{ck(await sbc().rpc('cr_request_access'));accessModal({request:'pending',email:(await sbUser()||{}).email});}
  catch(e){toast('ส่งคำขอไม่สำเร็จ: '+errMsg(e));}}
async function recheck(){try{if(await teacherStart()){toast('ได้รับอนุมัติแล้ว ยินดีต้อนรับครับ 🎉');setTimeout(()=>location.reload(),900);}}catch(e){toast(errMsg(e));}}
async function switchAccount(){closeModal();try{await sbc().auth.signOut();}catch(e){}googleLogin();}
async function checkRequests(){try{const R=ck(await sbc().from('cr_requests').select('user_id').eq('status','pending'));
  let E=[];try{E=ck(await sbc().rpc('cr_edit_list'))||[];}catch(e){}
  const t=[R&&R.length?`ครูขอเข้าใช้ ${R.length} คน`:'',E.length?`คำขอแก้รายชื่อ ${E.length} รายการ`:''].filter(Boolean).join(' · ');
  if(t)toast(`มี${t} · ไปที่ ตั้งค่า › ครูในหมวด เพื่ออนุมัติ`);}catch(e){}}
// ออกจากระบบจริง (ลบการจำบัญชี) เฉพาะเมื่อครูกดปุ่มเอง; กรณีอัตโนมัติแค่กลับหน้าแรก ไม่ลบ
function logout(msg){PG=null;{const b=document.getElementById('pgBar');if(b)b.hidden=true;}if(!msg){try{sbc().auth.signOut();}catch(e){}}ME=null;logoutV3(msg);}

/* ---------- ตั้งค่า (รุ่น 4) ---------- */
function renderAccount(){
  const n=document.getElementById('acName');if(!n)return;
  if(document.activeElement!==n)n.value=PROFILE.name||'';
  const sc=document.getElementById('acSchool');if(document.activeElement!==sc)sc.value=PROFILE.school||'';
  const em=document.getElementById('acEmail');if(em)em.textContent=(ME&&ME.email)||'';
  const ap=document.getElementById('adminPanel');if(ap){ap.hidden=!isAdmin();if(isAdmin())renderTeachers();}
  if(!PG)pgLoad();
}
async function saveAccount(){
  const name=document.getElementById('acName').value.trim(),school=document.getElementById('acSchool').value.trim();
  const msg=document.getElementById('acMsg');msg.textContent='กำลังบันทึก…';
  try{const r=await run('apiAccount',TOKEN,{name,school});setProfile(r.profile);msg.textContent='';toast('บันทึกข้อมูลครูแล้ว');}
  catch(e){msg.textContent='';toast('บันทึกไม่สำเร็จ: '+errMsg(e));}
}
async function renderTeachers(){
  const box=document.getElementById('tList');if(!box)return;
  try{const db=sbc();const T=ck(await db.from('cr_teachers').select('*').order('created_at'));const I=ck(await db.from('cr_invites').select('*').order('created_at'));
    const R=ck(await db.from('cr_requests').select('*').order('created_at'));
    let E=[];try{E=ck(await db.rpc('cr_edit_list'))||[];}catch(e){}
    box.innerHTML=(E.length?`<div class="small muted" style="margin:4px 0">📝 คำขอแก้รายชื่อนักเรียน ${E.length} รายการ</div>`+E.map(e=>`<div class="trow req"><div><b>${esc(editReqText(e))}</b><div class="small muted">โดย ${esc(e.teacher||'')} · ${esc(e.at||'')}</div></div>
      <div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" onclick="editDecide(${e.id},true)">อนุมัติ</button><button class="btn quiet sm" onclick="editDecide(${e.id},false)">ปฏิเสธ</button></div></div>`).join(''):'')+R.map(r=>`<div class="trow req${r.status==='rejected'?' rej':''}"><div><b>${esc(r.name||r.email)}</b> <span class="pill ${r.status==='pending'?'wait':'off'}">${r.status==='pending'?'ขอเข้าใช้':'ปฏิเสธแล้ว'}</span><br><span class="small muted">${esc(r.email)} · ${esc(String(r.created_at).slice(0,16).replace('T',' '))}</span></div>
      <div class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm" onclick="approveReq('${r.user_id}')">อนุมัติ</button>${r.status==='pending'?`<button class="btn quiet sm" onclick="rejectReq('${r.user_id}')">ปฏิเสธ</button>`:''}</div></div>`).join('')+T.map(t=>`<div class="trow"><div><b>${esc(t.name||t.email)}</b>${t.is_admin?' <span class="pill">แอดมิน</span>':''}${t.active?'':' <span class="pill off">ปิดใช้</span>'}<br><span class="small muted">${esc(t.email)}</span></div>
      ${t.id===ME.id?'':`<button class="btn quiet sm" onclick="toggleTeacher('${t.id}',${!t.active})">${t.active?'ปิดใช้':'เปิดใช้'}</button>`}</div>`).join('')+
      I.map(i=>`<div class="trow"><div><b>${esc(i.email)}</b> <span class="pill wait">รอเข้าระบบครั้งแรก</span></div><button class="btn quiet sm" onclick="uninvite('${esc(i.email)}')">ยกเลิก</button></div>`).join('');}
  catch(e){box.textContent='โหลดรายชื่อครูไม่ได้: '+errMsg(e);}
}
/* ---------- รายชื่อนักเรียน: เพิ่มแบบง่าย · ย้ายออก · เรียงเลขที่ · คำขอแก้ไข ---------- */
const PREFIXES=['เด็กชาย','เด็กหญิง','นาย','นางสาว'];
function normCls(t){t=String(t||'').replace(/\s+/g,'').replace(/[\\\-]/g,'/');
  if(/^\d+\/\d+$/.test(t))t='ม.'+t;t=t.replace(/^(ม|ป)\.?(?=\d)/,'$1.');return t;}
function normName(n){n=String(n||'').replace(/\s+/g,' ').trim();for(const p of PREFIXES.concat(['ด.ช.','ด.ญ.','น.ส.'])){if(n.startsWith(p+' '))n=p+n.slice(p.length+1);}
  return n.replace(/^ด\.ช\./,'เด็กชาย').replace(/^ด\.ญ\./,'เด็กหญิง').replace(/^น\.ส\./,'นางสาว');}
const clsStudents=c=>DB.allS.filter(s=>s.cls===c).sort((a,b)=>(Number(a.no)||999)-(Number(b.no)||999)||thCompare(a.id,b.id));
function stuNextNo(c){return clsStudents(c).reduce((m,s)=>Math.max(m,Number(s.no)||0),0)+1;}
function noGaps(c){const ns=clsStudents(c).map(s=>Number(s.no)||0).filter(Boolean).sort((a,b)=>a-b);const miss=[];
  for(let i=1;i<=(ns[ns.length-1]||0);i++)if(!ns.includes(i))miss.push(i);const dup=ns.filter((n,i)=>ns.indexOf(n)!==i);return {miss,dup,blank:clsStudents(c).filter(s=>!Number(s.no)).length};}
const pendingOf=code=>(DB.edits||[]).filter(e=>e.code===code);
const ADMIN_NAME=()=>'แอดมิน';
async function reqEdit(kind,code,payload,label){
  try{const r=ck(await sbc().rpc('cr_request_edit',{p_kind:kind,p_code:code||null,p_payload:payload||{}}));if(r&&r.error){toast(r.error);return false;}
    (DB.edits=DB.edits||[]).push({id:r.id,kind,code:code||'',payload:payload||{}});save();renderStudents();
    toast('ส่งคำขอแล้ว: '+label+' · รอแอดมินอนุมัติ');return true;}
  catch(e){toast('ส่งคำขอไม่สำเร็จ: '+errMsg(e));return false;}
}
// ยกเว้นงานที่เลยกำหนดแล้ว (เฉพาะวิชาของฉัน) ให้นักเรียนที่เพิ่งย้ายเข้า
function pastDueFor(cls){const g=gradeOf(cls);
  return (DB.allA||[]).filter(a=>{const sj=(DB.subjects||[]).find(x=>x.id===a.subj);if(!sj)return false;
    const cl=sj.classes||[];if(cl.length&&!cl.includes(cls)&&!cl.includes(g))return false;
    return (a.scope==='all'||a.scope===cls||a.scope===g)&&isPastDue(a);});}
function excuseOld(sid,cls){const L=pastDueFor(cls);if(!L.length)return 0;const now=nowStr();const items=[];
  DB.scores[sid]=DB.scores[sid]||{};L.forEach(a=>{if(DB.scores[sid][a.id])return;DB.scores[sid][a.id]={score:null,st:'excused',at:now,note:'นักเรียนย้ายเข้า'};
    items.push({sid,aid:a.id,score:null,status:'excused',at:now,note:'นักเรียนย้ายเข้า'});});
  if(items.length){save();op('bulkSetScores',{items});}return items.length;}

let ADD=null;
function addStudentPrompt(cls0){
  const cls=normCls(cls0||(stuFilter!=='__all'?stuFilter:'')||lsGet('ssv4s_add_cls')||allClasses()[0]||'');
  ADD={cls,recent:[]};
  openModal({title:'เพิ่มนักเรียน',ok:'บันทึก แล้วเพิ่มคนต่อไป',cancel:'เสร็จ',body:`<div class="addf">
    <div class="col"><label>ห้อง</label><div class="chips" id="afCls"></div><input id="afClsOther" placeholder="พิมพ์ห้อง เช่น ม.5/1" hidden oninput="afSetCls(this.value,true)"></div>
    <div class="row afrow"><div class="col" style="flex:0 1 96px"><label for="afNo">เลขที่</label><input id="afNo" class="mono" inputmode="numeric" maxlength="3"></div>
      <div class="col grow"><label for="afId">เลขประจำตัว</label><input id="afId" class="mono" inputmode="numeric" autocomplete="off" maxlength="12" oninput="afDup()"></div></div>
    <div id="afDupBox" class="afdup" hidden></div>
    <div class="col"><label for="afName">ชื่อ-สกุล</label><div class="chips" id="afPre">${PREFIXES.map(p=>`<button type="button" class="chip" data-p="${p}">${p}</button>`).join('')}</div>
      <input id="afName" autocomplete="off" placeholder="เช่น สมชาย ใจดี" oninput="afPreMark()"></div>
    <label class="afex" id="afExWrap" hidden><input type="checkbox" id="afEx" checked> <span id="afExTxt"></span></label>
    <div id="afRecent" class="afrecent"></div></div>`,
    onOk:()=>{afSave();return false;}});
  document.querySelectorAll('#afPre .chip').forEach(b=>b.onclick=()=>{const n=document.getElementById('afName');let v=n.value.trim();
    for(const p of PREFIXES)if(v.startsWith(p)){v=v.slice(p.length).trim();break;}n.value=b.dataset.p+v;afPreMark();n.focus();});
  ['afId','afName','afNo'].forEach(id=>document.getElementById(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();
    if(id==='afId')document.getElementById('afName').focus();else afSave();}}));
  afSetCls(cls);setTimeout(()=>document.getElementById(cls?'afId':'afClsOther').focus(),50);
}
function afSetCls(c,typing){
  c=normCls(c);ADD.cls=c;const L=allClasses();const box=document.getElementById('afCls');const other=document.getElementById('afClsOther');
  if(!typing){box.innerHTML=L.map(x=>`<button type="button" class="chip ${x===c?'active':''}" data-c="${esc(x)}">${esc(x)}</button>`).join('')+
      `<button type="button" class="chip ${c&&!L.includes(c)?'active':''}" data-o="1">＋ ห้องอื่น</button>`;
    box.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{other.hidden=true;afSetCls(b.dataset.c);document.getElementById('afId').focus();});
    box.querySelector('[data-o]').onclick=()=>{other.hidden=false;other.value='';ADD.cls='';box.querySelectorAll('.chip').forEach(x=>x.classList.toggle('active',!!x.dataset.o));other.focus();};
    if(c&&!L.includes(c)){other.hidden=false;other.value=c;}else if(!L.length){other.hidden=false;}}
  document.getElementById('afNo').value=c?stuNextNo(c):'';
  const n=c?pastDueFor(c).length:0;document.getElementById('afExWrap').hidden=!n;
  document.getElementById('afExTxt').textContent=`งานที่เลยกำหนดแล้ว ${n} ชิ้นในวิชาของฉัน → ให้ "ยกเว้น" (ไม่นับเป็นขาดส่ง) · ไม่ติ๊ก = ให้ส่งย้อนหลังได้`;
  afDup();
}
function afPreMark(){const v=document.getElementById('afName').value;document.querySelectorAll('#afPre .chip').forEach(b=>b.classList.toggle('active',v.startsWith(b.dataset.p)));}
function afDup(){
  const id=document.getElementById('afId').value.trim(),box=document.getElementById('afDupBox');if(!box)return null;
  const a=id&&DB.allS.find(s=>s.id===id),m=id&&(DB.moved||[]).find(s=>s.id===id);
  if(!a&&!m){box.hidden=true;return null;}
  box.hidden=false;
  if(a&&a.cls===ADD.cls)box.innerHTML=`⚠️ <b>${esc(a.name)}</b> อยู่ห้องนี้แล้ว (เลขที่ ${esc(a.no||'-')}) · ถ้าจะแก้ ให้กด "แก้ไข" ที่ชื่อในตาราง`;
  else if(a)box.innerHTML=`⚠️ เลขนี้คือ <b>${esc(a.name)}</b> อยู่ห้อง ${esc(a.cls||'-')} <button type="button" class="btn sm" onclick="afMoveHere('${esc(a.id)}')">ย้ายมาห้อง ${esc(ADD.cls)}</button>`;
  else box.innerHTML=`↩️ <b>${esc(m.name)}</b> เคยย้ายออกจาก ${esc(m.cls||'-')} <button type="button" class="btn sm" onclick="afMoveHere('${esc(m.id)}',true)">คืนสถานะเข้าห้อง ${esc(ADD.cls)}</button>`;
  return a||m;
}
async function afMoveHere(id,fromMoved){
  if(!ADD.cls){toast('เลือกห้องก่อน');return;}
  const no=document.getElementById('afNo').value.trim();const s=DB.allS.find(x=>x.id===id)||(DB.moved||[]).find(x=>x.id===id);if(!s)return;
  if(!isAdmin()){if(fromMoved)await reqEdit('restore',id,{},'คืนสถานะ '+s.name);await reqEdit('edit',id,{cls:ADD.cls,no},'ย้าย '+s.name+' เข้า '+ADD.cls);afAfter(s.name+' (รออนุมัติ)');return;}
  try{if(fromMoved){ck(await sbc().rpc('cr_set_moved',{p_code:id,p_moved:false}));DB.moved=DB.moved.filter(x=>x.id!==id);DB.allS.push(normStudent(s));}
    const t=DB.allS.find(x=>x.id===id);Object.assign(t,{cls:ADD.cls,grade:gradeOf(ADD.cls),no});save();op('upsertStudents',{rows:[t]});
    if(document.getElementById('afEx').checked&&!document.getElementById('afExWrap').hidden)excuseOld(id,ADD.cls);
    afAfter(t.name);toast(t.name+' → '+ADD.cls+' เลขที่ '+(no||'-'));}
  catch(e){toast('ไม่สำเร็จ: '+errMsg(e));}
}
function afSave(){
  if(!ADD)return;const cls=ADD.cls,id=document.getElementById('afId').value.trim(),name=normName(document.getElementById('afName').value),no=document.getElementById('afNo').value.trim();
  if(!cls){toast('เลือกห้องก่อน');return;}
  if(!/^[0-9A-Za-z]{2,12}$/.test(id)){toast('ใส่เลขประจำตัว (ตัวเลข 2–12 หลัก)');document.getElementById('afId').focus();return;}
  if(afDup()){toast('เลขประจำตัวนี้มีอยู่แล้ว ดูคำแนะนำในกรอบสีเหลือง');return;}
  if(!name||PREFIXES.includes(name)){toast('ใส่ชื่อ-สกุล');document.getElementById('afName').focus();return;}
  if(no&&!/^\d{1,3}$/.test(no)){toast('เลขที่ต้องเป็นตัวเลข');return;}
  if(no&&clsStudents(cls).some(s=>String(s.no)===no)){toast('เลขที่ '+no+' ในห้องนี้มีคนแล้ว ใช้ "เรียงเลขที่ใหม่" ในหน้านักเรียนได้');return;}
  ingest([{id,name,cls,no}],true);lsSet('ssv4s_add_cls',cls);
  let ex=0;if(document.getElementById('afEx').checked&&!document.getElementById('afExWrap').hidden)ex=excuseOld(id,cls);
  toast(`เพิ่ม ${name} · ${cls} เลขที่ ${no||'-'}${ex?` · ยกเว้นงานเก่า ${ex} ชิ้น`:''}`);
  afAfter(name+' · '+cls+' เลขที่ '+(no||'-'));
}
function afAfter(label){
  ADD.recent.unshift(label);document.getElementById('afId').value='';document.getElementById('afName').value='';afPreMark();
  document.getElementById('afNo').value=ADD.cls?stuNextNo(ADD.cls):'';afDup();
  document.getElementById('afRecent').innerHTML='<b>เพิ่มแล้ว</b>'+ADD.recent.slice(0,6).map(r=>`<div>✓ ${esc(r)}</div>`).join('');
  document.getElementById('afId').focus();
}

function editStudent(id){
  const s=findStudent(id)||DB.allS.find(x=>x.id===id);if(!s)return;
  studentForm(isAdmin()?'แก้ไขข้อมูลนักเรียน':'ขอแก้ไขข้อมูลนักเรียน',s,async v=>{
    v.cls=normCls(v.cls);v.name=normName(v.name);
    if(!isAdmin()){await reqEdit('edit',s.id,{name:v.name,cls:v.cls,no:v.no},'แก้ข้อมูล '+s.name);return;}
    Object.assign(s,{name:v.name,cls:v.cls,grade:gradeOf(v.cls),no:v.no});save();renderStudents();renderStuChips();op('upsertStudents',{rows:[s]});toast('แก้ไขแล้ว');});
  if(!isAdmin())setTimeout(()=>{const b=document.getElementById('mOk');if(b)b.textContent='ส่งคำขอให้แอดมิน';},0);
}
async function moveOut(id){
  const s=DB.allS.find(x=>x.id===id);if(!s)return;
  if(!await ask('ย้ายออก',`<b>${esc(s.name)}</b> (${esc(s.cls)} เลขที่ ${esc(s.no||'-')})<br>ชื่อจะหายจากรายชื่อห้อง หน้าตรวจงาน ตารางคะแนน เช็กชื่อ และรายงานตัดเกรด<br>คะแนนเดิม<b>ยังเก็บไว้</b> และกดคืนสถานะได้ทีหลัง${isAdmin()?'':'<br><br>ระบบจะส่งคำขอให้แอดมินอนุมัติ'}`,isAdmin()?'ย้ายออก':'ส่งคำขอ',true))return;
  if(!isAdmin()){await reqEdit('move_out',id,{},'ย้ายออก '+s.name);return;}
  try{ck(await sbc().rpc('cr_set_moved',{p_code:id,p_moved:true}));
    DB.allS=DB.allS.filter(x=>x.id!==id);(DB.moved=DB.moved||[]).push({id:s.id,name:s.name,cls:s.cls,no:s.no,moved:nowStr().slice(0,10)});save();renderStudents();renderStuChips();
    const g=noGaps(s.cls);toast(s.name+' ย้ายออกแล้ว'+(g.miss.length?' · กด "เรียงเลขที่ใหม่" เพื่อเลื่อนเลขที่':''));}
  catch(e){toast('ไม่สำเร็จ: '+errMsg(e));}
}
async function restoreStu(id){
  const s=(DB.moved||[]).find(x=>x.id===id);if(!s)return;
  if(!isAdmin()){await reqEdit('restore',id,{},'คืนสถานะ '+s.name);return;}
  try{ck(await sbc().rpc('cr_set_moved',{p_code:id,p_moved:false}));DB.moved=DB.moved.filter(x=>x.id!==id);DB.allS.push(normStudent(s));save();renderStudents();renderStuChips();toast('คืนสถานะ '+s.name+' แล้ว');}
  catch(e){toast('ไม่สำเร็จ: '+errMsg(e));}
}
async function delForever(id){
  const s=(DB.moved||[]).find(x=>x.id===id);if(!s||!isAdmin())return;
  if(!await ask('ลบถาวร',`ลบ <b>${esc(s.name)}</b> ออกจากระบบ พร้อมคะแนนทุกวิชาของทุกครู · <b>กู้คืนไม่ได้</b><br>ปกติแค่ "ย้ายออก" ก็พอ ไม่ต้องลบ`,'ลบถาวร',true))return;
  DB.moved=DB.moved.filter(x=>x.id!==id);delete DB.scores[id];save();renderStudents();op('deleteStudent',{id});toast('ลบถาวรแล้ว');
}
function renumberPrompt(cls){
  const L=clsStudents(cls);if(!L.length)return;
  const rows=L.map((s,i)=>({s,old:String(s.no||''),nw:String(i+1)}));const ch=rows.filter(r=>r.old!==r.nw);
  if(!ch.length){toast('เลขที่ห้อง '+cls+' เรียงต่อกันครบแล้ว');return;}
  openModal({title:'เรียงเลขที่ใหม่ · '+cls,ok:isAdmin()?`บันทึก (${ch.length} คน)`:'ส่งคำขอให้แอดมิน',body:`<p class="small muted" style="margin:0 0 8px">เรียงตามเลขที่เดิม แล้วเลื่อนช่องที่ว่างขึ้น · แก้เลขในช่องได้ถ้าโรงเรียนเรียงต่างจากนี้ · คะแนนไม่สลับคน (ผูกกับเลขประจำตัว)</p>
    <div class="tablewrap"><table class="rnum"><thead><tr><th>ชื่อ</th><th class="num">เดิม</th><th class="num">ใหม่</th></tr></thead><tbody>${rows.map((r,i)=>`<tr class="${r.old!==r.nw?'chg':''}"><td class="name">${esc(r.s.name)}</td><td class="num mono">${esc(r.old||'-')}</td>
    <td class="num"><input class="mono" data-rn="${i}" inputmode="numeric" maxlength="3" value="${r.nw}"></td></tr>`).join('')}</tbody></table></div>`,
    onOk:()=>{const map=[];const seen={};let bad='';
      document.querySelectorAll('[data-rn]').forEach(inp=>{const r=rows[+inp.dataset.rn];const v=inp.value.trim();if(v&&!/^\d{1,3}$/.test(v))bad='เลขที่ต้องเป็นตัวเลข';
        if(v&&seen[v])bad='เลขที่ '+v+' ซ้ำกัน';seen[v]=1;if(v!==r.old)map.push({code:r.s.id,no:v});});
      if(bad){toast(bad);return false;}if(!map.length){toast('ไม่มีอะไรเปลี่ยน');return;}
      if(!isAdmin()){reqEdit('renumber',null,{cls,map},'เรียงเลขที่ '+cls);return;}
      sbc().rpc('cr_renumber',{p_map:map}).then(r=>{ck(r);map.forEach(m=>{const s=DB.allS.find(x=>x.id===m.code);if(s)s.no=m.no;});save();renderStudents();toast('เรียงเลขที่ '+cls+' แล้ว '+map.length+' คน');})
        .catch(e=>toast('ไม่สำเร็จ: '+errMsg(e)));}});
}
const KIND_TXT={move_out:'ย้ายออก',restore:'คืนสถานะ',edit:'แก้ข้อมูล',renumber:'เรียงเลขที่'};
function renderStudents(){
  const q=(document.getElementById('stuSearch').value||'').trim().toLowerCase();
  let list=DB.allS.slice();const one=stuFilter!=='__all';
  if(one)list=list.filter(s=>s.cls===stuFilter);
  if(q)list=list.filter(s=>String(s.id).toLowerCase().includes(q)||String(s.name).toLowerCase().includes(q));
  list.sort((a,b)=>thCompare(a.cls,b.cls)||(Number(a.no||0)-Number(b.no||0))||thCompare(a.id,b.id));
  const el=document.getElementById('stuTable');
  let bar='';
  if(one){const g=noGaps(stuFilter);const warn=g.miss.length||g.dup.length||g.blank;
    const pend=(DB.edits||[]).filter(e=>e.kind==='renumber'&&e.payload&&e.payload.cls===stuFilter).length;
    bar=`<div class="clsbar"><div><b>${esc(stuFilter)}</b> · ${clsStudents(stuFilter).length} คน${warn?` <span class="pill wait">${[g.miss.length?'เลขที่ขาด '+g.miss.slice(0,6).join(', ')+(g.miss.length>6?'…':''):'',g.dup.length?'เลขที่ซ้ำ '+[...new Set(g.dup)].join(', '):'',g.blank?'ไม่มีเลขที่ '+g.blank+' คน':''].filter(Boolean).join(' · ')}</span>`:''}${pend?' <span class="pill wait">⏳ รออนุมัติเรียงเลขที่</span>':''}</div>
      <div class="row" style="gap:6px"><button class="btn sm" onclick="addStudentPrompt('${esc(stuFilter)}')">＋ เพิ่มเข้าห้องนี้</button><button class="btn ${warn?'':'quiet'} sm" onclick="renumberPrompt('${esc(stuFilter)}')">🔢 เรียงเลขที่ใหม่</button></div></div>`;}
  const mv=(DB.moved||[]).filter(s=>!one||s.cls===stuFilter).filter(s=>!q||String(s.id).includes(q)||String(s.name).toLowerCase().includes(q));
  const movedHtml=mv.length?`<details class="moved"><summary>🚪 ย้ายออกแล้ว ${mv.length} คน (คะแนนเดิมยังเก็บไว้)</summary><table><tbody>${mv.map(s=>`<tr><td class="mono">${esc(s.id)}</td><td class="name">${esc(s.name)}</td><td>${esc(s.cls)}</td><td class="small muted">${esc(s.moved||'')}</td>
    <td class="act">${pendingOf(s.id).length?'<span class="pill wait">⏳ รออนุมัติ</span>':`<button class="btn text sm" onclick="restoreStu('${esc(s.id)}')">↩️ คืนสถานะ</button>`}${isAdmin()?`<button class="btn text sm danger" onclick="delForever('${esc(s.id)}')">ลบถาวร</button>`:''}</td></tr>`).join('')}</tbody></table></details>`:'';
  const sb=document.getElementById('stuBar'),sm=document.getElementById('stuMoved');if(sb)sb.innerHTML=bar;if(sm)sm.innerHTML=movedHtml;
  if(!list.length){el.innerHTML=emptyBox(DB.allS.length?'ไม่พบนักเรียนที่ค้นหา':'ยังไม่มีรายชื่อนักเรียน',DB.allS.length?'':'กด "＋ เพิ่มนักเรียน" หรือนำเข้าไฟล์ด้านบน');return;}
  el.innerHTML=`<table><thead><tr><th class="num">เลขที่</th><th>เลขประจำตัว</th><th>ชื่อ-สกุล</th><th>ชั้น</th>${PROFILE.requirePin?'<th>PIN</th>':''}<th></th></tr></thead><tbody>`+
    list.map(s=>{const p=pendingOf(s.id);return `<tr>
      <td class="num">${esc(s.no||'')}</td><td class="mono">${esc(s.id)}</td><td class="name">${esc(s.name)}${p.length?` <span class="pill wait" title="รอแอดมินอนุมัติ">⏳ รออนุมัติ: ${p.map(e=>KIND_TXT[e.kind]).join(", ")}</span>`:''}</td><td>${esc(s.cls)}</td>${PROFILE.requirePin?`<td class="pin">${esc(s.pin||'…')}</td>`:''}
      <td class="act"><button class="btn text sm" data-edit="${esc(s.id)}">แก้ไข</button><button class="btn text sm" data-mv="${esc(s.id)}">🚪 ย้ายออก</button></td>
    </tr>`;}).join('')+`</tbody></table>`;
  el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editStudent(b.dataset.edit));
  el.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>moveOut(b.dataset.mv));
}
// แอดมิน: คำขอแก้รายชื่อจากครูท่านอื่น
function editReqText(e){const s=e.student,n=s?`${s.name} (${s.cls} เลขที่ ${s.no==null?'-':s.no})`:(e.code||'');const P=e.payload||{};
  if(e.kind==='move_out')return `ย้ายออก: ${n}`;if(e.kind==='restore')return `คืนสถานะ: ${n}`;
  if(e.kind==='edit')return `แก้ ${n} → `+[P.name&&s&&P.name!==s.name?'ชื่อ '+P.name:'',P.cls&&s&&P.cls!==s.cls?'ห้อง '+P.cls:'',P.no!==undefined&&s&&String(P.no)!==String(s.no==null?'':s.no)?'เลขที่ '+(P.no||'-'):''].filter(Boolean).join(' · ');
  if(e.kind==='renumber')return `เรียงเลขที่ ${P.cls}: `+(P.map||[]).slice(0,8).map(m=>{const t=DB.allS.find(x=>x.id===m.code);return (t?firstName(t.name):m.code)+'→'+(m.no||'-');}).join(', ')+((P.map||[]).length>8?'…':'');
  return e.kind;}
async function editDecide(id,ok){try{const r=ck(await sbc().rpc('cr_edit_decide',{p_id:id,p_ok:ok}));if(r&&r.error)toast(r.error);else toast(ok?'อนุมัติแล้ว':'ปฏิเสธแล้ว');
  renderTeachers();if(ok)reloadAll();}catch(e){toast(errMsg(e));}}

/* ---------- นักเรียน: QR ของฉัน (ลืมบัตร ยื่นมือถือให้ครูสแกนแทนได้) ---------- */
let ME_NAME='',meWake=null;
function meQrBtn(){return STU?`<button class="meqr-btn" onclick="meQR()"><span class="i">▦</span><span><b>แสดง QR ของฉัน</b><span class="small muted">ลืมบัตร? เปิดอันนี้ให้ครูสแกนส่งงานแทนได้เลย</span></span></button>`:'';}
async function meQR(){
  if(!STU)return;const d=document.createElement('div');d.className='meqr';d.id='meQr';
  d.innerHTML=`<button class="x" aria-label="ปิด" onclick="meQRClose()">✕</button><h2>${esc(ME_NAME||'QR ของฉัน')}</h2><div id="meQrBox"></div><div class="id">${esc(STU.id)}</div><p class="small" style="color:#555;max-width:320px">ยื่นหน้าจอให้ครูสแกนได้เลย · ถ้าสแกนไม่ติด ลองเพิ่มความสว่างหน้าจอ</p>`;
  document.body.appendChild(d);
  try{new QRCode(document.getElementById('meQrBox'),{text:String(STU.id),width:360,height:360,correctLevel:QRCode.CorrectLevel.M});}catch(e){document.getElementById('meQrBox').textContent='สร้าง QR ไม่ได้';}
  try{if(navigator.wakeLock)meWake=await navigator.wakeLock.request('screen');}catch(e){}
  history.pushState({meqr:1},'');
}
function meQRClose(fromPop){const d=document.getElementById('meQr');if(!d)return;d.remove();try{meWake&&meWake.release();}catch(e){}meWake=null;if(!fromPop&&history.state&&history.state.meqr)history.back();}
addEventListener('popstate',()=>meQRClose(true));
addEventListener('keydown',e=>{if(e.key==='Escape')meQRClose();});

/* ---------- ทางลัดของฉัน: หน้าสำหรับนักเรียน /go/?t=slug ---------- */
let PG=null;
const PG_BASE='https://aofnattakit.github.io/go/?t=';
const PG_COLORS=[['forest','เขียว'],['teal','เขียวน้ำทะเล'],['sky','ฟ้า'],['indigo','น้ำเงิน'],['plum','ม่วง'],['rose','ชมพู'],['orange','ส้ม'],['gold','ทอง'],['brown','น้ำตาล']];
const pgUrl=()=>PG?PG_BASE+PG.slug:'';
// ชื่อห้องเรียน 2 บรรทัด เก็บใน title คั่นด้วย | (บรรทัดล่างว่าง = ชื่อครู)
const pgNames=t=>{const a=String(t||'').split('|');return [a[0].trim(),(a.slice(1).join(' ')||'').trim()];};
const pgName=()=>{const [a,b]=pgNames(PG&&PG.title);return (a||'ห้องเรียน')+' '+(b||PROFILE.name||'');};
function pgPreview(){const el=document.getElementById('pgPrev');if(!el)return;
  const t=document.getElementById('pgTitle'),t2=document.getElementById('pgTitle2');
  const a=t?t.value.trim():pgNames(PG&&PG.title)[0],b=t2?t2.value.trim():pgNames(PG&&PG.title)[1];
  el.innerHTML=esc(a||'ห้องเรียน')+'<br><span>'+esc(b||PROFILE.name||'ครู')+'</span>';}
async function pgLoad(){
  if(window.__SB_TEST&&window.__SB_TEST.noPage)return;
  try{PG=ck(await sbc().rpc('cr_my_page'));if(!Array.isArray(PG.links))PG.links=[];pgRender();}
  catch(e){const u=document.getElementById('pgUrl');if(u)u.textContent='โหลดทางลัดไม่ได้: '+errMsg(e);}
}
function pgRender(){
  if(!PG)return;const u=document.getElementById('pgUrl');if(u)u.textContent=pgUrl().replace(/^https:\/\//,'');
  const bar=document.getElementById('pgBar');if(bar){bar.hidden=false;document.getElementById('pgBarUrl').textContent=pgUrl().replace(/^https:\/\//,'');}
  const t=document.getElementById('pgTitle'),t2=document.getElementById('pgTitle2'),sl=document.getElementById('pgSlug');const nm=pgNames(PG.title);
  if(t&&document.activeElement!==t)t.value=nm[0];if(t2&&document.activeElement!==t2){t2.value=nm[1];t2.placeholder=PROFILE.name||'ชื่อครู';}
  pgPreview();const bn=document.getElementById('pgBarName');if(bn)bn.textContent='ทางลัดนักเรียน · '+pgName();if(sl&&document.activeElement!==sl)sl.value=PG.slug||'';
  const box=document.getElementById('pgList');if(!box)return;
  box.innerHTML=PG.links.length?PG.links.map((l,i)=>`<div class="pgrow" data-i="${i}">
    <input class="em" value="${esc(l.emoji||'🔗')}" maxlength="8" aria-label="อีโมจิ" oninput="pgSet(${i},'emoji',this.value)">
    <div class="f"><input value="${esc(l.name||'')}" maxlength="40" placeholder="ชื่อปุ่ม เช่น ห้องเรียนออนไลน์" oninput="pgSet(${i},'name',this.value)">
      <select onchange="pgSet(${i},'color',this.value)">${PG_COLORS.map(c=>`<option value="${c[0]}"${(l.color||'forest')===c[0]?' selected':''}>สี${c[1]}</option>`).join('')}</select>
      <input class="u" value="${esc(l.url||'')}" type="url" inputmode="url" placeholder="วางลิงก์ https://…" oninput="pgSet(${i},'url',this.value)">
      <input class="u" value="${esc(l.sub||'')}" maxlength="60" placeholder="คำอธิบายสั้น ๆ (ไม่ใส่ก็ได้)" oninput="pgSet(${i},'sub',this.value)"></div>
    <div class="b"><button class="btn quiet sm" onclick="pgMove(${i},-1)" ${i?'':'disabled'} aria-label="เลื่อนขึ้น">⬆︎</button><button class="btn quiet sm" onclick="pgMove(${i},1)" ${i<PG.links.length-1?'':'disabled'} aria-label="เลื่อนลง">⬇︎</button><button class="btn danger-quiet sm" onclick="pgDel(${i})" aria-label="ลบ">✕</button></div></div>`).join('')
    :'<p class="small muted">ยังไม่มีปุ่มของครู (นักเรียนจะเห็นปุ่ม ScoreSnap อย่างเดียว) · กดเพิ่มปุ่มด้านล่างได้เลย</p>';
}
function pgEditOpen(){showView('settings');setTimeout(()=>{const d=document.getElementById('pgEdit'),p=document.getElementById('pgPanel');if(d)d.open=true;if(p)p.scrollIntoView({behavior:'smooth',block:'start'});},300);}
function pgSet(i,k,v){if(PG&&PG.links[i])PG.links[i][k]=v;}
function pgAdd(emoji,name,color){if(!PG)return;if(PG.links.length>=24){toast('ใส่ได้ไม่เกิน 24 ปุ่ม');return;}
  PG.links.push({emoji,name,color,url:'',sub:''});pgRender();const r=document.querySelectorAll('#pgList .pgrow');const last=r[r.length-1];
  if(last){const inp=last.querySelector(name?'.u':'.f input');inp&&inp.focus();}}
function pgMove(i,d){const L=PG.links,j=i+d;if(j<0||j>=L.length)return;[L[i],L[j]]=[L[j],L[i]];pgRender();}
function pgDel(i){PG.links.splice(i,1);pgRender();}
async function pgSave(){
  if(!PG)return;const msg=document.getElementById('pgMsg');
  const slug=document.getElementById('pgSlug').value.trim().toLowerCase(),title=[document.getElementById('pgTitle').value,document.getElementById('pgTitle2').value].map(x=>x.replace(/\|/g,' ').trim()).join('|').replace(/\|$/,'');
  const links=PG.links.map(l=>({...l,url:String(l.url||'').trim().replace(/^(?!https?:\/\/)(?=[\w-]+\.)/i,'https://'),name:String(l.name||'').trim()}));
  const bad=links.find(l=>!l.name||!/^https?:\/\/\S+$/i.test(l.url));
  if(bad){toast(!bad.name?'ทุกปุ่มต้องมีชื่อ':'ปุ่ม "'+bad.name+'" ยังไม่มีลิงก์ที่ถูกต้อง');return;}
  msg.textContent='กำลังบันทึก…';
  try{const r=ck(await sbc().rpc('cr_save_page',{p_slug:slug,p_title:title,p_links:links}));
    if(r&&r.error){msg.textContent='';toast(r.error);return;}
    const old=PG.slug;PG=r;pgRender();msg.textContent='';toast(old!==r.slug?'บันทึกแล้ว · ลิงก์เปลี่ยนเป็น '+pgUrl().replace(/^https:\/\//,'')+' (ลิงก์เก่าใช้ไม่ได้แล้ว)':'บันทึกทางลัดแล้ว · นักเรียนเห็นทันที');}
  catch(e){msg.textContent='';toast('บันทึกไม่สำเร็จ: '+errMsg(e));}
}
const PG_MSG=()=>`📚 ${pgName()}
ดูคะแนน งานค้าง และลิงก์ทั้งหมดของวิชาได้ที่นี่ 👇
${pgUrl()}
(กด "เพิ่มไปยังหน้าจอหลัก" เก็บไว้ได้เลย)`;
async function pgCopy(){if(!PG)return;const m=pgUrl();try{await navigator.clipboard.writeText(m);}catch(e){const t=document.createElement('textarea');t.value=m;document.body.appendChild(t);t.select();try{document.execCommand('copy');}catch(e2){}t.remove();}toast('คัดลอกลิงก์แล้ว · ไปวางให้นักเรียนได้เลย');}
function pgLine(){if(PG)window.open('https://line.me/R/share?text='+encodeURIComponent(PG_MSG()),'_blank','noopener');}
function pgOpen(){if(PG)window.open(pgUrl(),'_blank','noopener');}
function pgQR(){if(!PG)return;
  openModal({title:'สแกนเพื่อเปิดทางลัด',body:`<div class="pgqr"><div id="pgQrBox"></div><b>${esc(pgUrl().replace(/^https:\/\//,''))}</b><span class="small muted">ฉายขึ้นจอหน้าห้องให้นักเรียนสแกนได้เลย</span></div>`,ok:'ดาวน์โหลดรูป QR',cancel:'ปิด',
    onOk:()=>{const c=document.querySelector('#pgQrBox canvas');if(c){const a=document.createElement('a');a.href=c.toDataURL('image/png');a.download='QR-ทางลัด-'+PG.slug+'.png';a.click();}}});
  try{new QRCode(document.getElementById('pgQrBox'),{text:pgUrl(),width:480,height:480,correctLevel:QRCode.CorrectLevel.M});}catch(e){document.getElementById('pgQrBox').textContent='สร้าง QR ไม่ได้';}
}
const INVITE_MSG=()=>`สวัสดีครับ ขอชวนลองใช้ ScoreSnap ระบบตรวจงานและเก็บคะแนนใน BJ1 Smart Classroom ครับ 📷
✅ สแกน QR หรือแตะชื่อนักเรียน ให้คะแนนเสร็จในวินาทีเดียว
✅ คิดคะแนนเก็บ กลางภาค ปลายภาค และตัดเกรดให้อัตโนมัติ
✅ นักเรียนเช็กคะแนนและงานค้างได้เอง (ใช้ PIN)
✅ ข้อมูลของแต่ละครูแยกกัน คนอื่นมองไม่เห็น

👉 เปิด https://aofnattakit.github.io/smartscore/
กด "เข้าสู่ระบบ" › ครู › เข้าสู่ระบบด้วย Google › กด "ขอเข้าใช้" แล้วรอผมกดอนุมัติ (ไม่นาน)
ถ้าขึ้นว่า Google ยังไม่ได้ตรวจแอป ให้กด ขั้นสูง › ไปที่ BJ1 Smart Classroom ได้เลยครับ 🙏`;
async function copyInvite(){const m=INVITE_MSG();try{await navigator.clipboard.writeText(m);}catch(e){const t=document.createElement('textarea');t.value=m;document.body.appendChild(t);t.select();try{document.execCommand('copy');}catch(e2){}t.remove();}toast('คัดลอกข้อความชวนแล้ว · ไปวางใน LINE ได้เลย');}
function lineInvite(){window.open('https://line.me/R/share?text='+encodeURIComponent(INVITE_MSG()),'_blank','noopener');}
async function inviteTeacher(){
  const el=document.getElementById('tEmail');const e=el.value.trim().toLowerCase();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)){toast('อีเมลไม่ถูกต้อง');return;}
  try{ck(await sbc().from('cr_invites').upsert({email:e,invited_by:ME.id}));el.value='';toast('เชิญ '+e+' แล้ว · ให้ครูท่านนั้นเปิด ScoreSnap แล้วกดเข้าสู่ระบบด้วย Google');renderTeachers();}
  catch(x){toast('เชิญไม่สำเร็จ: '+errMsg(x));}
}
async function approveReq(id){try{const t=ck(await sbc().rpc('cr_approve',{p_user:id}));toast('อนุมัติ '+(t&&(t.name||t.email)||'')+' แล้ว · ครูท่านนั้นเข้าใช้ได้ทันที');renderTeachers();}catch(e){toast('อนุมัติไม่สำเร็จ: '+errMsg(e));}}
async function rejectReq(id){if(!await ask('ปฏิเสธคำขอ','ครูท่านนี้จะยังเข้าใช้ไม่ได้ (ขอใหม่ได้)','ปฏิเสธ',true))return;try{ck(await sbc().rpc('cr_reject',{p_user:id}));renderTeachers();}catch(e){toast(errMsg(e));}}
async function uninvite(e){try{ck(await sbc().from('cr_invites').delete().eq('email',e));renderTeachers();}catch(x){toast(errMsg(x));}}
async function toggleTeacher(id,on){try{ck(await sbc().from('cr_teachers').update({active:on}).eq('id',id));renderTeachers();}catch(x){toast(errMsg(x));}}

/* ---------- ไฟล์: แทนการเขียนลง Google Sheet/Drive ด้วยการดาวน์โหลด ---------- */
function dlBlob(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1500);}
function xlsxDownload(name,sheets){const wb=XLSX.utils.book_new();sheets.forEach(([n,rows])=>XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),n.slice(0,31).replace(/[\[\]\*\?\/\\:]/g,' ')));XLSX.writeFile(wb,name);}
async function exportGrades(){
  const head=['เลขที่','เลขประจำตัว','ชื่อ-สกุล','ชั้น','ก่อนกลางภาค','กลางภาค','หลังกลางภาค','ปลายภาค','จิตพิสัย','รวม','เกรด','งานค้าง'];
  const rows=DB.students.slice().sort((a,b)=>thCompare(a.cls,b.cls)||Number(a.no||0)-Number(b.no||0))
    .map(s=>{const g=computeGrade(s);return [s.no,s.id,s.name,s.cls,g.parts.pre.pts,g.parts.mid.pts,g.parts.post.pts,g.parts.final.pts,g.parts.att.pts,g.total,g.grade,missingList(s).length];});
  xlsxDownload('สรุปเกรด '+subjLabel(subjOf(DB))+'.xlsx',[['สรุปเกรด',[head].concat(rows)]]);toast('ดาวน์โหลดไฟล์สรุปเกรดแล้ว');
}
async function downloadTemplate(){
  xlsxDownload('แม่แบบรายชื่อนักเรียน ScoreSnap.xlsx',[['นักเรียน',[['เลขประจำตัว','ชื่อ-สกุล','ชั้น','เลขที่'],['12001','เด็กชายตัวอย่าง ใจดี','ม.1/1','1']]],
    ['วิธีกรอก',[['1. ลบแถวตัวอย่างก่อน'],['2. กรอก 1 คนต่อ 1 แถว'],['3. ชั้น: พิมพ์แบบ ม.1/1'],['4. บันทึกแล้วอัปโหลดในหน้า "นักเรียน"']]]]);
}
async function openSheet(){exportAll();}
function exportAll(){
  const A=DB.allA,S=DB.allS;
  const sco=[['เลขประจำตัว','ชื่อ','ห้อง','วิชา','ชิ้นงาน','คะแนน','สถานะ','ส่งเมื่อ','หมายเหตุ']];
  S.forEach(s=>A.forEach(a=>{const r=(DB.scores[s.id]||{})[a.id];if(r)sco.push([s.id,s.name,s.cls,subjLabel(DB.subjects.find(x=>x.id===a.subj)),a.title,r.score,r.st,r.at||'',r.note||'']);}));
  xlsxDownload('ScoreSnap ข้อมูลทั้งหมด '+nowStr().slice(0,10)+'.xlsx',[
    ['นักเรียน',[['เลขประจำตัว','ชื่อ-สกุล','ชั้น','เลขที่','PIN']].concat(S.map(s=>[s.id,s.name,s.cls,s.no,s.pin||'']))],
    ['ชิ้นงาน',[['วิชา','ชิ้นงาน','ประเภท','เต็ม','มอบให้','กำหนดส่ง']].concat(A.map(a=>[subjLabel(DB.subjects.find(x=>x.id===a.subj)),a.title,a.type,a.max,a.scope,a.due||'']))],
    ['คะแนน',sco]]);
  toast('ดาวน์โหลดข้อมูลทั้งหมดเป็น Excel แล้ว');
}
function downloadBackup(){
  dlBlob('ScoreSnap สำรอง '+nowStr().replace(/[: ]/g,'-')+'.json',new Blob([JSON.stringify({v:4,at:nowStr(),db:{subjects:DB.subjects,students:DB.allS,assignments:DB.allA,scores:DB.scores,att:DB.att,sessions:DB.allSes}})],{type:'application/json'}));
}
async function backupNow(){downloadBackup();exportAll();toast('ดาวน์โหลดไฟล์สำรอง (JSON + Excel) แล้ว');}
async function clearStudents(){toast('รายชื่อนักเรียนใช้ร่วมกันทั้งโรงเรียน จึงลบทั้งหมดไม่ได้');}
async function delStudent(id){const s=findStudent(id);if(!s)return;
  if(!await ask(isAdmin()?'ลบนักเรียน':'ลบคะแนนของนักเรียน',isAdmin()?`ลบ ${esc(s.name)} ออกจากระบบทั้งโรงเรียน พร้อมคะแนนทุกวิชา`:`ลบคะแนนของ ${esc(s.name)} ในวิชาของครู (รายชื่อยังอยู่ ลบรายชื่อได้เฉพาะแอดมิน)`,'ลบ',true))return;
  if(isAdmin())DB.allS=DB.allS.filter(x=>x.id!==id);delete DB.scores[id];save();renderStudents();renderStuChips();op('deleteStudent',{id});toast('ลบแล้ว');}

/* ---------- ย้ายข้อมูลจาก ScoreSnap รุ่น 3 (Google Sheet) ---------- */
async function importV3(){
  const pw=document.getElementById('impPw').value;const out=document.getElementById('impMsg');const b=document.getElementById('impBtn');
  if(!pw){out.textContent='ใส่รหัสผ่านครูของ ScoreSnap เดิมก่อน';return;}
  b.disabled=true;out.textContent='กำลังดึงข้อมูลจาก Google Sheet… (อาจใช้เวลา 10–30 วินาที)';
  try{
    const r=await fetch(OLD_API,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({fn:'apiLogin',args:[pw]}),redirect:'follow'}).then(x=>x.json());
    if(!r.ok)throw new Error(r.error);
    const n=await importData(r.result.data,m=>out.textContent=m);
    out.textContent=`✅ ย้ายข้อมูลเรียบร้อย: ${n.subjects} วิชา · ${n.students} นักเรียน · ${n.assignments} ชิ้นงาน · ${n.scores} คะแนน · ${n.att} เช็กชื่อ`;
    await reloadAll();
  }catch(e){out.textContent='ย้ายไม่สำเร็จ: '+errMsg(e);}
  b.disabled=false;
}
async function importData(d,say){
  const db=sbc();const n={subjects:0,students:0,assignments:0,scores:0,att:0};
  say('กำลังเพิ่มรายชื่อนักเรียน…');
  const studs=(d.students||[]).filter(s=>s.id);
  await apiOpV4('upsertStudents',{rows:studs});await ensureStudents(studs.map(s=>s.id));n.students=studs.length;
  const subMap={};const subs=(d.subjects||[]).length?d.subjects:[{id:'S1',name:'รายวิชาของฉัน',classes:[],settings:d.settings||{}}];
  for(const s of subs){const id=uid();subMap[s.id]=id;let cls=(s.classes||[]).filter(c=>c&&c!=='ทุกห้อง');if(!cls.length)cls=[...new Set(studs.map(x=>x.cls).filter(Boolean))];
    ck(await db.from('cr_subjects').insert({id,code:s.code||'',name:(s.name||'รายวิชา'),term:s.term||'',classes:cls,settings:s.settings||{}}));n.subjects++;}
  say('กำลังเพิ่มชิ้นงาน…');
  const aMap={};const first=subs[0].id;
  const A=(d.assignments||[]).map((a,i)=>{const id=uid();aMap[a.id]=id;return {id,subject_id:subMap[a.subj||first]||subMap[first],title:a.title||'',type:normType(a.type),max:Math.round(Number(a.max))||10,scope:a.scope||'all',due:a.due||null,due_time:a.dueTime||'',late_policy:a.latePolicy||'',sort:i};});
  for(let i=0;i<A.length;i+=500)ck(await db.from('cr_assignments').insert(A.slice(i,i+500)));n.assignments=A.length;
  say('กำลังย้ายคะแนน…');
  const S=[];Object.entries(d.scores||{}).forEach(([c,m])=>Object.entries(m||{}).forEach(([aid,r])=>{if(!SID[c]||!aMap[aid]||r==null)return;const o=typeof r==='number'?{score:r,st:'ok'}:r;
    S.push({assignment_id:aMap[aid],student_id:SID[c],score:o.score==null?null:Number(o.score),status:o.st||'ok',submitted_at:toTs(o.at),note:o.note||''});}));
  for(let i=0;i<S.length;i+=500){ck(await db.from('cr_scores').upsert(S.slice(i,i+500),{onConflict:'assignment_id,student_id'}));say(`กำลังย้ายคะแนน… ${Math.min(i+500,S.length)}/${S.length}`);}n.scores=S.length;
  say('กำลังย้ายการเช็กชื่อ…');
  const seen={};const AT=[];Object.entries(d.att||{}).forEach(([c,m])=>Object.entries(m||{}).forEach(([k,st])=>{const [date,cls,period]=k.split('|');if(!SID[c]||!date)return;
    const ses=(d.sessions||[]).find(x=>x.key===k);const sj=subMap[(ses&&ses.subj)||first]||subMap[first];const key=[sj,date,period,SID[c]].join('|');if(seen[key])return;seen[key]=1;
    AT.push({subject_id:sj,date,period:period||'',cls:cls||'',student_id:SID[c],st:/^[plae]$/.test(st)?st:'p'});}));
  for(let i=0;i<AT.length;i+=500)ck(await db.from('cr_attendance').insert(AT.slice(i,i+500)));n.att=AT.length;
  return n;
}

/* ---------- เริ่มทำงาน ---------- */
async function bootV4(){
  const student=APP_MODE==='student';
  // เปิดหน้าครูทันทีจากข้อมูลที่จำไว้ ถ้าเคยเข้าระบบในเครื่องนี้ (ไม่ต้องรอเน็ต/ไม่ต้องกดเข้าสู่ระบบซ้ำ)
  const hadSession=!student&&TOKEN==='sb'&&!!lsGet('ssv4_auth')||(!!window.__SB_TEST&&TOKEN==='sb');
  if(hadSession){try{const c=lsGet(LS);if(c)DB=normDB(JSON.parse(c));}catch(e){}setPublic(false);showView('home');setSync('saving');}
  let u=null;
  if(!student){try{u=await sbUser();}catch(e){}}
  if(!student&&u){
    try{
      if(QUEUE.length){TOKEN='sb';await flush();}
      const r=await loadMine();                 // ครั้งเดียวได้ทั้งสิทธิ์ครูและข้อมูล
      TOKEN='sb';lsSet(LS_T,TOKEN);setProfile(r.profile);setPublic(false);
      if(!QUEUE.length){applyData(r.data);}
      showView(hadSession?curView:'home');setSync(QUEUE.length?'offline':'ok');
      if(isAdmin())setTimeout(checkRequests,1500);
      setTimeout(()=>{if(!PG)pgLoad();},900);
      return;
    }catch(e){const m=errMsg(e);
      if(isNet(m)||isBusy(m)){if(hadSession){setSync('offline');toast('เชื่อมต่อไม่ได้ ใช้ข้อมูลล่าสุดในเครื่อง');return;}}
      else{TOKEN='';lsSet(LS_T,null);try{await teacherStart();}catch(e2){}}
    }
  }else if(!student&&!u&&TOKEN){TOKEN='';lsSet(LS_T,null);lsSet(LS,null);DB=normDB(null);}
  setPublic(true);showView('home');updateStuBtns();if(STU)refreshMe(true);
  if(student){if(STU)showView('me');else setTimeout(()=>openLogin('student'),500);}
}
bootV4().then(()=>{if(/invite/.test(location.hash)&&TOKEN==='sb'){showView('settings');setTimeout(()=>{const p=document.getElementById('adminPanel');if(p&&!p.hidden){p.scrollIntoView({behavior:'smooth',block:'start'});const e=document.getElementById('tEmail');e&&e.focus();}},400);}});
